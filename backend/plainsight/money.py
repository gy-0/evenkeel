"""Deterministic all-in-one view over aggregated accounts: net worth, cash flow, spending, recurring bills.

Inputs are normalized accounts and transactions (amount_cents > 0 is money in). Everything is integer cents.
"""
from __future__ import annotations

import re
import statistics
from collections import defaultdict
from datetime import date, timedelta

from . import logos

CATEGORY_NAMES = {
    "INCOME": "Income",
    "TRANSFER_IN": "Transfers in",
    "TRANSFER_OUT": "Transfers out",
    "LOAN_PAYMENTS": "Loan payments",
    "BANK_FEES": "Bank fees",
    "ENTERTAINMENT": "Entertainment",
    "FOOD_AND_DRINK": "Food & drink",
    "GENERAL_MERCHANDISE": "Shopping",
    "HOME_IMPROVEMENT": "Home",
    "MEDICAL": "Health",
    "PERSONAL_CARE": "Personal care",
    "GENERAL_SERVICES": "Services & subscriptions",
    "GOVERNMENT_AND_NON_PROFIT": "Taxes & government",
    "TRANSPORTATION": "Transportation",
    "TRAVEL": "Travel",
    "RENT_AND_UTILITIES": "Rent & utilities",
    "OTHER": "Other",
}
# Movements between the user's own accounts: never income or spending.
NEUTRAL = {"TRANSFER_IN", "TRANSFER_OUT"}
NEUTRAL_DETAILED = {"LOAN_PAYMENTS_CREDIT_CARD_PAYMENT"}

RULES: tuple[tuple[str, str, str], ...] = (
    (r"\b(irs|usataxpymt|eftps|cra |receiver general)", "GOVERNMENT_AND_NON_PROFIT", "GOVERNMENT_AND_NON_PROFIT_TAX_PAYMENT"),
    (r"payment thank you|autopay payment|card payment", "LOAN_PAYMENTS", "LOAN_PAYMENTS_CREDIT_CARD_PAYMENT"),
    (r"transfer (from|to) (savings|checking|chequing|tfsa)|internal transfer|online transfer", "TRANSFER_IN", "TRANSFER_IN_ACCOUNT_TRANSFER"),
    (r"refund", "GENERAL_MERCHANDISE", "GENERAL_MERCHANDISE_OTHER_GENERAL_MERCHANDISE"),
    (r"venmo|cash app|zelle from|interac e-transfer from [a-z]+ [a-z]", "TRANSFER_IN", "TRANSFER_IN_OTHER_TRANSFER_IN"),
    (r"payroll|dir dep", "INCOME", "INCOME_WAGES"),
    (r"stripe|ach credit|payout|wise payment|paypal transfer|interac e-transfer from|mobile deposit", "INCOME", "INCOME_OTHER_INCOME"),
    (r"rent|residences|apartments|properties", "RENT_AND_UTILITIES", "RENT_AND_UTILITIES_RENT"),
    (r"electric|energy|hydro|utility|t-mobile|rogers|comcast|verizon", "RENT_AND_UTILITIES", "RENT_AND_UTILITIES_GAS_AND_ELECTRICITY"),
    (r"auto pmt|auto finance|student loan|navient|mortgage", "LOAN_PAYMENTS", "LOAN_PAYMENTS_CAR_PAYMENT"),
    (r"insurance|geico|progressive|intact", "GENERAL_SERVICES", "GENERAL_SERVICES_INSURANCE"),
    (r"health plan|pharmacy|cvs|shoppers drug|dental|clinic", "MEDICAL", "MEDICAL_OTHER_MEDICAL"),
    (r"daycare|tuition|college", "GENERAL_SERVICES", "GENERAL_SERVICES_EDUCATION"),
    (r"figma|adobe|notion|github|openai|chatgpt|dropbox|google \*|icloud|apple\.com", "GENERAL_SERVICES", "GENERAL_SERVICES_OTHER_GENERAL_SERVICES"),
    (r"netflix|spotify|disney|hbo|youtube|crave|steam", "ENTERTAINMENT", "ENTERTAINMENT_TV_AND_MOVIES"),
    (r"market|loblaws|no frills|farm boy|h-e-b|heb|costco|trader joe|safeway|whole foods|walmart", "FOOD_AND_DRINK", "FOOD_AND_DRINK_GROCERIES"),
    (r"coffee|cafe|starbucks|tim hortons|biscuits|taco|restaurant|doordash order|skipthedishes|uber eats order|bar ", "FOOD_AND_DRINK", "FOOD_AND_DRINK_RESTAURANT"),
    (r"chevron|shell|gas|autozone|trimet|presto|uber trip|lyft|parking", "TRANSPORTATION", "TRANSPORTATION_GAS"),
    (r"airbnb|airlines|air canada|delta|united|hotel|expedia", "TRAVEL", "TRAVEL_FLIGHTS"),
    (r"amazon|target|books|indigo|canadian tire|sport chek|best buy|ikea", "GENERAL_MERCHANDISE", "GENERAL_MERCHANDISE_ONLINE_MARKETPLACES"),
    (r"fee|overdraft", "BANK_FEES", "BANK_FEES_OTHER_BANK_FEES"),
)


