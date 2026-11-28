"""Parse a bank CSV export into transactions. Nothing is written to disk."""
from __future__ import annotations

import csv
import hashlib
import io
import re
from datetime import date, datetime

from .explain import day
from .brand import BRAND
from .models import Txn

MAX_BYTES = 2_000_000
MAX_ROWS = 20_000
DATE_COLS = ("date", "transaction date", "posted date", "posting date", "trans date", "booking date", "date posted")
DESC_COLS = ("description", "description 1", "name", "payee", "memo", "details", "merchant", "transaction description", "narrative")
DESC2_COLS = ("description 2",)
AMOUNT_COLS = ("amount", "transaction amount", "amount (usd)", "amount (cad)", "cad$", "usd$", "value")
DEBIT_COLS = ("debit", "withdrawal", "withdrawals", "money out", "paid out", "debit amount")
CREDIT_COLS = ("credit", "deposit", "deposits", "money in", "paid in", "credit amount")
BALANCE_COLS = ("balance", "running balance", "available balance")
DATE_FORMATS = ("%Y-%m-%d", "%m/%d/%Y", "%d/%m/%Y", "%m/%d/%y", "%d/%m/%y", "%Y/%m/%d", "%b %d, %Y", "%d %b %Y", "%m-%d-%Y", "%d-%m-%Y", "%d.%m.%Y", "%Y%m%d")
DAY_FIRST = {"%d/%m/%Y", "%d/%m/%y", "%d-%m-%Y", "%d.%m.%Y", "%d %b %Y"}
CA_HINTS = re.compile(r"\b(INTERAC|E-?TRANSFER|CRA|RECEIVER GENERAL|CANADA REVENUE|REVENU QU)", re.I)
MINUS = dict.fromkeys(map(ord, "\u2212\u2013\u2014\u2012"), "-")


class CsvError(ValueError):
    """A file Plainsight can't read. Carries the same message in Simplified Chinese for the app's 中文 mode."""

    def __init__(self, message: str, details: list[str] | None = None, message_zh: str | None = None, details_zh: list[str] | None = None):
        super().__init__(message)
        self.details = details or []
        self.message_zh = message_zh or message
        self.details_zh = details_zh if details_zh is not None else self.details


def _find(headers: dict[str, str], names: tuple[str, ...]) -> str | None:
    for n in names:
        if n in headers:
            return headers[n]
    return None


def parse_amount(raw: str, decimal: str = ".") -> int | None:
    s = (raw or "").translate(MINUS).strip().replace("\u00a0", " ")
    if not s:
        return None
    neg = (s.startswith("(") and s.endswith(")")) or "-" in s.split(next((ch for ch in s if ch.isdigit()), "\0"))[0] or s.endswith("-") or s.upper().endswith("DR")
    if decimal == ",":
        digits = re.sub(r"[^0-9,]", "", s).replace(",", ".")
    else:
        digits = re.sub(r"[^0-9.]", "", s)
    if not digits or not any(ch.isdigit() for ch in digits) or digits.count(".") > 1:
        return None
    whole, _, frac = digits.partition(".")
    if len(frac) > 2:
        return None
    frac = (frac + "00")[:2]
    cents = int(whole or "0") * 100 + int(frac)
    return -cents if neg else cents


def detect_decimal(values: list[str]) -> str:
    comma = sum(1 for v in values if re.search(r"\d,\d{1,2}\s*\)?-?\s*$", v.strip()))
    dot = sum(1 for v in values if re.search(r"\d\.\d{1,2}\s*\)?-?\s*$", v.strip()))
    return "," if comma > dot else "."


def _best_format(vals: list[str]) -> tuple[str | None, bool, list[str]]:
    scores = []
    for f in DATE_FORMATS:
        fails = []
        for v in vals:
            try:
                datetime.strptime(v, f)
            except ValueError:
                fails.append(v)
        scores.append((len(vals) - len(fails), f, fails))
    best = max(s for s, _, _ in scores)
    if best == 0:
        return None, False, vals
    tied = [(f, fails) for s, f, fails in scores if s == best]
    ambiguous = any(f in DAY_FIRST for f, _ in tied) and any(f not in DAY_FIRST for f, _ in tied)
    return tied[0][0], ambiguous, tied[0][1]


def detect_date_formats(values: list[str]) -> tuple[list[str], bool]:
    """Pick formats from the whole file (never row by row), most common first."""
    remaining = [v.strip() for v in values if v.strip()]
    fmts, ambiguous = [], False
    while remaining and len(fmts) < 3:
        f, amb, remaining = _best_format(remaining)
        if not f:
            break
        fmts.append(f)
        ambiguous = ambiguous or amb
    return fmts, ambiguous


def _parse_date(raw: str, fmts: list[str]) -> date | None:
    for f in fmts:
        try:
            return datetime.strptime((raw or "").strip(), f).date()
        except ValueError:
            continue
    return None


