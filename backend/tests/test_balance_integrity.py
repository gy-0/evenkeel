"""Incomplete bank balance fields must not erase the ledger or create money."""
from datetime import date

from plainsight import alerts, ask, money, overview
from plainsight.statement_check import _project


def account(key, unit, current, kind='depository'):
    return {'account_id': key, 'name': key, 'type': kind,
            'subtype': 'checking' if kind == 'depository' else 'credit card',
            'balances': {'current': current, 'iso_currency_code': unit, 'available': 900,
                         'limit': 8000 if kind == 'credit' else None}}


def build(accounts, rows):
    accts, txns = money.from_plaid({'accounts': accounts}, [
        {'account_id': key, 'transaction_id': f'row{i}', 'amount': amount, 'date': '2026-10-01',
         'name': 'Coffee', 'iso_currency_code': unit, 'pending': False} for i, (key, amount, unit) in enumerate(rows)])
    for a in accts:
        a['institution_id'] = 'bank'
    o = overview.build(accts, txns, [{'id': 'bank', 'name': 'Sample bank'}], money.primary_currency(accts), date(2026, 11, 1))
    return o


def test_mixed_real_balances_history_credit_and_native_flows():
    accounts = [account('cad_zero', 'CAD', 0), account('card', 'CAD', 200, 'credit'),
                account('no_card_balance', 'CAD', None, 'credit'), account('usd', 'USD', 500),
                account('no_unit', None, 1000), account('no_cash_balance', 'CAD', None)]
    o = build(accounts, [('cad_zero', 3, 'CAD'), ('usd', 4, 'USD'), ('no_unit', 5, None), ('no_unit', 6, 'CAD'),
                         ('no_cash_balance', 7, None)])
    accts = {a['id']: a for a in o['accounts']}
    assert len(accts) == 6 and accts['no_unit']['currency'] is None and accts['no_unit']['balance_cents'] is None
    assert accts['cad_zero']['balance_cents'] == o['cash']['balance_cents'] == 0
    assert o['currency'] == 'CAD' and o['other_currencies'] == ['USD']
    assert o['balance_coverage'] == {'status': 'partial', 'counted': 2, 'total': 5}
    assert o['cash']['balance_status'] == 'partial' and o['cash']['safe'] is None
    assert o['forecast']['days'] == [] and o['forecast']['start_cents'] is None
    assert o['net_worth']['net_cents'] == -20000
    assert o['credit']['utilization'] == 0.025
    assert set(o['balances']['series']) == {'cad_zero', 'card', 'usd'}
    assert set(o['balances']['review_from']) == {'cad_zero', 'usd'}
    assert [(r['id'], r['balance_cents']) for r in o['smoothing_rows']] == [('row1', 50000)]
    assert o['smoothing_currency'] == 'USD'
    assert len(o['transactions']) == 5 and sum(t['currency'] is None for t in o['transactions']) == 1
    assert o['cash_flow'][0]['spending_cents'] == 1600
    assert not any(a['kind'] in ('low_balance', 'safe_short') for a in alerts.compute(o))
    ref = {'account_id': 'no_cash_balance', 'currency': 'CAD', 'day': o['as_of'], 'cents': 0, 'item_id': 'item'}
    # Give the statement checker a valid binding and a fresh cache so only the
    # missing anchor prevents a verdict. The genuine zero matches on the same day.
    from datetime import datetime, timezone
    from unittest.mock import patch
    now = datetime(2026, 11, 1, tzinfo=timezone.utc).timestamp()
    items = [{'id': 'item', 'institution': {'id': 'bank'}, 'accounts': {'accounts': accounts},
              'synced_at': now, 'status': 'ok'}]
    o['source'] = {'syncing': False}
    with patch('plainsight.statement_check.store.now', return_value=now):
        assert _project(ref, items, o)['estimate_cents'] is None
        assert _project({**ref, 'account_id': 'cad_zero'}, items, o)['comparison'] == 'matches_estimate'


def test_fully_unavailable_keeps_history_and_refuses_balance_claims():
    o = build([account('cad', 'CAD', None), account('unknown', None, 3000)], [('cad', 40, 'CAD')])
    assert o['balance_coverage'] == {'status': 'unavailable', 'counted': 0, 'total': 2}
    assert o['cash']['available_cents'] is o['cash']['balance_cents'] is o['cash']['free_cents'] is None
    assert o['cash']['balance_status'] == 'unavailable' and o['forecast']['low'] is None
    assert o['net_worth']['daily'] == [] and o['net_worth']['net_cents'] is None
    assert o['balances']['series'] == {} and o['smoothing_rows'] == []
    assert o['review']['profile']['cushion_months'] is None
    assert o['transactions'][0]['amount_cents'] == -4000
    assert not ask.answer('How much can I safely spend?', o, use_llm=False)['facts']


def test_real_zero_is_a_complete_forecast_anchor():
    o = build([account('zero', 'USD', 0)], [('zero', 20, 'USD')])
    assert o['balance_coverage']['status'] == o['cash']['balance_status'] == 'complete'
    assert o['net_worth']['net_cents'] == o['forecast']['start_cents'] == 0
    assert o['forecast']['days'] and o['cash']['safe']['cents'] == 0


def test_signed_in_history_survives_missing_balance_and_unit(client, monkeypatch):
    from plainsight import plaid
    from tests.fakes import fake_plaid, sign_in

    fake_plaid(monkeypatch)
    sign_in(client, plan='plus')
    monkeypatch.setattr(plaid, 'accounts', lambda _: {'item': {'institution_id': 'ins_1'},
                        'accounts': [account('acc-1', None, None)]})
    monkeypatch.setattr(plaid, 'sync_changes', lambda *_: ([{'account_id': 'acc-1', 'transaction_id': 'posted',
                        'date': '2026-11-10', 'name': 'Coffee', 'amount': 6.5, 'iso_currency_code': 'CAD'}],
                        [], [], 'cur-1', 'HISTORICAL_UPDATE_COMPLETE'))
    client.post('/api/me/connect', json={'institution_id': 'ins_109508'}).raise_for_status()
    o = client.get('/api/me/overview').json()
    assert o['accounts'][0]['currency'] is None and o['balance_coverage']['status'] == 'unavailable'
    assert o['currency'] == 'CAD' and o['cash_flow'][0]['spending_cents'] == 650
    assert o['transactions'][0]['currency'] == 'CAD' and o['transactions'][0]['review_key']
    assert o['transactions'][0]['id'] == 'posted' and o['transactions'][0]['amount_cents'] == -650
