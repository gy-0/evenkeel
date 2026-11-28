from datetime import date, timedelta

from plainsight import households, money
from plainsight import overview


def _acct(id, currency="USD", subtype="checking", balance=100_000):
    return {"id": id, "name": id, "mask": None, "type": "depository", "subtype": subtype, "balance_cents": balance,
            "available_cents": None, "limit_cents": None, "currency": currency}


def _txn(id, acct, d, cents, name):
    cat, sub = money.categorize(name, cents)
    return {"id": id, "account_id": acct, "date": d.isoformat(), "name": name, "merchant": None, "amount_cents": cents,
            "category": cat, "subcategory": sub, "pending": False}


def test_other_currency_accounts_are_listed_but_not_summed():
    accts = [_acct("us", "USD"), _acct("us2", "USD"), _acct("ca", "CAD", balance=500_000)]
    o = overview.build(accts, [], [], money.primary_currency(accts), date(2026, 11, 22))
    assert o["currency"] == "USD" and o["other_currencies"] == ["CAD"]
    assert o["net_worth"]["assets_cents"] == 200_000
    assert {a["id"] for a in o["accounts"]} == {"us", "us2", "ca"}


def test_reserved_cash_is_not_spendable():
    accts = [_acct("chk"), _acct("cd", subtype="cd"), {**_acct("tax", subtype="savings"), "name": "Tax savings"}]
    o = overview.build(accts, [], [], "USD", date(2026, 11, 22))
    assert o["cash"]["available_cents"] == 100_000 and o["cash"]["reserved_cents"] == 200_000


def test_weekly_bills_count_every_occurrence_in_30_days():
    today = date(2026, 11, 22)
    txns = [_txn(f"g{i}", "chk", today - timedelta(days=7 * i), -2_000, "WEEKLY GYM") for i in range(1, 9)]
    o = overview.build([_acct("chk")], txns, [], "USD", today)
    gym = [u for u in o["upcoming"] if u["merchant"] == "WEEKLY GYM"]
    assert len(gym) == 5 and o["cash"]["due_30_cents"] == 10_000


def test_smoothing_rows_ignore_the_activity_cap():
    h = households.build("maya", date(2026, 11, 22))
    extra = [_txn(f"c{i}", "maya-card", date(2026, 11, 20), -100, "COFFEE") for i in range(2000)]
    o = overview.build(h["accounts"], h["transactions"] + extra, h["institutions"], "USD", date(2026, 11, 22))
    checking = [t for t in h["transactions"] if t["account_id"] == "maya-checking"]
    assert len(o["transactions"]) == 1500 and len(o["smoothing_rows"]) == len(checking)


def test_price_change_needs_only_one_earlier_charge():
    today = date(2026, 11, 22)
    amounts = [-1549, -1799, -1799]
    txns = [_txn(f"n{i}", "chk", today - timedelta(days=30 * (3 - i)), a, "NETFLIX") for i, a in enumerate(amounts)]
    rec = money.recurring(overview.build([_acct("chk")], txns, [], "USD", today)["transactions"], today)
    assert rec and rec[0]["price_change"] == {"from_cents": 1549, "to_cents": 1799, "date": txns[1]["date"]}


def test_card_autopay_and_refunds_match_cash_flow():
    today = date(2026, 11, 22)
    card = {**_acct("card", subtype="credit card", balance=0), "type": "credit", "limit_cents": 500_000}
    txns = [
        _txn("a", "chk", date(2026, 11, 3), -10_000, "TRADER JOE'S MARKET"),
        _txn("b", "card", date(2026, 11, 5), -50_000, "UNITED AIRLINES"),
        _txn("c", "card", date(2026, 11, 8), 50_000, "UNITED AIRLINES REFUND"),
        {**_txn("d", "card", date(2026, 11, 19), 207_850, "AUTOMATIC PAYMENT - THANK"), "category": "LOAN_PAYMENTS", "subcategory": "LOAN_PAYMENTS_OTHER_PAYMENT"},
        {**_txn("e", "chk", date(2026, 11, 19), -207_850, "AUTOMATIC PAYMENT - THANK"), "category": "LOAN_PAYMENTS", "subcategory": "LOAN_PAYMENTS_OTHER_PAYMENT"},
    ]
    o = overview.build([_acct("chk"), card], txns, [], "USD", today)
    nov = o["cash_flow"][-1]
    assert nov["spending_cents"] == 10_000 == o["spending"]["total_cents"]


