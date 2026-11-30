"""Sam lives paycheck to paycheck: the persona exists so the demo shows the product's rescuing side.
These tests pin the tension itself — the cushion never fills, the forecast grazes the floor, and the
paycheck rhythm is real — so a future tune of the generator can't quietly make him comfortable."""
from datetime import date

from fastapi.testclient import TestClient

from plainsight import households, overview, synthetic
from plainsight.app import app

client = TestClient(app)
AS_OF = date(2026, 11, 30)


def test_sam_is_registered_and_bilingual():
    p = synthetic.PERSONAS["sam"]
    assert p.currency == "USD" and p.country == "US"
    assert "Sam" in p.name and "Sam" in p.name_zh
    assert p.tagline and p.tagline_zh


def test_sams_paychecks_are_biweekly_and_recurring():
    txns = synthetic.generate("sam", AS_OF)
    paydays = sorted({t.date for t in txns if "PAYROLL" in t.description})
    assert len(paydays) >= 20
    gaps = {(b - a).days for a, b in zip(paydays, paydays[1:], strict=False)}
    assert gaps == {14}  # exactly fortnightly, so the forecast can trust the next one


def test_sams_history_never_overdraws_but_the_months_run_thin():
    txns = synthetic.generate("sam", AS_OF)
    assert min(t.balance_cents for t in txns) >= 0  # a real account never goes negative in the demo
    # and his net is roughly flat over a year: he earns what he spends, without accumulating
    net = sum(t.amount_cents for t in txns)
    assert -6000_00 < net < 4000_00


def test_sams_money_outlook_matches_paycheck_to_paycheck():
    h = households.build("sam", AS_OF)
    o = overview.build(h["accounts"], h["transactions"], h["institutions"], h["currency"], h["as_of"])
    cash = o["cash"]
    # the cushion never fills for him, so free cash sits at zero without a false shortfall alarm
    assert cash["free_cents"] == 0
    assert cash["safe"]["cents"] == 0
    assert cash["safe"]["shortfall"] is False
    # but he does have real cash, real bills and a real next paycheck the product can plan around
    assert cash["balance_cents"] > 1000_00
    assert cash["due_30_cents"] > 1000_00
    ni = cash["safe"]["next_income"]
    assert ni and ni["cents"] > 100000  # the next paycheck is predicted, so planning has a horizon


def test_sam_is_served_over_the_api():
    r = client.post("/api/overview", json={"source": "demo", "persona_id": "sam"})
    assert r.status_code == 200
    body = r.json()
    assert body["currency"] == "USD"
    assert len(body["accounts"]) == 4  # checking, secured card, tiny savings, auto loan
    ids = {a["id"] for a in body["accounts"]}
    assert ids == {"sam-checking", "sam-card", "sam-savings", "sam-auto"}
    r = client.get("/api/personas")
    assert any(p["id"] == "sam" for p in r.json()["personas"])


def test_sams_card_is_a_realistic_secured_card():
    h = households.build("sam", AS_OF)
    card = next(a for a in h["accounts"] if a["id"] == "sam-card")
    assert card["limit_cents"] == 100000
    # a secured card used as the daily card: high utilization, but never over its limit
    assert 0 < card["balance_cents"] <= card["limit_cents"]
