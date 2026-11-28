"""Deterministic all-in-one view over aggregated accounts: net worth, cash flow, spending, recurring bills.

Inputs are normalized accounts and transactions (amount_cents > 0 is money in). Everything is integer cents.
"""
from __future__ import annotations

import calendar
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
    # Money moving between one's own accounts, here or at another bank ("TRANSFER FROM CHASE CHECKING").
    (r"transfer (from|to) (savings|checking|chequing|tfsa)|transfer from .*\b(checking|chequing|savings|tfsa|account|acct)\b|\bxfer from\b|internal transfer|online transfer",
     "TRANSFER_IN", "TRANSFER_IN_ACCOUNT_TRANSFER"),
    (r"refund", "GENERAL_MERCHANDISE", "GENERAL_MERCHANDISE_OTHER_GENERAL_MERCHANDISE"),
    # Money a person sends you (a roommate's share, a friend paying you back) is not pay unless you say it is.
    (r"venmo|cash app|zelle (payment |transfer )?from|interac e-transfer from [a-z]+ [a-z]", "TRANSFER_IN", "TRANSFER_IN_OTHER_TRANSFER_IN"),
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


def complete_merchant(merchant: str | None, statement: str | None) -> str | None:
    """Plaid's merchant name, unless it is a cut-off piece of a word on the statement line ("Anthr" for "ANTHROPIC PTE
    LTD"); then the whole word from the statement, made readable."""
    if not merchant or not statement:
        return merchant
    m = merchant.strip()
    if not re.fullmatch(r"[A-Za-z][A-Za-z .&'-]*", m):
        return merchant
    hit = re.search(rf"(?<![A-Za-z]){re.escape(m)}[A-Za-z]+", statement, flags=re.I)
    if not hit:
        return merchant
    return pretty_merchant(hit.group(0))


def merchant_key(name: str) -> str:
    s = re.sub(r"[^a-z ]", " ", name.lower())
    # payment rails and noise are not the merchant: "zelle payment to riverside properties rent" is riverside — and rent
    s = re.sub(r"\b(inc|llc|ltd|pmt|payment|autopay|subscription|purchase|pos|debit|pre auth|online|zelle|venmo|paypal|ach|eft|transfer|to|from)\b", " ", s)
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


def spendable_cents(acct: dict) -> int:
    """What a cash account can actually spend: the lower of what the bank calls available and the balance itself.

    Available is lower when a payment is still pending; it is higher when the bank counts an overdraft line as
    available, and that is borrowing. Safe to spend and the idle-cash advice both read this, so they never disagree."""
    balance = acct.get("balance_cents") or 0
    available = acct.get("available_cents")
    return balance if available is None else min(available, balance)


def mean_cents(total_cents: int, n: int) -> int:
    """The average of n amounts that add up to total_cents, rounded half up to a whole cent, in integers only.

    The monthly category averages on Home and in the monthly brief both use this, so the same average is the same
    cent on every screen."""
    return (2 * total_cents + n) // (2 * n) if n > 0 else 0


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


def is_income(t: dict) -> bool:
    """Whether this transaction counts as money earned, everywhere it matters.

    The bank's filing is the default; a member's explicit confirmation or correction always wins
    (`t["_income"]` is set by apply_edits). Positive refunds, rebates and bank adjustments are never
    income no matter how the bank filed them: counting them inflates the tax set-aside and the
    deposit rhythm that safe-to-spend rests on."""
    if t["amount_cents"] <= 0:
        return False
    over = t.get("_income")
    if over is not None:
        return bool(over)
    if t["category"] != "INCOME":
        return False
    return not REFUND_INFLOW.search(f"{t.get('merchant') or ''} {t.get('name') or ''}")


# Money-back wording: a positive transaction described this way is money returned, not earned.
REFUND_INFLOW = re.compile(r"\b(refund|rebate|reversal|chargeback|cash\s*back|adjustment credit|return)\b|退货|退款|返现", re.I)


# (name, median-gap range in days, months per step or None for day steps, charges per month, fewest charges)
CADENCES = [
    ("weekly", (6, 8), None, 52 / 12, 3),
    ("every 2 weeks", (12, 16), None, 26 / 12, 3),
    ("monthly", (26, 35), 1, 1.0, 3),
    ("quarterly", (84, 98), 3, 1 / 3, 3),
    ("yearly", (350, 380), 12, 1 / 12, 2),
]
TWICE_A_MONTH = ("twice a month", (13, 17), None, 2.0, 4)   # found by its calendar days (paired_days), not its median gap
VARIABLE_CATEGORIES = ("FOOD_AND_DRINK", "GENERAL_MERCHANDISE", "TRANSPORTATION", "TRAVEL")
MEMBERSHIP = re.compile(r"netflix|spotify|hulu|disney|max\b|hbo|paramount|peacock|crave|youtube|apple\.com|icloud|google one|adobe|figma|notion|dropbox|microsoft 365|chatgpt|openai|claude|github|audible|kindle|nytimes|new york times|wsj|economist|xbox|playstation|nintendo|fitness|\bgym\b|yoga|pilates|peloton|classpass|crossfit|orangetheory|equinox|ymca|membership|\bprime\b|costco|patreon|substack|onlyfans|duolingo|headspace|calm\b", re.I)
# Estimated-tax payments follow the tax authority's calendar, not an even gap: (pattern, currency, (month, day) due dates).
TAX_SCHEDULES = [
    (re.compile(r"\birs\b|usataxpymt|eftps", re.I), "USD", [(1, 15), (4, 15), (6, 15), (9, 15)]),
    (re.compile(r"\bcra\b|receiver general", re.I), "CAD", [(3, 15), (6, 15), (9, 15), (12, 15)]),
]


