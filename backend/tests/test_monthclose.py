import codecs
import csv
import io
from datetime import date, timedelta
from html.parser import HTMLParser
from zipfile import ZipFile

import pytest

from plainsight import clock, close_routes, monthclose
from tests.fakes import fake_plaid, sign_in


@pytest.mark.parametrize('month', ['2026-00','2026-13','0000-01','2026-1','2026-01 ','202601','２０２６-０１'])
def test_no_normalization(client, month):
    for suffix in ['', '/export']:
        assert client.post('/api/month-close'+suffix,json={'persona_id':'maya','month':month}).status_code == 422


def test_current_calendar_month_is_explicitly_unfinished_on_screen_and_in_archive(client):
    day = clock.server_today().isoformat()
    body = {'persona_id':'maya', 'month':day[:7]}
    overview = client.post('/api/month-close', json=body).json()
    assert overview['period_state'] == 'month_to_date'
    with ZipFile(io.BytesIO(client.post('/api/month-close/export', json=body).content)) as package:
        assert 'Month to date.' in package.read('summary.html').decode()
        row = next(csv.DictReader(io.StringIO(package.read('ledger.csv').decode('utf-8-sig'))), None)
        if row:
            assert row['period_state'] == 'month_to_date'


def test_sample_only_and_calendar(client):
    local = (clock.server_today() - timedelta(days=1)).isoformat()
    previous = date.fromisoformat(local).replace(day=1) - timedelta(days=1)
    body = {'persona_id':'priya','month':previous.isoformat()[:7]}
    for extra in [{'source':'account'}, {'transactions':[]}, {'persona_id':'other'}]:
        assert client.post('/api/month-close',json={**body, **extra}).status_code == 422
    j = client.post('/api/month-close',json=body,headers={'X-Client-Date':local}).json()
    assert j['as_of'] == local and j['source'] == 'demo' and j['currencies'][0]['currency'] == 'CAD'
    r = client.post('/api/month-close/export',json=body,headers={'X-Client-Date':local})
    assert 'demo-sample' in r.headers['Content-Disposition']
    with ZipFile(io.BytesIO(r.content)) as z:
        assert set(z.namelist()) == {'statement-summary.csv','account-activity.csv','ledger.csv','README.txt','summary.html','balance-movement.csv','account-movement.csv'}
        assert b'synthetic demo sample' in z.read('README.txt')
        sheet = z.read('summary.html').decode()
        assert all(label in sheet for label in ['Synthetic sample','月结核对表','@media print','Statement comparison','C$','Your bank statement','Asset movement','资产变动','estimates, never statement values','未解释差额'])
        assert j['as_of'] in sheet and j['rows'][0]['institution'] in sheet
        assert all(z.read(f).startswith(codecs.BOM_UTF8) for f in z.namelist() if f.endswith('.csv'))
        out = list(csv.DictReader(io.StringIO(z.read('ledger.csv').decode('utf-8-sig'))))
        assert len(out) == len(j['rows']) and all(r['source'] == 'synthetic demo sample' for r in out)


def test_member_scope_and_gates(client, monkeypatch):
    base = '/api/me/month-close'
    params = {'month':'2026-11'}
    assert client.get(base, params=params).status_code == 401
    assert client.get(base+'/export', params=params).status_code == 401
    fake_plaid(monkeypatch)
    sign_in(client,plan='plus')
    client.post('/api/me/connect', json={'institution_id':'ins_109508'}).raise_for_status()
    monkeypatch.setattr(clock,'today', lambda:date(2026,11,30))
    j = client.get(base,params=params).json()
    assert len(j['rows']) == 3 and j['source'] == 'member'
    assert client.get(base+'/export',params=params).headers['cache-control'] == 'no-store'
    sign_in(client)
    assert client.get(base,params=params).json()['rows'] == []
    r = client.get(base+'/export',params={**params,'plan':'plus'})
    assert r.status_code == 402 and r.json()['error']['code'] == 'plan_limit'