def categorize(description: str, amount_cents: int) -> tuple[str, str]:
    d = description.lower()
    for pattern, primary, detailed in RULES:
        if re.search(pattern, d):
            if primary == "INCOME" and amount_cents < 0:
                continue
            if primary == "TRANSFER_IN" and amount_cents < 0:
                return "TRANSFER_OUT", detailed.replace("TRANSFER_IN", "TRANSFER_OUT")
            return primary, detailed
    if amount_cents > 0:
        return "INCOME", "INCOME_OTHER_INCOME"
    return "OTHER", "OTHER_OTHER"


def merchant_key(name: str) -> str:
    s = re.sub(r"[^a-z ]", " ", name.lower())
    s = re.sub(r"\b(inc|llc|ltd|pmt|payment|autopay|subscription|purchase|pos|debit|pre auth|online)\b", " ", s)
    return " ".join(s.split()[:3]) or name.lower()


def _months_between(a: date, b: date) -> list[str]:
    out, y, m = [], a.year, a.month
    while (y, m) <= (b.year, b.month):
        out.append(f"{y:04d}-{m:02d}")
        y, m = (y + 1, 1) if m == 12 else (y, m + 1)
    return out


def group_of(acct: dict) -> str:
    t = acct["type"]
    if t == "depository":
        return "cash"
    if t == "credit":
        return "credit"
    if t == "investment" or t == "brokerage":
        return "investments"
    if t == "loan":
        return "loans"
    return "other"


LIQUID_SUBTYPES = {"checking", "chequing", "savings", "money market", "cash management", "paypal", "prepaid", None}


def is_reserved(acct: dict) -> bool:
    """Cash you can't or shouldn't spend today: CDs, HSAs and the like, and savings earmarked for tax."""
    return acct.get("subtype") not in LIQUID_SUBTYPES or bool(re.search(r"\btax", acct.get("name") or "", re.I))


def is_liability(acct: dict) -> bool:
    return group_of(acct) in ("credit", "loans")


CARD_PAYMENT = re.compile(r"payment\W*-?\W*thank|credit card \d* ?payment|card payment", re.I)
NON_CARD_LOAN = re.compile(r"mortgage|student|auto (loan|pmt|finance)|car loan|heloc|home equity|personal loan", re.I)


def is_card_payment(t: dict) -> bool:
    """Paying off a card moves money between your own accounts; it is neither spending nor income."""
    if t.get("subcategory") in NEUTRAL_DETAILED:
        return True
    if t["category"] != "LOAN_PAYMENTS" or NON_CARD_LOAN.search(t["name"]):
        return False
    return bool(t.get("on_credit")) or bool(CARD_PAYMENT.search(t["name"]))


def counts_as_flow(t: dict) -> bool:
    return t["category"] not in NEUTRAL and not is_card_payment(t) and not t.get("pending")


