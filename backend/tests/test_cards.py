"""Tests for the card valuation engine (`plainsight.cards`). Card fixtures here are synthetic test cards,
not the catalogue: the engine math must be exact on made-up rates before any real card is trusted."""
from datetime import date

import pytest

from plainsight import cards


@pytest.fixture(autouse=True)
def fixture_cards(monkeypatch):
    monkeypatch.setattr(cards, "CARDS", [
        {"id": "flat2", "name": "Flat Two", "issuer": "Test Bank", "country": "us", "network": "visa",
         "annual_fee_cents": 0, "fx_fee_pct": 3.0, "reward_kind": "cash", "point_value_cents": 1.0,
         "base_rate_pct": 2.0, "credit_tier": "good", "earn": [], "welcome": None, "domain": "example.com"},
        {"id": "grocery5", "name": "Grocery Five", "issuer": "Test Bank", "country": "us", "network": "amex",
         "annual_fee_cents": 9500, "fx_fee_pct": 2.7, "reward_kind": "cash", "point_value_cents": 1.0,
         "base_rate_pct": 1.0, "credit_tier": "good",
         "earn": [{"bucket": "groceries", "rate_pct": 5.0, "cap_annual_cents": 600000, "note": "supermarkets only"},
                  {"bucket": "dining", "rate_pct": 3.0}],
         "welcome": {"bonus_cents": 25000, "spend_cents": 100000, "months": 3, "fee_waived_year1": True}, "domain": "grocery.example.com"},
        {"id": "nocat", "name": "No Categories", "issuer": "Test Bank", "country": "us", "network": "visa",
         "annual_fee_cents": 0, "fx_fee_pct": 0.0, "reward_kind": "cash", "point_value_cents": 1.0,
         "base_rate_pct": 1.5, "credit_tier": "newcomer", "earn": [],
         "welcome": {"bonus_cents": 10000, "spend_cents": 99999900, "months": 1}, "newcomer_notes": "ITIN accepted",
         "domain": "newcomer.example.com"},
        {"id": "maple", "name": "Maple Card", "issuer": "Test Bank CA", "country": "ca", "network": "mastercard",
         "annual_fee_cents": 0, "fx_fee_pct": 2.5, "reward_kind": "cash", "point_value_cents": 1.0,
         "base_rate_pct": 0.5, "credit_tier": "good", "earn": [{"bucket": "groceries", "rate_pct": 2.0}], "domain": "maple.example.ca"},
        {"id": "monthlycap", "name": "Monthly Cap Card", "issuer": "Test Bank", "country": "us", "network": "visa",
         "annual_fee_cents": 0, "fx_fee_pct": 3.0, "reward_kind": "cash", "point_value_cents": 1.0,
         "base_rate_pct": 1.0, "credit_tier": "good",
         "earn": [{"bucket": "groceries", "rate_pct": 5.0, "cap_cadence": "month", "cap_annual_cents": 120000}],
         "welcome": None, "domain": "example.com"},
    ])


def _txn(name: str, cents: int, cat: str, sub: str | None, month: str, tid: str) -> dict:
    return {"id": tid, "account_id": "a1", "date": f"{month}-12", "name": name, "merchant": None,
            "amount_cents": cents, "category": cat, "subcategory": sub, "pending": False, "currency": "USD"}


