import hashlib
import time

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import insert

from plainsight import plaid, store


@pytest.fixture()
def client(tmp_path, monkeypatch):
    monkeypatch.setenv("PLAINSIGHT_DATABASE_URL", f"sqlite:///{tmp_path}/t.db")
    monkeypatch.setenv("PLAINSIGHT_SEAL_KEY", "test-seal")
    monkeypatch.setenv("PLAID_ENV", "sandbox")
    monkeypatch.setenv("PLAID_CLIENT_ID", "x")
    monkeypatch.setenv("PLAID_SECRET", "y")
    from plainsight import app as app_module
    return TestClient(app_module.app, base_url="https://testserver")


def sign_in(client, plan="free"):
    uid = store.new_id()
    token = "tok-" + uid
    store.run(insert(store.users).values(id=uid, name="Test", created_at=time.time(), plan=plan, plan_until=time.time() + 86400 if plan == "plus" else None),
              insert(store.sessions).values(token_hash=hashlib.sha256(token.encode()).hexdigest(), user_id=uid, expires_at=time.time() + 3600))
    client.cookies.set("ps_session", token)
    return uid


def fake_plaid(monkeypatch):
    n = {"i": 0}

    def exchange(pt):
        n["i"] += 1
        return f"access-{n['i']}", f"item-{n['i']}"
    acct = lambda a: {"item": {"institution_id": "ins_" + a[-1]}, "accounts": [  # noqa: E731
        {"account_id": "acc-" + a[-1], "name": "Checking", "mask": "0001", "type": "depository", "subtype": "checking",
         "balances": {"current": 1000.0, "available": 1000.0, "iso_currency_code": "USD"}}]}
    txns = lambda a, c: ([{"transaction_id": f"t-{a[-1]}-{k}", "account_id": "acc-" + a[-1], "date": f"2026-11-{10 + k:02d}", "name": "BLUE BOTTLE COFFEE",  # noqa: E731
                           "merchant_name": "Blue Bottle", "amount": 6.5, "personal_finance_category": {"primary": "FOOD_AND_DRINK"}} for k in range(3)], [], [], "cur-1", "HISTORICAL_UPDATE_COMPLETE")
    monkeypatch.setattr(plaid, "sandbox_public_token", lambda i: "public-" + i)
    monkeypatch.setattr(plaid, "exchange", exchange)
    monkeypatch.setattr(plaid, "accounts", acct)
    monkeypatch.setattr(plaid, "institution", lambda i: {"name": "Bank " + str(i), "color": None, "url": None})
    monkeypatch.setattr(plaid, "transactions", lambda *a, **k: ([], True))
    monkeypatch.setattr(plaid, "sync_changes", txns)
    monkeypatch.setattr(plaid, "recurring", lambda a: [])
    monkeypatch.setattr(plaid, "recurring_or_raise", lambda a: [])   # what a sync calls; never the network in a test
    monkeypatch.setattr(plaid, "remove", lambda a: None)


def test_signed_out_members_get_401(client):
    assert client.get("/api/me").json()["user"] is None
    assert client.get("/api/me/overview").status_code == 401


def test_link_sync_edit_and_delete(client, monkeypatch):
    fake_plaid(monkeypatch)
    sign_in(client)
    o = client.post("/api/me/connect", json={"institution_id": "ins_109508"}).json()
    assert o["source"]["kind"] == "account" and len(o["accounts"]) == 1 and o["member"]["banks"] == 1
    t = next(t for t in o["transactions"] if t["id"] == "t-1-0")
    o = client.post("/api/me/prefs", json={"edit": {"id": t["id"], "category": "ENTERTAINMENT", "merchant": "Date night", "note": "anniversary"}}).json()
    t = next(t for t in o["transactions"] if t["id"] == "t-1-0")
    assert t["category"] == "ENTERTAINMENT" and t["merchant"] == "Date night" and t["edited"]
    o = client.post("/api/me/prefs", json={"rule": {"match": "blue bottle", "category": "PERSONAL_CARE"}}).json()
    assert all(x["category"] == "PERSONAL_CARE" for x in o["transactions"] if x["id"] != "t-1-0")
    item = o["institutions"][0]
    assert client.delete("/api/me").json()["deleted"]
    assert client.get("/api/me").json()["user"] is None
    assert item