def recurring(txns: list[dict], as_of: date) -> list[dict]:
    by: dict[str, list[dict]] = defaultdict(list)
    for t in txns:
        if t["amount_cents"] < 0 and counts_as_flow(t) and t["category"] not in ("GOVERNMENT_AND_NON_PROFIT",):
            by[t["account_id"] + "|" + merchant_key(t.get("merchant") or t["name"])].append(t)
    out = []
    for key, rows in by.items():
        rows.sort(key=lambda t: t["date"])
        if len(rows) < 3:
            continue
        dates = [date.fromisoformat(t["date"]) for t in rows]
        gaps = [(b - a).days for a, b in zip(dates, dates[1:])]
        med = statistics.median(gaps)
        if 26 <= med <= 35:
            cadence, per_month = "monthly", 1.0
        elif 12 <= med <= 16:
            cadence, per_month = "every 2 weeks", 26 / 12
        elif 6 <= med <= 8:
            cadence, per_month = "weekly", 52 / 12
        else:
            continue
        if sum(1 for g in gaps if abs(g - med) <= 4) < 0.7 * len(gaps):
            continue
        amounts = [-t["amount_cents"] for t in rows]
        recent = amounts[-3:]
        if statistics.pstdev(recent) > 0.25 * statistics.mean(recent):
            continue
        last = dates[-1]
        if (as_of - last).days > med * 1.8:
            continue
        nxt = last + timedelta(days=round(med))
        while nxt < as_of:
            nxt += timedelta(days=round(med))
        change = None
        for k in range(len(amounts) - 1, max(len(amounts) - 4, 0), -1):
            before, after = amounts[max(0, k - 2):k], amounts[k:]
            if before and len(after) >= 2 and len(set(before)) == 1 and len(set(after)) == 1 and after[0] > before[-1] * 1.03 and after[0] - before[-1] >= 100:
                change = {"from_cents": before[-1], "to_cents": after[0], "date": rows[k]["date"]}
                break
        variable = change is None and statistics.pstdev(recent) > 0.03 * statistics.mean(recent)
        if variable and rows[-1]["category"] in ("FOOD_AND_DRINK", "GENERAL_MERCHANDISE", "TRANSPORTATION", "TRAVEL"):
            continue
        # A fixed bill whose latest charge moved: budget the new charge now; the price alert still waits for a second one.
        # Fixed means every one of the (up to three) charges before the latest was the same, not just the last two.
        if variable and len(amounts) >= 3 and len(set(amounts[-4:-1])) == 1:
            variable = False
        out.append({
            "merchant": rows[-1].get("merchant") or rows[-1]["name"],
            "category": rows[-1]["category"],
            "category_name": CATEGORY_NAMES.get(rows[-1]["category"], "Other"),
            "cadence": cadence,
            "amount_cents": amounts[-1],
            "monthly_cents": int(round((statistics.mean(recent) if variable else amounts[-1]) * per_month)),
            "variable": variable,
            "last_date": last.isoformat(),
            "next_date": nxt.isoformat(),
            "interval_days": round(med),
            "count": len(rows),
            "account_id": rows[-1]["account_id"],
            "logo": rows[-1].get("logo"),
            "price_change": change,
            "kind": "subscription" if rows[-1]["category"] in ("ENTERTAINMENT", "GENERAL_SERVICES") and amounts[-1] < 10000 else "bill",
        })
    out.sort(key=lambda r: -r["monthly_cents"])
    return out


def primary_currency(accounts: list[dict]) -> str:
    counts: dict[str, int] = defaultdict(int)
    for a in accounts:
        counts[a.get("currency") or "USD"] += 1
    return max(sorted(counts), key=lambda c: (counts[c], c == "USD")) if counts else "USD"


PAYCHECK_MIN_DAYS = 84


def paycheck_currency_for(checking: list[dict], txns: list[dict]) -> str:
    """The checking currency Paycheck can run on: enough posted history first, then the most accounts."""
    ids = {a["id"]: a["currency"] for a in checking}
    span: dict[str, list[date]] = defaultdict(list)
    for t in txns:
        if t["account_id"] in ids and not t.get("pending"):
            span[ids[t["account_id"]]].append(date.fromisoformat(t["date"]))
    covered = {c for c, ds in span.items() if (max(ds) - min(ds)).days >= PAYCHECK_MIN_DAYS}
    pool = [a for a in checking if a["currency"] in covered] or checking
    return primary_currency(pool)


