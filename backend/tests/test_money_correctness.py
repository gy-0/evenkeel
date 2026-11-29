"""Money correctness: cadences that follow the calendar, stale streams, spendable cash, currencies kept apart,
one definition of spending and income, and one way of rounding an average. Integer cents throughout."""
from datetime import date, timedelta

import pytest

from plainsight import digest, households, money, plan, review
from plainsight import overview
from plainsight import safe


def _acct(id, currency="USD", subtype="checking", balance=100_000, available=None, name=None):
    return {"id": id, "name": name or id, "mask": None, "type": "depository", "subtype": subtype, "balance_cents": balance,
            "available_cents": available, "limit_cents": None, "currency": currency}


def _txn(id, acct, d, cents, name, category="GENERAL_SERVICES", sub=None, pending=False):
    return {"id": id, "account_id": acct, "date": d.isoformat() if isinstance(d, date) else d, "name": name, "merchant": None,
            "amount_cents": cents, "category": category, "subcategory": sub, "pending": pending}


# --- B1: twice-a-month bills follow their two calendar days -------------------------------------------------------

def test_a_bill_on_the_1st_and_15th_is_twice_a_month_not_every_two_weeks():
    days = [date(2026, 8, 1), date(2026, 8, 15), date(2026, 9, 1), date(2026, 9, 15)]
    txns = [_txn(f"d{i}", "chk", d, -10_000, "RIVER DAYCARE") for i, d in enumerate(days)]
    rec = money.recurring(txns, date(2026, 9, 30))
    assert len(rec) == 1
    r = rec[0]
    assert r["cadence"] == "twice a month"
    assert r["next_date"] == "2026-10-01"
    assert r["monthly_cents"] == 20_000
    assert r["days_of_month"] == [1, 15]
    # Every later charge lands on one of the two days, never drifting through the month.
    d, seen = date(2026, 9, 15), []
    for _ in range(6):
        d = money.next_charge(r, d)
        seen.append(d.isoformat())
    assert seen == ["2026-10-01", "2026-10-15", "2026-11-01", "2026-11-15", "2026-12-01", "2026-12-15"]


def test_twice_a_month_bills_are_counted_on_their_real_days_in_the_next_30():
    days = [date(2026, 8, 1), date(2026, 8, 15), date(2026, 9, 1), date(2026, 9, 15)]
    txns = [_txn(f"d{i}", "chk", d, -10_000, "RIVER DAYCARE") for i, d in enumerate(days)]
    o = overview.build([_acct("chk")], txns, [], "USD", date(2026, 9, 30))
    assert [u["next_date"] for u in o["upcoming"]] == ["2026-10-01", "2026-10-15"]
    assert o["cash"]["due_30_cents"] == 20_000
    assert review.YEARLY_MULT[o["recurring"][0]["cadence"]] == 24


def test_a_true_fortnightly_bill_stays_every_two_weeks():
    start = date(2026, 7, 3)
    txns = [_txn(f"f{i}", "chk", start + timedelta(days=14 * i), -4_000, "CITY CLEANERS") for i in range(8)]
    rec = money.recurring(txns, date(2026, 10, 12))
    assert [(r["cadence"], r["next_date"]) for r in rec] == [("every 2 weeks", "2026-10-23")]
    assert "days_of_month" not in rec[0]
    # Four charges, every gap exactly two weeks, that happen to sit near the same two days: still a fortnight.
    few = [_txn(f"g{i}", "chk", date(2026, 4, 3) + timedelta(days=14 * i), -4_000, "CITY CLEANERS") for i in range(4)]
    assert [r["cadence"] for r in money.recurring(few, date(2026, 5, 20))] == ["every 2 weeks"]


def test_the_15th_and_the_last_day_is_twice_a_month_through_short_months():
    days = [date(2026, 1, 15), date(2026, 1, 31), date(2026, 2, 13), date(2026, 2, 28), date(2026, 3, 13), date(2026, 3, 31), date(2026, 4, 15)]
    txns = [_txn(f"p{i}", "chk", d, -50_000, "NORTHSIDE NANNY") for i, d in enumerate(days)]   # the 15th moves to Friday on weekends
    r = money.recurring(txns, date(2026, 4, 20))[0]
    assert r["cadence"] == "twice a month" and r["days_of_month"] == [15, 31] and r["monthly_cents"] == 100_000
    assert r["next_date"] == "2026-04-30"                         # the last day of a 30-day month
    assert money.next_charge(r, date(2026, 4, 30)) == date(2026, 5, 15)
    assert money.next_charge(r, date(2027, 2, 15)) == date(2027, 2, 28)


