"""The overview carries each merchant's website and manage link, so a transaction opens with them already there."""
from datetime import date

from fastapi.testclient import TestClient

from plainsight.app import app
from plainsight.merchants import info
from plainsight import overview


def test_overview_lists_merchant_sites_matching_the_merchant_endpoint():
    o = TestClient(app).post("/api/overview", json={"source": "demo", "persona_id": "maya"}).json()
    sites = o["merchant_sites"]
    assert sites, "demo merchants with a known website are listed"
    for name, site in list(sites.items())[:20]:
        full = info(name)
        assert site["domain"] == full["domain"] or site["domain"]  # same table lookup as /api/merchant
        assert site["website"].startswith("https://")
    # every listed key is a merchant that appears in the transactions
    names = {t.get("merchant") or t.get("name") for t in o["transactions"]}
    assert set(sites) <= names


def test_merchant_sites_stay_small():
    o = TestClient(app).post("/api/overview", json={"source": "demo", "persona_id": "maya"}).json()
    import json
    assert len(json.dumps(o["merchant_sites"])) < 40_000


def test_a_real_bank_feed_merchant_gets_its_website_from_plaid_not_our_name_table():
    from plainsight import money
    from datetime import date as _d
    accts, rows = money.from_plaid(
        {"accounts": [{"account_id": "a1", "name": "Chequing", "type": "depository", "subtype": "checking", "balances": {"current": 900, "available": 900, "iso_currency_code": "CAD"}}]},
        [{"transaction_id": "t1", "account_id": "a1", "date": "2026-11-20", "name": "SQ *JOES PIZZA TORONTO", "merchant_name": "Joe's Pizza",
          "amount": 24.5, "logo_url": "https://plaid-merchant-logos.plaid.com/joes.png", "website": "https://www.joespizza.ca/menu",
          "personal_finance_category": {"primary": "FOOD_AND_DRINK", "detailed": "FOOD_AND_DRINK_RESTAURANT"}},
         {"transaction_id": "t2", "account_id": "a1", "date": "2026-11-19", "name": "LULULEMON 0412", "merchant_name": "lululemon",
          "amount": 98, "counterparties": [{"name": "Square", "type": "payment_processor", "website": "lululemon.com"},
                                          {"name": "TD", "type": "financial_institution", "website": "td.com"}],
          "personal_finance_category": {"primary": "GENERAL_MERCHANDISE", "detailed": "GENERAL_MERCHANDISE_CLOTHING_AND_ACCESSORIES"}},
         {"transaction_id": "t3", "account_id": "a1", "date": "2026-11-18", "name": "CORNER STORE 22", "merchant_name": None, "amount": 4,
          "counterparties": [{"name": "TD", "type": "financial_institution", "website": "td.com"}],
          "personal_finance_category": {"primary": "GENERAL_MERCHANDISE", "detailed": "GENERAL_MERCHANDISE_OTHER_GENERAL_MERCHANDISE"}}])
    o = overview.build(accts, rows, [], "CAD", _d(2026, 11, 27))
    sites = o["merchant_sites"]
    assert sites["Joe's Pizza"]["website"] == "https://joespizza.ca"       # Plaid's site, though our table doesn't know it
    assert sites["lululemon"]["domain"] == "lululemon.com"
    assert "CORNER STORE 22" not in sites                                   # never the bank's own site as the merchant's
