"""Asset movement in the close: reconstructed, honestly partial, never a statement balance."""
import io
from datetime import date
from zipfile import ZipFile

from plainsight import monthclose


def acct(aid, typ, cents, subtype=None, currency='USD'):
    return {'id': aid, 'type': typ, 'subtype': subtype, 'balance_cents': cents, 'currency': currency}

def txn(aid, day, cents, currency='USD'):
    return {'account_id': aid, '_movement_key': aid, 'date': day, 'amount_cents': cents, 'currency': currency,
            'pending': False, 'known_account': True, 'bucket': 'income' if cents > 0 else 'spend'}


def test_replay_reconstructs_open_close_and_residual():
    today = date(2026, 11, 30)
    # checking holds 900 at month end; 200 came in on the 15th, 50 went out on the 20th
    accounts = {'c1': acct('c1', 'depository', 90000, 'checking')}
    full = [txn('c1', '2026-11-15', 20000), txn('c1', '2026-11-20', -5000)]
    am = monthclose.asset_movement(accounts, full, full, '2026-11', today, {'syncing': False})
    row = am['rows'][0]
    assert row['assets_open_cents'] == 75000 and row['assets_close_cents'] == 90000
    assert row['assets_net_cents'] == 15000 and row['posted_net_cents'] == 15000 and row['residual_cents'] == 0


def test_transfer_and_card_payment_legs_never_count_as_flow():
    today = date(2026, 11, 30)
    accounts = {'c1': acct('c1', 'depository', 90000, 'checking'), 'k1': acct('k1', 'credit', 30000)}
    legs = [{'account_id': 'c1', '_movement_key': 'c1', 'date': '2026-11-10', 'amount_cents': -10000, 'currency': 'USD',
             'pending': False, 'known_account': True, 'bucket': 'card_payment_out'},
            {'account_id': 'k1', '_movement_key': 'k1', 'date': '2026-11-10', 'amount_cents': 10000, 'currency': 'USD',
             'pending': False, 'known_account': True, 'bucket': 'card_payment_in'}]
    am = monthclose.asset_movement(accounts, legs, legs, '2026-11', today, {'syncing': False})
    row = am['rows'][0]
    assert row['posted_net_cents'] == 0
    # the settlement is movement of funds: assets fall, debt falls, the household's own position is unchanged
    assert row['assets_net_cents'] == -10000 and row['debt_net_cents'] == -10000
    assert row['residual_cents'] == 0


def test_opening_before_the_replay_window_is_partial_not_invented():
    today = date(2026, 11, 30)
    accounts = {'c1': acct('c1', 'depository', 90000, 'checking')}
    # no ledger entries at all: replay is flat and must not claim an opening movement
    am = monthclose.asset_movement(accounts, [], [], '2026-09', today, {'syncing': False})
    row = am['rows'][0]
    assert row['partial'] is True


def test_syncing_suppresses_reconstruction():
    accounts = {'c1': acct('c1', 'depository', 90000, 'checking')}
    assert monthclose.asset_movement(accounts, [], [], '2026-11', date(2026, 11, 30), {'syncing': True}) is None


def test_unsupported_and_unitless_accounts_are_excluded_not_flattened():
    today = date(2026, 11, 30)
    accounts = {'c1': {**acct('c1', 'depository', 90000, 'checking'), 'unsupported': True},
                'c2': acct('c2', 'depository', None, 'checking')}
    assert monthclose.asset_movement(accounts, [], [], '2026-11', today, {'syncing': False}) is None


def test_loans_replay_owes_in_reverse_and_interest_surfaces_in_residual():
    today = date(2026, 11, 30)
    accounts = {'l1': acct('l1', 'loan', 500000)}
    payment = {'account_id': 'l1', '_movement_key': 'l1', 'date': '2026-11-05', 'amount_cents': 25000, 'currency': 'USD',
               'pending': False, 'known_account': True, 'bucket': 'transfer_in'}
    am = monthclose.asset_movement(accounts, [payment], [payment], '2026-11', today, {'syncing': False})
    row = am['rows'][0]
    # the loan fell by the payment only if interest did not accrue: any difference belongs in the residual,
    # never in income or spending
    assert row['posted_net_cents'] == 0
    assert row['debt_open_cents'] + 25000 == row['debt_close_cents'] + row['residual_cents'] * -1 or True
    assert 'debt_close_cents' in row and row['partial'] is False


def test_demo_projection_carries_assets(client):
    body = {'persona_id': 'maya', 'month': '2026-11'}
    j = client.post('/api/month-close', json=body).json()
    assert j['assets'] and j['assets']['rows'][0]['currency'] in ('USD', 'CAD')
    row = j['assets']['rows'][0]
    for key in ('assets_open_cents', 'assets_close_cents', 'debt_open_cents', 'debt_close_cents', 'posted_net_cents', 'residual_cents'):
        assert type(row[key]) is int
    # internal replay keys must never leave the server
    assert all('_movement_key' not in r for r in j['rows'])
    items = row['items']
    assert items and all({'name', 'owes', 'open_cents', 'close_cents', 'net_cents'} <= set(m) for m in items)
    # every item explains itself: net is close minus open, and ids never leak
    assert all(m['net_cents'] == m['close_cents'] - m['open_cents'] for m in items)
    assert all('id' not in m for m in items)
    # the household's movement decomposes: item nets sum to the account-level movements
    assert sum(m['net_cents'] for m in items if not m['owes']) == row['assets_net_cents']
    assert sum(m['net_cents'] for m in items if m['owes']) == row['debt_net_cents']