def test_twice_a_month_survives_weekend_shifts_and_never_predicts_a_charge_days_after_the_last():
    # The 15th and the last day, paid on the Friday before when the day falls on a weekend (Feb 13, Feb 27, Mar 13, May 29).
    days = [date(2026, 2, 13), date(2026, 2, 27), date(2026, 3, 13), date(2026, 3, 31), date(2026, 4, 15), date(2026, 4, 30),
            date(2026, 5, 15), date(2026, 5, 29)]
    txns = [_txn(f"p{i}", "chk", d, -50_000, "NORTHSIDE NANNY") for i, d in enumerate(days)]
    r = money.recurring(txns, date(2026, 5, 29))[0]
    assert r["cadence"] == "twice a month" and r["days_of_month"] == [15, 31]
    # May 29 was the end-of-May charge paid early: the next one is Jun 15, not a second charge on May 31.
    assert r["next_date"] == "2026-06-15"
    # A charge on the 1st and 15th that posts a day or two late on weekends is still the 1st and the 15th.
    late = [date(2026, 7, 1), date(2026, 7, 15), date(2026, 8, 3), date(2026, 8, 17), date(2026, 9, 1), date(2026, 9, 15)]
    r = money.recurring([_txn(f"q{i}", "chk", d, -10_000, "RIVER DAYCARE") for i, d in enumerate(late)], date(2026, 9, 20))[0]
    assert (r["cadence"], r["days_of_month"], r["next_date"]) == ("twice a month", [1, 15], "2026-10-01")


def test_a_fortnight_with_one_shifted_date_is_not_mistaken_for_twice_a_month():
    start = date(2026, 6, 5)
    days = [start + timedelta(days=14 * i) for i in range(9)]
    days[4] -= timedelta(days=1)                                   # one holiday shift
    rec = money.recurring([_txn(f"f{i}", "chk", d, -4_000, "CITY CLEANERS") for i, d in enumerate(days)], days[-1])
    assert [r["cadence"] for r in rec] == ["every 2 weeks"] and rec[0]["next_date"] == (days[-1] + timedelta(days=14)).isoformat()


def test_a_semi_monthly_paycheck_is_predicted_on_its_calendar_days():
    h = households.build("priya", date(2026, 11, 27))             # paid on the 15th and the last day of the month
    o = overview.build(h["accounts"], h["transactions"], h["institutions"], h["currency"], h["as_of"])
    home = [t for t in o["transactions"] if t["currency"] == o["currency"] and not t.get("pending")]
    pays = plan.paychecks(home, date(2026, 11, 27))
    assert [(p["cadence"], p["next_date"]) for p in pays] == [("twice a month", "2026-11-30")]
    assert money.next_charge(pays[0], date(2026, 12, 15)) == date(2026, 12, 31)
    pattern = next(p for p in plan.deposit_patterns(home, date(2026, 11, 27)) if "Maple" in p["source"])
    assert pattern["cadence"] == "twice a month" and pattern["next_date"] == "2026-11-30"
    # Ask says the same thing in both languages.
    from plainsight import ask
    assert "twice a month" in ask.answer("when do I get paid?", o, use_llm=False)["answer"]
    assert "每月两次" in ask.answer("我什么时候发工资？", o, use_llm=False)["answer"]


# --- B2: a yearly stream that skipped its year is no longer predicted ----------------------------------------------

def _stream(sid, last_date, **extra):
    return {"stream_id": sid, "account_id": "chk", "merchant_name": sid, "description": sid.upper(), "frequency": "ANNUALLY", "is_active": True,
            "status": "MATURE", "last_date": last_date, "last_amount": {"amount": 120.0}, "average_amount": {"amount": 120.0},
            "personal_finance_category": {"primary": "GENERAL_SERVICES", "detailed": "GENERAL_SERVICES_OTHER_GENERAL_SERVICES"}, "transaction_ids": [], **extra}


