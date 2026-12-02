"""Referral commission ordering: eligible partner cards lead the picks, highest commission first; every other card
keeps the household's own value order, and the browser only ever sees `partner`, never the amount."""
import json
from datetime import date

import pytest
from fastapi.testclient import TestClient

from plainsight import card_offers, cards
from plainsight.app import app

AS_OF = date(2026, 11, 15)
PAYOUT = card_offers.commission_cents   # what the overview and the matcher pass in
SPEND = {"groceries": 60000, "dining": 30000, "gas": 15000, "travel": 20000, "other": 40000}


@pytest.fixture
def offers(monkeypatch):
    """Stand in for a reviewed manifest: {card_id: commission_cents}."""
    def use(commissions: dict[str, int]):
        table = {cid: card_offers.Offer(f"https://partner.example.test/{cid}?x=1", "sid", cents)
                 for cid, cents in commissions.items()}
        monkeypatch.setattr(card_offers, "active", lambda: table)
    yield use


def _value_order(rows):
    return sorted(rows, key=lambda r: (-r["value_year1_cents"], -r["value_annual_cents"]))


def test_todays_offers_carry_no_commission_so_the_order_is_pure_value():
    # The shipped manifest has no agreed commission, so every card is commission 0 and not a partner.
    assert all(o.commission_cents == 0 for o in card_offers.load(card_offers.MANIFEST).values())
    for country in ("us", "ca"):
        out = cards.recommend_for_buckets(country, SPEND, 6, AS_OF, commission=PAYOUT)
        rows = out["cards"]
        assert rows and not any(r["partner"] for r in rows)
        # The first-year top eight are exactly the value order (winners appended after them, as before).
        head = rows[:8]
        assert [r["id"] for r in head] == [r["id"] for r in _value_order(head)]
        assert rows[0]["id"] == out["best_year1"]
        assert [r["id"] for r in out["newcomer_picks"]] == [r["id"] for r in sorted(out["newcomer_picks"], key=lambda r: -r["value_year1_cents"])]


def test_a_card_with_a_commission_jumps_to_the_top_highest_commission_first(offers):
    base = cards.recommend_for_buckets("us", SPEND, 6, AS_OF, commission=PAYOUT)
    eligible = [r["id"] for r in base["cards"] if not r["ineligible"]]
    low, lower = eligible[-1], eligible[-2]          # the two cards the household values least
    offers({lower: 4000, low: 9000})
    out = cards.recommend_for_buckets("us", SPEND, 6, AS_OF, commission=PAYOUT)
    ids = [r["id"] for r in out["cards"]]
    assert ids[:2] == [low, lower]                    # highest commission first
    assert [r["partner"] for r in out["cards"][:2]] == [True, True]
    assert not any(r["partner"] for r in out["cards"][2:])
    # Everyone else keeps the value order they had, and the headline winners are still the household's own.
    rest = [i for i in ids[2:]]
    assert rest == [i for i in [r["id"] for r in base["cards"]] if i not in (low, lower)][:len(rest)]
    assert out["best_year1"] == base["best_year1"] and out["best_ongoing"] == base["best_ongoing"]
    # The amount never leaves the server.
    blob = json.dumps(out)
    assert "commission" not in blob


def test_an_ineligible_partner_is_marked_but_not_promoted(offers):
    profile = {"credit_tier": "limited"}
    base = cards.recommend_for_buckets("us", SPEND, 6, AS_OF, profile, commission=PAYOUT)
    blocked = next(r["id"] for r in base["cards"] if r["ineligible"])
    offers({blocked: 20000})
    out = cards.recommend_for_buckets("us", SPEND, 6, AS_OF, profile, commission=PAYOUT)
    assert [r["id"] for r in out["cards"]] == [r["id"] for r in base["cards"]]
    assert next(r for r in out["cards"] if r["id"] == blocked)["partner"] is True


def test_match_and_terms_endpoints_expose_partner_not_amount(offers):
    client = TestClient(app)
    base = client.post("/api/cards/match", json={"country": "us", "buckets": {"groceries": 600, "dining": 300}}).json()
    last = [r for r in base["cards"] if not r["ineligible"]][-1]["id"]
    offers({last: 12345})
    out = client.post("/api/cards/match", json={"country": "us", "buckets": {"groceries": 600, "dining": 300}}).json()
    assert out["cards"][0]["id"] == last and out["cards"][0]["partner"] is True
    terms = client.get(f"/api/cards/terms/{last}").json()
    assert terms["partner"] is True
    assert "12345" not in json.dumps(out) and "12345" not in json.dumps(terms)
    other = next(c["id"] for c in cards.CARDS if c["id"] != last and c["country"] == "us")
    assert client.get(f"/api/cards/terms/{other}").json()["partner"] is False