def test_bucket_of_maps_categories_and_subcategories():
    assert cards.bucket_of("FOOD_AND_DRINK", "FOOD_AND_DRINK_GROCERIES") == "groceries"
    assert cards.bucket_of("FOOD_AND_DRINK", "FOOD_AND_DRINK_RESTAURANT") == "dining"
    assert cards.bucket_of("FOOD_AND_DRINK", None) == "dining"
    assert cards.bucket_of("TRANSPORTATION", "TRANSPORTATION_GAS") == "gas"
    assert cards.bucket_of("TRANSPORTATION", "TRANSPORTATION_PUBLIC_TRANSIT") == "transit"
    assert cards.bucket_of("TRANSPORTATION", None) == "transit"
    assert cards.bucket_of("TRAVEL", "TRAVEL_FLIGHTS") == "travel"
    assert cards.bucket_of("ENTERTAINMENT", "ENTERTAINMENT_TV_AND_MOVIES") == "streaming"
    assert cards.bucket_of("ENTERTAINMENT", "ENTERTAINMENT_SPORTING_EVENTS_AMUSEMENT_PARKS_AND_MUSEUMS") == "entertainment"
    assert cards.bucket_of("GENERAL_MERCHANDISE", None) == "shopping"
    assert cards.bucket_of("MEDICAL", None) == "drugstore"
    assert cards.bucket_of("RENT_AND_UTILITIES", "RENT_AND_UTILITIES_RENT") == "rent"
    assert cards.bucket_of("RENT_AND_UTILITIES", "RENT_AND_UTILITIES_GAS_AND_ELECTRICITY") == "other"
    assert cards.bucket_of("GENERAL_SERVICES", None) == "other"


def test_spend_buckets_averages_months_and_nets_refunds():
    txns = [
        _txn("Whole Foods", -10000, "FOOD_AND_DRINK", "FOOD_AND_DRINK_GROCERIES", "2026-09", "g1"),
        _txn("Whole Foods", -20000, "FOOD_AND_DRINK", "FOOD_AND_DRINK_GROCERIES", "2026-10", "g2"),
        _txn("Costco return", 6000, "GENERAL_MERCHANDISE", None, "2026-10", "ref1"),
        _txn("Shell", -8000, "TRANSPORTATION", "TRANSPORTATION_GAS", "2026-10", "gas1"),
        _txn("Rent", -150000, "RENT_AND_UTILITIES", "RENT_AND_UTILITIES_RENT", "2026-09", "r1"),
        _txn("Rent", -150000, "RENT_AND_UTILITIES", "RENT_AND_UTILITIES_RENT", "2026-10", "r2"),
        # Transfers, card payments and pending rows never count.
        _txn("TRANSFER TO SAVINGS", -50000, "TRANSFER_OUT", None, "2026-10", "x1"),
        _txn("AUTOPAY PAYMENT THANK YOU", -20000, "LOAN_PAYMENTS", "LOAN_PAYMENTS_CREDIT_CARD_PAYMENT", "2026-10", "x2"),
    ]
    monthly, months_seen = cards.spend_buckets(txns, date(2026, 11, 29))
    assert months_seen == 2
    assert monthly["groceries"] == 15000          # (10000+20000)/2
    assert monthly["gas"] == 4000                 # 8000 over 2 months
    assert monthly["rent"] == 150000
    assert monthly["shopping"] == 0               # refund-only bucket clamps at 0, never negative
    assert "other" in monthly


def test_value_card_applies_rate_caps_and_fees():
    # $600/month groceries = $7,200/year: the 5% rate covers only the first $6,000, the rest earns 1%.
    monthly = {b: 0 for b in cards.BUCKETS} | {"groceries": 60000, "dining": 10000}
    card = cards.cards_for("us")[1]  # grocery5
    v = cards.value_card(card, monthly)
    g = v["buckets"]["groceries"]
    assert g["spend_annual_cents"] == 720000
    assert g["reward_annual_cents"] == round(600000 * 0.05 + 120000 * 0.01)  # 30000 + 1200 = 31200
    d = v["buckets"]["dining"]
    assert d["reward_annual_cents"] == round(120000 * 0.03)  # 3600
    assert v["rewards_annual_cents"] == 31200 + 3600
    assert v["fee_cents"] == 9500
    assert v["value_annual_cents"] == 31200 + 3600 - 9500
    # Fee waived in year one and the $250 bonus is reachable ($700/month * 3 = $2,100 >= $1,000 required).
    assert v["welcome_bonus_cents"] == 25000
    assert v["value_year1_cents"] == 31200 + 3600 + 25000


def test_welcome_bonus_requires_reachable_spend():
    monthly = {b: 0 for b in cards.BUCKETS} | {"other": 5000}
    card = cards.cards_for("us")[2]  # nocat: bonus needs $999,999 in one month
    v = cards.value_card(card, monthly)
    assert v["welcome_bonus_cents"] == 0
    assert v["value_year1_cents"] == v["rewards_annual_cents"]