def test_a_yearly_stream_that_missed_its_year_is_not_predicted():
    as_of = date(2026, 11, 27)
    streams = [_stream("Lapsed Domain", "2025-02-01", predicted_next_date="2027-02-01"),   # 2026's charge never came
               _stream("Car Registration", "2026-02-01"),                                     # paid this year
               _stream("Late Renewal", "2025-11-10")]                                         # due again about now: inside the grace
    rec = {r["merchant"]: r for r in money.from_plaid_streams(streams, [], as_of)}
    assert "Lapsed Domain" not in rec
    assert rec["Car Registration"]["next_date"] == "2027-02-01"
    assert "Late Renewal" in rec
    o = overview.build([_acct("chk")], [], [{"id": "i", "name": "Bank"}], "USD", as_of, streams)
    assert "Lapsed Domain" not in [r["merchant"] for r in o["recurring"]]


def test_monthly_streams_keep_their_grace():
    monthly = {**_stream("Gym", "2026-10-10"), "frequency": "MONTHLY"}     # 48 days: one interval and a bit, still expected
    gone = {**_stream("Old Gym", "2026-09-20"), "frequency": "MONTHLY"}    # 68 days: two charges missed
    rec = [r["merchant"] for r in money.from_plaid_streams([monthly, gone], [], date(2026, 11, 27))]
    assert rec == ["Gym"]


# --- B3: idle-cash advice counts spendable cash, as safe to spend does --------------------------------------------

def _idle(accounts, essentials=100_000):
    o = overview.build(accounts, [], [], "USD", date(2026, 11, 27))
    return o, review._idle_cash(o, essentials)


def test_idle_cash_never_counts_money_held_by_pending_payments():
    o, idle = _idle([_acct("chk", balance=1_000_000, available=100_000)])
    assert o["cash"]["available_cents"] == 100_000
    assert idle["checking_cents"] == 100_000 and idle["excess_cents"] == 0 and idle["missed_yearly_cents"] == 0
    assert idle["accounts"][0]["balance_cents"] == 1_000_000 and idle["accounts"][0]["spendable_cents"] == 100_000


def test_idle_cash_never_counts_an_overdraft_line():
    o, idle = _idle([_acct("chk", balance=100_000, available=600_000)])
    assert idle["checking_cents"] == 100_000 == o["cash"]["available_cents"] and idle["excess_cents"] == 0


def test_idle_cash_matches_the_overviews_spendable_cash():
    accounts = [_acct("a", balance=900_000, available=850_000), _acct("b", balance=300_000), _acct("cd", subtype="cd", balance=500_000)]
    o, idle = _idle(accounts)
    assert idle["checking_cents"] == o["cash"]["available_cents"] == 1_150_000
    assert idle["excess_cents"] == 1_150_000 - idle["recommended_buffer_cents"] == 1_000_000


# --- B4: another currency's reserved cash never counts in this one -------------------------------------------------

def _self_employed(tax_account):
    as_of = date(2026, 11, 26)
    txns = [_txn("i1", "chk", date(2026, 10, 15), 300_000, "STRIPE TRANSFER - ACME STUDIO", "INCOME", "INCOME_OTHER_INCOME"),
            _txn("i2", "chk", date(2026, 11, 15), 300_000, "STRIPE TRANSFER - ACME STUDIO", "INCOME", "INCOME_OTHER_INCOME")]
    accounts = [_acct("chk", balance=900_000, available=900_000), tax_account]
    return overview.build(accounts, txns, [], "USD", as_of, settings={"tax": {"self_employed": True, "rate_pct": 25}})


def test_tax_held_in_another_currency_is_not_counted():
    o = _self_employed(_acct("tax-cad", "CAD", "savings", 100_000, 100_000, name="Tax savings"))
    assert o["currency"] == "USD" and o["other_currencies"] == ["CAD"]
    s = o["cash"]["safe"]
    assert s["tax_estimate_cents"] == 150_000
    assert s["tax_held_cents"] == 0 and s["tax_cents"] == 150_000      # C$1,000 is not $1,000 of tax already held
    assert o["cash"]["reserved_cents"] == 0


def test_tax_held_in_the_same_currency_still_counts():
    s = _self_employed(_acct("tax-usd", "USD", "savings", 100_000, 100_000, name="Tax savings"))["cash"]["safe"]
    assert s["tax_held_cents"] == 100_000 and s["tax_cents"] == 50_000


