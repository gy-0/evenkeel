"""What-if scenarios over 24 months: the planner's crystal ball, computed not imagined.

A what-if takes the household's observed rhythm — average monthly income and spending — and changes
one thing: a purchase, an income change, spending less, or extra debt payments. The answer is never
"you'll be fine": it is two lines on the same axes. Baseline versus scenario, month by month, with the cash
low point and the two-year difference in integer cents. The model (when one writes the words) reads these
numbers; it never makes its own.

The engine is deliberately simple arithmetic, and says so: no market returns, no inflation guesses. Debt
interest is the one thing it compounds, because that is the thing that actually compounds. Cash projections
treat the current rhythm as flat; what the lines honestly answer is "at your current pace, what changes".
"""
from __future__ import annotations

from .explain import money as fmt
from .money import counts_as_flow, is_income

MONTHS = 24


def _observed(o: dict, txns: list[dict]) -> dict:
    """The household's monthly rhythm in integer cents, from the same review profile the planner's sandbox reads,
    so Ask's what-if and the What-if page always tell one story. Falls back to raw transaction averaging when
    the profile is missing."""
    prof = (o.get("review") or {}).get("profile") or {}
    safe = (o.get("cash") or {}).get("safe") or {}
    tax_rate = (safe.get("tax_rate_pct") or 25) / 100 if safe.get("self_employed") else 0
    if prof.get("income_cents"):
        # The planner nets self-employment tax out of income (it is set aside before anything is safe) and drops
        # the tax installments from spending; the projection follows exactly, so the two surfaces can never disagree.
        monthly_income = int(round(prof["income_cents"] * (1 - tax_rate)))
        monthly_spend = prof.get("spending_cents") or 0
        if tax_rate:
            monthly_spend -= prof.get("tax_paid_cents") or 0
    else:
        inc = o.get("income", {})
        monthly_income = inc.get("monthly_avg_cents") or 0
        months: dict[str, int] = {}
        for t in txns:
            if t.get("pending") or is_income(t) or not counts_as_flow(t):
                continue
            months[t["date"][:7]] = months.get(t["date"][:7], 0) + -t["amount_cents"]
        monthly_spend = int(sum(months.values()) / len(months)) if months else 0
    cash = o["cash"]["available_cents"]
    return {"income": monthly_income, "spend": monthly_spend, "cash": cash,
            "net": monthly_income - monthly_spend}


def project(base: dict, net_cents: int, one_time: int = 0, one_time_month: int = 1) -> list[dict]:
    """24 monthly cash positions at a steady monthly net, integer cents throughout."""
    cash = base["cash"]
    rows = []
    for m in range(1, MONTHS + 1):
        cash += net_cents
        if m == one_time_month and one_time:
            cash += one_time
        rows.append({"month": m, "cash_cents": cash})
    return rows


def simulate_debt(balance_cents: int, apr: float, base_payment: int, extra: int) -> dict:
    """One card balance amortised honestly: interest accrues monthly, then the payment lands.

    The base payment is already inside the household's observed spending; the extra is new money out of cash.
    Returns the payoff month (0 when the balance never clears inside the horizon) and total interest paid.
    """
    bal = balance_cents
    interest_total = 0
    month = 0
    for m in range(1, MONTHS + 1):
        if bal <= 0:
            month = m - 1
            break
        interest = int(round(bal * apr / 100 / 12))
        interest_total += interest
        bal = max(0, bal + interest - base_payment - extra)
    else:
        month = 0 if bal > 0 else MONTHS
    if bal == 0 and not month:
        month = MONTHS
    return {"payoff_month": month, "interest_cents": interest_total}


