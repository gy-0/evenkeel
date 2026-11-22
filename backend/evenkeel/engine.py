"""Deterministic money engine. Integer cents everywhere; no floats touch an amount.

Given classified transactions and settings it computes the safe fixed paycheck, the tax
set-aside, a 12-month backtest and a runway forecast. Same input -> same output.
"""
from __future__ import annotations

from dataclasses import dataclass, replace
from datetime import date, timedelta

from .models import INCOME_LABELS, TAXABLE_LABELS, Classified

MIN_HISTORY_DAYS = 84
ROUND_TO_CENTS = 1000  # paychecks are whole multiples of $10
INBOX_DAYS = 366
FORECAST_MONTHS = 12


class InsufficientHistory(ValueError):
    pass


@dataclass(frozen=True)
class Settings:
    country: str = "US"
    tax_rate_bp: int = 2800  # basis points: 2800 = 28.00%
    schedule: str = "semimonthly"  # or "monthly"
    starting_buffer_cents: int = 0
    starting_buffer_set: bool = False
    floor_cents: int = 0
    current_balance_cents: int | None = None
    prior_year_tax_cents: int | None = None
    high_income: bool = False


def tax_on(amount_cents: int, rate_bp: int) -> int:
    """Round half up to the cent."""
    return (amount_cents * rate_bp + 5000) // 10000


def add_months(d: date, n: int) -> date:
    y, m = divmod(d.month - 1 + n, 12)
    return date(d.year + y, m + 1, 1)


def paydates(after: date, through: date, schedule: str) -> list[date]:
    """Paydays strictly after `after` and on or before `through`."""
    days = (1, 15) if schedule == "semimonthly" else (1,)
    out = []
    m = date(after.year, after.month, 1)
    while m <= through:
        for day in days:
            d = m.replace(day=day)
            if after < d <= through:
                out.append(d)
        m = add_months(m, 1)
    return out


def checks_per_month(schedule: str) -> int:
    return 2 if schedule == "semimonthly" else 1