def test_recomputing_for_hidden_bills_keeps_currencies_apart():
    o = _self_employed(_acct("tax-cad", "CAD", "savings", 100_000, 100_000, name="Tax savings"))
    home = [t for t in o["transactions"] if t["currency"] == "USD"]
    again = safe.safe_for(o, home, hidden={"chk|SOMETHING HIDDEN"})
    assert again["tax_held_cents"] == 0 and again["tax_cents"] == 150_000
    # A card in another currency is not a bill in this one either.
    card = {**_acct("visa-cad", "CAD", "credit card", 80_000), "type": "credit"}
    pay = _txn("p1", "visa-cad", date(2026, 11, 10), 40_000, "PAYMENT THANK YOU", "LOAN_PAYMENTS", "LOAN_PAYMENTS_CREDIT_CARD_PAYMENT")
    direct = safe.safe_to_spend(date(2026, 11, 26), 900_000, [], [pay], 0, False, [*o["accounts"], {**card, "group": "credit"}], currency="USD")
    assert direct["bills_cents"] == 0 and direct["tax_held_cents"] == 0


# --- B5: the weekly digest uses the one definition of spending and income -----------------------------------------

WEEK = date(2026, 11, 16)


def _digest(txns, accounts=None):
    o = overview.build(accounts or [_acct("chk")], txns, [], "USD", date(2026, 11, 26))
    return o, digest.render_digest(o, WEEK)["text"].splitlines()[1]


def test_digest_spending_leaves_out_transfers_and_pending_rows():
    txns = [_txn("t", "chk", date(2026, 11, 17), -10_000, "TRANSFER TO SAVINGS", "TRANSFER_OUT"),
            _txn("p", "chk", date(2026, 11, 18), -20_000, "HOME DEPOT", "HOME_IMPROVEMENT", pending=True),
            _txn("s", "chk", date(2026, 11, 19), -30_000, "HOME DEPOT", "HOME_IMPROVEMENT")]
    o, line = _digest(txns)
    assert line == "Last week: $0.00 in, $300.00 out."
    assert o["cash_flow"][-1]["spending_cents"] == 30_000          # the same figure every other screen shows


def test_digest_income_and_refunds_match_cash_flow():
    txns = [_txn("pay", "chk", date(2026, 11, 16), 250_000, "ACME PAYROLL", "INCOME", "INCOME_WAGES"),
            _txn("in", "chk", date(2026, 11, 17), 40_000, "TRANSFER FROM SAVINGS", "TRANSFER_IN"),
            _txn("ref", "chk", date(2026, 11, 18), 5_000, "AMAZON REFUND", "GENERAL_MERCHANDISE"),
            _txn("buy", "chk", date(2026, 11, 19), -30_000, "AMAZON", "GENERAL_MERCHANDISE"),
            _txn("card", "chk", date(2026, 11, 20), -70_000, "CHASE CREDIT CARD PAYMENT THANK YOU", "LOAN_PAYMENTS", "LOAN_PAYMENTS_CREDIT_CARD_PAYMENT")]
    o, line = _digest(txns)
    month = o["cash_flow"][-1]
    assert line == f"Last week: ${month['income_cents'] / 100:,.2f} in, ${month['spending_cents'] / 100:,.2f} out."
    assert month["income_cents"] == 250_000 and month["spending_cents"] == 25_000   # a transfer in is not income; the refund comes off spending


def test_digest_never_adds_another_currency():
    txns = [_txn("s", "chk", date(2026, 11, 19), -30_000, "HOME DEPOT", "HOME_IMPROVEMENT"),
            _txn("c", "cad", date(2026, 11, 19), -99_900, "CANADIAN TIRE", "GENERAL_MERCHANDISE"),
            _txn("ci", "cad", date(2026, 11, 19), 500_000, "MAPLE PAYROLL", "INCOME", "INCOME_WAGES")]
    _, line = _digest(txns, [_acct("chk"), _acct("chk2"), _acct("cad", "CAD")])
    assert line == "Last week: $0.00 in, $300.00 out."


# --- B6: one way of rounding ---------------------------------------------------------------------------------------

def test_goal_pace_is_integer_math():
    o = {"as_of": "2026-10-31", "currency": "USD", "accounts": [{"id": "chk", "currency": "USD"}]}
    txns = [_txn("a", "chk", date(2026, 10, 10), -501, "CORNER CAFE", "FOOD_AND_DRINK")]
    g = plan.goals(o, txns, [{"id": "g", "kind": "cap", "category": "FOOD_AND_DRINK", "cents": 1_000}])[0]
    assert g["spent_cents"] == 501 and g["pace_cents"] == 501       # the month is over: the pace is what was spent
    mid = plan.goals({**o, "as_of": "2026-10-10"}, txns, [{"id": "g", "kind": "cap", "category": "FOOD_AND_DRINK", "cents": 1_000}])[0]
    assert mid["pace_cents"] == 501 * 31 // 10