def test_free_plan_links_two_banks_and_plus_more(client, monkeypatch):
    fake_plaid(monkeypatch)
    sign_in(client)
    for b in ("ins_109508", "ins_109509"):
        assert client.post("/api/me/connect", json={"institution_id": b}).status_code == 200
    r = client.post("/api/me/connect", json={"institution_id": "ins_109511"})
    assert r.status_code == 402 and r.json()["error"]["code"] == "plan_limit"
    sign_in(client, plan="plus")
    for b in ("ins_109508", "ins_109509", "ins_109511"):
        assert client.post("/api/me/connect", json={"institution_id": b}).status_code == 200


def test_passkey_flows_reject_bad_credentials(client):
    r = client.post("/api/auth/register/options", json={"name": "Ana"})
    assert r.status_code == 200 and r.json()["challenge"] and r.json()["authenticatorSelection"]["residentKey"] == "required"
    assert client.post("/api/auth/register/verify", json={"id": "x", "rawId": "x", "response": {}, "type": "public-key"}).status_code == 400
    assert client.post("/api/auth/login/options").status_code == 200
    assert client.post("/api/auth/login/verify", json={"id": "nope"}).status_code == 404


def test_csrf_blocks_cross_site_cookie_mutations(client):
    sign_in(client)
    assert client.post("/api/auth/logout", headers={"origin": "https://evil.example"}).status_code == 403
    assert client.post("/api/me/notifications/read", headers={"sec-fetch-site": "cross-site"}).status_code == 403
    assert client.post("/api/me/notifications/read", headers={"origin": "https://testserver", "sec-fetch-site": "same-origin"}).status_code == 200


def test_duplicate_bank_connect_removes_leaked_plaid_item(client, monkeypatch):
    fake_plaid(monkeypatch)
    removed = []
    monkeypatch.setattr(plaid, "accounts", lambda a: {"item": {"institution_id": "ins_same"}, "accounts": [
        {"account_id": "acc-" + a[-1], "name": "Checking", "mask": "0001", "type": "depository", "subtype": "checking",
         "balances": {"current": 1000.0, "available": 1000.0, "iso_currency_code": "USD"}}]})
    monkeypatch.setattr(plaid, "remove", lambda a: removed.append(a))
    sign_in(client)
    assert client.post("/api/me/connect", json={"institution_id": "ins_109508"}).status_code == 200
    r = client.post("/api/me/connect", json={"institution_id": "ins_109509"})
    assert r.status_code == 409 and r.json()["error"]["code"] == "already_linked"
    assert len(removed) == 1


def test_hidden_recurring_updates_demo_forecast(client):
    base = client.post("/api/overview", json={"source": "demo", "persona_id": "maya"}).json()
    rent = next(u for u in base["upcoming"] if u["amount_cents"] >= 100_000)
    k = f"{rent['account_id']}|{rent['merchant']}"
    after = client.post("/api/overview", json={"source": "demo", "persona_id": "maya", "hidden": [k]}).json()
    assert after["forecast"]["low"]["cents"] > base["forecast"]["low"]["cents"]


def test_plus_users_env_override_unlocks_owner(client, monkeypatch):
    fake_plaid(monkeypatch)
    uid = sign_in(client, plan="free")
    monkeypatch.setenv("PLAINSIGHT_PLUS_USERS", uid)
    assert client.get("/api/me").json()["user"]["plan"] == "plus"
    for b in ("ins_109508", "ins_109509", "ins_109511"):
        assert client.post("/api/me/connect", json={"institution_id": b}).status_code == 200
    monkeypatch.setenv("PLAINSIGHT_PLUS_USERS", "*")
    assert client.get("/api/me").json()["user"]["plan"] == "plus"