def test_bill_monthly_total_uses_the_current_price():
    today = date(2026, 11, 22)
    amounts = [-1000, -1000, -1500, -1500]
    txns = [_txn(f"p{i}", "chk", today - timedelta(days=30 * (4 - i)), a, "PLANET FITNESS") for i, a in enumerate(amounts)]
    o = overview.build([_acct("chk")], txns, [], "USD", today)
    assert o["recurring"][0]["monthly_cents"] == 1500 and not o["recurring"][0]["variable"]


def test_mortgage_autopay_is_spending_not_a_card_transfer():
    t = {**_txn("m", "chk", date(2026, 11, 1), -150_000, "MORTGAGE AUTOMATIC PAYMENT"), "category": "LOAN_PAYMENTS"}
    assert money.counts_as_flow(t)


def test_one_bigger_grocery_trip_is_not_a_price_change():
    today = date(2026, 11, 22)
    amounts = [-5000, -5000, -6000]
    txns = [_txn(f"t{i}", "chk", today - timedelta(days=7 * (3 - i)), a, "TRADER JOE'S MARKET") for i, a in enumerate(amounts)]
    o = overview.build([_acct("chk")], txns, [], "USD", today)
    assert not any(r["merchant"] == "TRADER JOE'S MARKET" for r in o["recurring"])


def test_paycheck_uses_the_checking_currency():
    today = date(2026, 11, 22)
    card = {**_acct("cc", "CAD", subtype="credit card", balance=0), "type": "credit"}
    inv = {**_acct("tfsa", "CAD", subtype="tfsa"), "type": "investment"}
    txns = [_txn("p", "chk", today, 100_000, "STRIPE PAYOUT")]
    o = overview.build([_acct("chk", "USD"), card, inv], txns, [], money.primary_currency([_acct("chk"), card, inv]), today)
    assert o["currency"] == "CAD" and o["smoothing_currency"] == "USD" and len(o["smoothing_rows"]) == 1


def test_generic_autopay_paired_with_card_credit_is_a_transfer():
    today = date(2026, 11, 22)
    card = {**_acct("cc", subtype="credit card", balance=0), "type": "credit"}
    leg = lambda i, a, amt: {**_txn(i, a, today - timedelta(days=3), amt, "AUTOMATIC PAYMENT"), "category": "LOAN_PAYMENTS", "subcategory": "LOAN_PAYMENTS_OTHER_PAYMENT"}
    other = {**_txn("loan", "chk", today - timedelta(days=2), -30_000, "AUTOMATIC PAYMENT"), "category": "LOAN_PAYMENTS", "subcategory": "LOAN_PAYMENTS_OTHER_PAYMENT"}
    txns = [leg("d", "chk", -50_000), leg("c", "cc", 50_000), other]
    overview.build([_acct("chk"), card], txns, [], "USD", today)
    by = {t["id"]: t for t in txns}
    assert not money.counts_as_flow(by["d"]) and not money.counts_as_flow(by["c"]) and money.counts_as_flow(by["loan"])


def test_paycheck_prefers_the_currency_with_enough_history():
    today = date(2026, 11, 22)
    txns = [_txn(f"c{i}", "cad", today - timedelta(days=14 * i), 100_000, "STRIPE PAYOUT") for i in range(13)]
    txns.append(_txn("u", "usd", today - timedelta(days=5), 100_000, "STRIPE PAYOUT"))
    o = overview.build([_acct("cad", "CAD"), _acct("usd", "USD")], txns, [], "USD", today)
    assert o["smoothing_currency"] == "CAD"