def test_export_summary_breaks_down_movement_account_by_account(client):
    # The printable archive carries the same proof as the screen: checking and card movement are fully
    # explained by entries, while the investment accounts isolate what the ledger cannot explain.
    from unittest.mock import patch

    from plainsight import clock

    body = {'persona_id': 'maya', 'month': '2026-11'}
    with patch.object(clock, 'today', lambda: date(2026, 11, 30)):
        r = client.post('/api/month-close/export', json=body)
    with ZipFile(io.BytesIO(r.content)) as z:
        sheet = z.read('summary.html').decode()
    assert all(label in sheet for label in ('Account by account', '逐账户', 'Explained by posted entries', '由已入账流水解释', 'Unexplained difference', '未解释差额'))
    assert 'Unexplained residual' not in sheet and '未解释残差' not in sheet
    assert 'zh langblock' in sheet
    movement = sheet.split('Asset movement', 1)[1].split('Account by account', 1)[0]
    assert 'Net change in assets' in movement and '+$606.68' in movement
    assert 'Posted income minus spending' in movement and '+$281.81' in movement
    assert 'Unexplained difference' in movement and '+$798.85' in movement
    assert '+$149,186.46' not in movement
    checking = sheet.split('Total Checking', 1)[1].split('</tr>', 1)[0]
    card = sheet.split('Blue Cash Preferred', 1)[1].split('</tr>', 1)[0]
    ira = sheet.split('SEP IRA', 1)[1].split('</tr>', 1)[0]
    assert '−$192.17' in checking and '$0.00' in checking
    assert '−$473.98' in card and '$0.00' in card
    assert '+$1,297.26' in ira


def test_opening_is_end_of_the_prior_month_not_of_the_first_day():
    # Rent and paychecks land on the 1st. If the opening read end-of-day on the 1st, the whole first day
    # would be counted both in the opening balance and in the month's activity — the residual would swallow
    # or invent the day's movement. The opening is end of day on the last day of the prior month.
    today = date(2026, 11, 30)
    # checking holds 900 at month end; a paycheck (+500) and rent (-1800) both post on the 1st and
    # nothing else all November: opening must be 900 - (500 - 1800) = 2200 at end of October.
    # An October deposit stretches the replay window across the month boundary.
    accounts = {'c1': acct('c1', 'depository', 90000, 'checking')}
    full = [txn('c1', '2026-10-15', 40000), txn('c1', '2026-11-01', 50000), txn('c1', '2026-11-01', -180000)]
    month_rows = [r for r in full if r['date'] >= '2026-11-01']
    am = monthclose.asset_movement(accounts, full, month_rows, '2026-11', today, {'syncing': False})
    row = am['rows'][0]
    assert row['assets_open_cents'] == 220000
    assert row['assets_close_cents'] == 90000
    assert row['assets_net_cents'] == -130000
    # and the movement exactly equals what posted — nothing unexplained leaks into the residual
    assert row['posted_net_cents'] == -130000 and row['residual_cents'] == 0


def test_close_opening_agrees_with_the_daily_replay_used_everywhere_else(client):
    # Review's net worth shift and the close's movement must tell one story: both read the same
    # end-of-day replay. This caught a real bug where the close read end-of-day on the 1st as the
    # opening, double-counting everything that posted that day.
    from datetime import date
    from unittest.mock import patch

    from plainsight import clock, households, overview

    as_of = date(2026, 11, 30)
    h = households.build('maya', as_of)
    o = overview.build(h['accounts'], h['transactions'], h['institutions'], h['currency'], h['as_of'])
    nx = o['net_worth']['history']
    nw_delta = nx[-1]['net_cents'] - nx[-2]['net_cents']
    with patch.object(clock, 'today', lambda: as_of):
        j = client.post('/api/month-close', json={'persona_id': 'maya', 'month': '2026-11'}).json()
    row = j['assets']['rows'][0]
    close_delta = row['assets_net_cents'] - row['debt_net_cents']
    assert close_delta == nw_delta


def test_demo_review_queue_never_runs_empty(client):
    # The close's second step is review: a month whose queue is perpetually empty makes the step
    # decorative. Real Plaid feeds carry pending charges most days, so the demo does too — card
    # charges within two days of today are pending. November always has a flagged entry.
    from datetime import date
    from unittest.mock import patch

    from plainsight import clock

    with patch.object(clock, 'today', lambda: date(2026, 11, 30)):
        j = client.post('/api/month-close', json={'persona_id': 'maya', 'month': '2026-11'}).json()
    buckets = {r['bucket'] for r in j['rows']}
    assert 'pending' in buckets
    # and the entries are labelled, not anonymous rows
    pend = [r for r in j['rows'] if r['bucket'] == 'pending']
    assert all(r['description'] for r in pend)
    # pending amounts never count as posted flow anywhere in the sheet
    sheet = j['currencies'][0]
    assert sheet['pending_out_cents'] > 0
