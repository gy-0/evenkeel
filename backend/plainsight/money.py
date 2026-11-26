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


def pretty_merchant(s: str) -> str:
    """A bank memo a person can read: strip payment noise and title-case shouty uppercase."""
    t = re.sub(r"^(PRE-AUTH DEBIT|POS DEBIT|POS|ACH|ZELLE PAYMENT TO)\s+", "", s, flags=re.I)
    t = re.sub(r"\s+(PAYROLL.*|DIR\s+DEP.*|DIRECT\s+DEP.*|PAYOUT|AUTOPAY|PMT|PREMIUM|SUBSCRIPTION|INC)\b.*$", "", t, flags=re.I).strip()
    t = re.sub(r"\s+#\S+$", "", t).strip()
    if not t:
        t = s.strip()
    if t == t.upper():
        t = t.lower()
        t = re.sub(r"\b[a-z]", lambda m: m.group(0).upper(), t)
        t = re.sub(r"'S\b", "'s", t)
    for wrong, right in (("Doordash", "DoorDash"), ("T-mobile", "T-Mobile"), ("Mktplace", "Marketplace"), ("Fastpass", "FastPass"), ("Geico", "GEICO")):
        t = re.sub(rf"\b{wrong}\b", right, t, flags=re.I)
    return t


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


# (name, median-gap range in days, months per step or None for day steps, charges per month, fewest charges)
CADENCES = [
    ("weekly", (6, 8), None, 52 / 12, 3),
    ("every 2 weeks", (12, 16), None, 26 / 12, 3),
    ("monthly", (26, 35), 1, 1.0, 3),
    ("quarterly", (84, 98), 3, 1 / 3, 3),
    ("yearly", (350, 380), 12, 1 / 12, 2),
]
VARIABLE_CATEGORIES = ("FOOD_AND_DRINK", "GENERAL_MERCHANDISE", "TRANSPORTATION", "TRAVEL")
MEMBERSHIP = re.compile(r"netflix|spotify|hulu|disney|max\b|hbo|paramount|peacock|crave|youtube|apple\.com|icloud|google one|adobe|figma|notion|dropbox|microsoft 365|chatgpt|openai|claude|github|audible|kindle|nytimes|new york times|wsj|economist|xbox|playstation|nintendo|fitness|\bgym\b|yoga|pilates|peloton|classpass|crossfit|orangetheory|equinox|ymca|membership|\bprime\b|costco|patreon|substack|onlyfans|duolingo|headspace|calm\b", re.I)
# Estimated-tax payments follow the tax authority's calendar, not an even gap: (pattern, currency, (month, day) due dates).
TAX_SCHEDULES = [
    (re.compile(r"\birs\b|usataxpymt|eftps", re.I), "USD", [(1, 15), (4, 15), (6, 15), (9, 15)]),
    (re.compile(r"\bcra\b|receiver general", re.I), "CAD", [(3, 15), (6, 15), (9, 15), (12, 15)]),
]