def pair_card_payments(txns: list[dict]) -> None:
    """A generic loan-payment debit from checking that matches a payment credit on a card is the same card payoff.

    Debits already recognised as card payments claim their card credit first, so a credit explained by one of them
    cannot also turn an unrelated same-amount loan debit into a transfer. Each credit pairs with at most one debit,
    always the closest in date; a generic debit with no free credit left stays in spending.
    """
    credits = [t for t in txns if t.get("on_credit") and t["category"] == "LOAN_PAYMENTS" and t["amount_cents"] > 0 and not NON_CARD_LOAN.search(t["name"])]
    if not credits:
        return
    used: set[str] = set()

    def closest(t: dict) -> dict | None:
        d = date.fromisoformat(t["date"])
        fits = [(abs((date.fromisoformat(c["date"]) - d).days), c["id"], c) for c in credits
                if c["id"] not in used and c["amount_cents"] == -t["amount_cents"] and c.get("currency") == t.get("currency")
                and abs((date.fromisoformat(c["date"]) - d).days) <= 5]
        return min(fits, key=lambda f: f[:2])[2] if fits else None

    debits = [t for t in txns if not t.get("on_credit") and t["amount_cents"] < 0]
    for t in sorted((t for t in debits if is_card_payment(t)), key=lambda t: (t["date"], t["id"])):
        c = closest(t)
        if c:
            used.add(c["id"])
    generic = [t for t in debits if t["category"] == "LOAN_PAYMENTS" and not NON_CARD_LOAN.search(t["name"]) and not is_card_payment(t)]
    for t in sorted(generic, key=lambda t: (t["date"], t["id"])):
        c = closest(t)
        if c:
            used.add(c["id"])
            t["subcategory"] = c["subcategory"] = "LOAN_PAYMENTS_CREDIT_CARD_PAYMENT"


