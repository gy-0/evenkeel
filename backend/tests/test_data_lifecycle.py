"""Lifecycle boundaries with synthetic bank links and an isolated per-test database."""
import pytest
from sqlalchemy import select, update

from plainsight import plaid, store
from tests.fakes import fake_plaid, sign_in


def connect(client):
    assert client.post("/api/me/connect", json={"institution_id": "ins_109508"}).status_code == 200


def disconnect(client, target):
    return client.delete("/api/me/items/" + target, headers={"origin": "https://testserver"})


@pytest.mark.parametrize("failure,confirmed", [(None, True), ("ITEM_NOT_FOUND", True), ("INVALID_ACCESS_TOKEN", False),
                                              ("plaid_unreachable", False), ("broken-seal", False)])
def test_last_item_returns_revocation_status_after_local_erasure(client, monkeypatch, failure, confirmed):
    fake_plaid(monkeypatch)
    uid = sign_in(client)
    connect(client)
    row = store.one(select(store.items).where(store.items.c.user_id == uid))
    if failure == "broken-seal":
        store.run(update(store.items).where(store.items.c.id == row['id']).values(sealed="invalid"))
    elif failure:
        def fail(access):
            raise plaid.PlaidError(failure, "private upstream detail")
        monkeypatch.setattr(plaid, "remove", fail)
    r = disconnect(client, row['plaid_item_id'])
    assert r.status_code == 200 and r.json()['institutions'] == []
    assert r.json()['plaid_unconfirmed'] == ([] if confirmed else [row['institution']['name']])
    assert 'private upstream detail' not in r.text and row['sealed'] not in r.text
    assert store.one(select(store.items).where(store.items.c.id == row['id'])) is None


def test_disconnect_prunes_only_row_scoped_data_and_stale_edits(client, monkeypatch):
    fake_plaid(monkeypatch)
    uid = sign_in(client)
    connect(client)
    connect(client)
    first, other = store.all_(select(store.items).where(store.items.c.user_id == uid).order_by(store.items.c.created_at))
    left = next(iter(first['transactions']))
    right = next(iter(other['transactions']))
    prefs = {"edits": {left: {"note": "private note"}, right: {"merchant": "keep"}},
             "rules": [{"match": "coffee", "category": "FOOD_AND_DRINK"}], "goals": [{"name": "keep"}]}
    store.set_prefs(uid, prefs)
    a, b = [i['id'] + '.' + '0' * 64 for i in (first, other)]
    for k in (a, b):
        store.set_transaction_review(uid, k, True)
    r = disconnect(client, first['id'])
    assert r.status_code == 200 and r.json()['plaid_unconfirmed'] == []
    expected = {**prefs, "edits": {right: {"merchant": "keep"}}}
    assert store.get_prefs(uid) == expected
    assert [i['id'] for i in r.json()['institutions']] == [other['plaid_item_id']]
    assert "private note" not in r.text
    # A delayed prefs request/mark from an old tab cannot restore forgotten data.
    store.set_prefs(uid, prefs)
    store.set_transaction_review(uid, a, True)
    assert store.get_prefs(uid) == expected
    assert store.all_(select(store.transaction_reviews)) == [{"user_id": uid, "key": b}]


def test_foreign_item_id_cannot_revoke_or_clear_another_member(client, monkeypatch):
    fake_plaid(monkeypatch)
    owner = sign_in(client)
    connect(client)
    row = store.one(select(store.items).where(store.items.c.user_id == owner))
    sign_in(client)
    calls = []
    monkeypatch.setattr(plaid, "remove", calls.append)
    for identifier in ('id', 'plaid_item_id'):
        assert disconnect(client, row[identifier]).status_code == 404
    assert not calls and store.one(select(store.items).where(store.items.c.id == row['id']))


def test_account_deletion_detaches_referral_ledger_without_erasing_other_members(client):
    other = sign_in(client)
    uid = sign_in(client)
    for token, member in (("my-token", uid), ("other-token", other), ("anon-token", None)):
        store.referral_record(token, member, "card", "detail", "2026-11-15")
        store.referral_update(token, notes="private note", state="paid", commission_cents=500)
    r = client.delete('/api/me', headers={"origin": "https://testserver"})
    assert r.status_code == 200 and r.json()['deleted']
    row = store.referral_lookup("my-token")
    assert row['user_id'] is None and row['notes'] is None and row['commission_cents'] == 500
    assert row['state'] == 'paid' and row['card_id'] == 'card'
    store.referral_record("late-token", uid, "card", "detail", "2026-11-15")
    assert store.referral_lookup("late-token")['user_id'] is None
    assert store.referral_lookup("other-token")['user_id'] == other
    assert store.referral_lookup("other-token")['notes'] == store.referral_lookup("anon-token")['notes'] == "private note"
