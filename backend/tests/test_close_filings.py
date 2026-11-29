"""A close filing targets one visible posted row, not every transaction with its provider ID."""
import io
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