def test_members_tax_and_cushion_prefs_drive_safe_to_spend(client, monkeypatch):
    fake_plaid(monkeypatch)
    sign_in(client)
    o = client.post("/api/me/connect", json={"institution_id": "ins_109508"}).json()
    assert o["prefs"]["tax"] is None and o["prefs"]["cushion_months"] is None
    assert o["cash"]["safe"]["self_employed_source"] == "default" and o["cash"]["safe"]["cushion_source"] == "auto"
    o = client.post("/api/me/prefs", json={"tax": {"self_employed": True, "rate_pct": 30}, "cushion_months": 2.5}).json()
    assert o["prefs"]["tax"] == {"self_employed": True, "rate_pct": 30} and o["prefs"]["cushion_months"] == 2.5
    s = o["cash"]["safe"]
    assert s["self_employed"] and s["tax_rate_pct"] == 30 and s["cushion_months"] == 2.5 and o["cash"]["free_cents"] == s["cents"]
    # Other prefs leave them alone; an out-of-range cushion is refused; null goes back to "work it out".
    o = client.post("/api/me/prefs", json={"hidden": []}).json()
    assert o["prefs"]["cushion_months"] == 2.5
    assert client.post("/api/me/prefs", json={"cushion_months": 8}).status_code == 422
    o = client.post("/api/me/prefs", json={"tax": None, "cushion_months": None}).json()
    assert o["prefs"]["tax"] is None and o["prefs"]["cushion_months"] is None and o["cash"]["safe"]["cushion_source"] == "auto"


# ── A bank that stopped refreshing says so ─────────────────────────────────────────────────────────────────────────

def test_a_bank_that_failed_to_refresh_is_shown_with_how_old_its_data_is(client, monkeypatch):
    """One bank keeps syncing, the other starts failing. The failing one still shows its last known balances, and
    used to look exactly as fresh as the other."""
    fake_plaid(monkeypatch)
    sign_in(client, plan="plus")
    h = {"origin": "https://testserver"}
    assert client.post("/api/me/connect", json={"institution_id": "ins_109508"}, headers=h).status_code == 200
    assert client.post("/api/me/connect", json={"institution_id": "ins_109509"}, headers=h).status_code == 200
    o = client.get("/api/me/overview").json()
    assert len(o["institutions"]) == 2 and all(not i.get("stale") and i.get("synced_at") for i in o["institutions"])

    def sync_changes(access, cursor):
        if access == "access-2":
            raise plaid.PlaidError("ITEM_LOGIN_REQUIRED", "the login details of this item have changed")
        return [], [], [], "cur-2", "HISTORICAL_UPDATE_COMPLETE"
    monkeypatch.setattr(plaid, "sync_changes", sync_changes)
    before = time.time()
    o = client.post("/api/me/sync", json={}, headers=h).json()
    ok, bad = o["institutions"]
    assert not ok.get("stale") and ok["synced_at"] >= before - 1
    assert bad["stale"] == {"code": "ITEM_LOGIN_REQUIRED"}
    assert bad["synced_at"] < before                       # the time of its last good sync, not of the failed try
    assert bad["accounts"] == 1                            # its last known accounts are still listed
    assert o["source"]["stale"] == [bad["name"]]
    # "Synced" for the whole household is as old as its oldest bank, never as new as its newest.
    assert o["member"]["synced_at"] == bad["synced_at"]


def test_a_failed_recurring_call_keeps_the_bills_the_bank_already_told_us_about(client, monkeypatch):
    fake_plaid(monkeypatch)
    stream = {"stream_id": "s1", "account_id": "acc-1", "merchant_name": "Netflix", "description": "Netflix", "frequency": "MONTHLY", "status": "MATURE", "is_active": True,
              "first_date": "2026-06-06", "last_date": "2026-11-06", "average_amount": {"amount": 17.99}, "last_amount": {"amount": 17.99}, "transaction_ids": [],
              "personal_finance_category": {"primary": "ENTERTAINMENT"}}
    calls = {"n": 0}

    def recurring(access):
        calls["n"] += 1
        if calls["n"] > 1:
            raise plaid.PlaidError("INTERNAL_SERVER_ERROR", "try again later")
        return [stream]
    monkeypatch.setattr(plaid, "recurring_or_raise", recurring)
    monkeypatch.setattr(plaid, "recurring", lambda access: (_ for _ in ()).throw(AssertionError("sync must use recurring_or_raise")))
    sign_in(client, plan="plus")
    h = {"origin": "https://testserver"}
    o = client.post("/api/me/connect", json={"institution_id": "ins_109508"}, headers=h).json()
    assert [r["merchant"] for r in o["recurring"]] == ["Netflix"]
    o = client.post("/api/me/sync", json={}, headers=h).json()
    assert calls["n"] == 2
    assert [r["merchant"] for r in o["recurring"]] == ["Netflix"]      # not wiped by one failed call
    assert not o["institutions"][0].get("stale")                        # balances and transactions did refresh
