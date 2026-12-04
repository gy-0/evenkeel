"""The judgement behind "should I buy this?": a purchase weighed against how this person actually lives.

A bank balance answers "do I have the money?", which the user can already see. These functions answer what a
good planner would look at instead: what the purchase does to this month's surplus, how it compares with what
the person usually spends on the same thing, how many months of essentials their cash covers before and after,
and whether expensive debt or irregular income changes the call. Every figure is integer cents from the
transactions; the wording is built from the figures, and the language model (if any) only rephrases them.
"""
from __future__ import annotations

import statistics
from datetime import date, timedelta

from .explain import day, money as fmt
from .money import CATEGORY_NAMES, CATEGORY_NAMES_ZH, SUB_NAMES_ZH, counts_as_flow, is_income

ESSENTIAL = {"RENT_AND_UTILITIES", "LOAN_PAYMENTS", "MEDICAL", "GENERAL_SERVICES", "GOVERNMENT_AND_NON_PROFIT", "TRANSPORTATION", "BANK_FEES"}
# How a subcategory reads inside an English sentence ("your eating out"), not its display name (money.SUB_NAMES).
SUB_PHRASES = {"FOOD_AND_DRINK_GROCERIES": "groceries", "FOOD_AND_DRINK_RESTAURANT": "eating out"}
ONE = {"FOOD_AND_DRINK_GROCERIES": "grocery run", "FOOD_AND_DRINK_RESTAURANT": "meal out", "FOOD_AND_DRINK": "food purchase",
       "GENERAL_MERCHANDISE": "shopping purchase", "TRAVEL": "travel booking", "ENTERTAINMENT": "entertainment purchase"}
HIGH_APR = 10.0


def _split(facts: list[dict]) -> tuple[list[dict], list[dict]]:
    """Facts are written in both languages side by side; answers get them as two plain {label, value} lists."""
    return ([{"label": f["label"], "value": f["value"]} for f in facts],
            [{"label": f["label_zh"], "value": f.get("value_zh", f["value"])} for f in facts])


def month_bounds(d: date, back: int) -> tuple[date, date]:
    y, m = divmod(d.month - 1 - back, 12)
    start = date(d.year + y, m + 1, 1)
    nxt = date(start.year + (start.month == 12), start.month % 12 + 1, 1)
    return start, nxt - timedelta(days=1)


def is_essential(t: dict) -> bool:
    return t["category"] in ESSENTIAL or (t.get("subcategory") or "").startswith("FOOD_AND_DRINK_GROCERIES")


def in_category(t: dict, category: str | None, sub: str | None) -> bool:
    if sub:
        return (t.get("subcategory") or "").startswith(sub)
    return category is None or t["category"] == category


def _ratio(a: int, b: int) -> str:
    r = a / b
    return f"{r:.1f}×" if r < 10 else f"{round(r)}×"


