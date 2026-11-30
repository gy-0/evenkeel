"""A close filing targets one visible posted row, not every transaction with its provider ID."""
import hashlib
import io
import time
from concurrent.futures import ThreadPoolExecutor
from threading import Barrier

from fastapi.testclient import TestClient
from datetime import date
from zipfile import ZipFile

from sqlalchemy import insert, select, update

from plainsight import clock, store
from tests.fakes import sign_in

PATH = '/api/me/month-close'
MONTH = '2026-11'


def seed(uid, name='North', account='acct', cents=-1250, pending=False):
    item_id = store.new_id()
    transaction = dict(transaction_id='same-id', account_id=account, amount=cents / 100,
                       pending=pending, date=MONTH+'-02', name='Same description', iso_currency_code='USD')
    store.run(insert(store.items).values(id=item_id,user_id=uid,sealed='unused',created_at=1,
        institution={'name':name,'plaid_id':name}, accounts={'accounts':[{'account_id':account,'name':'Checking'}]},
        transactions={'same-id':transaction},status='ok'))
    return item_id


def test_one_row_same_id_reversible_and_private(client, monkeypatch):
    monkeypatch.setattr(clock,'today',lambda:date(2026,11,30))
    uid = sign_in(client,plan='plus')
    first=seed(uid)
    seed(uid,'South','acct2')
    prefs={'edits':{'same-id':{'note':'keep my note','merchant':'kept merchant','income':False}},'rules':[]}
    store.set_prefs(uid,prefs)
    get=lambda:client.get(PATH,params={'month':MONTH}).json()  # noqa: E731
    n,s=sorted(get()['rows'],key=lambda r:r['institution'])
    ref=n['filing_ref']
    assert ref != s['filing_ref'] and n['bucket']==s['bucket']=='other_in'
    def file(previous, filing):
        return client.post(PATH+'/filing',json={'month':MONTH,'ref':ref,'previous':previous,'filing':filing})
    assert file(None,'TRAVEL').status_code==409
    j=file(None,'INCOME').json()
    assert j['currencies'][0]['income_cents']==j['currencies'][0]['other_in_cents']==1250
    assert {r['institution']:r['bucket'] for r in j['rows']}=={'North':'income','South':'other_in'}
    assert store.get_prefs(uid)==prefs
    assert file(None,'OTHER_CREDIT').status_code==409  # another device already changed this filing
    with ZipFile(io.BytesIO(client.get(PATH+'/export',params={'month':MONTH}).content)) as z:
        assert ref.encode() not in b''.join(z.read(n) for n in z.namelist())
        assert first.encode() not in z.read('ledger.csv') and b'INCOME' in z.read('ledger.csv')
    assert file('INCOME',None).json()['currencies'][0]['other_in_cents']==2500
    file(None,'OTHER_CREDIT').raise_for_status()
    # Another user cannot obtain or apply the previous member's reference, even for the same feed values.
    uid2=sign_in(client,plan='plus');seed(uid2)
    assert file('OTHER_CREDIT',None).status_code==409
    assert get()['rows'][0]['filing'] is None
    store.delete_user(uid)
    assert not store.all_(select(store.close_filings).where(store.close_filings.c.user_id==uid))


def test_changed_row_and_outside_history_cannot_be_filed(client,monkeypatch):
    monkeypatch.setattr(clock,'today',lambda:date(2026,11,30))
    req={'month':MONTH,'ref':'0'*64,'filing':'TRAVEL','previous':None}
    assert client.post(PATH+'/filing',json=req).status_code==401
    uid=sign_in(client)
    item=seed(uid,cents=750)
    seed(uid,'Pending','pending-acct',pending=True)
    get=lambda:client.get(PATH,params={'month':MONTH}).json()  # noqa: E731
    rows=get()['rows'];pending=next(r for r in rows if r['bucket']=='pending')
    assert 'filing_ref' not in pending
    req['ref']=next(r for r in rows if r['bucket']=='unclassified_out')['filing_ref']
    j=client.post(PATH+'/filing',json=req).json()
    assert j['currencies'][0]['spend_cents']==750
    assert next(r for r in j['rows'] if r.get('filing'))['category']=='TRAVEL'
    table=store.items
    txns=store.one(select(table.c.transactions).where(table.c.id==item))['transactions']
    txns['same-id']['amount']=9
    store.run(update(table).where(table.c.id==item).values(transactions=txns))
    assert client.post(PATH+'/filing',json={**req,'previous':'TRAVEL','filing':None}).status_code==409
    assert get()['currencies'][0]['unclassified_out_cents']==900
    req['ref']=next(r for r in get()['rows'] if r.get('filing_ref'))['filing_ref']
    monkeypatch.setattr(clock,'today',lambda:date(2027,11,30))
    assert client.post(PATH+'/filing',json=req).status_code==409
    assert not get()['rows']