def test_mean_cents_rounds_half_up_in_integers():
    assert money.mean_cents(410_000, 3) == 136_667
    assert money.mean_cents(4, 3) == 1 and money.mean_cents(5, 3) == 2
    assert money.mean_cents(5, 2) == 3 and money.mean_cents(-5, 2) == -2
    assert money.mean_cents(0, 3) == 0 and money.mean_cents(7, 1) == 7
    assert isinstance(money.mean_cents(10**15 + 1, 3), int) and money.mean_cents(10**15 + 1, 3) == 333_333_333_333_334


def test_a_category_average_is_the_same_cent_on_every_screen():
    rows = [("2026-07-01", -100_000), ("2026-08-03", -100_000), ("2026-09-03", -100_000), ("2026-10-03", -210_000), ("2026-11-03", -300_000)]
    txns = [_txn(f"g{i}", "chk", d, c, "CITY PERMIT OFFICE", "GOVERNMENT_AND_NON_PROFIT") for i, (d, c) in enumerate(rows)]
    o = overview.build([_acct("chk")], txns, [], "USD", date(2026, 11, 27))
    assert o["spending"]["prior_months"] == ["2026-08", "2026-09", "2026-10"]
    home = next(c for c in o["spending"]["categories"] if c["id"] == "GOVERNMENT_AND_NON_PROFIT")
    brief = next(m for m in o["review"]["months"] if m["month"] == "2026-11")
    mover = next(m for m in brief["movers_up"] if m["id"] == "GOVERNMENT_AND_NON_PROFIT")
    assert home["prior_avg_cents"] == mover["usual_cents"] == 136_667
    assert brief["prior_spending_avg_cents"] == 136_667


@pytest.mark.parametrize("pid", ["maya", "diego", "priya"])
def test_demo_category_averages_agree_between_home_and_the_monthly_brief(pid):
    h = households.build(pid, date(2026, 11, 27))
    o = overview.build(h["accounts"], h["transactions"], h["institutions"], h["currency"], h["as_of"])
    home = {c["id"]: c["prior_avg_cents"] for c in o["spending"]["categories"]}
    brief = next(m for m in o["review"]["months"] if m["month"] == o["spending"]["month"])
    movers = brief["movers_up"] + brief["movers_down"]
    assert movers, "the demo month should have at least one category that moved"
    for m in movers:
        if m["id"] in home:
            assert home[m["id"]] == m["usual_cents"], (pid, m["id"])


# ── Two products of one brand are two bills ────────────────────────────────────────────────────────────────────────

def _rec(merchant, cents, next_date, account="card", source=None):
    return {"merchant": merchant, "amount_cents": cents, "monthly_cents": cents, "cadence": "monthly", "next_date": next_date,
            "account_id": account, "kind": "subscription", **({"source": source} if source else {})}


def test_a_second_product_from_the_same_brand_is_not_dropped_when_only_the_bank_feed_knows_it():
    """Found ourselves: Google One, $1.99. Known only from the bank's recurring feed: Google Fi, $65. Both names start
    with "Google", and the phone bill used to vanish from the bills (so safe to spend was $65 too high)."""
    for ours, theirs in [(_rec("Google One", 199, "2026-12-03"), _rec("Google Fi", 6500, "2026-12-11", source="plaid")),
                         (_rec("Amazon Prime", 1499, "2026-12-03"), _rec("Amazon Music", 1099, "2026-12-17", source="plaid")),
                         (_rec("Apple iCloud", 299, "2026-12-02"), _rec("Apple Music", 1099, "2026-12-19", source="plaid"))]:
        merged = money.merge_recurring([ours], [theirs])
        assert sorted(r["merchant"] for r in merged) == sorted([ours["merchant"], theirs["merchant"]])


