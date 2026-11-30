from datetime import date

from plainsight import account_identity, close_routes, me, plaid
from tests.fakes import fake_plaid, sign_in


def acct(aid, pid=None, mask='0001'):
    return dict(account_id=aid, persistent_account_id=pid, mask=mask, name='Checking', type='depository',
                subtype='checking', balances={'current': 10.01, 'iso_currency_code': 'USD'})


def item(*accounts, status='ok', bank='ins_same'):
    return dict(institution={'name': 'A bank', 'plaid_id': bank}, accounts={'accounts': list(accounts)}, status=status)


def test_select_by_strong_identity_not_last_four_balance_or_order_of_aliases():
    select = account_identity.stored_selections
    one, two, bridge = select([item(acct('a')), item(acct('b', 'P')), item(acct('a', 'P'))])
    assert not one.excluded and two.duplicate and bridge.duplicate
    stale, fresh = select([item(acct('a', 'P'), status='error'), item(acct('b', 'P'))])
    assert stale.duplicate and not fresh.excluded
    a, b = select([item(acct('a', 'P')), item(acct('b', 'Q'))])
    assert not (a.possible_overlap or b.possible_overlap or b.duplicate)
    for mask in ('0001', None):
        a, b = select([item(acct('a')), item(acct('b', mask=mask))])
        assert a.possible_overlap and b.possible_overlap and not b.excluded
    a, b = select([item(acct('a', 'P')), item(acct('b', 'P'), bank='ins_other')])
    assert not (a.possible_overlap or b.possible_overlap or b.duplicate)


def test_partial_overlap_filters_only_shared_account_and_its_rows_in_both_consumers():
    items = [item(acct('first', 'persistent-private')), item(acct('relinked', 'persistent-private'), acct('another', mask='0789'))]
    fetched = []
    for idx, record in enumerate(items):
        txns = [{'account_id': a['account_id'], 'transaction_id': a['account_id'] + '-t', 'name':'Coffee',
                 'date':'2026-11-02', 'amount':1.25, 'pending':False} for a in record['accounts']['accounts']]
        record['transactions'] = {t['transaction_id']: t for t in txns}
        fetched.append(({'i': str(idx), 'inst': 'ins_same', 'n': 'A bank'}, (record['accounts'], (txns, True), [])))
    today = date(2026, 11, 30)
    o = me.plaid_overview(fetched, as_of=today)
    assert [a['id'] for a in o['accounts']] == ['first', 'another']
    assert {t['id'] for t in o['transactions']} == {'first-t', 'another-t'}
    assert 'persistent-private' not in str(o)
    assert o['cash']['balance_cents'] == 2002
    rows, cov, _ = close_routes.stored_rows(items, {}, today, True)
    assert [r['id'] for r in rows] == ['first-t', 'another-t']
    assert not cov['possible_overlap_banks']
    items[1]['accounts']['accounts'][0].pop('persistent_account_id')
    rows, cov, _ = close_routes.stored_rows(items, {}, today, True)
    assert len(rows) == 3 and len(cov['possible_overlap_banks']) == 2


def test_distinct_and_ambiguous_same_bank_logins_can_connect_and_never_cross_members(client, monkeypatch):
    fake_plaid(monkeypatch)
    def accounts(access):
        n = access.split('-')[-1]
        return {'item': {'institution_id': 'ins_one'}, 'accounts': [acct('acc-' + n, mask='9000' if n == '2' else '0001')]}
    monkeypatch.setattr(plaid, 'accounts', accounts)
    sign_in(client, plan='plus')
    def connect():
        response = client.post('/api/me/connect', json={'institution_id': 'ins_109508'})
        response.raise_for_status()
        return response.json()
    connect()
    o = connect()
    assert len(o['accounts']) == 2 and not any(i.get('possible_overlap') for i in o['institutions'])
    o = connect()
    assert len(o['accounts']) == 3 and o['cash']['balance_cents'] == 3003
    assert [i.get('possible_overlap', False) for i in o['institutions']] == [True, False, True]
    sign_in(client, plan='plus')
    o = connect()
    assert len(o['accounts']) == 1 and not o['institutions'][0].get('possible_overlap')