def test_native_currency_buckets_and_archive_privacy():
    today = date(2026, 11, 25)
    def tx(name, amount, primary=None, **kw):
        return dict(account_id='secret-acct',date='2026-11-02',name=name,amount=amount,pending=False,
                    personal_finance_category={'primary':primary}, **kw)
    txns = [tx('Pay',-100,'INCOME'), tx('Refund',-5,'INCOME'), tx('Card payment',5,'LOAN_PAYMENTS'),
            tx('Move',-1,'TRANSFER_IN'), tx('Move',4,'TRANSFER_OUT'), tx('=1+1',20,'TRAVEL'),
            tx('Other',10), tx('Foreign',2,'MEDICAL',iso_currency_code='CAD'),
            {**tx('Hold',99,'TRAVEL'),'pending':True}, tx('No currency',8,unofficial_currency_code='points'),
            tx('Unknown',None), {**tx('Unlinked',1),'account_id':'orphan'},
            {**tx('Bad date',1),'date':'2026-02-30'}, {**tx('Old',1),'date':'2025-02-01'},
            {**tx('Future',1),'date':'2026-11-26'}, tx('Unknown inflow',-2), tx('Fix',-3)]
    source = {'status':'syncing','institution':{'name':'Local bank'},'transactions':dict(enumerate(txns)),
              'accounts':{'accounts':[{'account_id':'secret-acct','name':'Checking xxxx0055','mask':'0055',
                                       'balances':{'iso_currency_code':'USD'}}]}}
    rows,cov,_ = close_routes.stored_rows([source], {'edits':{16:{'income':True}}}, today, False)
    p = close_routes._project(rows,'2026-11',today,'member',cov)
    cad,usd = p['currencies']
    assert cad['spend_cents'] == 200
    assert (usd['income_cents'],usd['other_in_cents'],usd['transfer_in_cents'],usd['posted_in_cents']) == (10300,700,100,11100)
    assert (usd['spend_cents'],usd['card_payment_out_cents'],usd['transfer_out_cents'],usd['unclassified_out_cents'],usd['posted_out_cents']) == (2000,500,400,1000,3900)
    assert usd['pending_out_cents'] == 9900 and usd['pending_count'] == 1
    assert p['coverage']['excluded_count'] == 3 and p['coverage']['truncated'] and p['coverage']['syncing']
    assert p['coverage']['undated_count'] == 1
    with ZipFile(io.BytesIO(monthclose.package(p))) as z:
        data = z.read('ledger.csv').decode('utf-8-sig')
        grouped = list(csv.DictReader(io.StringIO(z.read('account-activity.csv').decode('utf-8-sig'))))
        assert len(grouped) == 2 and {x['currency'] for x in grouped} == {'CAD','USD'}
        assert 'secret-acct' not in data and '0055' not in data and "'=1+1" in data and '-2000' in data
        html = z.read('summary.html').decode()
        assert all(s in html for s in ('Posted total', '$111.00', '$39.00', 'C$2.00', 'Other credit','未分类支出','Excluded','A bank is still syncing.'))
        assert '0055' not in html and 'secret-acct' not in html


def test_sheet_escapes_all_bank_text_and_never_requests_resources():
    payload = '<img src="//invalid"><script>bad()</script>&'
    day = date(2026, 11, 4)
    row = dict(date=day.isoformat(),known_account=True, institution=payload, account=payload, description=payload,
               amount_cents=-1234, pending=True,currency='USD',row_source='member_sandbox',category='OTHER')
    cov = {**monthclose.coverage(), 'stale_banks':[payload]}
    p = monthclose.project([row],'2026-11',day,'member',cov)
    with ZipFile(io.BytesIO(monthclose.package(p))) as z:
        html = z.read('summary.html').decode()
    class Offline(HTMLParser):
        def handle_starttag(self, tag, attrs):
            assert tag not in ('script','img','link','iframe','object','embed','form','a','base')
            assert not any(k.startswith('on') or k in ('src','href','srcset','action') for k,_ in attrs)
    Offline().feed(html)
    assert html.count('&lt;img') >= 5 and payload not in html
    assert 'Includes sandbox data' in html and '−$12.34' in html