def _month_day(year: int, month: int, day: int) -> date:
    """That day of that month, or the month's last day when it has no such day (the 31st of April is the 30th)."""
    return date(year, month, min(day, calendar.monthrange(year, month)[1]))


def paired_days(dates: list[date]) -> tuple[int, int] | None:
    """The two days of the month a twice-a-month charge lands on (1 and 15; 15 and 31 meaning the last day), or None.

    A fortnightly charge drifts through the calendar; a twice-a-month one alternates between the same two days,
    give or take a weekend. At least four charges are needed, every other one within two days of the same day of the
    month (or of the month's end), and a run where every gap is exactly 14 days stays "every 2 weeks": nothing in it
    says the calendar is in charge."""
    recent = dates[-8:]
    if len(recent) < 4:
        return None
    gaps = [(b - a).days for a, b in zip(recent, recent[1:])]
    if all(g == 14 for g in gaps) or not all(11 <= g <= 19 for g in gaps):
        return None
    slots = []
    for half in (recent[0::2], recent[1::2]):
        days = [d.day for d in half]
        # Counted back from the month's end, so Feb 28, Apr 30 and Friday Feb 27 are all "the end of the month".
        from_end = [calendar.monthrange(d.year, d.month)[1] - d.day for d in half]
        if max(days) - min(days) > 2 and (max(from_end) > 3 or max(from_end) - min(from_end) > 2):
            return None
        # From the 28th on the day means the end of the month: keep the latest day seen, as monthly bills do, and short
        # months clamp it. Otherwise the usual day is the one seen most often; when two days tie, the one whose misses
        # all fell on a weekend (the charge moved to the Friday before or the Monday after) is the real one.
        if max(days) >= 28:
            slots.append(max(days))
            continue
        usual = sorted(statistics.multimode(days))
        slots.append(max(usual, key=lambda day: sum(1 for d in half if d.day == day or _month_day(d.year, d.month, day).weekday() >= 5)))
    first, second = sorted(slots)
    return (first, second) if second - first >= 11 else None


# A charge that came a day or two early (the Friday before the 31st) must not be followed by a second, phantom charge
# on its own usual day: the search for the next twice-a-month charge starts this many days after the last one.
PAIRED_SHIFT_DAYS = 3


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
    if r.get("days_of_month"):
        y, mo = after.year, after.month
        while True:
            for dd in sorted(r["days_of_month"]):
                d = _month_day(y, mo, dd)
                if d > after:
                    return d
            y, mo = (y + 1, 1) if mo == 12 else (y, mo + 1)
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
            "logo": rows[-1].get("logo"), "domain": rows[-1].get("domain"),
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
        # Twice a month (the 1st and 15th, the 15th and the last day) is checked before the day-gap cadences: its
        # gaps look like "every 2 weeks", but it follows the calendar and is 24 charges a year, never 26.
        pair = paired_days(dates)
        found = TWICE_A_MONTH if pair else next((c for c in CADENCES if c[1][0] <= med <= c[1][1]), None)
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
        if pair:
            r["days_of_month"] = list(pair)
        nxt = next_charge(r, last + timedelta(days=PAIRED_SHIFT_DAYS) if pair else last)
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
            "logo": rows[-1].get("logo"), "domain": rows[-1].get("domain"),
            "price_change": change,
            "kind": "subscription" if subscription else "bill",
        })
    out += _tax_payments(txns, as_of)
    out.sort(key=lambda r: -r["monthly_cents"])
    return out


# Charges in these subcategories are the fixed monthly costs of staying housed, insured, schooled and debt-serviced:
# when the history is too thin for recurring() to confirm them, the safest honest assumption is that they repeat monthly.
ASSUMED_MONTHLY = (
    "RENT_AND_UTILITIES_RENT",
    "GENERAL_SERVICES_INSURANCE",
    "GENERAL_SERVICES_EDUCATION",
)
ASSUMED_LOAN = re.compile(r"auto pmt|auto finance|student loan|navient|mortgage|heloc|personal loan", re.I)