def profile(o: dict, txns: list[dict], months: int = 6) -> dict:
    """Monthly averages over the last full months: income, spending, essentials, what's left, and the cash cushion."""
    as_of = date.fromisoformat(o["as_of"])
    cur = o["currency"]
    oldest = min((date.fromisoformat(t["date"]) for t in txns), default=as_of)
    spans = [month_bounds(as_of, k) for k in range(1, months + 1)]
    spans = [s for s in spans if s[0] >= oldest.replace(day=1) and s[0] >= oldest - timedelta(days=3)] or spans[:1]
    inc, out, ess, tax = [], [], [], []
    for start, end in spans:
        rows = [t for t in txns if start.isoformat() <= t["date"] <= end.isoformat() and counts_as_flow(t) and not t.get("pending")]
        inc.append(sum(t["amount_cents"] for t in rows if is_income(t)))
        spend = [t for t in rows if not is_income(t)]
        out.append(-sum(t["amount_cents"] for t in spend))
        ess.append(-sum(t["amount_cents"] for t in spend if is_essential(t)))
        tax.append(-sum(t["amount_cents"] for t in spend if t["category"] == "GOVERNMENT_AND_NON_PROFIT"))
    n = len(spans)
    income, spending, essentials = sum(inc) // n, sum(out) // n, sum(ess) // n
    cash = o["cash"]["available_cents"]
    debts = [{"name": a["name"], "balance_cents": abs(a["balance_cents"]), "apr": a.get("apr")} for a in o["accounts"]
             if a.get("group") == "credit" and a.get("apr") and a["apr"] >= HIGH_APR and a.get("balance_cents") is not None and abs(a["balance_cents"]) > 0 and a["currency"] == cur]
    unrated_debts = [{"name": a["name"], "balance_cents": abs(a["balance_cents"]), "group": a.get("group")} for a in o["accounts"]
                     if a.get("group") in ("credit", "loans") and not a.get("apr") and a.get("balance_cents") is not None and abs(a["balance_cents"]) > 0 and a["currency"] == cur]
    interest_ytd = (o.get("credit") or {}).get("interest_ytd_cents") or 0
    zero = sum(1 for v in inc if v == 0)
    return {
        "months": n, "income_cents": income, "spending_cents": spending, "essentials_cents": essentials,
        "tax_paid_cents": sum(tax) // n,
        "flexible_cents": max(0, spending - essentials),
        # Living costs without tax payments: the safety cushion is sized on these (tax is set aside on its own).
        "essentials_ex_tax_cents": max(0, essentials - sum(tax) // n), "surplus_cents": income - spending,
        "savings_rate": round((income - spending) / income * 100) if income > 0 else None,
        "cash_cents": cash, "cushion_months": round(cash / essentials, 1) if cash is not None and essentials > 0 else None,
        "high_apr_debt": debts, "carried_debt_no_apr": unrated_debts, "interest_ytd_cents": interest_ytd,
        "irregular": bool(o.get("income", {}).get("irregular")), "months_without_income": zero,
        "currency": cur,
    }


def health(o: dict, txns: list[dict]) -> dict:
    """A planner's one-screen read of someone's finances, as an Ask result."""
    p = profile(o, txns)
    cur = o["currency"]
    m = lambda c: fmt(c, cur)  # noqa: E731
    facts = [
        {"label": f"Average monthly income ({p['months']} mo)", "label_zh": f"月均收入（近{p['months']}个月）", "value": m(p["income_cents"])},
        {"label": "Average monthly spending", "label_zh": "月均支出", "value": m(p["spending_cents"])},
        {"label": "Of which essentials", "label_zh": "其中必需开支", "value": m(p["essentials_cents"])},
        {"label": "Left over per month", "label_zh": "每月结余", "value": m(p["surplus_cents"])},
    ]
    if p["savings_rate"] is not None:
        facts.append({"label": "Savings rate", "label_zh": "储蓄率", "value": f"{p['savings_rate']}%"})
    if p["cushion_months"] is not None:
        facts.append({"label": "Cash covers essentials for", "label_zh": "现金可覆盖必需开支",
                      "value": f"{p['cushion_months']} months", "value_zh": f"{p['cushion_months']} 个月"})
    for d in p["high_apr_debt"]:
        facts.append({"label": f"{d['name']} balance at {d['apr']}% APR", "label_zh": f"{d['name']}欠款（利率 {d['apr']}%）", "value": m(d["balance_cents"])})
    for d in p.get("carried_debt_no_apr") or []:
        facts.append({"label": f"{d['name']} balance (APR not reported)", "label_zh": f"{d['name']}欠款（银行未提供利率）", "value": m(d["balance_cents"])})
    if p.get("interest_ytd_cents"):
        facts.append({"label": "Card interest paid this year", "label_zh": "今年已付信用卡利息", "value": m(p["interest_ytd_cents"])})
    facts, facts_zh = _split(facts)
    notes = []
    if p["cushion_months"] is not None:
        notes.append(f"your cash covers {p['cushion_months']} months of essentials" + (" — a solid cushion" if p["cushion_months"] >= 6 else " — below the usual 3-to-6-month cushion" if p["cushion_months"] < 3 else ""))
    if p["savings_rate"] is not None:
        notes.append(f"you keep about {p['savings_rate']}% of what you earn" if p["savings_rate"] >= 0 else f"you spend about {-p['savings_rate']}% more than you earn")
    if p["high_apr_debt"]:
        d = p["high_apr_debt"][0]
        notes.append(f"{d['name']} carries {m(d['balance_cents'])} at {d['apr']}% APR, the most expensive money you have")
    elif p.get("carried_debt_no_apr"):
        d = p["carried_debt_no_apr"][0]
        extra = f" (you've already paid {m(p['interest_ytd_cents'])} in card interest this year)" if p.get("interest_ytd_cents") else ""
        notes.append(f"{d['name']} carries {m(d['balance_cents'])} — your bank didn't report the APR, so carrying a balance or paying only the minimum still accrues interest{extra}")
    if p["irregular"]:
        # "irregular" is month-to-month variability (overview.py); only cite months with no income when there were some,
        # or the sentence contradicts itself ("0 of the last 6 months had none").
        why = (f"{p['months_without_income']} of the last {p['months']} months had none" if p["months_without_income"]
               else "it swings a lot from month to month")
        notes.append(f"income is irregular ({why}), so the cushion matters more")
    answer = (notes[0][0].upper() + notes[0][1:] + ("; " + "; ".join(notes[1:]) if len(notes) > 1 else "") + ".") if notes else "There isn't enough history yet for a full picture."
    return {"intent": "health", "currency": cur, "as_of": o["as_of"], "headline": f"{p['savings_rate']}% saved" if p["savings_rate"] is not None else None,
            "answer": answer, "facts": facts, "facts_zh": facts_zh, "items": [], "transactions": [], "suggestions": [], "profile": p,
            "method": [f"Averaged the last {p['months']} full months of income and spending (transfers and card payoffs left out).",
                       "Essentials are housing, utilities, loans, insurance and services, medical, transport, taxes and groceries.",
                       "The cushion is spendable cash divided by a month of essentials."]}




def purchase(o: dict, txns: list[dict], amount: int, category: str | None = None, sub: str | None = None,
             what: str | None = None, *, safe: dict) -> dict:
    """Weigh one purchase against the one safe-to-spend number (safe.safe_to_spend), never against a figure of its
    own: more than the cash is "no"; more than cash after the bills and tax due before the next income is "tight";
    more than what's safe to spend (so it eats into the cushion) is "stretch"; within it, the planner's judgement
    (splurge, big, yes, comfortably) comes from habits. Returns verdict, headline, answer, facts and reasons."""
    cur = o["currency"]
    m = lambda c: fmt(c, cur)  # noqa: E731
    as_of = date.fromisoformat(o["as_of"])
    p = profile(o, txns)
    s = safe  # the caller passes safe.safe_for(...): this module sits below safe-to-spend
    cash = s["cash_cents"]
    bills, tax, cushion, safe_cents = s["bills_cents"], s["tax_cents"], s["cushion_cents"], s["cents"]
    room = cash - bills - tax  # after everything already spoken for before the next income
    until = day(s["until"])
    held = f"the {m(bills)} in bills due by {until}" + (f" and the {m(tax)} set aside for tax" if tax else "")
    one = what.lower() + " charge" if what else ONE.get(sub or category or "", "purchase")
    label = what or SUB_PHRASES.get(sub or "") or (CATEGORY_NAMES.get(category, "").lower() if category else None)

    # How this compares with what they usually spend on the same kind of thing.
    year_ago = (as_of - timedelta(days=365)).isoformat()
    same = [-t["amount_cents"] for t in txns if t["amount_cents"] < 0 and t["date"] >= year_ago and counts_as_flow(t)
            and (category or sub) and in_category(t, category, sub)]
    typical = int(statistics.median(same)) if len(same) >= 3 else None
    largest = max(same) if same else None
    m_start, _ = month_bounds(as_of, 0)
    this_month = -sum(t["amount_cents"] for t in txns if t["date"] >= m_start.isoformat() and t["amount_cents"] < 0 and counts_as_flow(t)
                      and (category or sub) and in_category(t, category, sub)) if (category or sub) else None
    usual_month = None
    if category or sub:
        spans = [month_bounds(as_of, k) for k in (1, 2, 3)]
        vals = [-sum(t["amount_cents"] for t in txns if s.isoformat() <= t["date"] <= e.isoformat() and t["amount_cents"] < 0
                     and counts_as_flow(t) and in_category(t, category, sub)) for s, e in spans]
        usual_month = sum(vals) // 3 if any(vals) else None

    # Each fact carries its Chinese label (and value, where the value has words), so no one translates English back.
    what_zh = what or SUB_NAMES_ZH.get(sub or "") or CATEGORY_NAMES_ZH.get(category or "", "这类东西")
    facts = [{"label": "You asked about", "label_zh": "你想花的钱", "value": m(amount)},
             {"label": f"Safe to spend until {until}", "label_zh": f"{day(s['until'], zh=True)}前能放心花", "value": m(safe_cents)},
             {"label": "Usually left over per month", "label_zh": "每月通常结余", "value": m(p["surplus_cents"])}]
    reasons: list[str] = []

    cushion_after = round((cash - amount) / p["essentials_cents"], 1) if p["essentials_cents"] > 0 else None
    if p["cushion_months"] is not None and cushion_after is not None and cushion_after != p["cushion_months"]:
        facts.append({"label": "Months of essentials covered", "label_zh": "现金可覆盖必需开支", "value": f"{p['cushion_months']} → {cushion_after}"})
    # Against a typical charge only while it is the same kind of purchase: a phone is not 20 coffees.
    comparable = typical is not None and amount <= typical * 8
    if comparable:
        facts.append({"label": f"Your typical {one}", "label_zh": "平时一次（同类）", "value": m(typical)})
    if this_month is not None and usual_month:
        facts.append({"label": f"{(label or 'This category').capitalize()} this month → with it", "label_zh": f"本月{what_zh} → 加上这笔",
                      "value": f"{m(this_month)} → {m(this_month + amount)} (usual {m(usual_month)})",
                      "value_zh": f"{m(this_month)} → {m(this_month + amount)} (通常 {m(usual_month)})"})
    share = None
    if p["surplus_cents"] > 0:
        share = round(amount / p["surplus_cents"] * 100)
        facts.append({"label": "Share of a month's leftover", "label_zh": "占每月结余", "value": f"{share}%"})

    dips = False
    months = s["cushion_months"]
    months_txt = f"{months:g}-month"
    if amount > cash:
        verdict, headline = "no", "Not right now"
        reasons.append(f"{m(amount)} is more than the {m(cash)} of cash in your linked accounts")
    elif amount > room:
        verdict, headline = "tight", "Tight"
        reasons.append(f"you have the cash, but {m(amount)} would leave {m(cash - amount)}, short of {held}")
    else:
        thin = cushion_after is not None and cushion_after < 6
        dips = amount > safe_cents  # eats into the safety cushion kept after bills and tax
        stretch = dips
        # Within what's safe the call is never "stretch": habits only decide how big a yes it is.
        big = (share is not None and share > 60) or (cushion_after is not None and cushion_after < 3) \
            or (p["surplus_cents"] <= 0 and amount > p["flexible_cents"] * 0.25) or (share is not None and share > 200 and thin)
        splurge = comparable and (amount >= typical * 3 or bool(usual_month and this_month is not None and this_month + amount > usual_month * 1.5))
        if stretch:
            verdict, headline = "stretch", "It's a stretch"
        elif splurge:
            verdict, headline = "splurge", "Yes — but it's a splurge"
        elif big:
            verdict, headline = "big", "Yes, but it's a big one"
        elif share is not None and share <= 10:
            verdict, headline = "comfortable", "Comfortably"
        else:
            verdict, headline = "yes", "Yes"
        # The reasons a planner would actually give, most telling first.
        if comparable and amount >= typical * 2:
            reasons.append(f"it's {_ratio(amount, typical)} your typical {one} of {m(typical)}" + (f" (your biggest in a year was {m(largest)})" if largest and largest > amount else ""))
        if this_month is not None and usual_month and this_month + amount > usual_month:
            reasons.append(f"it takes {label or 'this'} to {m(this_month + amount)} this month against your usual {m(usual_month)}")
        if share is not None and share > 100:
            months_of = round(amount / p["surplus_cents"], 1)
            facts.append({"label": "Months of leftover it equals", "label_zh": "相当于几个月结余", "value": f"{months_of}"})
            reasons.insert(0, f"it equals {months_of} months of what you usually have left over ({m(p['surplus_cents'])} a month)")
        elif share is not None:
            reasons.append(f"it uses {share}% of the {m(p['surplus_cents'])} you usually have left each month")
        elif p["surplus_cents"] <= 0:
            reasons.append(f"lately you've spent about {m(-p['surplus_cents'])} a month more than you earned, so it comes out of savings")
        if dips:
            reasons.insert(0, f"it's more than the {m(max(0, safe_cents))} that's safe to spend until {until}, so it would dip into your "
                              f"{months_txt} safety cushion ({m(cushion)}) kept after {held}")
        if cushion_after is not None and (cushion_after < 6 or verdict == "stretch"):
            reasons.append(f"your cash would cover {cushion_after} months of essentials afterwards")
        if p["irregular"] and amount > p["flexible_cents"] * 0.2:
            reasons.append("your income is irregular, so a big one-off is worth timing after the next payment lands")
        if p["high_apr_debt"] and amount > 10_000:
            d = p["high_apr_debt"][0]
            reasons.append(f"{d['name']} still carries {m(d['balance_cents'])} at {d['apr']}% APR; clearing that first is a guaranteed {d['apr']}% return")
        if not reasons:
            reasons.append(f"you'd still have {m(safe_cents - amount)} safe to spend until {until}")
    if verdict in ("no", "tight"):
        facts = facts[:3]
    facts, facts_zh = _split(facts)
    answer = reasons[0][0].upper() + reasons[0][1:] + ("; " + reasons[1] if len(reasons) > 1 else "") + "."
    if len(reasons) > 2:
        answer += " " + reasons[2][0].upper() + reasons[2][1:] + "."
    data = {"amount": amount, "safe": safe_cents, "cash": cash, "due": bills, "tax": tax, "room": room, "until": s["until"], "days": s["days"],
            "cushion_months": months, "typical": typical if comparable else None, "largest": largest if comparable else None,
            "one": one, "label": label, "this_month": this_month, "usual_month": usual_month, "cushion_before": p["cushion_months"], "cushion_after": cushion_after,
            "surplus": p["surplus_cents"], "cushion_floor": cushion, "dips": dips}
    return {"verdict": verdict, "headline": headline, "answer": answer, "facts": facts, "facts_zh": facts_zh, "reasons": reasons, "profile": p, "data": data,
            "method": [f"Compared {m(amount)} with what's safe to spend until {until}: {m(cash)} cash, minus {m(bills)} in bills"
                       + (f", {m(tax)} set aside for tax" if tax else "") + f" and a {months_txt} cushion of {m(cushion)}, which leaves {m(safe_cents)}.",
                       f"Your usual month is the average of the last {p['months']} full months: {m(p['income_cents'])} in, {m(p['spending_cents'])} out.",
                       "Typical purchase is the median of your charges in the same category over the past year.",
                       "Essentials are housing, utilities, loans, insurance, medical, transport, taxes and groceries."]}