def test_empty_printable_retains_limits_and_identity(client):
    res = client.post('/api/month-close/export',json={'month':'0001-01','persona_id':'maya'})
    with ZipFile(io.BytesIO(res.content)) as z:
        sheet = z.read('summary.html').decode()
        assert 'No activity could be totalled' in sheet and 'Synthetic sample' in sheet
        assert 'No visible entries were flagged' in sheet and 'opening or closing balances' in sheet


def test_saved_balance_checks_csv_and_printable_scope():
    p = monthclose.project([], '2026-11', date(2026,11,30), 'member',
                           {**monthclose.coverage(), 'possible_overlap_banks':['Overlap bank']})
    base = dict(account_name='Account 1', closing_date='2026-11-09', currency='CAD', statement_cents=-5000,
                estimate_cents=-2500, variance_cents=-2500, comparison='difference', item_id='hidden-item')
    p['statement_checks'] = [base, {**base, 'account_name':'Account 2', 'currency':'USD', 'estimate_cents':-5000,
                             'variance_cents':0, 'comparison':'matches_estimate'},
                             {**base, 'closing_date':'2026-10-09'}, {**base, 'closing_date':'2026-11-32'},
                             {**base, 'account_name':'=Bank <redacted> · Checking (2)', 'comparison':'possible_overlap', 'mask':'4444'},
                             {**base, 'account_name':'Account 3', 'comparison':'unavailable'},
                             {**base, 'account_name':'Account 4', 'variance_cents':555}]
    with ZipFile(io.BytesIO(monthclose.package(p))) as z:
        raw = z.read('statement-checks.csv')
        assert raw.startswith(codecs.BOM_UTF8)
        rows = list(csv.DictReader(io.StringIO(raw.decode('utf-8-sig'))))
        by = {r['account_name']: r for r in rows}
        assert len(rows) == 5 and by['Account 1']['variance_cents'] == '-2500'
        assert by['Account 2']['variance_cents'] == '0' and by['Account 2']['currency'] == 'USD'
        assert '=Bank &lt;redacted&gt;' in z.read('summary.html').decode()
        for alias in ("'=Bank <redacted> · Checking (2)", 'Account 3','Account 4'):
            assert by[alias]['statement_cents'] == '-5000' and not by[alias]['estimate_cents'] and not by[alias]['variance_cents']
        sheet = z.read('summary.html').decode()
        for label in ['Saved closing balances', '−C$50.00', '−C$25.00', '$0.00', 'Comparison withheld', 'Overlap bank', '流水合计可能重复计算']:
            assert label in sheet
        for secret in ('<redacted>', '4444', 'hidden-item', 'matches_estimate', '2026-10-09'):
            assert secret not in sheet
        assert b'4444' not in raw and b'hidden-item' not in raw
    with ZipFile(io.BytesIO(monthclose.package({**p, 'source':'demo'}))) as demo:
        assert 'statement-checks.csv' not in demo.namelist()
        assert b'Saved closing balances' not in demo.read('summary.html') and b'50.00' not in demo.read('summary.html')

def make_row(**kw):
    base = dict(date='2026-11-05', institution='Test Bank', account='Checking', description='Entry',
                currency='USD', amount_cents=1000, bucket=None, category='GENERAL_MERCHANDISE', row_source='member_bank')
    base.update(kw)
    return base


def close_projection(rows, **cov):
    p = dict(version=monthclose.VERSION, month='2026-11', as_of='2026-11-30', source='member',
             period_state='past', available_months=['2026-11'],
             coverage={**monthclose.coverage(), 'first_date':'2026-11-05', 'last_date':'2026-11-05', **cov},
             currencies=[], rows=rows)
    groups = {}
    for r in rows:
        monthclose._accumulate(groups, r['currency'], r['bucket'], r['currency'], r['amount_cents'], r.get('filing'))
    p['currencies'] = [groups['USD']]
    return p