def assumed_monthly_bills(txns: list[dict], as_of: date, recurring_items: list[dict]) -> list[dict]:
    """Fixed monthly essential charges seen too few times for recurring() to confirm them.

    recurring() needs at least two or three sightings, so a first bank link (30-90 days) can miss rent or a loan
    payment entirely, and the safe-to-spend number would silently treat that money as spendable. Any posted charge
    in a fixed-essential subcategory, not already explained by a detected recurring item or a Plaid stream, is
    projected forward on a monthly rhythm and marked `assumed` so every screen can show it as an estimate, and
    hiding works the same way as for a real bill. Utilities and other variable charges are never assumed:
    overestimating them teaches people the number is padded.
    """
    seen = {merchant_key(r["merchant"]) for r in recurring_items}
    by: dict[str, list[dict]] = defaultdict(list)
    for t in txns:
        if t["amount_cents"] >= 0 or not counts_as_flow(t) or t["category"] == "GOVERNMENT_AND_NON_PROFIT" or is_card_payment(t):
            continue
        sub = t.get("subcategory") or ""
        fixed = sub in ASSUMED_MONTHLY or (t["category"] == "LOAN_PAYMENTS" and bool(ASSUMED_LOAN.search(t["name"])))
        if fixed and -t["amount_cents"] >= 2000:
            by[t["account_id"] + "|" + merchant_key(t.get("merchant") or t["name"])].append(t)
    out = []
    for key, rows in by.items():
        rows.sort(key=lambda t: t["date"])
        name = rows[-1].get("merchant") or rows[-1]["name"]
        if merchant_key(name) in seen:
            continue
        if len(rows) >= 2:
            # Two sightings that still failed recurring(): the gap was irregular or far from a month, so monthly is not an honest guess.
            a, b = (date.fromisoformat(t["date"]) for t in rows[-2:])
            if not 24 <= (b - a).days <= 38:
                continue
        r = {"interval_days": 30, "interval_months": 1, "day_of_month": date.fromisoformat(rows[-1]["date"]).day}
        nxt = next_charge(r, date.fromisoformat(rows[-1]["date"]))
        while nxt < as_of:
            nxt = next_charge(r, nxt)
        out.append({
            "merchant": name,
            "category": rows[-1]["category"],
            "category_name": CATEGORY_NAMES.get(rows[-1]["category"], "Other"),
            "cadence": "monthly",
            "amount_cents": -rows[-1]["amount_cents"],
            "monthly_cents": -rows[-1]["amount_cents"],
            "variable": False,
            "last_date": rows[-1]["date"],
            "next_date": nxt.isoformat(),
            **r,
            "count": len(rows),
            "account_id": rows[-1]["account_id"],
            "logo": rows[-1].get("logo"), "domain": rows[-1].get("domain"),
            "price_change": None,
            "kind": "bill",
            "assumed": True,
        })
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
        # Still expected only with a charge inside one interval plus a grace period, the same rule as our own
        # detection: most of another interval up to monthly, a month for yearly. Plaid can keep a stream "active"
        # long after its charges stopped; a yearly charge that skipped its year is not predicted for the next one.
        grace = days * 0.8 if months in (None, 1) else 31
        if (as_of - last).days > days + grace:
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
            "logo": sample.get("logo") if sample else None, "domain": sample.get("domain") if sample else None, "price_change": None, "kind": kind, "source": "plaid",
        })
    return out