def overview(accounts: list[dict], txns: list[dict], institutions: list[dict], currency: str, as_of: date | None = None) -> dict:
    """Totals cover only accounts in `currency`; accounts in another currency are listed but never summed or converted."""
    as_of = as_of or max((date.fromisoformat(t["date"]) for t in txns), default=date.today())
    all_accts = {a["id"]: {**a, "group": group_of(a), "currency": a.get("currency") or currency} for a in accounts}
    for t in txns:
        t["category_name"] = CATEGORY_NAMES.get(t["category"], "Other")
        a = all_accts.get(t["account_id"])
        t["account_name"] = f'{a["name"]} ··{a["mask"]}' if a and a.get("mask") else (a["name"] if a else "")
        t["currency"] = a["currency"] if a else currency
        t["on_credit"] = bool(a and a["group"] == "credit")
        t["logo"] = t.get("logo") or logos.url(logos.merchant_domain(t.get("merchant") or t["name"]))
    txns.sort(key=lambda t: (t["date"], t["id"]), reverse=True)
    pair_card_payments(txns)
    # Transfers and card payoffs have no merchant: show the bank the money moves through.
    inst_logo = {i["id"]: i.get("logo") or logos.url(logos.domain_from_url(i.get("website")) or logos.bank_domain(i.get("name") or "")) for i in institutions}
    for t in txns:
        if not t.get("logo") and (t["category"] in NEUTRAL or is_card_payment(t)):
            a = all_accts.get(t["account_id"])
            t["logo"] = inst_logo.get((a or {}).get("institution_id") or (institutions[0]["id"] if len(institutions) == 1 else ""))
    all_txns = txns
    accts = {k: a for k, a in all_accts.items() if a["currency"] == currency}
    txns = [t for t in all_txns if t["account_id"] in accts]
    foreign = sorted({a["currency"] for a in all_accts.values() if a["currency"] != currency})
    # Paycheck runs on checking accounts in one currency, chosen by where the checking accounts are, not by the overview total.
    checking = [a for a in all_accts.values() if a["type"] == "depository" and a.get("subtype") in ("checking", "chequing", None)]
    paycheck_currency = paycheck_currency_for(checking, all_txns) if checking else currency
    paycheck_accts = [a for a in all_accts.values() if a["currency"] == paycheck_currency]

    assets = sum(a["balance_cents"] for a in accts.values() if not is_liability(a) and a["group"] != "other")
    liabilities = sum(a["balance_cents"] for a in accts.values() if is_liability(a))
    for a in all_accts.values():
        a["reserved"] = a["group"] == "cash" and is_reserved(a)
    cash = sum(a["balance_cents"] for a in accts.values() if a["group"] == "cash")
    available = sum((a["available_cents"] if a.get("available_cents") is not None else a["balance_cents"]) for a in accts.values() if a["group"] == "cash" and not a["reserved"])
    reserved = sum(a["balance_cents"] for a in accts.values() if a["reserved"])

    # Daily balances for every account, replayed back from today's balances; net worth is their daily sum.
    first = min((date.fromisoformat(t["date"]) for t in txns), default=as_of)
    months = _months_between(max(first, date(as_of.year - 1, as_of.month, 1)), as_of)
    days, series = daily_balances(accts, txns, as_of)
    nw_now = assets - liabilities
    counted = [a for a in accts.values() if a["group"] != "other"]
    daily = []
    for i, d in enumerate(days):
        v = sum((-series[a["id"]][i] if is_liability(a) else series[a["id"]][i]) for a in counted)
        daily.append({"date": d, "net_cents": v})
    if daily:
        daily[-1]["net_cents"] = nw_now
    month_end: dict[str, int] = {}
    for row in daily:
        month_end[row["date"][:7]] = row["net_cents"]
    history = [{"month": m, "net_cents": v} for m, v in month_end.items()]

    flows: dict[str, dict[str, int]] = {m: {"income": 0, "spending": 0} for m in months}
    cats: dict[str, dict[str, int]] = defaultdict(lambda: defaultdict(int))
    mtd: dict[str, dict[str, int]] = defaultdict(lambda: defaultdict(int))
    for t in txns:
        m = t["date"][:7]
        if m not in flows or not counts_as_flow(t):
            continue
        if t["category"] == "INCOME" and t["amount_cents"] > 0:
            flows[m]["income"] += t["amount_cents"]
        else:
            flows[m]["spending"] -= t["amount_cents"]
            cats[t["category"]][m] -= t["amount_cents"]
            if int(t["date"][8:10]) <= as_of.day:
                mtd[t["category"]][m] -= t["amount_cents"]
    partial = {months[0], months[-1]} if len(months) > 1 and first.day > 1 else {months[-1]}
    cash_flow = [{"month": m, "income_cents": f["income"], "spending_cents": f["spending"], "net_cents": f["income"] - f["spending"], "partial": m in partial} for m, f in flows.items()]

    cur_m = months[-1]
    covered = f"{first.year:04d}-{first.month:02d}" if first.day == 1 else _months_between(first, first + timedelta(days=31))[1]
    prior = [m for m in months[-4:-1] if m >= covered][-3:]
    categories = []
    for c, by_m in cats.items():
        now = by_m.get(cur_m, 0)
        avg = int(sum(by_m.get(m, 0) for m in prior) / len(prior)) if prior else 0
        if now == 0 and avg <= 0:
            continue
        categories.append({"id": c, "name": CATEGORY_NAMES.get(c, "Other"), "cents": now, "prior_avg_cents": avg})
    categories.sort(key=lambda r: -r["cents"])

    rec = recurring(txns, as_of)
    horizon = as_of + timedelta(days=30)
    upcoming = []
    for r in rec:
        d = date.fromisoformat(r["next_date"])
        while d <= horizon:
            upcoming.append({**r, "next_date": d.isoformat()})
            d += timedelta(days=r["interval_days"])
    upcoming.sort(key=lambda r: r["next_date"])
    due_30 = sum(r["amount_cents"] for r in upcoming)

    full = [f for f in cash_flow if not f["partial"]]
    incomes = [f["income_cents"] for f in full]
    mean_inc = statistics.mean(incomes) if incomes else 0
    cv = (statistics.pstdev(incomes) / mean_inc) if mean_inc > 0 and len(incomes) >= 3 else 0.0

    insights = []
    if due_30 > available:
        insights.append({"tone": "bad", "title": "Bills due soon exceed your cash", "body": f"{len(upcoming)} recurring payments due in the next 30 days add up to more than the cash available in your linked accounts."})
    for r in rec:
        if r["price_change"]:
            insights.append({"tone": "warn", "title": f'{r["merchant"]} went up', "body": f'Charged {_m(r["price_change"]["to_cents"], currency)} on {_d(r["price_change"]["date"])}, up from {_m(r["price_change"]["from_cents"], currency)}.'})
    high = []
    for c in categories[:8]:
        same_point = int(sum(mtd[c["id"]].get(m, 0) for m in prior) / len(prior)) if prior else 0
        if same_point >= 5000 and c["cents"] > 1.3 * same_point and c["cents"] - same_point >= 10000:
            high.append((c["cents"] - same_point, {"tone": "warn", "title": f'{c["name"]} is running high', "body": f'{_m(c["cents"], currency)} so far this month. By this day of the month you usually spend {_m(same_point, currency)}.'}))
    insights += [i for _, i in sorted(high, key=lambda x: -x[0])[:2]]
    for a in accts.values():
        if a["group"] == "credit" and a.get("limit_cents"):
            u = a["balance_cents"] / a["limit_cents"]
            if u >= 0.3:
                insights.append({"tone": "warn", "title": f'{a["name"]} is {round(u * 100)}% used', "body": "Keeping card balances under 30% of the limit helps your credit score."})
    if cv >= 0.25:
        insights.append({"tone": "info", "title": "Your income swings month to month", "body": f"Monthly income varied by about {round(cv * 100)}% over the last year. Income smoothing can turn it into a fixed paycheck.", "action": "smoothing"})
    subs = [r for r in rec if r["kind"] == "subscription"]
    if subs:
        insights.append({"tone": "info", "title": f"{len(subs)} subscription{'s' if len(subs) != 1 else ''}, {_m(sum(r['monthly_cents'] for r in subs), currency)} a month", "body": "Listed under Bills, with the next charge date for each."})

    return {
        "as_of": as_of.isoformat(),
        "currency": currency,
        "institutions": [{**i, "logo": i.get("logo") or logos.url(logos.domain_from_url(i.get("website")) or logos.bank_domain(i.get("name") or ""))} for i in institutions],
        "accounts": sorted(({k: v for k, v in a.items() if k != "history"} for a in all_accts.values()), key=lambda a: (["cash", "credit", "investments", "loans", "other"].index(a["group"]), -a["balance_cents"])),
        "balances": {"days": days, "series": {k: v for k, v in series.items()}},
        "net_worth": {"assets_cents": assets, "liabilities_cents": liabilities, "net_cents": nw_now, "history": history, "daily": daily,
                      "change_cents": nw_now - history[-2]["net_cents"] if len(history) > 1 else 0},
        "cash": {"balance_cents": cash, "available_cents": available, "reserved_cents": reserved, "due_30_cents": due_30},
        "cash_flow": cash_flow,
        "spending": {"month": cur_m, "total_cents": flows[cur_m]["spending"], "prior_months": prior, "categories": categories},
        "recurring": rec,
        "upcoming": upcoming,
        "income": {"monthly_avg_cents": int(mean_inc), "variability": round(cv, 2), "irregular": cv >= 0.25},
        "insights": insights,
        "transactions": all_txns[:1500],
        "smoothing_rows": smoothing_rows(paycheck_accts, [t for t in all_txns if t["account_id"] in {a["id"] for a in paycheck_accts}]),
        "smoothing_currency": paycheck_currency,
        "other_currencies": foreign,
        "counts": {"transactions": len(txns), "accounts": len(accts)},
    }