def test_confirmed_filings_flow_into_the_export(client):
    # The flagship promise: what the member confirmed must stay visibly apart from what the system inferred,
    # in the printable sheet and in the machine-readable account CSV alike.
    income_filed = make_row(amount_cents=500000, bucket='income', category='INCOME', filing='INCOME')
    income_inferred = make_row(amount_cents=300000, bucket='income', category='INCOME')
    spend_filed = make_row(amount_cents=-20000, bucket='spend', filing='GENERAL_MERCHANDISE')
    spend_inferred = make_row(amount_cents=-9000, bucket='spend')
    rows = [income_filed, income_inferred, spend_filed, spend_inferred]
    p = close_projection(rows)
    g = p['currencies'][0]
    assert g['confirmed_income_cents'] == 500000
    assert g['confirmed_spend_cents'] == 20000
    blob = monthclose.package(p)
    with ZipFile(io.BytesIO(blob)) as z:
        sheet = z.read('summary.html').decode()
        assert 'Of which you confirmed' in sheet and '其中您已确认' in sheet
        acct = list(csv.DictReader(io.StringIO(z.read('account-activity.csv').decode('utf-8-sig'))))
        assert acct[0]['confirmed_income_cents'] == '500000'
        assert acct[0]['confirmed_spend_cents'] == '20000'


def test_unfiled_export_shows_no_confirmation_line(client):
    # Nothing confirmed means no confirmation row at all — the sheet never implies a review that did not happen.
    rows = [make_row(amount_cents=500000, bucket='income', category='INCOME')]
    p = close_projection(rows)
    with ZipFile(io.BytesIO(monthclose.package(p))) as z:
        sheet = z.read('summary.html').decode()
        assert 'Of which you confirmed' not in sheet and '其中您已确认' not in sheet


def test_variance_candidates_are_leads_not_proof(client):
    # A nonzero difference lists the ledger entries that could explain part of it — flagged as leads,
    # never as established facts about the bank's books.
    rows = [
        make_row(amount_cents=-45000, bucket='unclassified_out', description='WIRE OUT', date='2026-11-04'),
        make_row(amount_cents=8000, bucket='pending', description='HOTEL PENDING', date='2026-11-06'),
        make_row(amount_cents=500000, bucket='income', category='INCOME'),
    ]
    p = close_projection(rows)
    p['statement_checks'] = [dict(account_name='Account 1', closing_date='2026-11-09', currency='USD', statement_cents=100000,
                                  estimate_cents=150000, variance_cents=-50000, comparison='difference')]
    with ZipFile(io.BytesIO(monthclose.package(p))) as z:
        sheet = z.read('summary.html').decode()
        assert 'may explain part of the difference' in sheet and '仅是线索，不是证明' in sheet
        assert 'WIRE OUT' in sheet and 'HOTEL PENDING' in sheet
        # income rows are never candidates; the wire appears once in the queue and once as a lead
        assert 'WIRE OUT' in sheet.split('Saved closing balances')[-1].split('Entries to check')[0]


def test_zero_difference_lists_no_candidates(client):
    # A matching balance means nothing to explain — the sheet must not invent doubts.
    rows = [make_row(amount_cents=-45000, bucket='unclassified_out', description='WIRE OUT', date='2026-11-04')]
    p = close_projection(rows)
    p['statement_checks'] = [dict(account_name='Account 1', closing_date='2026-11-09', currency='USD', statement_cents=150000,
                                  estimate_cents=150000, variance_cents=0, comparison='matches_estimate')]
    with ZipFile(io.BytesIO(monthclose.package(p))) as z:
        sheet = z.read('summary.html').decode()
        section = sheet.split('Saved closing balances')[-1].split('Entries to check')[0]
        assert 'may explain part of the difference' not in section
        # the wire stays in the review queue but never appears as a variance lead
        assert 'WIRE OUT' not in section


def test_candidates_after_closing_date_excluded(client):
    rows = [make_row(amount_cents=-45000, bucket='unclassified_out', description='LATE WIRE', date='2026-11-20')]
    p = close_projection(rows)
    p['statement_checks'] = [dict(account_name='Account 1', closing_date='2026-11-09', currency='USD', statement_cents=100000,
                                  estimate_cents=150000, variance_cents=-50000, comparison='difference')]
    with ZipFile(io.BytesIO(monthclose.package(p))) as z:
        assert 'LATE WIRE' not in z.read('summary.html').decode().split('Saved closing balances')[-1].split('Entries to check')[0]
