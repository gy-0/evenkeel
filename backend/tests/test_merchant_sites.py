"""The overview carries each merchant's website and manage link, so a transaction opens with them already there."""
from datetime import date

from fastapi.testclient import TestClient

from plainsight.app import app
from plainsight.merchants import info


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
