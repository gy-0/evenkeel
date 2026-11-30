"""Looking ahead: the next 30 days of cash, day by day, and progress on the member's own spending goals."""
from __future__ import annotations

import re
import statistics
from collections import defaultdict
from datetime import date, timedelta

from .advisor import in_category, month_bounds
from .money import CATEGORY_NAMES, NEUTRAL, card_payments_due, day_gaps, counts_as_flow, is_card_payment, is_income, merchant_key, next_charge, paired_days, pretty_merchant, recurring, PAIRED_SHIFT_DAYS


def paychecks(txns: list[dict], as_of: date) -> list[dict]:
    """Income that arrives on a steady rhythm (salary, regular client retainers). Irregular income is left out on
    purpose: a forecast that counts money that may not come is worse than one that's cautious."""
    flipped = [{**t, "amount_cents": -t["amount_cents"], "category": "GENERAL_SERVICES"} for t in txns
               if is_income(t) and not t.get("pending")]
    return [{**r, "category": "INCOME"} for r in recurring(flipped, as_of) if not r["variable"] or r["cadence"] != "monthly"]




GOVERNMENT_DEPOSIT = re.compile(
    r"\b(irs|treasury|tax\s+ref|tax\s+refund|cra|canada\s+fed|receiver\s+general|gst|hst|ontario|benefit|child\s+benefit|"
    r"social\s+security|\bssa\b|va\s+benefit|state\s+refund|revenue)\b", re.I)
REFUND_INFLOW = re.compile(r"\b(refund|reversal|chargeback|return\s+credit|tax\s+ref)\b", re.I)
P2P_INFLOW = re.compile(r"\b(venmo|zelle|cash\s*app|interac\s+e-transfer|e-transfer)\b", re.I)
DEPOSIT_CADENCES = [
    ("weekly", (6, 8), None, 3),
    ("every 2 weeks", (12, 16), None, 3),
    ("monthly", (26, 35), 1, 3),
    ("quarterly", (84, 98), 3, 3),
    ("yearly", (350, 380), 12, 2),
]


def deposit_label(raw: str) -> str:
    """A stable payer/program name from noisy bank memo text, so repeated deposits group together."""
    s = raw.strip()
    s = re.sub(r"^(ACH\s+CREDIT|STRIPE\s+TRANSFER|WISE\s+PAYMENT|PAYPAL\s+TRANSFER|MOBILE\s+DEPOSIT(?:\s+CHECK)?|DIRECT\s+DEPOSIT|DIR\s+DEP)\s*[-:–—]?\s*", "", s, flags=re.I)
    s = re.sub(r"^(INTERAC\s+)?E-TRANSFER\s+FROM\s+", "", s, flags=re.I)
    s = s.strip(" -:–—")
    s = re.sub(r"\b(INV|INVOICE|REF|ID|NO|NUMBER|CHECK)\s*#?\s*[A-Z0-9-]*\d[A-Z0-9-]*\b", " ", s, flags=re.I)
    s = re.sub(r"\b\d{3,}\b", " ", s)
    s = re.sub(r"\b(PAYROLL|SALARY|DIR\s+DEP|DIRECT\s+DEP|PAYOUT|TRANSFER|ACH|CREDIT|DEPOSIT|PAYMENT)\b", " ", s, flags=re.I)
    s = re.sub(r"[^A-Za-z0-9&+'/ .-]", " ", s)
    s = " ".join(s.split())
    if not s:
        s = raw.strip()
    words = s.split()
    if len(words) > 5:
        s = " ".join(words[:5])
    label = pretty_merchant(s)
    for wrong, right in (("Gst", "GST"), ("Hst", "HST"), ("Cra", "CRA"), ("Irs", "IRS"), ("Ssa", "SSA")):
        label = re.sub(rf"\b{wrong}\b", right, label)
    return label


def deposit_kind(t: dict) -> str | None:
    """What kind of money-in this is, or None when it should never count as a deposit pattern."""
    if t["amount_cents"] <= 0 or t.get("pending") or is_card_payment(t):
        return None
    text = f"{t.get('merchant') or ''} {t.get('name') or ''}"
    if t["category"] == "GOVERNMENT_AND_NON_PROFIT" or GOVERNMENT_DEPOSIT.search(text):
        return "government"
    if REFUND_INFLOW.search(text):
        return "refund"
    if t["category"] in NEUTRAL:
        return "reimbursement" if P2P_INFLOW.search(text) else None
    if is_income(t):
        return "income"
    if t["category"] == "INCOME":
        return None  # filed as income by the bank but corrected or money-back: never a deposit pattern
    return "other"


def _deposit_text_match(t: dict, label: str, kind: str, text: str | None) -> bool:
    if not text:
        return True
    needle = " ".join(str(text).lower().split())
    hay = f"{label} {t.get('merchant') or ''} {t.get('name') or ''}".lower()
    if needle and needle in hay:
        return True
    if re.search(r"government|benefit|tax|gst|hst|cra|irs|退税|政府|补贴", needle) and kind == "government":
        return True
    if re.search(r"reimburs|报销", needle) and kind in ("reimbursement", "refund", "government"):
        return True
    if re.search(r"refund|退税", needle) and kind in ("refund", "government"):
        return True
    if re.search(r"payroll|salary|paycheck|工资|发薪", needle) and kind == "income":
        return True
    return False