def merge_recurring(found: list[dict], streams: list[dict]) -> list[dict]:
    """Our own detection first; Plaid's streams add what we could not see (too little history, yearly charges).

    A stream is the same bill as one we found when the merchant is the same (whatever account Plaid files it under:
    often the card that pays it). When only the brand matches ("Amazon Prime" and "Amazon", but also "Google One" and
    "Google Fi") it is the same bill only if the amount and the day agree too; otherwise it is another product of that
    brand, and dropping it would leave a real bill out of safe to spend."""
    generic = {"zelle", "payment", "ach", "pos", "debit", "pre", "auth", "online", "transfer", "the", "autopay", "bill", "to", "from", "for"}

    def words(name: str) -> list[str]:
        w = [x for x in merchant_key(name).split() if x not in generic]
        return w or merchant_key(name).split() or [""]

    def same_bill(a: dict, b: dict) -> bool:
        wa, wb = words(a["merchant"]), words(b["merchant"])
        if wa == wb:
            return True
        if wa[0] != wb[0]:
            return False
        big, small = max(a["amount_cents"], b["amount_cents"]), min(a["amount_cents"], b["amount_cents"])
        close_amount = big > 0 and (big - small) * 10 <= big            # within 10%
        try:
            close_day = abs((date.fromisoformat(a["next_date"]) - date.fromisoformat(b["next_date"])).days) <= 3
        except (KeyError, TypeError, ValueError):
            close_day = False
        return close_amount and close_day

    extra = [s for s in streams if not any(same_bill(r, s) for r in found)]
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
             streams: list[dict] | None = None, settings: dict | None = None) -> dict:
    """Totals cover only accounts in `currency`; accounts in another currency are listed but never summed or converted.

    `settings` carries the user's own choices for the safe-to-spend number: {"hidden": [bill keys], "tax": {...},
    "cushion_months": float}. Anything missing is worked out from the data (see `safe_to_spend`)."""
    as_of = as_of or max((date.fromisoformat(t["date"]) for t in txns), default=date.today())
    all_accts = {a["id"]: {**a, "group": group_of(a), "currency": a.get("currency") or currency} for a in accounts}
    for t in txns:
        t["category_name"] = CATEGORY_NAMES.get(t["category"], "Other")
        a = all_accts.get(t["account_id"])
        t["account_name"] = f'{a["name"]} •• {a["mask"]}' if a and a.get("mask") else (a["name"] if a else "")
        t["currency"] = a["currency"] if a else currency
        t["on_credit"] = bool(a and a["group"] == "credit")
        t["logo"] = t.get("logo") or logos.url(logos.merchant_domain(t.get("merchant") or t["name"]))
        if t["amount_cents"] > 0:
            t["income"] = is_income(t)          # the effective answer, bank filing plus any member correction
            if "_income" in t:
                t["income_override"] = bool(t["_income"])  # kept on the row too: is_income reads it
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
    # Spendable cash: the lower of what the bank calls available and the balance itself (see spendable_cents).
    available = sum(spendable_cents(a) for a in accts.values() if a["group"] == "cash" and not a["reserved"])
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
        if is_income(t):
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
        avg = mean_cents(sum(by_m.get(m, 0) for m in prior), len(prior))
        if now == 0 and avg <= 0:
            continue
        to_date = mean_cents(sum(mtd[c].get(m, 0) for m in prior), len(prior)) if prior else None
        categories.append({"id": c, "name": CATEGORY_NAMES.get(c, "Other"), "cents": now, "prior_avg_cents": avg, "prior_to_date_cents": to_date})
    categories.sort(key=lambda r: -r["cents"])

    rec = recurring(txns, as_of)
    if streams:
        home = {a["id"] for a in accounts if (a.get("currency") or currency) == currency}
        rec = merge_recurring(rec, [r for r in from_plaid_streams(streams, txns, as_of) if r["account_id"] in home])
    assumed = assumed_monthly_bills(txns, as_of, rec)
    from .merchants import info as merchant_info  # late import keeps the module graph simple
    for r in rec:
        r["merchant_info"] = merchant_info(r["merchant"], r.get("logo"), r.get("domain"))
    horizon = as_of + timedelta(days=30)
    upcoming = []
    for r in rec + assumed:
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
        same_point = mean_cents(sum(mtd[c["id"]].get(m, 0) for m in prior), len(prior))
        if same_point >= 5000 and c["cents"] > 1.3 * same_point and c["cents"] - same_point >= 10000:
            high.append((c["cents"] - same_point, {"tone": "warn", "title": f'{c["name"]} is running high', "body": f'{_m(c["cents"], currency)} so far this month. By this day of the month you usually spend {_m(same_point, currency)}.'}))
    insights += [i for _, i in sorted(high, key=lambda x: -x[0])[:2]]
    for a in accts.values():
        if a["group"] == "credit" and a.get("limit_cents"):
            u = a["balance_cents"] / a["limit_cents"]
            if u >= 0.3:
                insights.append({"tone": "warn", "title": f'{a["name"]} is {round(u * 100)}% used', "body": "Keeping card balances under 30% of the limit helps your credit score."})
    if cv >= 0.25:
        insights.append({"tone": "info", "title": "Your income swings month to month", "body": f"Monthly income varied by about {round(cv * 100)}% over the last year. Safe to spend keeps a thicker cushion while it does.", "action": "plan"})
    subs = [r for r in rec if r["kind"] == "subscription"]
    if subs:
        insights.append({"tone": "info", "title": f"{len(subs)} subscription{'s' if len(subs) != 1 else ''}, {_m(sum(r['monthly_cents'] for r in subs), currency)} a month", "body": "Listed under Bills, with the next charge date for each."})

    from .plan import forecast  # late import: plan builds on this module
    from .review import build as build_review
    home_ids = {a["id"] for a in all_accts.values() if a["currency"] == currency}
    home_txns = [t for t in txns if t["account_id"] in home_ids]
    result = {
        "as_of": as_of.isoformat(),
        "assumed_bills": assumed,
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
                     "usual_to_date_cents": mean_cents(sum(sum(by.get(m, 0) for by in mtd.values()) for m in prior), len(prior))},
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
    # Safe to spend: the one number every screen, Ask, the purchase check and alerts read. Computed before the
    # forecast and the review so both can quote it.
    settings = settings or {}
    apply_safe(result, home_txns, hidden=settings.get("hidden"), tax=settings.get("tax"), cushion_months=settings.get("cushion_months"))
    result["forecast"] = forecast(result, home_txns)
    result["review"] = build_review(result, home_txns)
    from .credit import health as credit_health  # imported late: credit formats with explain, which imports money
    result["credit"] = credit_health(result, home_txns)
    # Each merchant's website and manage link, worked out once here (a table lookup), so opening a transaction shows
    # them at once instead of waiting on a second request. Only merchants with something to show are listed.
    sites: dict[str, dict] = {}
    for t in result["transactions"]:
        k = t.get("merchant") or t.get("name") or ""
        if k and k not in sites:
            mi = merchant_info(k, t.get("logo"), t.get("domain"))
            if mi.get("domain"):
                sites[k] = {f: mi[f] for f in ("domain", "website", "name", "manage_url", "manage_label", "phone", "tip") if mi.get(f)}
    result["merchant_sites"] = sites
    return result


DEFAULT_TAX_RATE_PCT = 25
MAX_TAX_RATE_PCT = 60
NEXT_INCOME_DAYS = 45      # how far ahead a predicted paycheck may be to count as "the next money in"
FALLBACK_DAYS = 30         # the horizon when no income can be predicted
PROVISIONAL_DAYS = 60      # less history than this and the number is marked provisional
WAGES = re.compile(r"payroll|dir(ect)? dep|salary", re.I)


def clean_tax(tax: object) -> dict | None:
    """The user's tax setting, validated: {"self_employed": True | False | None (work it out), "rate_pct": 0-60}."""
    if not isinstance(tax, dict):
        return None
    se = tax.get("self_employed")
    rate = tax.get("rate_pct")
    if isinstance(rate, float) and rate.is_integer():
        rate = int(rate)
    if not isinstance(rate, int) or isinstance(rate, bool) or not 0 <= rate <= MAX_TAX_RATE_PCT:
        rate = DEFAULT_TAX_RATE_PCT
    return {"self_employed": se if isinstance(se, bool) else None, "rate_pct": rate}


