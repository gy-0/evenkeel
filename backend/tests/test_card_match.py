"""The public card matcher: what a visitor types in must pass through the same engine as real spending —
and nothing about it may depend on having an account."""
from tests.fakes import fake_plaid


def test_match_returns_the_same_engine_rows(client):
    r = client.post("/api/cards/match", json={
        "country": "us",
        "buckets": {"groceries": 600, "dining": 300, "travel": 400, "other": 1500},
        "credit_tier": "good",
    })
    assert r.status_code == 200
    out = r.json()
    assert out["country"] == "us" and out["declared"] is True
    assert len(out["cards"]) >= 8
    best = next(c for c in out["cards"] if c["id"] == out["best_year1"])
    # every figure is integer cents computed by the engine — no floats, no estimates written in words
    assert isinstance(best["value_year1_cents"], int) and best["value_year1_cents"] > 0
    assert out["foregone_annual_cents"] >= 0


def test_match_respects_the_market(client):
    r = client.post("/api/cards/match", json={"country": "ca", "buckets": {"groceries": 500, "other": 1000}})
    out = r.json()
    assert out["country"] == "ca"
    ids = {c["id"] for c in out["cards"]}
    # the two catalogues never leak into each other
    assert not any("citi" in i or "chase" in i for i in ids)


def test_match_rejects_empty_spending(client):
    r = client.post("/api/cards/match", json={"country": "us", "buckets": {}})
    assert r.status_code == 422 and r.json()["error"]["code"] == "no_spending"


def test_match_ignores_unknown_buckets_and_bad_values(client):
    r = client.post("/api/cards/match", json={"country": "us", "buckets": {"groceries": 400, "nonsense": 900, "dining": -50}})
    assert r.status_code == 200
    # only the valid groceries input shaped the answer
    out = r.json()
    assert out["monthly_buckets"] == {"groceries": 40000}


def test_income_requirement_is_flagged_not_hidden(client):
    r = client.post("/api/cards/match", json={
        "country": "ca", "buckets": {"groceries": 800, "other": 2000},
        "annual_income_dollars": 30_000,
    })
    out = r.json()
    premium = [c for c in out["cards"] if c.get("min_income_cents") and c["min_income_cents"] > 3_000_000_0]
    assert any("income" in c["ineligible"] for c in premium) or not premium


def test_match_needs_no_account(client, monkeypatch):
    fake_plaid(monkeypatch)
    # no sign-in at all: the matcher is public by design
    r = client.post("/api/cards/match", json={"country": "us", "buckets": {"other": 2000}})
    assert r.status_code == 200