def _account_texts(accounts: list[dict] | None, institutions: list[dict] | None) -> dict[str, str]:
    inst = {i["id"]: (i.get("name") or "") for i in institutions or []}
    acct = {}
    for a in accounts or []:
        acct[a["id"]] = f"{a.get('name') or ''} {inst.get(a.get('institution_id', ''), '')}".lower()
    return acct


def deposit_patterns(
    txns: list[dict],
    as_of: date,
    text: str | None = None,
    account: str | None = None,
    kind: str = "all",
    accounts: list[dict] | None = None,
    institutions: list[dict] | None = None,
    lookback_days: int = 730,
) -> list[dict]:
    """Recurring money-in patterns, inferred only from posted history.

    This is deliberately conservative: own-account transfers, card payoffs and pending rows never count;
    irregular sources are reported as irregular instead of being given a fake date. Predictions are
    pattern-based estimates, never program-rule promises.
    """
    if kind not in ("all", "income", "government", "refund", "reimbursement", "other"):
        kind = "all"
    account_needle = (account or "").lower().strip()
    acct_text = _account_texts(accounts, institutions)
    grouped: dict[str, list[dict]] = defaultdict(list)
    labels: dict[str, str] = {}
    kinds: dict[str, str] = {}
    earliest = as_of - timedelta(days=lookback_days)

    for t in txns:
        if date.fromisoformat(t["date"]) < earliest:
            continue
        k = deposit_kind(t)
        if k is None or (kind != "all" and k != kind):
            continue
        label = deposit_label(t.get("merchant") or t.get("name") or "Deposit")
        if account_needle:
            hay = (t.get("account_name") or "").lower() + " " + acct_text.get(t.get("account_id", ""), "")
            if account_needle not in hay:
                continue
        if not _deposit_text_match(t, label, k, text):
            continue
        key = f"{t['account_id']}|{merchant_key(label)}"
        grouped[key].append(t)
        labels[key] = label
        kinds[key] = k

    out = []
    for key, rows in grouped.items():
        rows.sort(key=lambda t: (t["date"], t["id"]))
        if len(rows) < 2:
            continue
        dates, gaps, med = day_gaps(rows)
        # Pay on two fixed days of the month (the 15th and the last day) is told apart from a fortnight first, as for bills.
        pair = paired_days(dates)
        found = ("twice a month", (13, 17), None, 4) if pair else next((c for c in DEPOSIT_CADENCES if c[1][0] <= med <= c[1][1]), None)
        amounts = [t["amount_cents"] for t in rows]
        recent_amounts = amounts[-4:]
        typical = int(statistics.median(recent_amounts))
        mean_recent = statistics.mean(recent_amounts)
        variability = (statistics.pstdev(recent_amounts) / mean_recent) if len(recent_amounts) >= 2 and mean_recent else 0.0
        steady = False
        cadence = "irregular"
        interval_days = None
        interval_months = None
        dom = None
        if found:
            cadence, _, months, fewest = found
            tol = 4 if months in (None, 1) else 10
            regular_gaps = sum(1 for g in gaps if abs(g - med) <= tol)
            steady = len(rows) >= fewest and regular_gaps >= 0.7 * len(gaps)
            interval_months = months
            interval_days = round(med)
            if months:
                dom = statistics.mode(d.day for d in dates[-6:])
                if dom and dom >= 28:
                    dom = max(d.day for d in dates[-6:])
        last = dates[-1]
        stale = False
        if steady:
            grace = med * 0.8 if interval_months in (None, 1) else 31
            stale = (as_of - last).days > med + grace
        nxt = None
        if steady and not stale:
            r = {"interval_days": interval_days, "interval_months": interval_months, "day_of_month": dom,
                 **({"days_of_month": list(pair)} if pair else {})}
            candidate = next_charge(r, last + timedelta(days=PAIRED_SHIFT_DAYS) if pair else last)
            while candidate < as_of:
                candidate = next_charge(r, candidate)
            nxt = candidate.isoformat()
        confidence = "high" if steady and len(rows) >= 4 and variability <= 0.12 else ("medium" if steady else "low")
        tx_out = [{
            "id": t["id"], "date": t["date"], "name": t["name"], "merchant": t.get("merchant"), "amount_cents": t["amount_cents"],
            "category_name": t.get("category_name"), "account_name": t.get("account_name"), "logo": t.get("logo"),
        } for t in rows[-6:]]
        out.append({
            "source": labels[key],
            "kind": kinds[key],
            "cadence": cadence,
            "steady": steady,
            "confidence": confidence,
            "count": len(rows),
            "first_date": dates[0].isoformat(),
            "last_date": last.isoformat(),
            "last_amount_cents": amounts[-1],
            "expected_cents": typical,
            "amount_min_cents": min(recent_amounts),
            "amount_max_cents": max(recent_amounts),
            "variable": variability > 0.05,
            "variability": round(variability, 3),
            "median_gap_days": round(med),
            "interval_days": interval_days,
            "interval_months": interval_months,
            "day_of_month": dom,
            "next_date": nxt,
            "stale": stale,
            "account_id": rows[-1]["account_id"],
            "account_name": rows[-1].get("account_name"),
            "transactions": list(reversed(tx_out)),
        })
    out.sort(key=lambda r: (r["next_date"] is None, r["next_date"] or "9999-12-31", -r["count"], -r["expected_cents"]))
    return out