def _locate(text: str) -> tuple[list[list[str]], int | None, str]:
    """Find the delimiter and header row, skipping any preamble lines."""
    for delim in (",", ";", "\t"):
        rows = list(csv.reader(io.StringIO(text), delimiter=delim))
        for i, r in enumerate(rows[:30]):
            cells = [c.strip().lower() for c in r]
            if len(cells) >= 3 and any(c in DATE_COLS for c in cells):
                return rows, i, delim
    for delim in (",", ";", "\t"):
        rows = [r for r in csv.reader(io.StringIO(text), delimiter=delim) if any(c.strip() for c in r)]
        if rows and 3 <= len(rows[0]) <= 6 and detect_date_formats([r[0] for r in rows[:50]])[0]:
            return rows, None, delim
    return [], None, ","


def parse(text: str) -> tuple[list[Txn], list[str], dict]:
    if not text or not text.strip():
        raise CsvError("The file is empty.", message_zh="这个文件是空的。")
    if len(text.encode("utf-8", "ignore")) > MAX_BYTES:
        raise CsvError("The file is larger than 2 MB. Export a shorter date range (12-15 months is plenty).",
                       message_zh="文件超过 2 MB。请导出短一点的时间段，12 到 15 个月就够了。")
    text = text.lstrip("\ufeff")
    rows, header_idx, _ = _locate(text)
    if not rows:
        raise CsvError(
            "This doesn't look like a bank transaction export.",
            [f"{BRAND} needs one row per transaction with a date, a description and an amount (or Debit and Credit columns).",
             "Works with exports from Chase, Bank of America, Wells Fargo, TD, RBC, CIBC, Scotiabank, BMO and most others. The sample file shows the simplest layout."],
            "这看起来不像银行的交易记录导出文件。",
            [f"{BRAND} 需要每行一笔交易，包含日期、描述和金额（或者分开的支出、收入两列）。",
             "支持 Chase、Bank of America、Wells Fargo、TD、RBC、CIBC、Scotiabank、BMO 等大多数银行的导出文件。示例文件里是最简单的格式。"],
        )
    currency = None
    if header_idx is None:
        width = len(rows[0])
        names = {3: ["date", "description", "amount"], 4: ["date", "description", "debit", "credit"], 5: ["date", "description", "debit", "credit", "balance"]}.get(width)
        if not names:
            raise CsvError("Couldn't tell which column is which.", ["Add a header row with Date, Description and Amount (or Debit and Credit)."],
                           "分不清每一列是什么。", ["请加一行表头：Date、Description 和 Amount（或 Debit 和 Credit）。"])
        header, body, first_line = names + [f"col{i}" for i in range(len(names), width)], rows, 1
    else:
        header, body, first_line = rows[header_idx], rows[header_idx + 1 :], header_idx + 2
    headers = {c.strip().lower(): c for c in header}
    idx = {c: i for i, c in enumerate(header)}
    dcol, desc, desc2 = _find(headers, DATE_COLS), _find(headers, DESC_COLS), _find(headers, DESC2_COLS)
    amt, debit, credit, bal = _find(headers, AMOUNT_COLS), _find(headers, DEBIT_COLS), _find(headers, CREDIT_COLS), _find(headers, BALANCE_COLS)
    low = " ".join(headers)
    if "cad" in low:
        currency = "CAD"
    elif "usd" in low:
        currency = "USD"
    missing, missing_zh = [], []
    if not desc:
        missing.append("a description column (Description, Name, Payee or Memo)")
        missing_zh.append("描述列（Description、Name、Payee 或 Memo）")
    if not amt and not (debit or credit):
        missing.append("an amount column (Amount, or Debit and Credit)")
        missing_zh.append("金额列（Amount，或 Debit 和 Credit）")
    if missing:
        raise CsvError("Some required columns are missing.", [f"Missing {m}." for m in missing] + [f"Found: {', '.join(header)}"],
                       "缺少必需的列。", [f"缺少{m}。" for m in missing_zh] + [f"文件里的列：{'、'.join(header)}"])
    if len(body) > MAX_ROWS:
        raise CsvError(f"More than {MAX_ROWS:,} rows. Export a shorter date range.", message_zh=f"超过 {MAX_ROWS:,} 行。请导出短一点的时间段。")

    def get(r: list[str], col: str | None) -> str:
        return r[idx[col]] if col and idx[col] < len(r) else ""

    live = [(n, r) for n, r in enumerate(body, start=first_line) if any(c.strip() for c in r)]
    fmts, ambiguous = detect_date_formats([get(r, dcol) for _, r in live])
    fmt = fmts[0] if fmts else None
    money_vals = [get(r, c) for _, r in live for c in (amt, debit, credit, bal) if c]
    decimal = detect_decimal(money_vals)

    parsed, problems, problems_zh = [], [], []
    for n, r in live:
        d = _parse_date(get(r, dcol), fmts)
        if d is None:
            problems.append(f"Row {n}: couldn't read the date '{get(r, dcol)}'.")
            problems_zh.append(f"第 {n} 行：读不出日期“{get(r, dcol)}”。")
            continue
        if amt:
            cents = parse_amount(get(r, amt), decimal)
        else:
            c_in, c_out = parse_amount(get(r, credit), decimal), parse_amount(get(r, debit), decimal)
            cents = None if c_in is None and c_out is None else (abs(c_in or 0) - abs(c_out or 0))
        if cents is None:
            raw = get(r, amt) if amt else get(r, debit) or get(r, credit)
            problems.append(f"Row {n}: couldn't read the amount '{raw}'.")
            problems_zh.append(f"第 {n} 行：读不出金额“{raw}”。")
            continue
        description = " ".join(x for x in (get(r, desc).strip(), get(r, desc2).strip()) if x) or "(no description)"
        balance = parse_amount(get(r, bal), decimal) if bal else None
        parsed.append((n, d, description, cents, balance))

    if not parsed:
        raise CsvError("No rows could be read.", problems[:5], "一行都读不出来。", problems_zh[:5])
    if len(problems) > max(5, len(parsed) // 10):
        raise CsvError(f"{len(problems)} rows couldn't be read, which is too many to trust the result.", problems[:5],
                       f"有 {len(problems)} 行读不出来，太多了，结果不可靠。", problems_zh[:5])

    # Statement order: exports are oldest-first or newest-first; keep same-day rows in bank order.
    if parsed[0][1] > parsed[-1][1]:
        parsed.reverse()
    txns = []
    for order, (n, d, description, cents, balance) in enumerate(parsed):
        tid = f"csv-{order:05d}-" + hashlib.sha1(f"{n}|{d}|{description}|{cents}".encode()).hexdigest()[:6]
        txns.append(Txn(tid, d, description, cents, balance))
    txns.sort(key=lambda t: (t.date, t.id))

    notes, notes_zh = [], []
    if problems:
        notes.append(f"Skipped {len(problems)} row{'s' if len(problems) != 1 else ''} that couldn't be read: " + " ".join(problems[:3]))
        notes_zh.append(f"跳过了 {len(problems)} 行读不出来的记录：" + "".join(problems_zh[:3]))
    seen: dict[tuple, int] = {}
    for t in txns:
        k = (t.date, t.description.lower(), t.amount_cents)
        seen[k] = seen.get(k, 0) + 1
    dups = [k for k, v in seen.items() if v > 1]
    if dups:
        d0 = dups[0]
        notes.append(f"{len(dups)} transaction{'s appear' if len(dups) != 1 else ' appears'} twice with the same date, description and amount (e.g. {d0[1]} on {d0[0].isoformat()}). Both copies are counted; remove one from the file if it is a duplicate export.")
        notes_zh.append(f"有 {len(dups)} 笔交易出现了两次，日期、描述和金额都一样（比如 {day(d0[0], zh=True)}的 {d0[1]}）。两笔都算进去了；如果是重复导出，请从文件里删掉一笔。")
    if ambiguous:
        notes.append(f"Dates like 03/04 could be March 4 or April 3; they were read as {'day/month' if any(f in DAY_FIRST for f in fmts) else 'month/day'}. Check the Income inbox dates.")
        notes_zh.append(f"像 03/04 这样的日期可能是 3 月 4 日，也可能是 4 月 3 日；这里按{'日/月' if any(f in DAY_FIRST for f in fmts) else '月/日'}读取。请核对一下收入里的日期。")
    if all(t.amount_cents >= 0 for t in txns) or all(t.amount_cents <= 0 for t in txns):
        notes.append("Every amount has the same sign. If spending shows as positive, your bank may use a separate Debit column.")
        notes_zh.append("所有金额的正负号都一样。如果支出显示成了正数，你的银行可能把支出单独放在 Debit 列。")
    if currency is None and any(CA_HINTS.search(t.description) for t in txns):
        currency = "CAD"
    meta = {"rows": len(live), "imported": len(txns), "skipped": len(problems), "duplicates": len(dups), "decimal": decimal, "date_format": fmt, "currency": currency, "has_balance": bal is not None,
            "notes_zh": notes_zh}
    return txns, notes, meta


def sample_csv(txns: list[Txn]) -> str:
    out = io.StringIO()
    w = csv.writer(out)
    w.writerow(["Date", "Description", "Amount", "Balance"])
    for t in txns:
        w.writerow([t.date.isoformat(), t.description, f"{t.amount_cents / 100:.2f}", f"{(t.balance_cents or 0) / 100:.2f}"])
    return out.getvalue()