def daily_balances(accts: dict[str, dict], txns: list[dict], as_of: date, max_days: int = 366) -> tuple[list[str], dict[str, list[int]]]:
    """End-of-day balance of each account from the earliest day there is data for (at most a year back) to today.

    Accounts with a value history (investments) use it; the rest undo their posted transactions backwards from
    today's balance. A purchase raises what is owed on a card or loan, so liabilities undo in the other direction.
    """
    earliest = [date.fromisoformat(t["date"]) for t in txns if not t.get("pending")]
    earliest += [date.fromisoformat(a["history"][0]["date"]) for a in accts.values() if a.get("history")]
    start = max(min(earliest, default=as_of), as_of - timedelta(days=max_days - 1))
    days = [(start + timedelta(days=i)).isoformat() for i in range((as_of - start).days + 1)]
    deltas: dict[str, dict[str, int]] = defaultdict(lambda: defaultdict(int))
    for t in txns:
        if not t.get("pending"):
            deltas[t["account_id"]][t["date"]] += t["amount_cents"]
    out: dict[str, list[int]] = {}
    for aid, a in accts.items():
        if a.get("history"):
            hist = {h["date"]: h["balance_cents"] for h in a["history"]}
            last = next((hist[d] for d in sorted(hist) if d >= days[0]), a["balance_cents"])
            vals = []
            for d in days:
                last = hist.get(d, last)
                vals.append(last)
            vals[-1] = a["balance_cents"]
        else:
            liab = is_liability(a)
            bal, vals = a["balance_cents"], [0] * len(days)
            for i in range(len(days) - 1, -1, -1):
                vals[i] = bal
                delta = deltas[aid].get(days[i], 0)
                bal = bal + delta if liab else bal - delta
        out[aid] = vals
    return days, out