def forecast(o: dict, txns: list[dict], hidden: set[str] | None = None, days: int = 30) -> dict:
    if o["cash"].get("planning_available") is False:
        return {"days": [], "low": None, "income_counted": [], "start_cents": None, "safe_cents": None, "safe_until": None}
    as_of = date.fromisoformat(o["as_of"])
    hidden = hidden or set()
    events: dict[str, list[dict]] = {}
    for u in o["upcoming"]:
        if f'{u["account_id"]}|{u["merchant"]}' in hidden:
            continue
        event = {"label": u["merchant"], "cents": -u["amount_cents"], "kind": "bill", "logo": u.get("logo")}
        if u.get("assumed"):
            event["assumed"] = True
        events.setdefault(u["next_date"], []).append(event)
    pays = paychecks(txns, as_of)
    end = as_of + timedelta(days=days)
    # Card payments leave the account too. Up to the day safe to spend looks to, they are the very rows it set aside
    # (so the calendar and the balance line can never show a higher low point than the number above them); a card
    # whose next payment falls later in the window is added by the same rule, each card's own payment habit.
    cur = o["currency"]
    held = [b for b in (o["cash"].get("safe") or {}).get("bills", []) if b.get("kind") == "card_payment"]
    cards = [a for a in o.get("accounts", []) if a.get("currency", cur) == cur and a["id"] not in {b["account_id"] for b in held}]
    later = card_payments_due(cards, [t for t in txns if not t.get("pending")], as_of, end)
    for c in held + later:
        if as_of.isoformat() < c["date"] <= end.isoformat():
            events.setdefault(c["date"], []).append({"label": c["merchant"], "cents": -c["cents"], "kind": "card_payment", "logo": None})
    for p in pays:
        d = date.fromisoformat(p["next_date"])
        while d <= end:
            events.setdefault(d.isoformat(), []).append({"label": p["merchant"], "cents": p["amount_cents"], "kind": "income", "logo": p.get("logo")})
            d = next_charge(p, d)
    bal = o["cash"]["available_cents"]
    rows, low = [], None
    for k in range(days + 1):
        d = (as_of + timedelta(days=k)).isoformat()
        ev = events.get(d, [])
        bal += sum(e["cents"] for e in ev) if k > 0 else 0
        rows.append({"date": d, "cents": bal, "events": ev if k > 0 else []})
        if low is None or bal < low["cents"]:
            low = {"date": d, "cents": bal}
    # A balance projection, not a spending allowance: what's spendable is the one safe-to-spend number, quoted as is.
    safe = o["cash"].get("safe") or {}
    return {"days": rows, "low": low, "income_counted": [p["merchant"] for p in pays], "start_cents": o["cash"]["available_cents"],
            "safe_cents": safe.get("cents"), "safe_until": safe.get("until")}


def goals(o: dict, txns: list[dict], goal_list: list[dict]) -> list[dict]:
    """Monthly spending caps: spent so far, the cap, and whether the current pace lands under it."""
    as_of = date.fromisoformat(o["as_of"])
    home = {a["id"] for a in o["accounts"] if a["currency"] == o["currency"]}
    txns = [t for t in txns if t.get("currency", o["currency"] if t["account_id"] in home else None) == o["currency"]]
    start, end = month_bounds(as_of, 0)
    days_in, day = (end - start).days + 1, as_of.day
    out = []
    for g in goal_list:
        if not isinstance(g, dict):
            continue
        cat, sub = g.get("category"), g.get("subcategory")
        cents = g.get("cents")
        if g.get("kind", "cap") != "cap" or not isinstance(cents, int) or isinstance(cents, bool) or cents <= 0:
            continue
        spent = -sum(t["amount_cents"] for t in txns if start.isoformat() <= t["date"] <= as_of.isoformat() and t["amount_cents"] < 0 and counts_as_flow(t)
                     and (cat or sub) and in_category(t, cat, sub))
        pace = spent * days_in // day if day else spent   # integer cents: float division lost a cent on some days
        out.append({**g, "spent_cents": spent, "pace_cents": pace, "left_cents": cents - spent,
                    "status": "over" if spent > cents else "at_risk" if pace > cents else "on_track",
                    "month_progress": (day / days_in) if days_in else 0,
                    "label": str(g.get("label") or CATEGORY_NAMES.get(cat or "", "Spending"))[:60]})
    return out
