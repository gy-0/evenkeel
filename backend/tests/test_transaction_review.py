from sqlalchemy import select

from plainsight import plaid, store
from tests.fakes import fake_plaid, sign_in


URL = "/api/me/transaction-review"


def test_review_is_an_explicit_member_and_connection_scoped_version(client, monkeypatch):
    fake_plaid(monkeypatch)
    posted = False

    def changes(access, cursor):
        a = "acc-" + access[-1]
        row = {"transaction_id": "shared", "account_id": a, "date": "2026-11-10", "amount": 7.99,
               "name": "Coffee", "pending": not posted}
        added = [{**row, "transaction_id": "new"}] if posted else []
        return added, [row], [], "cursor", "HISTORICAL_UPDATE_COMPLETE"

    monkeypatch.setattr(plaid, "sync_changes", changes)
    uid = sign_in(client, plan="plus")
    for bank in ("ins_109508", "ins_109509"):
        assert client.post("/api/me/connect", json={"institution_id": bank}).status_code == 200
    rows = client.get("/api/me/overview").json()["transactions"]
    assert len(rows) == 2 and not any(t["reviewed"] for t in rows)
    key = rows[0]["review_key"]
    def mark(reviewed):
        return client.post(URL, json={"key": key, "reviewed": reviewed})
    for state in (True, True, False, True):
        assert mark(state).status_code == 200
        rows = client.get("/api/me/overview").json()["transactions"]
        assert [t["review_key"] for t in rows if t["reviewed"]] == ([key] if state else [])
    posted = True
    rows = client.post("/api/me/sync", json={}).json()["transactions"]
    assert len(rows) == 4 and not any(t["reviewed"] for t in rows)
    assert mark(True).status_code == 404  # stale pending row
    key = rows[0]["review_key"]
    assert mark(True).status_code == 200
    other = sign_in(client)
    assert mark(False).status_code == 404
    assert not store.all_(select(store.transaction_reviews).where(store.transaction_reviews.c.user_id == other))
    store.delete_user(uid)
    assert not store.all_(select(store.transaction_reviews))
    client.cookies.clear()
    assert mark(True).status_code == 401