def test_two_signed_in_devices_race_then_bank_changes_status_and_member_unlinks(client, monkeypatch):
    monkeypatch.setattr(clock, 'today', lambda: date(2026, 11, 30))
    uid = sign_in(client)
    item = seed(uid)
    token = 'second-session-' + store.new_id()
    store.run(insert(store.sessions).values(user_id=uid, token_hash=hashlib.sha256(token.encode()).hexdigest(),
                                           expires_at=time.time() + 3600))
    with TestClient(client.app, base_url='https://testserver') as other_device:
        other_device.cookies.set('ps_session', token)
        def row(device):
            return device.get(PATH, params={'month': MONTH}).json()['rows'][0]
        preview_a, preview_b = row(client), row(other_device)
        assert preview_a['filing_ref'] == preview_b['filing_ref'] and preview_a['filing'] is preview_b['filing'] is None
        body = {'month': MONTH, 'ref': preview_a['filing_ref'], 'previous': None}
        barrier = Barrier(2)
        def save(device, filing):
            barrier.wait(timeout=5)
            return device.post(PATH + '/filing', json={**body, 'filing': filing}).status_code, filing
        with ThreadPoolExecutor(2) as pool:
            a = pool.submit(save, client, 'INCOME')
            b = pool.submit(save, other_device, 'OTHER_CREDIT')
            results = [a.result(timeout=10), b.result(timeout=10)]
        assert sorted(code for code, _ in results) == [200, 409]
        winner = next(value for code, value in results if code == 200)
        assert row(client)['filing'] == row(other_device)['filing'] == winner

        table = store.items
        raw = store.one(select(table.c.transactions).where(table.c.id == item))['transactions']
        raw['same-id']['pending'] = True
        store.run(update(table).where(table.c.id == item).values(transactions=raw))
        pending = row(other_device)
        assert pending['bucket'] == 'pending' and 'filing' not in pending and 'filing_ref' not in pending
        retry = {**body, 'previous': winner, 'filing': None}
        assert other_device.post(PATH + '/filing', json=retry).status_code == 409
        # Unlink removes the old revision's filing even though that row is no longer eligible for editing.
        client.delete('/api/me/items/' + item).raise_for_status()
        assert not store.all_(select(store.close_filings).where(store.close_filings.c.user_id == uid))
        assert other_device.post(PATH + '/filing', json=retry).status_code == 409
        seed(uid)  # relinking the same bank and transaction cannot resurrect a filing
        assert row(client)['filing'] is None and row(client)['filing_ref'] != body['ref']

def test_fresh_month_points_back_to_an_untouched_prior_month(client, monkeypatch):
    monkeypatch.setattr(clock,'today',lambda:date(2026,12,3))
    uid = sign_in(client,plan='plus')
    seed(uid)  # one posted row inside 2026-11
    j = client.get(PATH,params={'month':'2026-12'}).json()
    assert j['prior_untouched'] == MONTH
    # filing one entry in the prior month counts as touched: the nudge quiets
    prior = client.get(PATH,params={'month':MONTH}).json()
    ref = prior['rows'][0]['filing_ref']
    client.post(PATH+'/filing',json={'month':MONTH,'ref':ref,'previous':None,'filing':'INCOME'}).raise_for_status()
    j2 = client.get(PATH,params={'month':'2026-12'}).json()
    assert 'prior_untouched' not in j2


def test_no_nudge_for_months_that_are_not_current_or_without_entries(client, monkeypatch):
    monkeypatch.setattr(clock,'today',lambda:date(2026,12,3))
    uid = sign_in(client,plan='plus')
    # nothing seeded at all: no prior entries, no nudge
    assert 'prior_untouched' not in client.get(PATH,params={'month':'2026-12'}).json()
    seed(uid)
    # viewing the prior month itself never nudges elsewhere
    assert 'prior_untouched' not in client.get(PATH,params={'month':MONTH}).json()
    store.delete_user(uid)
