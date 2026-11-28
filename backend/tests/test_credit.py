"""Credit health from linked accounts: utilization, pay-down amounts, interest, late and bounced fees, overdrafts,
and the honest limits of what a bank feed can show."""
from datetime import date, timedelta

import pytest

from plainsight import credit, households, money
from plainsight import overview
from plainsight import rules

AS_OF = date(2026, 11, 27)


def owner_like() -> dict:
    """The owner's shape: a little cash at TD, two cards carrying balances, interest, one late fee, an overdraft."""
    accts = [
        {"id": "td", "name": "TD Chequing", "type": "depository", "subtype": "checking", "balance_cents": -4000, "currency": "CAD", "institution_id": "td"},
        {"id": "visa", "name": "Scotia Visa", "mask": "1111", "type": "credit", "subtype": "credit card", "balance_cents": 310000, "limit_cents": 350000, "currency": "CAD", "institution_id": "sc"},
        {"id": "mc", "name": "TD Mastercard", "mask": "2222", "type": "credit", "subtype": "credit card", "balance_cents": 40000, "limit_cents": 200000, "currency": "CAD", "institution_id": "td"},
    ]
    d = lambda n: (AS_OF - timedelta(days=n)).isoformat()  # noqa: E731
    tx = [
        {"id": "i1", "account_id": "visa", "date": d(20), "name": "PURCHASE INTEREST", "amount_cents": -5412, "category": "BANK_FEES", "subcategory": "BANK_FEES_INTEREST_CHARGE"},
        {"id": "i2", "account_id": "visa", "date": d(50), "name": "INTEREST CHARGES-PURCHASE", "amount_cents": -4980, "category": "BANK_FEES", "subcategory": "BANK_FEES_OTHER_BANK_FEES"},
        {"id": "i3", "account_id": "visa", "date": "2025-12-20", "name": "PURCHASE INTEREST", "amount_cents": -4000, "category": "BANK_FEES", "subcategory": "BANK_FEES_INTEREST_CHARGE"},  # last year
        {"id": "l1", "account_id": "visa", "date": d(80), "name": "LATE PAYMENT FEE", "amount_cents": -2900, "category": "BANK_FEES", "subcategory": "BANK_FEES_OTHER_BANK_FEES"},
        {"id": "n1", "account_id": "td", "date": d(30), "name": "NSF FEE", "amount_cents": -4800, "category": "BANK_FEES", "subcategory": "BANK_FEES_INSUFFICIENT_FUNDS"},
        {"id": "g1", "account_id": "visa", "date": d(3), "name": "GROCERY", "amount_cents": -9000, "category": "FOOD_AND_DRINK"},
    ]
    return overview.build(accts, [{**t, "pending": False} for t in tx], [{"id": "td", "name": "TD"}, {"id": "sc", "name": "Scotiabank"}], "CAD", AS_OF)


def test_owner_like_debts_get_a_clear_honest_checkup():
    c = owner_like()["credit"]
    visa = next(r for r in c["cards"] if r["name"] == "Scotia Visa")
    assert visa["utilization"] == pytest.approx(0.8857, abs=1e-4) and visa["status"] == "high"
    assert visa["pay_to_fair_cents"] == 310000 - 105000          # down to 30% of $3,500
    assert c["utilization"] == pytest.approx(350000 / 550000, abs=1e-4)
    assert c["interest_ytd_cents"] == 5412 + 4980                # this year only, both spellings
    assert c["late_fees_12m"] == 1 and c["nsf_fees_12m"] == 1
    ids = [f["id"] for f in c["factors"]]
    assert ids[:4] == ["utilization", "interest", "payments", "overdraft"] and all(f["status"] == "act" for f in c["factors"][:4])
    assert c["actions"][0]["card"] == "Scotia Visa" and "$2,050" in c["actions"][0]["text"] and "$2,050" in c["actions"][0]["text_zh"]
    assert "under 30%" in c["actions"][0]["text"]
    # every line has Chinese, and the limits of what we can see are stated
    assert all(f["title_zh"] and f["detail_zh"] for f in c["factors"]) and c["note"] and c["note_zh"]


def test_an_overdraft_line_is_not_a_card_and_cards_without_limits_are_not_guessed():
    o = owner_like()
    assert {r["name"] for r in o["credit"]["cards"]} == {"Scotia Visa", "TD Mastercard"}
    accts = [{"id": "v", "name": "Card", "type": "credit", "balance_cents": 5000, "limit_cents": None, "currency": "CAD"}]
    c = overview.build(accts, [], [], "CAD", AS_OF)["credit"]
    assert c["cards"][0]["utilization"] is None and c["utilization"] is None and c["actions"] == []


def test_no_card_means_start_building():
    accts = [{"id": "c", "name": "Chequing", "type": "depository", "balance_cents": 50000, "currency": "CAD"}]
    c = overview.build(accts, [], [], "CAD", AS_OF)["credit"]
    assert c["factors"][0]["id"] == "no_card" and "secured card" in c["factors"][0]["detail"] and "担保信用卡" in c["factors"][0]["detail_zh"]


def test_tiny_paydowns_are_not_suggested():
    h = households.build("diego", AS_OF)
    c = overview.build(h["accounts"], h["transactions"], h["institutions"], h["currency"], h["as_of"])["credit"]
    assert all(a["cents"] >= 500 for a in c["actions"])


@pytest.mark.parametrize("pid", ["maya", "diego", "priya"])
def test_demo_households_have_a_checkup(pid):
    h = households.build(pid, AS_OF)
    c = overview.build(h["accounts"], h["transactions"], h["institutions"], h["currency"], h["as_of"])["credit"]
    assert c["cards"] and c["utilization"] is not None and c["factors"]


def test_interest_pattern_does_not_catch_savings_interest_or_income():
    assert credit.INTEREST.search("PURCHASE INTEREST") and credit.INTEREST.search("INTEREST CHARGE")
    assert not credit.INTEREST.search("INTEREST PAID")          # interest earned on savings is income, not a charge


@pytest.mark.parametrize("q", ["How's my credit score?", "how do I build credit", "what's my credit utilization",
                               "怎么提高我的信用分？", "我的信用卡额度用了多少", "征信怎么样"])
def test_ask_routes_credit_questions(q):
    from plainsight import ask
    assert rules.parse_rules(q, []).intent == "credit"


@pytest.mark.parametrize("q", ["What does my credit card interest cost me?", "What's my net worth?", "how much do I owe"])
def test_credit_routing_leaves_other_questions_alone(q):
    from plainsight import ask
    assert rules.parse_rules(q, []).intent != "credit"


def test_ask_credit_answer_uses_the_checkup_numbers():
    from plainsight import ask
    o = owner_like()
    r = ask.answer("How do I improve my credit score?", o, use_llm=False)
    c = o["credit"]
    assert r["headline"] == f"{round(c['utilization'] * 100)}% of card limits used"
    assert "$2,050" in r["answer"] and "$103.92" in r["answer"]          # the pay-down and this year's interest
    card = next(w for w in r["widgets"] if w["type"] == "bars")
    assert [x["label"] for x in card["rows"]] == ["Scotia Visa", "TD Mastercard"] and card["rows"][0]["mark_cents"] == 105000
    zh = ask.answer("怎么提高我的信用分？", o, use_llm=False)
    assert zh["headline"].startswith("信用卡额度用了") and "$2,050" in zh["answer"]