def test_monthly_total_follows_the_latest_charge():
    today = date(2026, 11, 22)
    amounts = [-1000, -1000, -1500]
    txns = [{**_txn(f"s{i}", "chk", today - timedelta(days=30 * (2 - i) + 1), a, "STREAMCO"), "category": "ENTERTAINMENT"} for i, a in enumerate(amounts)]
    o = overview.build([_acct("chk")], txns, [], "USD", today)
    r = next(r for r in o["recurring"] if r["merchant"] == "STREAMCO")
    assert r["monthly_cents"] == 1500 and r["price_change"] is None


def test_known_card_payment_keeps_its_credit_from_an_unrelated_loan():
    today = date(2026, 11, 22)
    card = {**_acct("cc", subtype="credit card", balance=0), "type": "credit"}
    loan = lambda i, a, days, amt, name: {**_txn(i, a, today - timedelta(days=days), amt, name), "category": "LOAN_PAYMENTS", "subcategory": "LOAN_PAYMENTS_OTHER_PAYMENT"}
    txns = [loan("known", "chk", 3, -50_000, "CARD PAYMENT"), loan("credit", "cc", 3, 50_000, "PAYMENT THANK YOU"),
            loan("other", "chk", 2, -50_000, "AUTOMATIC PAYMENT")]
    overview.build([_acct("chk"), card], txns, [], "USD", today)
    by = {t["id"]: t for t in txns}
    assert not money.counts_as_flow(by["known"]) and money.counts_as_flow(by["other"])


def test_variable_utility_keeps_its_average_after_a_spike():
    today = date(2026, 11, 22)
    amounts = [-10_000, -12_000, -9_000, -10_000, -10_000, -15_000]
    n = len(amounts)
    txns = [{**_txn(f"p{i}", "chk", today - timedelta(days=30 * (n - 1 - i) + 1), a, "CITY POWER"), "category": "RENT_AND_UTILITIES"}
            for i, a in enumerate(amounts)]
    o = overview.build([_acct("chk")], txns, [], "USD", today)
    r = next(r for r in o["recurring"] if r["merchant"] == "CITY POWER")
    assert r["variable"] and r["monthly_cents"] == round((10_000 + 10_000 + 15_000) / 3)


def _cat(t, category):
    t["category"] = category
    return t


def test_monthly_bill_keeps_its_day_of_month():
    """Rent on the 1st is next due on the 1st, not 30 or 31 days after the last one."""
    txns = [_txn(f"r{i}", "chk", date(2026, m, 1), -185_000, "RIVERSIDE PROPERTY RENT") for i, m in enumerate(range(6, 12))]
    r = money.recurring(txns, date(2026, 11, 23))[0]
    assert r["next_date"] == "2026-12-01"


def test_end_of_month_billing_clamps_to_short_months():
    days = [date(2026, 8, 31), date(2026, 9, 30), date(2026, 10, 31), date(2026, 11, 30)]
    txns = [_txn(f"s{i}", "chk", d, -1_500, "Netflix") for i, d in enumerate(days)]
    r = money.recurring(txns, date(2026, 12, 1))[0]
    assert r["next_date"] == "2026-12-31"
    assert money.next_charge(r, date(2027, 1, 31)) == date(2027, 2, 28)


def test_quarterly_and_yearly_charges_are_found():
    q = [_txn(f"q{i}", "chk", d, -30_000, "STATE FARM HOME") for i, d in enumerate([date(2026, 2, 10), date(2026, 5, 10), date(2026, 8, 10), date(2026, 11, 10)])]
    y = [_txn(f"y{i}", "chk", d, -13_900, "Amazon Prime") for i, d in enumerate([date(2025, 3, 4), date(2026, 3, 4)])]
    got = {r["merchant"]: r for r in money.recurring(q + y, date(2026, 11, 23))}
    assert got["STATE FARM HOME"]["cadence"] == "quarterly" and got["STATE FARM HOME"]["next_date"] == "2027-02-10"
    assert got["STATE FARM HOME"]["monthly_cents"] == 10_000
    assert got["Amazon Prime"]["cadence"] == "yearly" and got["Amazon Prime"]["next_date"] == "2027-03-04"
    assert got["Amazon Prime"]["kind"] == "subscription"


