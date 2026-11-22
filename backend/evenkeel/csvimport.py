"""Parse a bank CSV export into transactions. Nothing is written to disk."""
from __future__ import annotations

import csv
import hashlib
import io
import re
from datetime import date, datetime

from .models import Txn

MAX_BYTES = 2_000_000
MAX_ROWS = 20_000
DATE_COLS = ("date", "transaction date", "posted date", "posting date", "trans date", "booking date")
DESC_COLS = ("description", "name", "payee", "memo", "details", "merchant", "transaction description", "narrative")
AMOUNT_COLS = ("amount", "transaction amount", "amount (usd)", "amount (cad)", "value")
DEBIT_COLS = ("debit", "withdrawal", "withdrawals", "money out", "paid out")
CREDIT_COLS = ("credit", "deposit", "deposits", "money in", "paid in")
BALANCE_COLS = ("balance", "running balance", "available balance")
DATE_FORMATS = ("%Y-%m-%d", "%m/%d/%Y", "%m/%d/%y", "%d/%m/%Y", "%Y/%m/%d", "%b %d, %Y", "%d %b %Y", "%m-%d-%Y")


class CsvError(ValueError):
    def __init__(self, message: str, details: list[str] | None = None):
        super().__init__(message)
        self.details = details or []


def _find(headers: dict[str, str], names: tuple[str, ...]) -> str | None:
    for n in names:
        if n in headers:
            return headers[n]
    return None


def parse_amount(raw: str) -> int | None:
    s = (raw or "").strip()
    if not s:
        return None
    neg = s.startswith("(") and s.endswith(")") or s.startswith("-") or s.endswith("-") or s.upper().endswith("DR")
    digits = re.sub(r"[^0-9.]", "", s)
    if not digits or digits.count(".") > 1:
        return None
    whole, _, frac = digits.partition(".")
    frac = (frac + "00")[:2]
    cents = int(whole or "0") * 100 + int(frac)
    return -cents if neg else cents


def parse_date(raw: str, fmt_hint: list[str]) -> date | None:
    s = (raw or "").strip()
    for f in fmt_hint + [f for f in DATE_FORMATS if f not in fmt_hint]:
        try:
            d = datetime.strptime(s, f).date()
        except ValueError:
            continue
        if f not in fmt_hint:
            fmt_hint.insert(0, f)
        return d
    return None


def parse(text: str) -> tuple[list[Txn], list[str]]:
    if not text or not text.strip():
        raise CsvError("The file is empty.")
    if len(text.encode("utf-8", "ignore")) > MAX_BYTES:
        raise CsvError("The file is larger than 2 MB. Export a shorter date range (12-15 months is plenty).")
    text = text.lstrip("\ufeff")
    try:
        dialect = csv.Sniffer().sniff(text[:4096], delimiters=",;\t")
    except csv.Error:
        dialect = csv.excel
    reader = csv.reader(io.StringIO(text), dialect)
    rows = list(reader)
    header_idx = next((i for i, r in enumerate(rows[:10]) if any(c.strip().lower() in DATE_COLS for c in r)), None)
    if header_idx is None:
        raise CsvError("Couldn't find a header row with a date column.", ["Expected columns like Date, Description, Amount (or Debit and Credit)."])
    headers = {c.strip().lower(): c for c in rows[header_idx]}
    idx = {c: i for i, c in enumerate(rows[header_idx])}
    dcol, desc, amt = _find(headers, DATE_COLS), _find(headers, DESC_COLS), _find(headers, AMOUNT_COLS)
    debit, credit, bal = _find(headers, DEBIT_COLS), _find(headers, CREDIT_COLS), _find(headers, BALANCE_COLS)
    missing = []
    if not desc:
        missing.append("a description column (Description, Name, Payee or Memo)")
    if not amt and not (debit or credit):
        missing.append("an amount column (Amount, or Debit and Credit)")
    if missing:
        raise CsvError("Some required columns are missing.", [f"Missing {m}." for m in missing] + [f"Found: {', '.join(rows[header_idx])}"])

    body = rows[header_idx + 1 :]
    if len(body) > MAX_ROWS:
        raise CsvError(f"More than {MAX_ROWS:,} rows. Export a shorter date range.")
    txns, problems, hint = [], [], []
    for n, r in enumerate(body, start=header_idx + 2):
        if not any(c.strip() for c in r):
            continue
        get = lambda col: r[idx[col]] if col and idx[col] < len(r) else ""
        d = parse_date(get(dcol), hint)
        if d is None:
            problems.append(f"Row {n}: couldn't read the date '{get(dcol)}'.")
            continue
        if amt:
            cents = parse_amount(get(amt))
        else:
            c_in, c_out = parse_amount(get(credit)), parse_amount(get(debit))
            cents = None if c_in is None and c_out is None else (abs(c_in or 0) - abs(c_out or 0))
        if cents is None:
            problems.append(f"Row {n}: couldn't read the amount.")
            continue
        description = get(desc).strip() or "(no description)"
        balance = parse_amount(get(bal)) if bal else None
        tid = "csv-" + hashlib.sha1(f"{n}|{d}|{description}|{cents}".encode()).hexdigest()[:10]
        txns.append(Txn(tid, d, description, cents, balance))

    if not txns:
        raise CsvError("No rows could be read.", problems[:5])
    if len(problems) > max(5, len(txns) // 10):
        raise CsvError(f"{len(problems)} rows couldn't be read, which is too many to trust the result.", problems[:5])
    if all(t.amount_cents >= 0 for t in txns) or all(t.amount_cents <= 0 for t in txns):
        problems.append("Every amount has the same sign. If spending shows as positive, your bank may use a separate Debit column.")
    txns.sort(key=lambda t: (t.date, t.id))
    return txns, problems


def sample_csv(txns: list[Txn]) -> str:
    out = io.StringIO()
    w = csv.writer(out)
    w.writerow(["Date", "Description", "Amount", "Balance"])
    for t in txns:
        w.writerow([t.date.isoformat(), t.description, f"{t.amount_cents / 100:.2f}", f"{(t.balance_cents or 0) / 100:.2f}"])
    return out.getvalue()