def test_recommend_ranks_and_picks_best_cards():
    o = {"currency": "USD", "as_of": "2026-11-29"}
    txns = []
    for m in ("2026-09", "2026-10", "2026-11"):
        txns += [
            _txn("Groceries", -80000, "FOOD_AND_DRINK", "FOOD_AND_DRINK_GROCERIES", m, f"g{m}"),
            _txn("Dinner", -20000, "FOOD_AND_DRINK", "FOOD_AND_DRINK_RESTAURANT", m, f"d{m}"),
        ]
    out = cards.recommend(o, txns)
    assert out and out["country"] == "us"
    ids = [c["id"] for c in out["cards"]]
    # Heavy grocery spending makes the 5% grocery card beat the flat 2% card despite its fee.
    assert ids[0] == "grocery5"
    assert out["best_year1"] == "grocery5"
    assert out["best_ongoing"] == "grocery5"
    flat = next(c for c in out["cards"] if c["id"] == "flat2")
    assert flat["value_annual_cents"] == round(1200000 * 0.02)
    assert out["newcomer_picks"][0]["id"] == "nocat"
    assert out["thin_history"] is False


def test_recommend_uses_home_country_catalogue():
    o = {"currency": "CAD", "as_of": "2026-11-29"}
    txns = [_txn("Loblaws", -50000, "FOOD_AND_DRINK", "FOOD_AND_DRINK_GROCERIES", "2026-10", "c1")]
    out = cards.recommend(o, txns)
    assert out["country"] == "ca"
    assert all(c["id"] == "maple" for c in out["cards"])
    # One month of history is thin.
    assert out["thin_history"] is True


def test_recommend_none_without_purchases_or_catalogue():
    o = {"currency": "USD", "as_of": "2026-11-29"}
    assert cards.recommend(o, []) is None
    only_rent_income = [_txn("PAYROLL", 100000, "INCOME", "INCOME_WAGES", "2026-10", "i1")]
    assert cards.recommend(o, only_rent_income) is None
    o_eur = {"currency": "EUR", "as_of": "2026-11-29"}
    txns = [_txn("Shop", -5000, "GENERAL_MERCHANDISE", None, "2026-10", "e1")]
    assert cards.recommend(o_eur, txns) is None


def test_reason_names_top_bucket_in_en_and_zh():
    o = {"currency": "USD", "as_of": "2026-11-29"}
    txns = [_txn("Groceries", -80000, "FOOD_AND_DRINK", "FOOD_AND_DRINK_GROCERIES", "2026-10", "g1")]
    out = cards.recommend(o, txns)
    top = out["cards"][0]
    assert "groceries" in top["reason_en"]
    assert "食品杂货" in top["reason_zh"]
    flat = next(c for c in out["cards"] if c["id"] == "flat2")
    assert flat["reason_en"] == ""  # a flat-rate card has no standout bucket


def test_reason_carries_the_cap_when_spending_runs_past_it():
    # A headline rate that silently ends at a cap reads like a promise the card never makes.
    # When the household's monthly pace runs past the cap, the sentence names the ceiling.
    o = {"currency": "USD", "as_of": "2026-11-29"}
    txns = [_txn("Groceries", -80000, "FOOD_AND_DRINK", "FOOD_AND_DRINK_GROCERIES", "2026-10", "g1")]
    out = cards.recommend(o, txns)
    bcp = next(c for c in out["cards"] if c["id"] == "grocery5")
    assert "5%" in bcp["reason_en"] and "up to $500/month" in bcp["reason_en"]
    assert "上限每月 $500" in bcp["reason_zh"]
    # And a card whose spending never reaches the cap never mentions one.
    txns_small = [_txn("Groceries", -20000, "FOOD_AND_DRINK", "FOOD_AND_DRINK_GROCERIES", "2026-10", "g2")]
    small = next(c for c in cards.recommend(o, txns_small)["cards"] if c["id"] == "grocery5")
    assert "up to" not in small["reason_en"], small["reason_en"]


