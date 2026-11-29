from sqlalchemy import select, update

from plainsight import me, plaid, store
from tests.fakes import fake_plaid, sign_in


def test_late_provider_response_never_rewinds_newer_ledger(client, monkeypatch):
    fake_plaid(monkeypatch)
    sign_in(client)
    client.post('/api/me/connect', json={'institution_id': 'ins_109508'}).raise_for_status()
    old = store.one(select(store.items))
    def overlapping_request(access, cursor):
        store.run(update(store.items).where(store.items.c.id == old['id']).values(cursor='newer', transactions={}, synced_at=old['synced_at']+1))
        return [], [], [], 'older', 'HISTORICAL_UPDATE_COMPLETE'
    monkeypatch.setattr(plaid, 'sync_changes', overlapping_request)
    me.sync_item(old)
    assert store.one(select(store.items))['cursor'] == 'newer'
    assert store.one(select(store.items))['transactions'] == {}


def test_refresh_cap_does_not_block_reading_or_charge_anonymous_visitors(client, monkeypatch):
    from plainsight.limits import HourlyLimit
    limit = HourlyLimit(per_key=1, total=10)
    monkeypatch.setattr(me, 'MANUAL_SYNC_LIMIT', limit)
    assert client.post('/api/me/sync').status_code == 401 and limit.count() == 0
    sign_in(client)
    client.post('/api/me/sync').raise_for_status()
    assert client.post('/api/me/sync').status_code == 429
    assert client.get('/api/me/overview').status_code == 200


def test_delayed_success_does_not_erase_new_connection_warning(client, monkeypatch):
    fake_plaid(monkeypatch)
    sign_in(client)
    client.post('/api/me/connect', json={'institution_id':'ins_109508'}).raise_for_status()
    row = store.one(select(store.items))
    store.run(update(store.items).where(store.items.c.id == row['id']).values(status='error', error='ITEM_LOGIN_REQUIRED'))
    me.sync_item(row)
    assert store.one(select(store.items))['error'] == 'ITEM_LOGIN_REQUIRED'