def nearest_rank(values: list[int], pct: int) -> int:
    if not values:
        return 0
    s = sorted(values)
    k = max(1, -(-pct * len(s) // 100))
    return s[k - 1]


def month_key(d: date) -> str:
    return f"{d.year:04d}-{d.month:02d}"


def _income_events(rows: list[Classified], s: Settings) -> list[dict]:
    events = []
    for c in rows:
        if c.label in INCOME_LABELS and c.txn.amount_cents > 0:
            tax = tax_on(c.txn.amount_cents, s.tax_rate_bp) if c.label in TAXABLE_LABELS else 0
            events.append({"date": c.txn.date, "gross": c.txn.amount_cents, "tax": tax, "net": c.txn.amount_cents - tax, "c": c})
    return events


def safe_paycheck(events: list[dict], window_start: date, window_end: date, s: Settings) -> dict:
    """Largest fixed paycheck that never drives the buffer below the floor when replayed
    over the window, and never pays out more than the window's after-tax income."""
    dates = paydates(window_start, window_end, s.schedule)
    if not dates:
        raise InsufficientHistory("No paydays fall inside the history window")
    in_window = [e for e in events if window_start < e["date"] <= window_end]
    total_net = sum(e["net"] for e in in_window)
    headroom = s.starting_buffer_cents - s.floor_cents

    best = total_net // len(dates)
    binding = {"kind": "average", "date": None}
    received = 0
    i = 0
    ordered = sorted(in_window, key=lambda e: e["date"])
    for k, d in enumerate(dates, start=1):
        while i < len(ordered) and ordered[i]["date"] <= d:
            received += ordered[i]["net"]
            i += 1
        cap = (headroom + received) // k
        if cap < best:
            best = cap
            binding = {"kind": "lean_stretch", "date": d}
    raw = max(0, best)
    amount = raw // ROUND_TO_CENTS * ROUND_TO_CENTS
    return {"amount_cents": amount, "paydates": dates, "total_net_cents": total_net, "binding": binding}


def backtest(events: list[dict], window_start: date, window_end: date, pay: int, s: Settings) -> dict:
    dates = paydates(window_start, window_end, s.schedule)
    in_window = sorted((e for e in events if window_start < e["date"] <= window_end), key=lambda e: e["date"])
    timeline = sorted([(e["date"], 0, e["net"]) for e in in_window] + [(d, 1, -pay) for d in dates])

    buffer = s.starting_buffer_cents
    low = (buffer, window_start)
    missed = 0
    months: dict[str, dict] = {}
    m = date(window_start.year, window_start.month, 1)
    while m <= window_end:
        months[month_key(m)] = {"month": month_key(m), "gross_cents": 0, "tax_cents": 0, "net_cents": 0, "paid_cents": 0, "paychecks": 0, "buffer_end_cents": None}
        m = add_months(m, 1)

    for d, kind, amt in timeline:
        row = months[month_key(d)]
        if kind == 1:
            if buffer - s.floor_cents < pay:
                missed += 1
            buffer += amt
            row["paid_cents"] += pay
            row["paychecks"] += 1
            if buffer < low[0]:
                low = (buffer, d)
        else:
            buffer += amt
        row["buffer_end_cents"] = buffer

    for e in in_window:
        row = months[month_key(e["date"])]
        row["gross_cents"] += e["gross"]
        row["tax_cents"] += e["tax"]
        row["net_cents"] += e["net"]

    carry = s.starting_buffer_cents
    for row in months.values():
        if row["buffer_end_cents"] is None:
            row["buffer_end_cents"] = carry
        carry = row["buffer_end_cents"]

    rows = list(months.values())
    first_full = date(window_start.year, window_start.month, 1) if window_start.day == 1 else add_months(window_start, 1)
    last_full = add_months(window_end, 1) - timedelta(days=1)
    complete = last_full if window_end == last_full else date(window_end.year, window_end.month, 1) - timedelta(days=1)
    for r in rows:
        r["partial"] = not (first_full <= date.fromisoformat(r["month"] + "-01") <= complete)
    full = [r for r in rows if not r["partial"] and r["paychecks"] == checks_per_month(s.schedule)]
    steady = pay * checks_per_month(s.schedule)
    lean = [r["month"] for r in full if r["net_cents"] < steady]
    nets = [r["net_cents"] for r in full]
    return {
        "months": rows,
        "paydays": len(dates),
        "missed_paychecks": missed,
        "lean_months_without": lean,
        "full_months": len(full),
        "lowest_buffer_cents": low[0],
        "lowest_buffer_date": low[1].isoformat(),
        "end_buffer_cents": buffer,
        "best_month_net_cents": max(nets) if nets else 0,
        "worst_month_net_cents": min(nets) if nets else 0,
        "p25_month_net_cents": nearest_rank(nets, 25),
        "median_month_net_cents": nearest_rank(nets, 50),
    }


def tax_periods(year: int, country: str) -> list[dict]:
    if country == "CA":
        spans = [((1, 1), (3, 31), (year, 3, 15)), ((4, 1), (6, 30), (year, 6, 15)), ((7, 1), (9, 30), (year, 9, 15)), ((10, 1), (12, 31), (year, 12, 15))]
    else:
        spans = [((1, 1), (3, 31), (year, 4, 15)), ((4, 1), (5, 31), (year, 6, 15)), ((6, 1), (8, 31), (year, 9, 15)), ((9, 1), (12, 31), (year + 1, 1, 15))]
    return [
        {"q": i + 1, "start": date(year, *a), "end": date(year, *b), "due": date(*due)}
        for i, (a, b, due) in enumerate(spans)
    ]


def taxes(events: list[dict], rows: list[Classified], as_of: date, s: Settings) -> dict:
    year = as_of.year
    periods = tax_periods(year, s.country)
    ytd = [e for e in events if e["date"].year == year and e["date"] <= as_of]
    se_ytd = sum(e["gross"] for e in ytd if e["tax"] > 0)
    set_aside_ytd = sum(e["tax"] for e in ytd)
    pay_from = date(year, 2, 1) if s.country == "US" else date(year, 1, 1)
    paid = -sum(c.txn.amount_cents for c in rows if c.label == "tax_payment" and pay_from <= c.txn.date <= as_of)

    elapsed = (as_of - date(year, 1, 1)).days + 1
    projected_se = se_ytd * 365 // elapsed
    projected_tax = tax_on(projected_se, s.tax_rate_bp)
    if s.prior_year_tax_cents:
        mult = 110 if (s.high_income and s.country == "US") else 100
        basis = "prior_year"
        annual_target = s.prior_year_tax_cents * mult // 100
    else:
        basis = "current_year"
        annual_target = projected_tax * (100 if s.country == "CA" else 90) // 100
    installment = annual_target // 4
    payments = sorted((c.txn.date, -c.txn.amount_cents) for c in rows if c.label == "tax_payment" and pay_from <= c.txn.date <= as_of)

    out = []
    prev_due = pay_from - timedelta(days=1)
    for p in periods:
        paid_p = sum(v for d, v in payments if prev_due < d <= p["due"]) if as_of > prev_due else 0
        prev_due = p["due"]
        evs = [e for e in ytd if p["start"] <= e["date"] <= p["end"]]
        status = "upcoming" if as_of < p["start"] else ("current" if as_of <= p["end"] else ("due" if as_of <= p["due"] else "past"))
        out.append({
            "quarter": p["q"],
            "start": p["start"].isoformat(),
            "end": p["end"].isoformat(),
            "due": p["due"].isoformat(),
            "status": status,
            "income_cents": sum(e["gross"] for e in evs if e["tax"] > 0),
            "set_aside_cents": sum(e["tax"] for e in evs),
            "target_cents": installment,
            "paid_cents": paid_p,
        })
    nxt = next((p for p in out if date.fromisoformat(p["due"]) >= as_of), None)
    if nxt is None:
        q1 = tax_periods(year + 1, s.country)[0]
        nxt = {"quarter": 1, "start": q1["start"].isoformat(), "end": q1["end"].isoformat(), "due": q1["due"].isoformat(), "status": "upcoming", "income_cents": 0, "set_aside_cents": 0, "target_cents": installment, "paid_cents": 0, "next_year": True}
        due_by_next = 0
    else:
        due_by_next = max(0, installment * nxt["quarter"] - paid)
    accrued = max(0, set_aside_ytd - paid)
    return {
        "year": year,
        "basis": basis,
        "rate_bp": s.tax_rate_bp,
        "se_income_ytd_cents": se_ytd,
        "set_aside_ytd_cents": set_aside_ytd,
        "paid_ytd_cents": paid,
        "reserve_cents": max(accrued, due_by_next),
        "accrued_cents": accrued,
        "due_by_next_cents": due_by_next,
        "projected_annual_tax_cents": projected_tax,
        "annual_target_cents": annual_target,
        "installment_cents": installment,
        "periods": out,
        "next_due": nxt,
    }


def runway(buffer_now: int, pay: int, as_of: date, monthly_income: int, s: Settings) -> dict:
    horizon = add_months(as_of, FORECAST_MONTHS)
    dates = paydates(as_of, horizon, s.schedule)

    def simulate(monthly: int) -> dict:
        buf = buffer_now - s.floor_cents
        covered = 0
        first_short = None
        series = []
        incomes = []
        m = add_months(as_of, 0 if as_of.day < 20 else 1)
        while m <= horizon:
            d = m.replace(day=20)
            if d > as_of:
                incomes.append(d)
            m = add_months(m, 1)
        timeline = sorted([(d, 0, monthly) for d in incomes if monthly > 0] + [(d, 1, pay) for d in dates])
        for d, kind, amt in timeline:
            if kind == 0:
                buf += amt
                continue
            if buf >= pay:
                if first_short is None:
                    covered += 1
                buf -= pay
            else:
                if first_short is None:
                    first_short = d
                buf = 0
            series.append({"date": d.isoformat(), "buffer_cents": buf + s.floor_cents})
        return {
            "monthly_income_cents": monthly,
            "paychecks_covered": covered,
            "covered_through": dates[covered - 1].isoformat() if covered else None,
            "first_short": first_short.isoformat() if first_short else None,
            "weeks_warning": ((first_short - as_of).days // 7) if first_short else None,
            "series": series,
        }

    if pay <= 0:
        return {"no_income": None, "conservative": None, "horizon": horizon.isoformat()}
    return {"no_income": simulate(0), "conservative": simulate(monthly_income), "horizon": horizon.isoformat()}


def analyze(rows: list[Classified], s: Settings, as_of: date | None = None) -> dict:
    if not rows:
        raise InsufficientHistory("No transactions to analyze")
    rows = sorted(rows, key=lambda c: (c.txn.date, c.txn.id))
    first = rows[0].txn.date
    as_of = as_of or rows[-1].txn.date
    span = (as_of - first).days
    if span < MIN_HISTORY_DAYS:
        raise InsufficientHistory(f"Need at least {MIN_HISTORY_DAYS} days of history; this file covers {span}")

    warnings: list[dict] = []
    window_start = max(first - timedelta(days=1), as_of - timedelta(days=365))
    window_days = (as_of - window_start).days
    if window_days < 360:
        warnings.append({"code": "short_history", "message": f"Only {window_days} days of history. The paycheck is based on that and gets more reliable with a full year."})

    opening = None
    for c in rows:
        if c.txn.balance_cents is None:
            continue
        if c.txn.date <= window_start:
            opening = c.txn.balance_cents
        else:
            if opening is None:
                opening = c.txn.balance_cents - c.txn.amount_cents
            break
    if s.starting_buffer_set:
        buffer_source = "you"
    elif opening is not None:
        s = replace(s, starting_buffer_cents=max(0, opening))
        buffer_source = "statement"
    else:
        buffer_source = "none"

    events = _income_events(rows, s)
    if not events:
        raise InsufficientHistory("No income found in this file. Evenkeel counts deposits from clients, platforms and payroll; refunds, transfers and reimbursements are not income. Export the account your client payments land in, or try a demo household to see how it works.")

    sp = safe_paycheck(events, window_start, as_of, s)
    pay = sp["amount_cents"]
    bt = backtest(events, window_start, as_of, pay, s)
    tx = taxes(events, rows, as_of, s)

    balances = [c.txn.balance_cents for c in rows if c.txn.balance_cents is not None]
    if s.current_balance_cents is not None:
        balance, balance_source = s.current_balance_cents, "you"
    elif balances and rows[-1].txn.balance_cents is not None:
        last_day = [c.txn for c in rows if c.txn.date == rows[-1].txn.date and c.txn.balance_cents is not None]
        before = {t.balance_cents - t.amount_cents for t in last_day}
        closing = [t for t in last_day if t.balance_cents not in before] if len(last_day) > 1 else last_day
        balance, balance_source = (closing or last_day)[-1].balance_cents, "statement"
    else:
        balance = s.starting_buffer_cents + sum(c.txn.amount_cents for c in rows if c.txn.date > window_start)
        balance_source = "estimated"
        warnings.append({"code": "estimated_balance", "message": "Your file has no balance column, so today's balance is estimated. Enter it in Settings for an accurate runway."})
    buffer_now = balance - tx["reserve_cents"]

    nxt = paydates(as_of, add_months(as_of, 2), s.schedule)[0]
    prev = ([d for d in paydates(as_of - timedelta(days=40), as_of, s.schedule)] or [as_of])[-1]
    spent = -sum(c.txn.amount_cents for c in rows if c.label == "expense" and prev <= c.txn.date <= as_of)
    left = pay - spent
    days_left = max(1, (nxt - as_of).days)

    rw = runway(buffer_now, pay, as_of, bt["p25_month_net_cents"], s)

    inbox_from = as_of - timedelta(days=INBOX_DAYS)
    inbox = []
    for c in reversed(rows):
        if c.txn.date < inbox_from:
            break
        if c.txn.amount_cents <= 0:
            continue
        taxable = c.label in TAXABLE_LABELS
        tax = tax_on(c.txn.amount_cents, s.tax_rate_bp) if taxable else 0
        inbox.append({
            "id": c.txn.id,
            "date": c.txn.date.isoformat(),
            "description": c.txn.description,
            "payer": c.payer,
            "amount_cents": c.txn.amount_cents,
            "label": c.label,
            "confidence": round(c.confidence, 2),
            "source": c.source,
            "reason": c.reason,
            "needs_review": c.needs_review,
            "tax_cents": tax,
            "buffer_cents": c.txn.amount_cents - tax if c.label in INCOME_LABELS else 0,
        })

    review = sum(1 for c in rows if c.needs_review)
    if review:
        warnings.append({"code": "needs_review", "message": f"{review} inflow{'s' if review != 1 else ''} could be income or not. Confirm them in the Inbox."})
    if pay == 0:
        warnings.append({"code": "zero_paycheck", "message": "Income after tax was too low or too late in this window to fund any fixed paycheck. Add a starting buffer in Settings or import more history."})

    return {
        "as_of": as_of.isoformat(),
        "window": {"start": (window_start + timedelta(days=1)).isoformat(), "end": as_of.isoformat(), "days": window_days},
        "paycheck": {
            "amount_cents": pay,
            "monthly_cents": pay * checks_per_month(s.schedule),
            "schedule": s.schedule,
            "next_date": nxt.isoformat(),
            "last_date": prev.isoformat(),
            "spent_since_cents": spent,
            "left_cents": left,
            "per_day_cents": max(0, left) // days_left,
            "days_left": days_left,
            "binding": {"kind": sp["binding"]["kind"], "date": sp["binding"]["date"].isoformat() if sp["binding"]["date"] else None},
            "total_net_cents": sp["total_net_cents"],
        },
        "starting_buffer": {"cents": s.starting_buffer_cents, "source": buffer_source, "date": (window_start + timedelta(days=1)).isoformat()},
        "balance": {"current_cents": balance, "source": balance_source, "tax_reserve_cents": tx["reserve_cents"], "buffer_cents": buffer_now},
        "backtest": bt,
        "taxes": tx,
        "runway": rw,
        "inbox": inbox,
        "warnings": warnings,
        "counts": {"transactions": len(rows), "income_events": len(events), "needs_review": review},
    }
