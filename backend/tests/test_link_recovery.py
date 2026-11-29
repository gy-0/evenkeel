"""User-initiated recovery never exchanges a public token or creates/replaces an Item."""
from datetime import datetime, timedelta, timezone

from sqlalchemy import select, update

from plainsight import me, plaid, store, vault
from tests.fakes import fake_plaid, sign_in


def bank(client, monkeypatch):
    uid = sign_in(client)
    fake_plaid(monkeypatch)
    client.post('/api/me/connect', json={'institution_id':'ins_109508'}).raise_for_status()
    row = store.one(select(store.items))
    return uid, row, '/api/me/items/' + row['id'] + '/repair'


def test_repair_uses_existing_item_only_and_verifies_provider(client, monkeypatch):
    uid, row, url = bank(client, monkeypatch)
    key = row['id'] + '.fixture'
    store.set_transaction_review(uid, key, True)
    store.set_prefs(uid, {'edits':{next(iter(row['transactions'])):{'note':'mine'}}})
    assert client.post(url).status_code == 409
    store.run(update(store.items).values(status='error',error='{"error_code":"ITEM_LOGIN_REQUIRED"}'))
    item = {'item_id':row['plaid_item_id'], 'error':{'error_code':'ITEM_LOGIN_REQUIRED'}}
    def provider(path, body):
        if path == '/link/token/create':
            assert body['user']['client_user_id'] == uid and body['access_token'] == 'access-1'
            assert 'products' not in body and 'transactions' not in body
            return {'link_token':'link-update-fixture'}
        assert path == '/item/get'
        return {'item':item}
    monkeypatch.setattr(plaid, 'call', provider)
    resp = client.post(url)
    assert resp.status_code == 200 and 'no-store' in resp.headers['cache-control'] and 'access-1' not in resp.text
    proof = {'proof':resp.json()['proof']}
    check = lambda: client.post(url+'/verify', json=proof).json()  # noqa: E731
    not_yet = check()
    assert not_yet['status'] == 'unconfirmed' and not_yet['overview']['institutions'][0]['repair_id'] == row['id']
    item['error'] = None
    store.run(update(store.items).values(status='error',error='USER_PERMISSION_REVOKED'))
    assert check()['status'] == 'unconfirmed'
    store.run(update(store.items).values(status='error',error='ITEM_LOGIN_REQUIRED'))
    ok = check()
    assert ok['status'] == 'updated' and 'repair_id' not in ok['overview']['institutions'][0]
    after, = store.all_(select(store.items))
    assert all(after[k] == row[k] for k in ('id','sealed','user_id','institution','transactions'))
    assert store.one(select(store.transaction_reviews))['key'] == key and store.get_prefs(uid)['edits']
    sign_in(client)
    assert client.post(url).status_code == 404 and client.post(url+'/verify',json=proof).status_code == 404
    client.cookies.clear()
    assert client.post(url).status_code == 401


def test_repair_declines_bad_seal_expired_proof_and_nonrecoverable_codes(client, monkeypatch):
    uid, row, url = bank(client, monkeypatch)
    store.run(update(store.items).values(status='error',error='USER_PERMISSION_REVOKED'))
    assert client.post(url).status_code == 409
    store.run(update(store.items).values(status='error',error='ITEM_LOGIN_REQUIRED',sealed='legacy-invalid'))
    assert client.post(url).status_code == 502
    for proof in ('invalid', vault.seal({'purpose':'repair','uid':uid,'item':row['id'],'exp':1})):
        assert client.post(url+'/verify',json={'proof':proof}).status_code == 409
    monkeypatch.setattr(me.REPAIR_LIMIT, 'allow', lambda k:False)
    assert client.post(url).status_code == 429


def test_upcoming_consent_survives_refresh_and_requires_verified_renewal(client, monkeypatch):
    uid, row, url = bank(client, monkeypatch)
    store.run(update(store.items).values(error='PENDING_DISCONNECT'))
    me.sync_item(store.one(select(store.items)))
    b = client.get('/api/me/overview').json()['institutions'][0]
    assert b['repair_id'] == row['id'] and not b.get('stale')
    item = {'item_id':row['plaid_item_id'], 'consent_expiration_time':datetime.now(timezone.utc).isoformat()}
    monkeypatch.setattr(plaid,'call',lambda path,body: {'item':item} if path=='/item/get' else {'link_token':'link'})
    proof = {'proof':client.post(url).json()['proof']}
    assert client.post(url+'/verify',json=proof).json()['status'] == 'unconfirmed'
    item['consent_expiration_time'] = (datetime.now(timezone.utc)+timedelta(days=90)).isoformat()
    ok = client.post(url+'/verify',json=proof).json()
    assert ok['status'] == 'updated' and 'repair_id' not in ok['overview']['institutions'][0]
