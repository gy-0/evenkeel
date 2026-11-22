"""Demo households in the same shape as aggregated Plaid data. Checking history comes from `synthetic`, so the
income-smoothing numbers match the standalone demo exactly."""
from __future__ import annotations

import random
from datetime import date, timedelta

from . import money, synthetic

CARD_MERCHANTS = {
    "maya": [("Trader Joe's", "FOOD_AND_DRINK", 30, 90, 0.18), ("Ava Gene's", "FOOD_AND_DRINK", 40, 120, 0.06), ("Uber", "TRANSPORTATION", 12, 35, 0.08),
             ("Amazon", "GENERAL_MERCHANDISE", 15, 120, 0.12), ("REI", "GENERAL_MERCHANDISE", 40, 180, 0.02), ("Alaska Airlines", "TRAVEL", 180, 420, 0.008)],
    "diego": [("Taco Bell", "FOOD_AND_DRINK", 8, 18, 0.12), ("Walgreens", "MEDICAL", 8, 30, 0.04), ("Target", "GENERAL_MERCHANDISE", 15, 70, 0.06)],
    "priya": [("Uber Eats", "FOOD_AND_DRINK", 25, 70, 0.1), ("Amazon.ca", "GENERAL_MERCHANDISE", 20, 140, 0.12), ("Air Canada", "TRAVEL", 250, 600, 0.006),
              ("Winners", "GENERAL_MERCHANDISE", 30, 110, 0.05)],
}
SUBSCRIPTIONS = {
    "maya": [("Netflix", "ENTERTAINMENT", 15.49, 17.99, 6), ("Spotify", "ENTERTAINMENT", 11.99, 11.99, 14), ("ChatGPT Plus", "GENERAL_SERVICES", 20, 20, 21), ("iCloud+", "GENERAL_SERVICES", 2.99, 2.99, 27)],
    "diego": [("Spotify", "ENTERTAINMENT", 11.99, 11.99, 3), ("Planet Fitness", "PERSONAL_CARE", 10, 15, 17)],
    "priya": [("Netflix", "ENTERTAINMENT", 16.49, 18.99, 5), ("Crave", "ENTERTAINMENT", 9.99, 9.99, 12), ("Google One", "GENERAL_SERVICES", 3.99, 3.99, 23), ("GoodLife Fitness", "PERSONAL_CARE", 64.99, 64.99, 2)],
}
OTHER_ACCOUNTS = {
    "maya": [("savings", "Tax savings", "depository", "savings", "4412", 1840000, None), ("card", "Sapphire Preferred", "credit", "credit card", "8821", 0, 1200000),
             ("sep", "SEP IRA", "investment", "ira", "3307", 3215000, None), ("student", "Federal student loan", "loan", "student", "0915", 1420000, None)],
    "diego": [("card", "Secured Visa", "credit", "credit card", "5520", 0, 100000), ("auto", "Auto loan", "loan", "auto", "7731", 980000, None)],
    "priya": [("tfsa", "TFSA", "investment", "tfsa", "6610", 2140000, None), ("rrsp", "RRSP", "investment", "rrsp", "6611", 4630000, None),
              ("card", "Cash Back Visa", "credit", "credit card", "3304", 0, 1000000), ("auto", "TD Auto Finance", "loan", "auto", "9902", 1410000, None)],
}
BANKS = {"maya": ("Chase", "#117ACA"), "diego": ("Capital One", "#004977"), "priya": ("TD Canada Trust", "#34A853")}


def build(persona_id: str, as_of: date | None = None) -> dict:
    p = synthetic.PERSONAS[persona_id]
    as_of = as_of or date.today()
    checking_txns = synthetic.generate(persona_id, as_of)
    rng = random.Random(f"card:{persona_id}:{as_of.isoformat()}")
    bank, color = BANKS[persona_id]
    accounts = [{"id": f"{persona_id}-checking", "name": "Chequing" if p.country == "CA" else "Checking", "mask": "0042", "type": "depository",
                 "subtype": "checking", "balance_cents": checking_txns[-1].balance_cents if checking_txns else 0, "available_cents": None, "limit_cents": None, "currency": p.currency}]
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
                months_ago = (as_of.year - d.year) * 12 + as_of.month - d.month
                card.append((d, name, -int(round((new if months_ago <= 1 else old) * 100)), cat))
        d += timedelta(days=1)
    card.sort()
    # Autopay clears the previous month's statement on the 20th; what is left is this cycle's balance.
    by_month: dict[str, int] = {}
    for d, _, cents, _ in card:
        by_month[d.isoformat()[:7]] = by_month.get(d.isoformat()[:7], 0) - cents
    rows = [(d, n, c, cat) for d, n, c, cat in card]
    for ym, total in by_month.items():
        y, m = map(int, ym.split("-"))
        pay = date(y + (m == 12), m % 12 + 1, 20)
        if pay <= as_of:
            rows.append((pay, "AUTOPAY PAYMENT - THANK YOU", total, "LOAN_PAYMENTS"))
    card_balance = -sum(c for _, _, c, _ in rows)
    for d, name, cents, cat in rows:
        i += 1
        txns.append({"id": f"{persona_id}-card-{i:04d}", "account_id": f"{persona_id}-card", "date": d.isoformat(), "name": name, "merchant": name if cat != "LOAN_PAYMENTS" else None,
                     "amount_cents": cents, "category": cat, "subcategory": "LOAN_PAYMENTS_CREDIT_CARD_PAYMENT" if cat == "LOAN_PAYMENTS" else None, "pending": d == as_of})

    for key, name, typ, sub, mask, bal, limit in OTHER_ACCOUNTS[persona_id]:
        accounts.append({"id": f"{persona_id}-{key}", "name": name, "mask": mask, "type": typ, "subtype": sub,
                         "balance_cents": card_balance if key == "card" else bal, "available_cents": None, "limit_cents": limit, "currency": p.currency})
    inst = [{"id": f"demo-{persona_id}", "name": bank, "color": color, "accounts": len(accounts)}]
    return {"accounts": accounts, "transactions": txns, "institutions": inst, "currency": p.currency, "as_of": as_of}
