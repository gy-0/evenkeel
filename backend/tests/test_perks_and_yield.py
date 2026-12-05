"""Tests for Merchant Perks & High-Yield Cash / FX partner monetization engines."""
from __future__ import annotations

from datetime import date

from fastapi.testclient import TestClient

from plainsight import app as app_mod, households, overview, perks, yield_offers

client = TestClient(app_mod.app)


def test_perks_match_real_maya_spending_with_exact_traceability():
    h = households.build("maya", as_of=date(2026, 12, 6))
    o = overview.build(h["accounts"], h["transactions"], h["institutions"], h["currency"], h["as_of"])
    res = o["perks"]
    assert res["country"] == "us"
    assert res["currency"] == "USD"
    assert res["total_yearly_savings_cents"] > 0
    assert len(res["items"]) >= 3  # Maya has Amazon, Uber, REI, Netflix, Spotify, Apple, Alaska Airlines
    # Every item must have positive traceable spend, integer cents, and never expose commission_bps
    for item in res["items"]:
        assert isinstance(item["spend_12m_cents"], int) and item["spend_12m_cents"] >= 1000
        assert isinstance(item["yearly_savings_cents"], int) and item["yearly_savings_cents"] > 0
        assert item["txn_count"] >= 1 and len(item["txn_ids"]) >= 1
        assert "commission_bps" not in item
    assert res["total_yearly_savings_cents"] == sum(i["yearly_savings_cents"] for i in res["items"])


def test_perks_match_canadian_household_priya():
    h = households.build("priya", as_of=date(2026, 12, 6))
    o = overview.build(h["accounts"], h["transactions"], h["institutions"], h["currency"], h["as_of"])
    res = o["perks"]
    assert res["country"] == "ca"
    assert res["currency"] == "CAD"
    ids = {i["id"] for i in res["items"]}
    assert "amazon-gc-ca" in ids or "uber-gc" in ids
    assert res["total_yearly_savings_cents"] > 0


def test_yield_offers_compute_idle_cash_and_extra_interest():
    h = households.build("maya", as_of=date(2026, 12, 6))
    o = overview.build(h["accounts"], h["transactions"], h["institutions"], h["currency"], h["as_of"])
    yo = o["yield_offers"]
    assert yo["country"] == "us"
    assert yo["eligible_cash_cents"] > 0
    assert yo["best_extra_yearly_cents"] > 0
    assert len(yo["offers"]) >= 3
    for offer in yo["offers"]:
        assert "commission_cents" not in offer
        assert isinstance(offer["extra_yearly_cents"], int)
    # Cross-border FX offer is included alongside HYSA offers
    assert any(x["kind"] == "fx" for x in yo["offers"])


def test_perk_and_yield_go_routes_redirect_and_record_no_store():
    r1 = client.get("/api/perks/go/uber-gc?surface=cfo_brief", follow_redirects=False)
    assert r1.status_code == 302
    assert "uber.com" in r1.headers["location"]
    assert r1.headers["cache-control"] == "no-store"
    assert r1.headers["referrer-policy"] == "no-referrer"

    r2 = client.get("/api/offers/go/wealthfront-cash-us?surface=plan_yield", follow_redirects=False)
    assert r2.status_code == 302
    assert "wealthfront.com" in r2.headers["location"]
    assert r2.headers["cache-control"] == "no-store"

    assert client.get("/api/perks/go/does-not-exist", follow_redirects=False).status_code == 404
    assert client.get("/api/offers/go/does-not-exist", follow_redirects=False).status_code == 404


def test_for_merchant_lookup_returns_matching_perk():
    hit = perks.for_merchant("UBER EATS *TRIP", "USD")
    assert hit is not None and hit["id"] == "uber-gc" and hit["discount_pct"] == 5.0
    assert yield_offers.offer_by_id("wise-multi-fx") is not None