def add_months(d: date, months: int, day: int) -> date:
    """The given day of the month `months` after d's month, clamped to that month's last day (Jan 31 + 1 → Feb 28)."""
    y, m = divmod(d.month - 1 + months, 12)
    y, m = d.year + y, m + 1
    last = (date(y + m // 12, m % 12 + 1, 1) - timedelta(days=1)).day
    return date(y, m, min(day, last))


def next_charge(r: dict, after: date) -> date:
    """The first charge of recurring item r strictly after `after`."""
    if r.get("due_dates"):
        for y in (after.year, after.year + 1):
            for mo, dd in r["due_dates"]:
                if date(y, mo, dd) > after:
                    return date(y, mo, dd)
    if r.get("interval_months"):
        d = add_months(after, 0, r["day_of_month"])
        while d <= after:
            d = add_months(d, r["interval_months"], r["day_of_month"])
        return d
    return after + timedelta(days=r["interval_days"])


def _tax_payments(txns: list[dict], as_of: date) -> list[dict]:
    """Estimated-tax payments made on (or near) the authority's due dates become one recurring 'tax' item."""
    out = []
    for pattern, _currency, due in TAX_SCHEDULES:
        rows = sorted((t for t in txns if t["amount_cents"] < 0 and t["category"] == "GOVERNMENT_AND_NON_PROFIT"
                       and pattern.search(t["name"]) and (as_of - date.fromisoformat(t["date"])).days <= 400), key=lambda t: t["date"])
        def on_schedule(t: dict) -> bool:
            d = date.fromisoformat(t["date"])
            return any(abs((d - date(y, mo, dd)).days) <= 12 for y in (d.year - 1, d.year, d.year + 1) for mo, dd in due)
        rows = [t for t in rows if on_schedule(t)]
        if len(rows) < 2 or (as_of - date.fromisoformat(rows[-1]["date"])).days > 200:
            continue
        year = rows[-4:]
        amounts = [-t["amount_cents"] for t in year]
        r = {"due_dates": due}
        nxt = next_charge(r, as_of - timedelta(days=1))
        out.append({
            "merchant": rows[-1].get("merchant") or rows[-1]["name"],
            "category": "GOVERNMENT_AND_NON_PROFIT",
            "category_name": CATEGORY_NAMES["GOVERNMENT_AND_NON_PROFIT"],
            "cadence": "estimated tax",
            "amount_cents": amounts[-1],
            "monthly_cents": int(round(sum(amounts) * (4 / len(amounts)) / 12)),
            "variable": len(set(amounts)) > 1,
            "last_date": rows[-1]["date"],
            "next_date": nxt.isoformat(),
            "interval_days": 91,
            "interval_months": None,
            "day_of_month": None,
            "due_dates": due,
            "count": len(rows),
            "account_id": rows[-1]["account_id"],
            "logo": rows[-1].get("logo"),
            "price_change": None,
            "kind": "tax",
        })
    return out


def recurring(txns: list[dict], as_of: date) -> list[dict]:
    by: dict[str, list[dict]] = defaultdict(list)
    for t in txns:
        if t["amount_cents"] < 0 and counts_as_flow(t) and t["category"] != "GOVERNMENT_AND_NON_PROFIT":
            by[t["account_id"] + "|" + merchant_key(t.get("merchant") or t["name"])].append(t)
    out = []
    for key, rows in by.items():
        rows.sort(key=lambda t: t["date"])
        if len(rows) < 2:
            continue
        dates = [date.fromisoformat(t["date"]) for t in rows]
        gaps = [(b - a).days for a, b in zip(dates, dates[1:])]
        med = statistics.median(gaps)
        found = next((c for c in CADENCES if c[1][0] <= med <= c[1][1]), None)
        if not found:
            continue
        cadence, _, months, per_month, fewest = found
        if len(rows) < fewest:
            continue
        # Most gaps sit near the median; longer cadences drift more in days (a 31-day month, a weekend shift).
        tol = 4 if months in (None, 1) else 10
        if sum(1 for g in gaps if abs(g - med) <= tol) < 0.7 * len(gaps):
            continue
        amounts = [-t["amount_cents"] for t in rows]
        recent = amounts[-3:]
        if statistics.pstdev(recent) > (0.25 if len(recent) >= 3 else 0.05) * statistics.mean(recent):
            continue
        last = dates[-1]
        grace = med * 0.8 if months is None or months == 1 else 31
        if (as_of - last).days > med + grace:
            continue
        # A monthly-style charge keeps its usual day of the month (rent on the 1st stays on the 1st, not "every 30 days").
        dom = statistics.mode(d.day for d in dates[-6:]) if months else None
        # Billing on the 29th-31st means "end of month" in short months; keep the highest recent day.
        if dom and dom >= 28:
            dom = max(d.day for d in dates[-6:])
        r = {"interval_days": round(med), "interval_months": months, "day_of_month": dom}
        nxt = next_charge(r, last)
        while nxt < as_of:
            nxt = next_charge(r, nxt)
        change = None
        for k in range(len(amounts) - 1, max(len(amounts) - 4, 0), -1):
            before, after = amounts[max(0, k - 2):k], amounts[k:]
            if before and len(after) >= 2 and len(set(before)) == 1 and len(set(after)) == 1 and after[0] > before[-1] * 1.03 and after[0] - before[-1] >= 100:
                change = {"from_cents": before[-1], "to_cents": after[0], "date": rows[k]["date"]}
                break
        variable = change is None and statistics.pstdev(recent) > 0.03 * statistics.mean(recent)
        if variable and rows[-1]["category"] in VARIABLE_CATEGORIES:
            continue
        # Shops you visit every week on a fixed amount (a coffee, a transit pass) are habits, not bills: only the
        # monthly-or-longer ones count from those categories, and only a membership-like name below a month.
        name = rows[-1].get("merchant") or rows[-1]["name"]
        if rows[-1]["category"] in VARIABLE_CATEGORIES and months is None and not MEMBERSHIP.search(name):
            continue
        # A fixed bill whose latest charge moved: budget the new charge now; the price alert still waits for a second one.
        # Fixed means every one of the (up to three) charges before the latest was the same, not just the last two.
        if variable and len(amounts) >= 3 and len(set(amounts[-4:-1])) == 1:
            variable = False
        monthly = int(round((statistics.mean(recent) if variable else amounts[-1]) * per_month))
        category = rows[-1]["category"]
        subscription = monthly < 10000 and not variable and (
            category in ("ENTERTAINMENT", "GENERAL_SERVICES") or MEMBERSHIP.search(name) is not None)
        out.append({
            "merchant": name,
            "category": category,
            "category_name": CATEGORY_NAMES.get(category, "Other"),
            "cadence": cadence,
            "amount_cents": amounts[-1],
            "monthly_cents": monthly,
            "variable": variable,
            "last_date": last.isoformat(),
            "next_date": nxt.isoformat(),
            **r,
            "count": len(rows),
            "account_id": rows[-1]["account_id"],
            "logo": rows[-1].get("logo"),
            "price_change": change,
            "kind": "subscription" if subscription else "bill",
        })
    out += _tax_payments(txns, as_of)
    out.sort(key=lambda r: -r["monthly_cents"])
    return out


PLAID_FREQ = {  # Plaid frequency -> (our cadence, months per step or None, days per step, charges per month)
    "WEEKLY": ("weekly", None, 7, 52 / 12), "BIWEEKLY": ("every 2 weeks", None, 14, 26 / 12),
    "SEMI_MONTHLY": ("twice a month", None, 15, 2.0), "MONTHLY": ("monthly", 1, 30, 1.0), "ANNUALLY": ("yearly", 12, 365, 1 / 12),
}


def from_plaid_streams(streams: list[dict], txns: list[dict], as_of: date) -> list[dict]:
    """Plaid's recurring outflow streams in Plainsight's recurring shape. Transfers and card payoffs are left out."""
    by_id = {t["id"]: t for t in txns}
    out = []
    for st in streams:
        f = PLAID_FREQ.get(st.get("frequency") or "")
        pfc = st.get("personal_finance_category") or {}
        primary, detailed = pfc.get("primary") or "", pfc.get("detailed") or ""
        if not f or not st.get("is_active", True) or st.get("status") == "TOMBSTONED" or primary in ("TRANSFER_IN", "TRANSFER_OUT", "INCOME") \
                or detailed == "LOAN_PAYMENTS_CREDIT_CARD_PAYMENT" or not st.get("last_date"):
            continue
        cadence, months, days, per_month = f
        last_amt = int(round(abs((st.get("last_amount") or {}).get("amount") or 0) * 100))
        avg_amt = int(round(abs((st.get("average_amount") or {}).get("amount") or 0) * 100)) or last_amt
        if last_amt <= 0:
            continue
        last = date.fromisoformat(st["last_date"])
        if (as_of - last).days > days * 1.8 + (31 if months == 12 else 0):
            continue
        name = st.get("merchant_name") or st.get("description") or "Recurring charge"
        variable = avg_amt > 0 and abs(avg_amt - last_amt) / avg_amt > 0.03
        r = {"interval_days": days, "interval_months": months, "day_of_month": last.day if months else None}
        pred = st.get("predicted_next_date")
        nxt = date.fromisoformat(pred) if pred else next_charge(r, last)
        while nxt < as_of:
            nxt = next_charge(r, nxt)
        monthly = int(round((avg_amt if variable else last_amt) * per_month))
        category = primary or "GENERAL_SERVICES"
        sample = next((by_id[i] for i in reversed(st.get("transaction_ids") or []) if i in by_id), None)
        kind = "tax" if category == "GOVERNMENT_AND_NON_PROFIT" else "subscription" if monthly < 10000 and (
            MEMBERSHIP.search(name) or (not variable and category in ("ENTERTAINMENT", "GENERAL_SERVICES"))) else "bill"
        out.append({
            "merchant": name, "category": category, "category_name": CATEGORY_NAMES.get(category, "Other"), "cadence": cadence,
            "amount_cents": last_amt, "monthly_cents": monthly, "variable": variable, "last_date": last.isoformat(), "next_date": nxt.isoformat(),
            **r, "count": len(st.get("transaction_ids") or []), "account_id": st.get("account_id"),
            "logo": sample.get("logo") if sample else None, "price_change": None, "kind": kind, "source": "plaid",
        })
    return out


def merge_recurring(found: list[dict], streams: list[dict]) -> list[dict]:
    """Our own detection first; Plaid's streams add what we could not see (too little history, yearly charges)."""
    # Matched on the merchant alone: Plaid often files the same charge under another account (the card that pays it).
    generic = {"zelle", "payment", "ach", "pos", "debit", "pre", "auth", "online", "transfer", "the", "autopay", "bill", "to", "from", "for"}
    def key(name: str) -> str:
        words = [w for w in merchant_key(name).split() if w not in generic]
        return words[0] if words else merchant_key(name)
    have = {key(r["merchant"]) for r in found}
    extra = [s for s in streams if key(s["merchant"]) not in have]
    return sorted(found + extra, key=lambda r: -r["monthly_cents"])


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


def overview(accounts: list[dict], txns: list[dict], institutions: list[dict], currency: str, as_of: date | None = None,
             streams: list[dict] | None = None) -> dict:
    """Totals cover only accounts in `currency`; accounts in another currency are listed but never summed or converted."""
    as_of = as_of or max((date.fromisoformat(t["date"]) for t in txns), default=date.today())
    all_accts = {a["id"]: {**a, "group": group_of(a), "currency": a.get("currency") or currency} for a in accounts}
    for t in txns:
        t["category_name"] = CATEGORY_NAMES.get(t["category"], "Other")
        a = all_accts.get(t["account_id"])
        t["account_name"] = f'{a["name"]} •• {a["mask"]}' if a and a.get("mask") else (a["name"] if a else "")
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
        to_date = int(sum(mtd[c].get(m, 0) for m in prior) / len(prior)) if prior else None
        categories.append({"id": c, "name": CATEGORY_NAMES.get(c, "Other"), "cents": now, "prior_avg_cents": avg, "prior_to_date_cents": to_date})
    categories.sort(key=lambda r: -r["cents"])

    rec = recurring(txns, as_of)
    if streams:
        home = {a["id"] for a in accounts if (a.get("currency") or currency) == currency}
        rec = merge_recurring(rec, [r for r in from_plaid_streams(streams, txns, as_of) if r["account_id"] in home])
    from .merchants import info as merchant_info  # late import keeps the module graph simple
    for r in rec:
        r["merchant_info"] = merchant_info(r["merchant"], r.get("logo"))
    horizon = as_of + timedelta(days=30)
    upcoming = []
    for r in rec:
        d = date.fromisoformat(r["next_date"])
        while d <= horizon:
            upcoming.append({**r, "next_date": d.isoformat()})
            d = next_charge(r, d)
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

    from .plan import forecast  # late import: plan builds on this module
    from .review import build as build_review
    home_ids = {a["id"] for a in all_accts.values() if a["currency"] == currency}
    home_txns = [t for t in txns if t["account_id"] in home_ids]
    result = {
        "as_of": as_of.isoformat(),
        "currency": currency,
        "institutions": [{**i, "logo": i.get("logo") or logos.url(logos.domain_from_url(i.get("website")) or logos.bank_domain(i.get("name") or ""))} for i in institutions],
        "accounts": sorted(({k: v for k, v in a.items() if k != "history"} for a in all_accts.values()), key=lambda a: (["cash", "credit", "investments", "loans", "other"].index(a["group"]), -a["balance_cents"])),
        "balances": {"days": days, "series": {k: v for k, v in series.items()}},
        "net_worth": {"assets_cents": assets, "liabilities_cents": liabilities, "net_cents": nw_now, "history": history, "daily": daily,
                      "change_cents": nw_now - history[-2]["net_cents"] if len(history) > 1 else 0},
        "cash": {"balance_cents": cash, "available_cents": available, "reserved_cents": reserved, "due_30_cents": due_30},
        "cash_flow": cash_flow,
        "spending": {"month": cur_m, "total_cents": flows[cur_m]["spending"], "prior_months": prior, "categories": categories,
                     # What the prior months had spent by this same day of the month: a fair "usual by now" (rent on the 1st included).
                     "usual_to_date_cents": int(sum(sum(by.get(m, 0) for by in mtd.values()) for m in prior) / len(prior)) if prior else 0},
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
    result["forecast"] = forecast(result, home_txns)
    result["review"] = build_review(result, home_txns)
    # Free to spend: cash, less the bills due in 30 days, less a safety cushion of three months of essentials.
    # One definition, used by the home brief, the purchase check and Ask, so they never disagree.
    essentials = ((result["review"] or {}).get("profile") or {}).get("essentials_cents") or 0
    cushion = CUSHION_MONTHS * max(0, essentials)
    result["cash"].update({"cushion_cents": cushion, "cushion_months": CUSHION_MONTHS, "free_cents": available - due_30 - cushion})
    return result


CUSHION_MONTHS = 3  # months of essentials kept aside before anything counts as free to spend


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
