"""Demo households in the same shape as aggregated Plaid data. Checking history comes from `synthetic`, so the
income-smoothing numbers match the standalone demo exactly."""
from __future__ import annotations

import random
from datetime import date, timedelta

from . import clock
from . import money, synthetic

CARD_MERCHANTS = {
    "maya": [("Trader Joe's", "FOOD_AND_DRINK", 30, 90, 0.18), ("Ava Gene's", "FOOD_AND_DRINK", 40, 120, 0.06), ("Uber", "TRANSPORTATION", 12, 35, 0.08),
             ("Amazon", "GENERAL_MERCHANDISE", 15, 120, 0.12), ("REI", "GENERAL_MERCHANDISE", 40, 180, 0.02), ("Alaska Airlines", "TRAVEL", 180, 420, 0.008)],
    "diego": [("Taco Bell", "FOOD_AND_DRINK", 8, 18, 0.12), ("Walgreens", "MEDICAL", 8, 30, 0.04), ("Target", "GENERAL_MERCHANDISE", 15, 70, 0.06)],
    "priya": [("Uber Eats", "FOOD_AND_DRINK", 25, 70, 0.1), ("Amazon.ca", "GENERAL_MERCHANDISE", 20, 140, 0.12), ("Air Canada", "TRAVEL", 250, 600, 0.006),
              ("Winners", "GENERAL_MERCHANDISE", 30, 110, 0.05)],
    "sam": [("Dollar General", "GENERAL_MERCHANDISE", 8, 30, 0.1), ("Amazon", "GENERAL_MERCHANDISE", 12, 65, 0.1), ("Speedway", "TRANSPORTATION", 15, 40, 0.07),
            ("Wendys", "FOOD_AND_DRINK", 7, 18, 0.08), ("AutoZone", "TRANSPORTATION", 18, 60, 0.02)],
}
SUBSCRIPTIONS = {
    "maya": [("Netflix", "ENTERTAINMENT", 15.49, 17.99, 6), ("Spotify", "ENTERTAINMENT", 11.99, 11.99, 14), ("ChatGPT Plus", "GENERAL_SERVICES", 20, 20, 21), ("iCloud+", "GENERAL_SERVICES", 2.99, 2.99, 27)],
    "diego": [("Spotify", "ENTERTAINMENT", 11.99, 11.99, 3), ("Planet Fitness", "PERSONAL_CARE", 10, 15, 17)],
    "priya": [("Netflix", "ENTERTAINMENT", 16.49, 18.99, 5), ("Crave", "ENTERTAINMENT", 9.99, 9.99, 12), ("Google One", "GENERAL_SERVICES", 3.99, 3.99, 23), ("GoodLife Fitness", "PERSONAL_CARE", 64.99, 64.99, 2)],
    "sam": [("Netflix", "ENTERTAINMENT", 15.49, 15.49, 8), ("Xbox Game Pass", "ENTERTAINMENT", 11.99, 11.99, 17)],
}
# (key, name, type, subtype, mask, balance or None for the card, credit limit, institution key, extra details)
OTHER_ACCOUNTS = {
    "maya": [("savings", "High Yield Savings", "depository", "savings", "4412", 1840000, None, "ally", {"apy": 3.8}),
             ("card", "Blue Cash Preferred", "credit", "credit card", "8821", None, 1200000, "amex", {"apr": 24.49}),
             ("sep", "SEP IRA", "investment", "ira", "3307", 3215000, None, "fidelity", {}),
             ("brokerage", "Individual Brokerage", "investment", "brokerage", "3310", 860000, None, "fidelity", {}),
             ("student", "Direct Loan", "loan", "student", "0915", 1420000, None, "nelnet", {"apr": 5.5})],
    "diego": [("card", "Platinum Secured", "credit", "credit card", "5520", None, 50000, "capitalone", {"apr": 29.99}),
              ("card2", "QuicksilverOne", "credit", "credit card", "7716", None, 150000, "capitalone", {"apr": 29.74}),
              ("savings", "Savings", "depository", "savings", "1180", 64000, None, "chime", {"apy": 2.0}),
              ("invest", "Investing", "investment", "brokerage", "7044", 118000, None, "robinhood", {}),
              ("auto", "Auto Loan", "loan", "auto", "7731", 980000, None, "capitalone", {"apr": 8.9})],
    "priya": [("tfsa", "TFSA", "investment", "tfsa", "6610", 2140000, None, "wealthsimple", {}),
              ("rrsp", "RRSP", "investment", "rrsp", "6611", 4630000, None, "wealthsimple", {}),
              ("savings", "Savings Plus", "depository", "savings", "2207", 950000, None, "eq", {"apy": 2.5}),
              ("card", "Cash Back Visa", "credit", "credit card", "3304", None, 1000000, "td", {"apr": 20.99}),
              ("auto", "TD Auto Finance", "loan", "auto", "9902", 1410000, None, "td", {"apr": 6.49})],
    "sam": [("card", "Platinum Secured", "credit", "credit card", "3085", None, 100000, "capitalone", {"apr": 29.99}),
             ("savings", "Emergency Savings", "depository", "savings", "6104", 35000, None, "huntington", {"apy": 1.5}),
             ("auto", "Huntington Auto", "loan", "auto", "4477", 820000, None, "huntington", {"apr": 11.9})],
}
# key: (name, brand colour, website)
INSTITUTIONS = {
    "chase": ("Chase", "#117ACA", "chase.com"), "ally": ("Ally Bank", "#650360", "ally.com"), "amex": ("American Express", "#016FD0", "americanexpress.com"),
    "fidelity": ("Fidelity", "#368727", "fidelity.com"), "nelnet": ("Nelnet", "#00609C", "nelnet.com"),
    "capitalone": ("Capital One", "#004977", "capitalone.com"), "chime": ("Chime", "#1EC677", "chime.com"), "robinhood": ("Robinhood", "#00C805", "robinhood.com"),
    "td": ("TD Canada Trust", "#34A853", "td.com"), "wealthsimple": ("Wealthsimple", "#32302F", "wealthsimple.com"), "eq": ("EQ Bank", "#C8102E", "eqbank.ca"),
    "huntington": ("Huntington", "#628011", "huntington.com"),
}
CHECKING_BANK = {"maya": "chase", "diego": "capitalone", "priya": "td", "sam": "huntington"}

