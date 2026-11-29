"""The referral ledger's operating surfaces: the token rides the redirect, and the owner endpoints
guard, read, write and export the ledger."""


from plainsight.app import app
from fastapi.testclient import TestClient

client = TestClient(app)


def test_the_click_token_rides_the_destination_url():
    """The attribution chain's last centimetre: the ledger token must be ON the redirect target,
    or a network conversion report can never reconcile back."""
    r = client.get("/api/cards/go/chase-sapphire-preferred?surface=test", follow_redirects=False)
    assert r.status_code == 302
    loc = r.headers["location"]
    assert "sid=" in loc, f"token missing from {loc}"
    token = loc.split("sid=")[-1].split("&")[0]
    assert 8 <= len(token) <= 16


def test_owner_endpoints_hide_without_the_key(monkeypatch):
    monkeypatch.delenv("PLAINSIGHT_OWNER_KEY", raising=False)
    assert client.get("/api/owner/referrals").status_code == 404
    assert client.post("/api/owner/referrals/abc", json={"state": "approved"}).status_code == 404
    assert client.get("/api/owner/referrals.csv").status_code == 404


def test_owner_endpoints_reject_a_wrong_key(monkeypatch):
    monkeypatch.setenv("PLAINSIGHT_OWNER_KEY", "test-key-123")
    assert client.get("/api/owner/referrals").status_code == 404
    assert client.get("/api/owner/referrals", headers={"authorization": "Bearer wrong"}).status_code == 404


def test_owner_stats_read_the_ledger(monkeypatch):
    monkeypatch.setenv("PLAINSIGHT_OWNER_KEY", "test-key-123")
    # make a click first
    client.get("/api/cards/go/chase-sapphire-preferred?surface=test-stats", follow_redirects=False)
    r = client.get("/api/owner/referrals", headers={"authorization": "Bearer test-key-123"})
    assert r.status_code == 200
    body = r.json()
    assert body["clicks"] >= 1
    assert "clicked" in body["by_state"]


def test_owner_update_moves_the_state_machine(monkeypatch):
    monkeypatch.setenv("PLAINSIGHT_OWNER_KEY", "test-key-123")
    r = client.get("/api/cards/go/amex-gold?surface=test-update", follow_redirects=False)
    token = r.headers["location"].split("sid=")[-1].split("&")[0]
    upd = client.post(f"/api/owner/referrals/{token}", json={"state": "approved", "commission_cents": 7500, "notes": "first test"},
                      headers={"authorization": "Bearer test-key-123"})
    assert upd.status_code == 200
    assert upd.json()["state"] == "approved"
    assert upd.json()["commission_cents"] == 7500
    bad = client.post("/api/owner/referrals/nonexistent-token", json={"state": "approved"},
                      headers={"authorization": "Bearer test-key-123"})
    assert bad.status_code == 404


def test_owner_csv_export_is_a_real_csv(monkeypatch):
    monkeypatch.setenv("PLAINSIGHT_OWNER_KEY", "test-key-123")
    client.get("/api/cards/go/chase-freedom-unlimited?surface=test-csv", follow_redirects=False)
    r = client.get("/api/owner/referrals.csv", headers={"authorization": "Bearer test-key-123"})
    assert r.status_code == 200
    assert "token,day,card_id" in r.text
    assert "chase-freedom-unlimited" in r.text