def test_the_same_charge_under_two_spellings_or_two_accounts_is_still_one_bill():
    # The bank feed files a charge under the card that pays it, and sometimes under a longer or shorter name.
    assert [r["merchant"] for r in money.merge_recurring([_rec("Netflix", 1799, "2026-12-06", "card-b")], [_rec("Netflix", 1799, "2026-12-06", "card-a", "plaid")])] == ["Netflix"]
    assert [r["merchant"] for r in money.merge_recurring([_rec("Amazon Prime", 1499, "2026-12-03")], [_rec("Amazon", 1499, "2026-12-04", source="plaid")])] == ["Amazon Prime"]
    assert [r["merchant"] for r in money.merge_recurring([_rec("Spotify", 1199, "2026-12-09")], [_rec("Spotify USA", 1199, "2026-12-09", source="plaid")])] == ["Spotify"]
    # A bill whose amount varies (the feed's figure differs from ours) is one bill as long as the name is the same.
    assert [r["merchant"] for r in money.merge_recurring([_rec("Portland General Electric", 13708, "2026-12-18")], [_rec("Portland General Electric", 12050, "2026-12-16", source="plaid")])] == ["Portland General Electric"]


# ── One list of what leaves the account: the card payment safe to spend counts is on the calendar too ──────────────

def test_the_card_payment_safe_to_spend_sets_aside_is_also_in_the_forecast():
    """Maya's card is paid every month. Safe to spend holds back what the next income cannot cover; the two-week
    calendar and the 30-day balance line used to leave card payments out, so the "lowest point" on screen was a
    card payment too high. (Since Northwind pays her a fortnightly retainer that lands before the card payment
    and covers it, safe no longer holds the payment back directly — it counts it through bills_after_income only
    when the paycheck falls short. Either way, the forecast must draw the payment itself.)"""
    from plainsight import households
    h = households.build("maya", date(2026, 11, 27))
    o = overview.build(h["accounts"], h["transactions"], h["institutions"], h["currency"], h["as_of"])
    safe = o["cash"]["safe"]
    f = o["forecast"]
    on_calendar = [(d["date"], e) for d in f["days"] for e in d["events"] if e["kind"] == "card_payment"]
    # The payment exists in the world and the forecast draws it as an outflow.
    assert len(on_calendar) == 1 and on_calendar[0][1]["cents"] < 0
    pay_date, pay_event = on_calendar[0]
    after_income = not safe["next_income"] or pay_date > safe["next_income"]["date"]
    held = [b for b in safe["bills"] if b["kind"] == "card_payment"]
    if not after_income and safe["next_income"]["cents"] >= -pay_event["cents"]:
        # Covered by money landing first: not double-counted in bills.
        assert held == []
        assert safe["bills_after_income_cents"] == 0
    elif held:
        assert held[0]["cents"] == -pay_event["cents"] and held[0]["merchant"] == pay_event["label"]
    # Everything safe to spend counts as a bill before `until` is an outflow on the same day of the forecast: one list.
    by_day: dict[str, int] = {}
    for b in safe["bills"]:
        if date(2026, 11, 27).isoformat() < b["date"] <= f["days"][-1]["date"]:
            by_day[b["date"]] = by_day.get(b["date"], 0) + b["cents"]
    out_by_day = {d["date"]: -sum(e["cents"] for e in d["events"] if e["cents"] < 0) for d in f["days"]}
    for day, cents in by_day.items():
        assert out_by_day.get(day, 0) == cents, day

def test_a_card_with_no_balance_or_no_payment_habit_adds_nothing_to_the_forecast():
    from plainsight import households
    h = households.build("diego", date(2026, 11, 27))
    for a in h["accounts"]:
        if a.get("type") == "credit":
            a["balance_cents"] = 0
    o = overview.build(h["accounts"], h["transactions"], h["institutions"], h["currency"], h["as_of"])
    assert [e for d in o["forecast"]["days"] for e in d["events"] if e["kind"] == "card_payment"] == []


def test_the_forecast_and_safe_to_spend_agree_on_card_payments_for_every_demo_household_on_many_days():
    from plainsight import households
    for persona in ("maya", "diego", "priya"):
        for day in (date(2026, 11, 3), date(2026, 11, 14), date(2026, 11, 27), date(2026, 12, 9), date(2026, 12, 31), date(2027, 2, 28)):
            h = households.build(persona, day)
            o = overview.build(h["accounts"], h["transactions"], h["institutions"], h["currency"], h["as_of"])
            end = o["forecast"]["days"][-1]["date"]
            held = sorted((b["date"], b["cents"]) for b in o["cash"]["safe"]["bills"] if b["kind"] == "card_payment" and day.isoformat() < b["date"] <= end)
            shown = sorted((d["date"], -e["cents"]) for d in o["forecast"]["days"] for e in d["events"] if e["kind"] == "card_payment")
            assert [x for x in shown if x[0] <= o["cash"]["safe"]["until"]] == held, (persona, day)