def scenario(o: dict, txns: list[dict], kind: str, amount_cents: int = 0, label: str = "") -> dict:
    """One what-if answered in numbers: baseline and scenario lines, the difference, the honest facts."""
    cur = o["currency"]
    base = _observed(o, txns)
    out: dict = {"kind": kind, "label": label, "currency": cur,
                 "monthly_income_cents": base["income"], "monthly_spend_cents": base["spend"], "monthly_net_cents": base["net"]}

    if kind == "purchase":
        baseline = project(base, base["net"])
        scen = project(base, base["net"], one_time=-amount_cents, one_time_month=1)
    elif kind == "income_change":
        # amount_cents signed: positive is more income a month, negative is income lost.
        baseline = project(base, base["net"])
        scen = project(base, base["net"] + amount_cents)
    elif kind in ("spending_change", "save_more"):
        # Spending less frees cash every month: the net line rises by the amount.
        baseline = project(base, base["net"])
        scen = project(base, base["net"] + amount_cents)
    elif kind == "debt_paydown":
        cards = [c for c in (o.get("credit") or {}).get("cards", []) if c.get("balance_cents")]
        top = max(cards, key=lambda c: c["balance_cents"], default=None)
        if not top or not amount_cents:
            return {"error": "no_debt" if not top else "no_amount"}
        balance = top["balance_cents"]
        apr = 24.0
        base_payment = min(balance, max(2500, int(round(balance * 0.03))))
        with_extra = simulate_debt(balance, apr, base_payment, amount_cents)
        minimum_only = simulate_debt(balance, apr, base_payment, 0)
        # Cash line: the extra leaves cash while the debt is still being paid; after payoff it stays home.
        cash_rows = []
        cash = base["cash"]
        for m in range(1, MONTHS + 1):
            extra_out = amount_cents if with_extra["payoff_month"] == 0 or m <= with_extra["payoff_month"] else 0
            cash += base["net"] - extra_out
            cash_rows.append({"month": m, "cash_cents": cash})
        baseline = project(base, base["net"])
        scen = cash_rows
        out["debt_free_month"] = with_extra["payoff_month"] or None
        out["debt_free_month_minimums"] = minimum_only["payoff_month"] or None
        out["interest_saved_cents"] = minimum_only["interest_cents"] - with_extra["interest_cents"]
        out["interest_with_extra_cents"] = with_extra["interest_cents"]
        out["interest_minimums_cents"] = minimum_only["interest_cents"]
        out["card_name"] = top.get("name", "the card")
    else:
        return {"error": "unknown_kind"}

    diff_12 = scen[11]["cash_cents"] - baseline[11]["cash_cents"]
    diff_24 = scen[23]["cash_cents"] - baseline[23]["cash_cents"]
    out.update({
        "baseline": baseline,
        "scenario": scen,
        "diff_12mo_cents": diff_12, "diff_24mo_cents": diff_24,
        "low_baseline_cents": min(r["cash_cents"] for r in baseline),
        "low_scenario_cents": min(r["cash_cents"] for r in scen),
    })
    out["goes_negative"] = out["low_scenario_cents"] < 0
    return out


def words(s: dict, zh: bool) -> tuple[str, str]:
    """The headline and answer for one scenario, both languages, from its own numbers only."""
    cur = s["currency"]
    diff = s["diff_24mo_cents"]
    if s["kind"] == "purchase":
        if s["goes_negative"]:
            headline = fmt(s["low_scenario_cents"], cur)
            answer = (f"买下它的那个月，现金最低会到 {fmt(s['low_scenario_cents'], cur)}——会透支。" if zh else
                      f"In the month you buy it, cash bottoms out at {fmt(s['low_scenario_cents'], cur)} — overdrawn.")
        else:
            headline = fmt(s["low_scenario_cents"], cur)
            answer = (f"现金最低点是买入当月：{fmt(s['low_scenario_cents'], cur)}，始终为正。两年后的差距正好是这笔钱本身。"
                      if zh else
                      f"Cash bottoms out the month you buy at {fmt(s['low_scenario_cents'], cur)}, never negative. The two-year difference is the purchase itself.")
    elif s["kind"] == "income_change":
        better = diff >= 0
        headline = ("+" if better else "−") + fmt(abs(diff), cur)
        answer = (f"两年后差距 {fmt(abs(diff), cur)}。每月收入的变化会逐月累积——这就是为什么它影响最大。" if zh else
                  f"A two-year difference of {fmt(abs(diff), cur)}. An income change compounds month after month, which is why it moves the needle most.")
    elif s["kind"] in ("spending_change", "save_more"):
        headline = "+" + fmt(diff, cur)
        answer = (f"每月少花这些钱，一年后多出 {fmt(s['diff_12mo_cents'], cur)}，两年后多出 {fmt(diff, cur)}。" if zh else
                  f"Spending that much less each month leaves {fmt(s['diff_12mo_cents'], cur)} more after one year and {fmt(diff, cur)} more after two.")
    elif s["kind"] == "debt_paydown":
        free = s.get("debt_free_month")
        minimums = s.get("debt_free_month_minimums")
        saved = s.get("interest_saved_cents") or 0
        if zh:
            headline = f"{free} 个月还清" if free else f"省利息 {fmt(saved, cur)}"
            if free and minimums and free < minimums:
                answer = f"每月多还这些钱，{free} 个月还清（只还最低还款要 {minimums} 个月），少付利息约 {fmt(saved, cur)}。"
            elif free:
                answer = f"每月多还这些钱，{free} 个月可以还清，少付利息约 {fmt(saved, cur)}。"
            else:
                answer = f"每月多还这些钱，两年内少付利息约 {fmt(saved, cur)}，但单靠这个速度两年内还不完。"
        else:
            headline = f"Debt-free in {free} months" if free else f"{fmt(saved, cur)} of interest saved"
            if free and minimums and free < minimums:
                answer = f"Paying that much extra clears the balance in {free} months — minimums alone would take {minimums} — and saves about {fmt(saved, cur)} of interest."
            elif free:
                answer = f"Paying that much extra clears the balance in {free} months and saves about {fmt(saved, cur)} of interest."
            else:
                answer = f"Paying that much extra saves about {fmt(saved, cur)} of interest within two years, though the balance outlasts the horizon at that pace."
    else:
        headline, answer = "", ""
    return headline, answer