# How much of each month's statement the household's autopay actually pays. Full payment is the quiet
# ideal; Diego carries a slice of every statement, which is why his check-up has something real to say.
PAYMENT_RATIO = {"maya": 1.0, "diego": 0.3, "priya": 1.0, "sam": 0.72}


def market_history(current_cents: int, as_of: date, seed: str, days: int = 400, drift: float = 0.00035, vol: float = 0.0085) -> list[dict]:
    """A plausible daily value path for an investment account that ends at today's balance."""
    rng = random.Random(seed)
    vals = [float(current_cents)]
    for _ in range(days):
        r = rng.gauss(drift, vol)
        vals.append(vals[-1] / (1 + r))
    vals.reverse()
    start = as_of - timedelta(days=days)
    return [{"date": (start + timedelta(days=i)).isoformat(), "balance_cents": int(round(v))} for i, v in enumerate(vals)]


def build(persona_id: str, as_of: date | None = None) -> dict:
    p = synthetic.PERSONAS[persona_id]
    as_of = as_of or clock.today()
    checking_txns = synthetic.generate(persona_id, as_of)
    rng = random.Random(f"card:{persona_id}:{as_of.isoformat()}")
    home = CHECKING_BANK[persona_id]
    accounts = [{"id": f"{persona_id}-checking", "name": "Chequing" if p.country == "CA" else ("Total Checking" if home == "chase" else "Asterisk-Free Checking" if home == "huntington" else "360 Checking"), "mask": "0042",
                 "type": "depository", "subtype": "checking", "balance_cents": checking_txns[-1].balance_cents if checking_txns else 0, "available_cents": None,
                 "limit_cents": None, "currency": p.currency, "institution_id": f"demo-{home}"}]
    txns = []
    for t in checking_txns:
        cat, sub = money.categorize(t.description, t.amount_cents)
        txns.append({"id": t.id, "account_id": f"{persona_id}-checking", "date": t.date.isoformat(), "name": t.description, "merchant": None,
                     "amount_cents": t.amount_cents, "category": cat, "subcategory": sub, "pending": False})

    start = checking_txns[0].date if checking_txns else as_of - timedelta(days=365)
    card: list[dict] = []
    d, i = start, 0
    while d <= as_of:
        for name, cat, lo, hi, prob in CARD_MERCHANTS[persona_id]:
            if rng.random() < prob:
                card.append((d, name, -int(rng.uniform(lo, hi) * 100), cat))
        for name, cat, old, new, dom in SUBSCRIPTIONS[persona_id]:
            if d.day == dom:
                # The new price covers the three latest charges, counted from the last charge rather than the
                # calendar month. The price alert needs two POSTED charges at the new price; early in a month
                # "this month and last" held only one, and a fresh charge stays pending for a couple of days.
                last_month = as_of.month - (1 if as_of.day <= dom else 0)
                charges_ago = (as_of.year - d.year) * 12 + last_month - d.month
                card.append((d, name, -int(round((new if charges_ago <= 2 else old) * 100)), cat))
        d += timedelta(days=1)
    card.sort()
    # Autopay pays the previous month's statement on the 20th. Not every household clears it in full:
    # PAYMENT_RATIO is the share of the statement that gets paid — Maya and Priya pay in full, Diego
    # pays most of it and carries the rest, which is what the interest on his card is honest arithmetic on.
    by_month: dict[str, int] = {}
    for d, _, cents, _ in card:
        by_month[d.isoformat()[:7]] = by_month.get(d.isoformat()[:7], 0) - cents
    rows = [(d, n, c, cat) for d, n, c, cat in card]
    ratio = PAYMENT_RATIO[persona_id]
    carried = 0
    for ym, total in sorted(by_month.items()):
        y, m = map(int, ym.split("-"))
        pay = date(y + (m == 12), m % 12 + 1, 20)
        if pay <= as_of:
            statement = total + carried
            paid = int(statement * ratio) if ratio < 1 else statement
            rows.append((pay, "AUTOPAY PAYMENT - THANK YOU", paid, "LOAN_PAYMENTS"))
            carried = statement - paid
            # Interest on what carries: the card's APR as a monthly charge, in integer cents.
            if carried > 0 and ratio < 1:
                card_apr = next((ex.get("apr") for _k, _n, t, _s, _m2, b, lim, _i, ex in OTHER_ACCOUNTS[persona_id] if t == "credit" and b is None), None)
                if card_apr:
                    interest = round(carried * card_apr / 100 / 12)
                    if interest >= 100:
                        iday = pay + timedelta(days=4)
                        if iday <= as_of:
                            rows.append((iday, "PURCHASE INTEREST CHARGE", -interest, "BANK_FEES"))
    rows.sort()
    card_balance = -sum(c for _, _, c, _ in rows)
    for d, name, cents, cat in rows:
        i += 1
        txns.append({"id": f"{persona_id}-card-{i:04d}", "account_id": f"{persona_id}-card", "date": d.isoformat(), "name": name, "merchant": name if cat != "LOAN_PAYMENTS" else None,
                     "amount_cents": cents, "category": cat, "subcategory": "LOAN_PAYMENTS_CREDIT_CARD_PAYMENT" if cat == "LOAN_PAYMENTS" else None, "pending": (as_of - d).days <= 2})
        if cat == "LOAN_PAYMENTS":
            # Money leaves the checking side on the same day: a real bank feed shows both legs of a
            # card payment, and the close's residual arithmetic only reconciles when it does. Missing
            # the debit here once made cash appear from nowhere every month.
            txns.append({"id": f"{persona_id}-chk-{i:04d}", "account_id": f"{persona_id}-checking", "date": d.isoformat(),
                         "name": name, "merchant": None, "amount_cents": -cents, "category": cat,
                         "subcategory": "LOAN_PAYMENTS_CREDIT_CARD_PAYMENT", "pending": False})

    # A household's card balance lives on its cards together: when there is more than one, the spend
    # concentrates on the first (the everyday card) and the rest sits where a balance transfer left it.
    shared = [i for i, a in enumerate(OTHER_ACCOUNTS[persona_id]) if a[5] is None]
    weights = [60, 40][: len(shared)] or [100]
    weights = [w * 100 // sum(weights) for w in weights]
    shares = {i: card_balance * w // 100 for i, w in zip(shared, weights, strict=True)}
    for idx, (key, name, typ, sub, mask, bal, limit, inst_key, extra) in enumerate(OTHER_ACCOUNTS[persona_id]):
        balance = shares.get(idx, card_balance) if bal is None else bal
        acct = {"id": f"{persona_id}-{key}", "name": name, "mask": mask, "type": typ, "subtype": sub,
                "balance_cents": balance, "available_cents": None, "limit_cents": limit, "currency": p.currency,
                "institution_id": f"demo-{inst_key}", **{k: v for k, v in extra.items()}}
        if typ == "investment":
            acct["history"] = market_history(acct["balance_cents"], as_of, f"{persona_id}:{key}:{as_of.isoformat()}")
        accounts.append(acct)
    used = list(dict.fromkeys(a["institution_id"] for a in accounts))
    inst = []
    for iid in used:
        name, color, site = INSTITUTIONS[iid.removeprefix("demo-")]
        inst.append({"id": iid, "name": name, "color": color, "website": site, "accounts": sum(1 for a in accounts if a["institution_id"] == iid)})
    return {"accounts": accounts, "transactions": txns, "institutions": inst, "currency": p.currency, "as_of": as_of}