def test_gym_membership_is_a_subscription():
    txns = [_cat(_txn(f"g{i}", "chk", date(2026, m, 17), -1_500, "Planet Fitness"), "PERSONAL_CARE") for i, m in enumerate(range(6, 12))]
    assert money.recurring(txns, date(2026, 11, 23))[0]["kind"] == "subscription"


def test_estimated_tax_follows_the_irs_calendar():
    days = [date(2026, 1, 15), date(2026, 4, 15), date(2026, 6, 15), date(2026, 9, 15)]
    txns = [_cat(_txn(f"t{i}", "chk", d, -410_000, "IRS USATAXPYMT EFTPS"), "GOVERNMENT_AND_NON_PROFIT") for i, d in enumerate(days)]
    r = money.recurring(txns, date(2026, 11, 23))[0]
    assert r["kind"] == "tax" and r["next_date"] == "2027-01-15"
    assert r["monthly_cents"] == round(410_000 * 4 / 12)


def test_a_weekly_coffee_is_a_habit_not_a_bill():
    txns = [_cat(_txn(f"c{i}", "chk", date(2026, 9, 1) + timedelta(days=7 * i), -550, "Stumptown Coffee"), "FOOD_AND_DRINK") for i in range(10)]
    assert money.recurring(txns, date(2026, 11, 10)) == []


def test_plaid_streams_fill_in_what_short_history_cannot_show():
    txns = [_txn("n1", "chk", date(2026, 11, 6), -1_799, "Netflix")]
    streams = [
        {"stream_id": "s1", "account_id": "chk", "merchant_name": "Netflix", "description": "NETFLIX", "frequency": "MONTHLY", "is_active": True,
         "status": "MATURE", "last_date": "2026-11-06", "last_amount": {"amount": 17.99}, "average_amount": {"amount": 17.99},
         "personal_finance_category": {"primary": "ENTERTAINMENT", "detailed": "ENTERTAINMENT_TV_AND_MOVIES"}, "transaction_ids": ["n1"]},
        {"stream_id": "s2", "account_id": "chk", "merchant_name": "Chase card", "frequency": "MONTHLY", "is_active": True, "status": "MATURE",
         "last_date": "2026-11-10", "last_amount": {"amount": 500}, "personal_finance_category": {"primary": "LOAN_PAYMENTS", "detailed": "LOAN_PAYMENTS_CREDIT_CARD_PAYMENT"}},
        {"stream_id": "s3", "account_id": "chk", "merchant_name": "Old Gym", "frequency": "MONTHLY", "is_active": False, "status": "TOMBSTONED",
         "last_date": "2026-05-01", "last_amount": {"amount": 30}, "personal_finance_category": {"primary": "PERSONAL_CARE"}},
    ]
    o = overview.build([_acct("chk")], txns, [{"id": "i", "name": "Bank"}], "USD", date(2026, 11, 23), streams)
    assert [(r["merchant"], r["kind"], r["next_date"], r["source"]) for r in o["recurring"]] == [("Netflix", "subscription", "2026-12-06", "plaid")]
    assert [u["merchant"] for u in o["upcoming"]] == ["Netflix"]


def test_subscriptions_carry_a_manage_link():
    from plainsight import merchants
    n = merchants.info("NETFLIX.COM 866-579-7172")
    assert n["manage_url"].startswith("https://www.netflix.com/") and n["website"] == "https://netflix.com" and n["phone"]
    pge = merchants.info("PORTLAND GENERAL ELECTRIC")
    assert pge["manage_url"] == "https://portlandgeneral.com/auth/sign-in" and pge["phone"] == "1-800-542-8818"
    duo = merchants.info("DUOLINGO SUPER")
    assert duo["manage_url"] == "https://www.duolingo.com/settings/super" and "app store" in duo["tip"]
    unknown = merchants.info("LOCAL YOGA STUDIO")
    assert unknown["manage_url"] is None and "cancel" in unknown["search_url"]
    h = households.build("maya")
    o = overview.build(h["accounts"], h["transactions"], h["institutions"], h["currency"], h["as_of"])
    assert all("merchant_info" in r for r in o["recurring"])