def smoothing_rows(accounts: list[dict], txns: list[dict]) -> list[dict]:
    """Transactions of the checking accounts, oldest first, with a running balance ending at today's balance."""
    checking = [a for a in accounts if a["type"] == "depository" and a.get("subtype") in ("checking", "chequing", None)] or [a for a in accounts if a["type"] == "depository"]
    ids = {a["id"] for a in checking}
    rows = sorted((t for t in txns if t["account_id"] in ids and not t.get("pending")), key=lambda t: (t["date"], t["id"]))
    bal = sum(a["balance_cents"] for a in checking) - sum(t["amount_cents"] for t in rows)
    out = []
    for t in rows:
        bal += t["amount_cents"]
        out.append({"id": t["id"], "date": t["date"], "description": t.get("merchant") or t["name"], "amount_cents": t["amount_cents"], "balance_cents": bal, "category": t.get("subcategory") or t["category"]})
    return out


def _d(iso: str) -> str:
    d = date.fromisoformat(iso)
    return f"{d.strftime('%b')} {d.day}"


def _m(cents: int, currency: str) -> str:
    return ("C$" if currency == "CAD" else "$") + f"{abs(cents) / 100:,.0f}"


def from_plaid(acct_resp: dict, txns: list[dict]) -> tuple[list[dict], list[dict]]:
    accounts = []
    for a in acct_resp.get("accounts", []):
        b = a.get("balances", {})
        cents = lambda v: None if v is None else int(round(v * 100))  # noqa: E731
        accounts.append({
            "id": a["account_id"], "name": a.get("name") or a.get("official_name") or "Account", "mask": a.get("mask"),
            "type": a.get("type"), "subtype": a.get("subtype"), "balance_cents": cents(b.get("current")) or 0,
            "available_cents": cents(b.get("available")), "limit_cents": cents(b.get("limit")),
            "currency": b.get("iso_currency_code") or "USD",
        })
    rows = []
    for t in txns:
        pfc = t.get("personal_finance_category") or {}
        amt = -int(round(t["amount"] * 100))  # Plaid: positive = money out
        primary = pfc.get("primary") or categorize(t.get("name", ""), amt)[0]
        rows.append({
            "id": t["transaction_id"], "account_id": t["account_id"], "date": t.get("date"), "name": t.get("name") or "",
            "merchant": t.get("merchant_name"), "amount_cents": amt, "category": primary,
            "subcategory": pfc.get("detailed"), "pending": bool(t.get("pending")),
            "logo": t.get("logo_url") or logos.url(logos.domain_from_url(t.get("website") or next((c.get("website") for c in t.get("counterparties") or [] if c.get("website")), None))),
        })
    return accounts, rows