def clean_cushion_months(v: object) -> float | None:
    """A cushion override in months of essentials: 0 to 6, in half-month steps. None means "work it out"."""
    if isinstance(v, bool) or not isinstance(v, (int, float)) or v != v or not 0 <= v <= 6:
        return None
    return round(v * 2) / 2


def _is_wage(t: dict) -> bool:
    return (t.get("subcategory") or "").startswith("INCOME_WAGES") or bool(WAGES.search(f"{t.get('merchant') or ''} {t['name']}"))


# Money-in that self-employment tax never rests on, however it was filed: tax refunds, dividends, interest,
# pensions and benefits are taxed (or not) by their own rules, never by the quarterly-estimated rhythm this funds.
NOT_SELF_EMPLOYMENT = ("INCOME_TAX_REFUND", "INCOME_DIVIDENDS", "INCOME_INTEREST", "INCOME_RETIREMENT_PENSION", "INCOME_UNEMPLOYMENT")


def _self_employment_income(t: dict) -> bool:
    sub = t.get("subcategory") or ""
    return not any(sub.startswith(prefix) for prefix in NOT_SELF_EMPLOYMENT)


def safe_to_spend(as_of: date, available_cents: int, recurring_items: list[dict], txns: list[dict], essentials_cents: int,
                  irregular: bool, accounts: list[dict] | None = None, hidden: set[str] | list[str] | None = None,
                  tax: dict | None = None, cushion_months: float | None = None, irregular_unknown: bool = False,
                  currency: str | None = None) -> dict:
    """How much is safe to spend until money next comes in. Integer cents throughout.

        cents = cash − bills − tax − cushion   (the cushion only holds back what's left: cents is 0 when cash can't fill
                                                it, and negative only for a real shortfall before the next income)

    - until: the earliest predicted steady income (the same paychecks the 30-day forecast counts) after today and
      within 45 days; when none can be predicted, today + 30 days ("30d").
    - cash: spendable cash (`available_cents`: checking and savings, without CDs, HSAs or tax-earmarked accounts).
    - bills: every recurring outflow due from today through `until` (bills the user ignored are left out), plus any
      later bills within 30 days that the predicted income landing before them won't cover (`bills_after_income_cents`),
      so a small paycheck tomorrow can't make next week's rent look spendable today.
    - tax: only when the user pays their own tax. `tax.self_employed` None means detect it: True when estimated-tax
      payments are found. The set-aside is an estimate: rate (default 25%) × income received since the latest
      estimated-tax payment (or since the start of the quarter when there is none), wages left out because their tax
      is withheld; never less than an estimated-tax payment already due within the window; minus what already sits
      in a tax savings account. Estimated-tax payments are then not counted again as bills. When the user doesn't
      pay their own tax, detected tax payments stay ordinary bills.
    - cushion: months of essentials (living costs without tax), 1 for steady income and 2 when income is irregular,
      unless the user chose 0-6 months.
    - provisional: fewer than 60 days of history behind it.
    - currency: the currency every amount here is in. Accounts in any other currency are left out entirely, so a tax
      account or a card in another currency is never added to (or taken from) this one unconverted.
    """
    from .plan import _deposit_label, paychecks  # late import: plan builds on this module

    hidden = set(hidden or ())
    if currency:
        accounts = [a for a in accounts or [] if (a.get("currency") or currency) == currency]
    tax = clean_tax(tax) or {"self_employed": None, "rate_pct": DEFAULT_TAX_RATE_PCT}
    posted = [t for t in txns if not t.get("pending")]

    # Next money in.
    pays = paychecks(posted, as_of)
    incoming: list[tuple[date, int, str]] = []
    for p in pays:
        d = date.fromisoformat(p["next_date"])
        while d <= as_of + timedelta(days=NEXT_INCOME_DAYS):
            if d > as_of:
                incoming.append((d, p["amount_cents"], p["merchant"]))
            d = next_charge(p, d)
    incoming.sort(key=lambda x: (x[0], -x[1]))
    if incoming:
        until, kind = incoming[0][0], "income"
        next_income = {"merchant": _deposit_label(incoming[0][2]), "cents": incoming[0][1], "date": until.isoformat()}
    else:
        until, kind, next_income = as_of + timedelta(days=FALLBACK_DAYS), "30d", None
    days = max(1, (until - as_of).days)

    # Who pays their own tax.
    tax_items = [r for r in recurring_items if r.get("kind") == "tax" and f'{r["account_id"]}|{r["merchant"]}' not in hidden]
    detected = bool(tax_items)
    self_employed = tax["self_employed"] if tax["self_employed"] is not None else detected

    # Bills through `until`, then later bills the income before them won't cover. Assumed bills (fixed essentials
    # seen once in a thin history) count exactly like confirmed ones, but stay labelled as estimates everywhere.
    end = max(until, as_of + timedelta(days=FALLBACK_DAYS))
    by_day: dict[date, int] = defaultdict(int)
    bill_rows: list[dict] = []
    tax_due_in_window = 0
    assumed_rows: list[dict] = []
    for r in recurring_items:
        if f'{r["account_id"]}|{r["merchant"]}' in hidden:
            continue
        assumed_here = bool(r.get("assumed"))
        d = date.fromisoformat(r["next_date"])
        while d < as_of:
            d = next_charge(r, d)
        while d <= end:
            if r.get("kind") == "tax" and self_employed:
                tax_due_in_window = max(tax_due_in_window, r["amount_cents"])
            else:
                by_day[d] += r["amount_cents"]
                if d <= until:
                    row = {"merchant": r["merchant"], "cents": r["amount_cents"], "date": d.isoformat(),
                           "account_id": r["account_id"], "logo": r.get("logo"), "kind": r.get("kind", "bill")}
                    if assumed_here:
                        row["assumed"] = True
                        assumed_rows.append(r)
                    bill_rows.append(row)
            d = next_charge(r, d)
    # Card payments. Paying a card moves money between your own accounts, so it is never spending, but it does take
    # cash: a card paid every month will be paid again before long. Each card's habit (from the payments credited to it
    # over the last ~3 months) predicts the next one; it counts when it lands by `until`, capped at what the card owes.
    for card_row in card_payments_due(accounts or [], posted, as_of, until):
        by_day[date.fromisoformat(card_row["date"])] += card_row["cents"]
        bill_rows.append(card_row)
    bills_by_until = sum(v for d, v in by_day.items() if d <= until)
    later = 0
    if kind == "income":
        income_by_day: dict[date, int] = defaultdict(int)
        for d, cents, _ in incoming:
            income_by_day[d] += cents
        running = 0
        d = until
        while d <= end:
            running += income_by_day.get(d, 0)
            if d > until:
                running -= by_day.get(d, 0)
            later = max(later, -running)
            d += timedelta(days=1)
    bill_rows.sort(key=lambda b: (b["date"], -b["cents"]))

    # Tax set aside (estimate).
    tax_estimate = tax_held = 0
    if self_employed:
        paid = [r["last_date"] for r in tax_items if r.get("last_date")]
        if paid:
            since = date.fromisoformat(max(paid))
        else:
            since = date(as_of.year, 3 * ((as_of.month - 1) // 3) + 1, 1) - timedelta(days=1)
        base = sum(t["amount_cents"] for t in posted if is_income(t) and counts_as_flow(t) and _self_employment_income(t)
                   and since < date.fromisoformat(t["date"]) <= as_of and not _is_wage(t))
        tax_estimate = max(base * tax["rate_pct"] // 100, tax_due_in_window)
        tax_held = sum(a["balance_cents"] for a in accounts or [] if a.get("group") == "cash" and a.get("reserved")
                       and re.search(r"\btax", a.get("name") or "", re.I) and a["balance_cents"] > 0)
    tax_cents = max(0, tax_estimate - tax_held)

    # Safety cushion. Steady income keeps one month of essentials, irregular income keeps two. When the history
    # is too thin to tell which it is, keep a month and a half: cautious without treating a first link as broken.
    chosen = clean_cushion_months(cushion_months)
    months = chosen if chosen is not None else (2.0 if irregular else 1.5 if irregular_unknown else 1.0)
    cushion = max(0, essentials_cents) * int(months * 2) // 2

    bills = bills_by_until + later
    # The cushion is a target, not a debt: it holds back only what's left after bills and tax, so a person with little
    # cash sees "nothing safe to spend yet" (0) instead of a frightening negative. A negative number means a real
    # shortfall: bills and tax before the next income are more than the cash there is.
    before_cushion = available_cents - bills - tax_cents
    cushion_held = min(cushion, max(0, before_cushion))
    cents = before_cushion - cushion_held

    # How much history this rests on.
    first = min((date.fromisoformat(t["date"]) for t in posted), default=None)
    history_days = (as_of - first).days + 1 if first else 0
    reason = reason_zh = None
    if not first:
        reason, reason_zh = "No transactions yet, so bills and income can't be predicted.", "还没有交易记录，无法预测账单和收入。"
    elif history_days < PROVISIONAL_DAYS:
        if assumed_rows:
            reason = (f"Only {history_days} days of history so far. Rent, insurance and loan payments seen once are counted as monthly "
                      f"until they repeat twice, so this errs on the careful side.")
            reason_zh = f"目前只有 {history_days} 天的记录。只出现过一次的房租、保险和贷款还款会先按每月一次保守计入，等它们重复出现后会更准。"
        else:
            reason = f"Only {history_days} days of history so far; bills and income may be missing until there are {PROVISIONAL_DAYS}."
            reason_zh = f"目前只有 {history_days} 天的记录，满 {PROVISIONAL_DAYS} 天前可能漏掉部分账单和收入。"

    return {
        "cents": cents,
        "until": until.isoformat(),
        "until_kind": kind,
        "next_income": next_income,
        "days": days,
        # A daily figure only when the next income is predicted: a 30-day fallback window would invite spending it all.
        "per_day_cents": max(0, cents) // days if kind == "income" else 0,
        "cash_cents": available_cents,
        "bills_cents": bills,
        "bills_after_income_cents": later,
        "bills": bill_rows,
        "tax_cents": tax_cents,
        "tax_estimate_cents": tax_estimate,
        "tax_held_cents": tax_held,
        "tax_rate_pct": tax["rate_pct"],
        "self_employed": self_employed,
        "self_employed_source": "user" if tax["self_employed"] is not None else ("detected" if detected else "default"),
        "cushion_cents": cushion_held,
        "cushion_target_cents": cushion,
        "shortfall": before_cushion < 0,
        "cushion_months": months,
        "cushion_source": "user" if chosen is not None else "auto",
        "irregular_unknown": irregular_unknown and not irregular,
        "essentials_cents": max(0, essentials_cents),
        "assumed_cents": sum(a["amount_cents"] for a in {f'{a["account_id"]}|{a["merchant"]}': a for a in assumed_rows}.values()) if assumed_rows else 0,
        "irregular": irregular,
        "history_days": history_days,
        "provisional": reason is not None,
        "provisional_reason": reason,
        "provisional_reason_zh": reason_zh,
        "settings": {"tax": {"self_employed": tax["self_employed"], "rate_pct": tax["rate_pct"]}, "cushion_months": chosen,
                     "hidden": sorted(hidden)},
    }


CARD_CREDIT = re.compile(r"payment|pymt|paiement|thank you|merci", re.I)


def card_payments_due(accounts: list[dict], txns: list[dict], as_of: date, until: date) -> list[dict]:
    """The card payments expected from today through `until`, one row per card, from each card's own payment habit.

    Payments are the credits on the card account itself (so a card paid from an unlinked account still counts). A card
    paid once or twice a month is expected again a month after its last payment; a card paid more often is expected to
    keep its pace (its monthly total, pro rata). Never more than the card owes; nothing for a card with no balance."""
    out = []
    since = as_of - timedelta(days=92)
    for a in accounts:
        if a.get("group") != "credit" or a.get("balance_cents", 0) <= 0:
            continue
        pays = sorted((t for t in txns if t["account_id"] == a["id"] and t["amount_cents"] > 0
                       and since < date.fromisoformat(t["date"]) <= as_of
                       and (is_card_payment(t) or t["category"] in NEUTRAL or CARD_CREDIT.search(t.get("name") or ""))),
                      key=lambda t: t["date"])
        if not pays:
            continue
        if len(pays) <= 6:
            last = date.fromisoformat(pays[-1]["date"])
            nxt = _add_month(last)
            while nxt <= as_of:
                nxt = _add_month(nxt)
            if nxt > until:
                continue
            cents = int(statistics.median(t["amount_cents"] for t in pays[-3:]))
            when = nxt
        else:
            monthly = sum(t["amount_cents"] for t in pays) * 30 // 92
            cents = monthly * max(1, (until - as_of).days) // 30
            when = until
        cents = min(cents, a["balance_cents"])
        if cents > 0:
            out.append({"merchant": f'{a["name"]} payment', "cents": cents, "date": when.isoformat(), "account_id": a["id"],
                        "logo": None, "kind": "card_payment", "card": a["name"]})
    return out


def _add_month(d: date) -> date:
    y, m = (d.year + 1, 1) if d.month == 12 else (d.year, d.month + 1)
    return date(y, m, min(d.day, calendar.monthrange(y, m)[1]))


def _profile_essentials(o: dict, txns: list[dict]) -> int:
    from .advisor import profile  # late import: advisor builds on this module
    return profile(o, txns)["essentials_ex_tax_cents"]


def profile_prudence(o: dict, txns: list[dict]) -> tuple[int, bool, bool]:
    """The inputs safe_to_spend can't guess from averages alone: (essentials per month, irregular income, unknown).

    Essentials: the full-month average from `advisor.profile`, but never less than the observed essential spending
    projected to a full month. A first bank link is one partial month; treating it as a whole month zeroes rent for
    everyone who paid it before the window, and the cushion silently collapses. The window projection shrinks 15%
    because not every week has an insurance payment.

    Irregular: monthly income variability over a rolling 90-day window instead of whole months, so two sparse
    months read correctly as irregular. Unknown is true when there aren't three full months of history and the
    90-day window can't decide either: safe_to_spend then keeps a month and a half of cushion instead of one.
    """
    from .advisor import profile  # late import: advisor builds on this module
    prof = profile(o, txns)
    essentials = prof["essentials_ex_tax_cents"]
    as_of = date.fromisoformat(o["as_of"])
    posted = [t for t in txns if counts_as_flow(t) and not t.get("pending") and (t.get("currency") or o["currency"]) == o["currency"]]
    if posted:
        first = min(date.fromisoformat(t["date"]) for t in posted)
        span_days = max(1, (as_of - first).days + 1)
        from .advisor import _essential  # same definition of essentials as the profile
        ess_obs = -sum(t["amount_cents"] for t in posted if t["amount_cents"] < 0 and _essential(t)
                       and t["category"] != "GOVERNMENT_AND_NON_PROFIT")
        projected = int(ess_obs * 30.44 / span_days * 0.85)
        essentials = max(essentials, projected)

    # Income steadiness. Whole-month variability (o.income.irregular) needs three full months, so a first bank
    # link can't confirm or deny it. The honest statement then is "unknown", and safe_to_spend sizes the cushion
    # between steady and irregular. A 45-day income-free gap inside a shorter history is evidence on its own:
    # steady pay never disappears that long, so that reads irregular even without three full months.
    irregular = bool(o.get("income", {}).get("irregular"))
    unknown = False
    if posted:
        first = min(date.fromisoformat(t["date"]) for t in posted)
        hist_days = (as_of - first).days + 1
        full_months = len([f for f in o.get("cash_flow", []) if not f.get("partial")])
        if not irregular and hist_days >= 45:
            in_days = sorted(date.fromisoformat(t["date"]) for t in posted if is_income(t))
            if in_days:
                gaps = [first] + in_days + [as_of]
                longest = max((b - a).days for a, b in zip(gaps, gaps[1:]))
                # A gap that covers most of the observed history is irregular income however short the history is:
                # salaried pay never disappears for that long. 45 days at 90 days of history, 30 at 45.
                if longest >= max(30, int(hist_days * 0.5)):
                    irregular = True
        if full_months < 3 and hist_days < 92:
            unknown = not irregular
            if unknown:
                # A confirmed steady paycheck rhythm is itself the evidence of steadiness; thin history or not,
                # it answers the question whole-month variability couldn't.
                from .plan import paychecks  # late import: plan builds on this module
                if paychecks(posted, as_of):
                    unknown = False
    return max(0, essentials), irregular, unknown


def merged_items(o: dict) -> list[dict]:
    """Confirmed recurring items plus the assumed monthly bills they don't already explain."""
    items = list(o.get("recurring", []))
    seen = {merchant_key(r["merchant"]) for r in items}
    items += [r for r in o.get("assumed_bills", []) if merchant_key(r["merchant"]) not in seen]
    return items


def apply_safe(o: dict, txns: list[dict], hidden: set[str] | list[str] | None = None, tax: dict | None = None,
               cushion_months: float | None = None) -> dict:
    """Compute the safe-to-spend number for an overview and store it on `o["cash"]` (with the legacy mirrors
    free_cents, cushion_cents and cushion_months). Returns it."""
    essentials, irregular, unknown = profile_prudence(o, txns)
    items = merged_items(o)
    safe = safe_to_spend(date.fromisoformat(o["as_of"]), o["cash"]["available_cents"], items, txns,
                         essentials, irregular, o.get("accounts"),
                         hidden=hidden, tax=tax, cushion_months=cushion_months, irregular_unknown=unknown, currency=o["currency"])
    o["cash"].update({"safe": safe, "free_cents": safe["cents"], "cushion_cents": safe["cushion_cents"], "cushion_months": safe["cushion_months"]})
    return safe


def safe_for(o: dict, txns: list[dict], hidden: set[str] | None = None) -> dict:
    """The overview's safe-to-spend number. Recomputed, with the same tax and cushion settings, only when the caller
    ignores bills the stored number still counts."""
    safe = o["cash"].get("safe")
    if safe is None:
        return apply_safe(o, txns, hidden=hidden)
    have = set(safe["settings"]["hidden"])
    if not hidden or set(hidden) <= have:
        return safe
    st = safe["settings"]
    essentials, irregular, unknown = profile_prudence(o, txns)
    return safe_to_spend(date.fromisoformat(o["as_of"]), o["cash"]["available_cents"], merged_items(o), txns,
                         essentials, irregular, o.get("accounts"),
                         hidden=have | set(hidden), tax=st["tax"], cushion_months=st["cushion_months"], irregular_unknown=unknown,
                         currency=o["currency"])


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
        # Plaid's `limit` means a credit limit only on credit accounts; on a chequing or savings account it is the
        # overdraft limit — money the bank would lend, never cash and never a "credit used" ratio.
        depository = a.get("type") == "depository"
        accounts.append({
            "id": a["account_id"], "name": a.get("name") or a.get("official_name") or "Account", "mask": a.get("mask"),
            "type": a.get("type"), "subtype": a.get("subtype"), "balance_cents": cents(b.get("current")) or 0,
            "available_cents": cents(b.get("available")), "limit_cents": None if depository else cents(b.get("limit")),
            **({"overdraft_cents": cents(b.get("limit"))} if depository and b.get("limit") else {}),
            "currency": b.get("iso_currency_code") or "USD",
        })
    rows = []
    for t in txns:
        pfc = t.get("personal_finance_category") or {}
        amt = -int(round(t["amount"] * 100))  # Plaid: positive = money out
        primary = pfc.get("primary") or categorize(t.get("name", ""), amt)[0]
        rows.append({
            "id": t["transaction_id"], "account_id": t["account_id"], "date": t.get("date"), "name": t.get("name") or "",
            "merchant": complete_merchant(t.get("merchant_name"), t.get("name")), "amount_cents": amt, "category": primary,
            "subcategory": pfc.get("detailed"), "pending": bool(t.get("pending")),
            # Plaid's own logos first (the transaction's, then a counterparty's), then the merchant's site icon
            "logo": t.get("logo_url") or next((c.get("logo_url") for c in t.get("counterparties") or [] if c.get("logo_url") and c.get("type") != "financial_institution"), None)
                    or logos.url(logos.domain_from_url(t.get("website") or next((c.get("website") for c in t.get("counterparties") or []
                                                                                  if c.get("website") and c.get("type") != "financial_institution"), None))),
            # the merchant's own website as Plaid identifies it (never the bank that processed the payment)
            "domain": logos.domain_from_url(t.get("website") or next((c.get("website") for c in t.get("counterparties") or []
                                                                       if c.get("website") and c.get("type") != "financial_institution"), None)),
        })
    return accounts, rows