# ── Money a person sends you is not a paycheck ─────────────────────────────────────────────────────────────────────

def test_a_zelle_deposit_or_a_transfer_from_another_bank_is_not_income_by_default():
    """In an imported file (and wherever the bank gives no category), "ZELLE PAYMENT FROM JANE" was income while
    "ZELLE FROM JANE" was a transfer, and a transfer in from one's own account at another bank was income too."""
    for memo in ("ZELLE PAYMENT FROM JANE DOE", "Zelle payment from ROOMMATE ALEX", "ZELLE FROM JANE", "Zelle Transfer From Sam Lee",
                 "TRANSFER FROM CHASE CHECKING", "ONLINE TRANSFER FROM ALLY SAVINGS", "XFER FROM SAVINGS 4412", "Venmo cashout"):
        assert money.categorize(memo, 100_00)[0] == "TRANSFER_IN", memo
    # Pay is still pay, and money sent out by Zelle is still what it was for.
    assert money.categorize("ACME CORP PAYROLL", 250_000)[0] == "INCOME"
    assert money.categorize("STRIPE TRANSFER", 250_000)[0] == "INCOME"
    assert money.categorize("ZELLE PAYMENT TO RIVERSIDE PROPERTIES RENT", -185_000)[0] == "RENT_AND_UTILITIES"


def test_a_roommates_monthly_zelle_is_not_counted_as_a_paycheck():
    from plainsight import plan
    as_of = date(2026, 11, 27)
    txns = []
    for i, m in enumerate((7, 8, 9, 10, 11)):
        cat, sub = money.categorize("ZELLE PAYMENT FROM ROOMMATE ALEX", 90_000)
        txns.append({"id": f"z{i}", "date": date(2026, m, 2).isoformat(), "name": "ZELLE PAYMENT FROM ROOMMATE ALEX", "merchant": None, "amount_cents": 90_000,
                     "account_id": "chk", "category": cat, "subcategory": sub, "pending": False, "currency": "USD"})
    assert plan.paychecks(txns, as_of) == []
    assert not any(money.is_income(t) for t in txns)
    # The person can still say "this one is income" and it counts: their word wins.
    assert money.is_income({**txns[0], "_income": True})


def test_pretty_merchant_reads_like_a_person_wrote_it():
    # A bill alert is an interruption: it never addresses someone in shouty bank-statement uppercase.
    assert money.pretty_merchant("ZELLE PAYMENT TO RIVERSIDE PROPERTIES RENT") == "Riverside Properties"
    assert money.pretty_merchant("NETFLIX") == "Netflix"
    assert money.pretty_merchant("PROVIDENCE HEALTH PLAN PREMIUM") == "Providence Health Plan"
    assert money.pretty_merchant("ADOBE *CREATIVE CLOUD") == "Adobe *Creative Cloud"


def test_due_tomorrow_alert_uses_the_readable_merchant_name():
    from plainsight import alerts
    today = date(2026, 11, 27)
    nxt = (today + timedelta(days=1)).isoformat()
    o = {"as_of": today.isoformat(), "currency": "USD", "prefs": {},
         "cash": {"available_cents": 500_000, "planning_available": True},
         "safe": {"cents": 100_000, "until": nxt, "self_employed": False},
         "upcoming": [{"merchant": "ZELLE PAYMENT TO RIVERSIDE PROPERTIES RENT", "amount_cents": 185_000, "next_date": nxt, "account_id": "a1"}],
         "recurring": [], "institutions": [], "accounts": []}
    hits = [a for a in alerts.compute(o, today) if a["kind"] == "bill_tomorrow"]
    assert len(hits) == 1
    assert hits[0]["title"].startswith("Riverside Properties is due tomorrow"), hits[0]["title"]
    # The hidden-bill dedupe key and raw merchant field stay untouched — display is the only thing prettified.
    assert hits[0]["merchant"] == "ZELLE PAYMENT TO RIVERSIDE PROPERTIES RENT"
