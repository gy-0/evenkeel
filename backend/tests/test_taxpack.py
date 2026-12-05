"""Tests for the deterministic Year-End Tax & Freelance Deduction Pack."""
from __future__ import annotations

from datetime import date

from fastapi.testclient import TestClient

from plainsight import app as app_mod, households, overview, taxpack

client = TestClient(app_mod.app)


def test_taxpack_builds_traceable_deductions_and_quarters_for_maya():
    h = households.build("maya", as_of=date(2026, 12, 6))
    o = overview.build(h["accounts"], h["transactions"], h["institutions"], h["currency"], h["as_of"])
    pack = taxpack.build(o, year=2026)
    assert pack["year"] == 2026
    assert pack["country"] == "US"
    assert pack["currency"] == "USD"
    assert pack["gross_income_cents"] > 0
    assert pack["total_deductible_cents"] > 0
    assert pack["estimated_tax_savings_cents"] > 0
    assert len(pack["quarters"]) == 4
    # Sum of bucket deductible cents equals total_deductible_cents exactly
    assert sum(b["deductible_cents"] for b in pack["deductions"]) == pack["total_deductible_cents"]
    # Client meals bucket uses 50% statutory deduction
    for b in pack["deductions"]:
        if b["id"] == "client_meals":
            assert b["deduction_pct"] == 50
            assert b["deductible_cents"] <= b["gross_cents"]


def test_taxpack_api_and_csv_download():
    r = client.post("/api/tax-pack", json={"source": "demo", "persona_id": "maya"})
    assert r.status_code == 200
    data = r.json()
    assert data["gross_income_cents"] > 0
    assert "IRS Schedule C" in data["form_hint_en"]

    r_csv = client.post("/api/tax-pack/csv", json={"source": "demo", "persona_id": "maya"})
    assert r_csv.status_code == 200
    assert "text/csv" in r_csv.headers["content-type"]
    assert "Deductible Expense" in r_csv.text
    assert "Transaction ID" in r_csv.text

    # Anonymous member endpoint denies access
    assert client.get("/api/me/tax-pack").status_code == 401