def _three_months():
    txns = []
    for m in ("2026-09", "2026-10", "2026-11"):
        txns += [_txn("Groceries", -80000, "FOOD_AND_DRINK", "FOOD_AND_DRINK_GROCERIES", m, f"g{m}")]
    return txns


def test_clean_profile_keeps_only_declared_answers():
    assert cards.clean_profile(None) is None
    assert cards.clean_profile({}) is None
    assert cards.clean_profile({"credit_tier": "bogus"}) is None
    assert cards.clean_profile({"credit_tier": "limited", "newcomer": True}) == {"credit_tier": "limited", "newcomer": True}
    assert cards.clean_profile({"credit_tier": "excellent"}) == {"credit_tier": "excellent"}


def test_income_requirement_marks_cards_ineligible():
    o = {"currency": "USD", "as_of": "2026-11-29", "income": {"monthly_avg_cents": 200000}, "credit": {"cards": []}}
    monkey_cards = [dict(c, min_income_cents=6_000_000) for c in cards.CARDS if c["id"] == "grocery5"]
    import plainsight.cards as mod
    orig = mod.CARDS
    try:
        mod.CARDS = monkey_cards + [c for c in orig if c["id"] != "grocery5"]
        out = cards.recommend(o, _three_months())
        g5 = next(c for c in out["cards"] if c["id"] == "grocery5")
        assert "income" in g5["ineligible"]
        flat = next(c for c in out["cards"] if c["id"] == "flat2")
        assert flat["ineligible"] == []
    finally:
        mod.CARDS = orig


def test_declared_thin_file_flags_premium_cards():
    o = {"currency": "USD", "as_of": "2026-11-29", "income": {"monthly_avg_cents": 500000}, "credit": {"cards": [{"id": "x"}]}}
    out = cards.recommend(o, _three_months(), profile={"credit_tier": "limited"})
    assert out["profiled"] is True
    g5 = next(c for c in out["cards"] if c["id"] == "grocery5")  # "good" tier card vs "limited" user: gap of 2 tiers
    assert "credit" in g5["ineligible"]
    assert out["show_newcomer"] is False  # has a card, never said newcomer


def test_no_card_visitor_sees_newcomer_lane():
    o = {"currency": "USD", "as_of": "2026-11-29", "income": {"monthly_avg_cents": 500000}, "credit": {"cards": []}}
    out = cards.recommend(o, _three_months())
    assert out["show_newcomer"] is True
    assert out["newcomer_picks"]


def test_declared_newcomer_sees_newcomer_lane():
    o = {"currency": "USD", "as_of": "2026-11-29", "income": {"monthly_avg_cents": 500000}, "credit": {"cards": [{"id": "x"}]}}
    out = cards.recommend(o, _three_months(), profile={"newcomer": True, "credit_tier": "limited"})
    assert out["show_newcomer"] is True



def test_monthly_cap_binds_per_month_on_smooth_spending():
    """A cap that resets monthly binds every month, not once a year: $2,500/month of smooth spending against a
    $100/month cap ($1,200 annualized) spills $2,400 EVERY month to the base rate. The annualized model would
    pretend only the first year's spill happens once — overvaluing the card for a smooth spender."""
    monthly = {b: 0 for b in cards.BUCKETS} | {"groceries": 250000}  # $2,500/month
    card = cards.cards_for("us")[-1]  # monthlycap: 5% up to $100/month
    v = cards.value_card(card, monthly)
    g = v["buckets"]["groceries"]
    # every month: first $100 at 5% = $5, the remaining $2,400 at 1% = $24 → $29/month → $348/year
    assert g["reward_annual_cents"] == 34800


def test_monthly_cap_smooth_spender_inside_it_earns_full_rate():
    # $80/month against the $100/month cap: never exceeds it, so all spending earns 5%.
    monthly = {b: 0 for b in cards.BUCKETS} | {"groceries": 8000}
    card = cards.cards_for("us")[-1]
    v = cards.value_card(card, monthly)
    g = v["buckets"]["groceries"]
    assert g["reward_annual_cents"] == round(8000 * 12 * 0.05)  # $48/year, no spill
