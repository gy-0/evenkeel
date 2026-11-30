"""Calendar-month projection over visible ledger activity. Never a bank statement balance."""
import csv
import io
import re
from datetime import date, timedelta
from zipfile import ZIP_DEFLATED, ZipFile

from . import close_sheet, money
from .money import daily_balances, is_liability

VERSION = 1
CATEGORIES = ('income', 'spend', 'other_in', 'transfer_in', 'transfer_out', 'card_payment_in',
              'card_payment_out', 'unclassified_out')
TOTALS = tuple(k + '_cents' for k in (*CATEGORIES, 'posted_in', 'posted_out', 'pending_in', 'pending_out'))
SUMMARY = ('currency', 'posted_count', 'pending_count', *TOTALS)
MOVEMENT = ('currency', 'accounts', 'assets_open_cents', 'assets_close_cents', 'assets_net_cents',
            'debt_open_cents', 'debt_close_cents', 'debt_net_cents', 'posted_net_cents', 'residual_cents', 'partial')
LEDGER = ('date', 'institution', 'account', 'description', 'currency', 'amount_cents', 'bucket', 'category', 'row_source')


def valid_month(value):
    return bool(re.fullmatch(r'[0-9]{4}-(?:0[1-9]|1[0-2])', value) and not value.startswith('0000'))


def valid_date(value):
    try:
        return isinstance(value, str) and date.fromisoformat(value).isoformat() == value
    except ValueError:
        return False

def prior_month(month: str) -> str:
    """The calendar month before a valid month key, computed arithmetically — never a display string."""
    y, mm = int(month[:4]), int(month[5:7])
    mm -= 1
    if mm == 0:
        y, mm = y - 1, 12
    return f'{y:04d}-{mm:02d}'


def coverage(history_days=None):
    return dict(truncated=False, syncing=False, stale_banks=[], missing_banks=[], possible_overlap_banks=[], history_days=history_days,
                excluded_count=0, undated_count=0, scope='available_ledger_only')


def classify(t):
    amount = t['amount_cents']
    if type(amount) is not int or not t.get('currency') or type(t.get('pending')) is not bool or not t.get('known_account'):
        return 'excluded'
    if t['pending']:
        return 'pending'
    direction = 'in' if amount >= 0 else 'out'
    if money.is_card_payment(t):
        return 'card_payment_' + direction
    if t['category'] in money.NEUTRAL:
        return 'transfer_' + direction
    if money.is_income(t):
        return 'income'
    if amount >= 0:
        return 'other_in'
    return 'spend' if t['category'] in money.CATEGORY_NAMES.keys() - {'OTHER', 'INCOME'} else 'unclassified_out'


def _accumulate(groups, key, bucket, curr, amt, filing=None):
    if key not in groups:
        groups[key] = {**dict.fromkeys(SUMMARY, 0), 'currency': curr, 'confirmed_income_cents': 0, 'confirmed_spend_cents': 0}
    group = groups[key]
    status = 'pending' if bucket == 'pending' else 'posted'
    group[status + '_count'] += 1
    group[status + ('_in_cents' if amt >= 0 else '_out_cents')] += abs(amt)
    if status == 'posted':
        group[bucket + '_cents'] += abs(amt)
    # A filing is the member's own classification for this worksheet only. When it settles a row as income
    # or spending, the export keeps that confidence apart from what the system inferred.
    if status == 'posted' and filing:
        if bucket == 'income':
            group['confirmed_income_cents'] += abs(amt)
        elif bucket == 'spend':
            group['confirmed_spend_cents'] += abs(amt)


def project(rows, month, today, source, cov):
    if not valid_month(month):
        raise ValueError('Invalid month')
    dates, ledger, groups = [], [], {}
    as_of = today.isoformat()
    cov = dict(cov)
    for t in rows:
        day = t.get('date')
        if not valid_date(day):
            cov['undated_count'] += 1
            continue
        if day > as_of:
            continue
        dates.append(day)
        if day[:7] != month:
            continue
        bucket = classify(t)
        row = {**{k: t.get(k) for k in LEDGER}, 'bucket': bucket}
        # Only interactive member JSON sees the opaque reference. ZIP schemas are allowlists.
        if source == 'member' and t.get('filing_ref'):
            row.update(filing_ref=t['filing_ref'], filing=t.get('filing'))
        ledger.append(row)
        if bucket == 'excluded':
            cov['excluded_count'] += 1
            continue
        curr, amt = t['currency'], t['amount_cents']
        _accumulate(groups, curr, bucket, curr, amt, t.get('filing'))
    return dict(version=VERSION, month=month, as_of=as_of, source=source,
                period_state='month_to_date' if month == as_of[:7] else 'future' if month > as_of[:7] else 'past',
                available_months=sorted({as_of[:7], *(d[:7] for d in dates)}, reverse=True),
                coverage={**cov, 'first_date': min(dates, default=None), 'last_date': max(dates, default=None)},
                currencies=[groups[k] for k in sorted(groups)], rows=sorted(ledger, key=lambda r:r['date'], reverse=True))


def asset_movement(accounts: dict[str, dict], full_rows: list[dict], month_rows: list[dict], month: str, today: date, cov: dict) -> dict | None:
    """Month-opening to month-closing balance movement per currency, reconstructed from visible activity.

    The replay walks posted transactions backwards from the balance the bank last reported, so the closing
    figure is an estimate — never the statement balance. The residual is what posted entries cannot explain:
    interest, dividends, market movement, fees or entries missing from the stored ledger. Investments whose
    balance history exists replay from their own prices; the rest replay as cash. Accounts with no transaction
    shape at all (a broker feed without its positions) are unsupported and excluded rather than silently flat.
    """
    if not accounts or cov.get("syncing"):
        return None
    as_of = today
    replay_rows = []
    for t in full_rows:
        if t.get("pending") or type(t.get("amount_cents")) is not int or not t.get("date") or not t.get("known_account"):
            continue
        key = t.get("_movement_key")
        if key is None:
            continue
        replay_rows.append({"account_id": key, "date": t["date"], "amount_cents": t["amount_cents"], "currency": t["currency"]})
    by_currency: dict[str, dict] = {}
    replayable = {aid: a for aid, a in accounts.items() if a["balance_cents"] is not None and a.get("currency") and not a.get("unsupported")}
    days, series = daily_balances(replayable, replay_rows, as_of)
    idx = {d: i for i, d in enumerate(days)}
    month_start = month + "-01"
    y, mm = int(month[:4]), int(month[5:7])
    next_start = (str(y + 1) + "-01-01") if mm == 12 else ("%04d-%02d-01" % (y, mm + 1))
    # The closing balance is the last in-month day: tomorrow starts the next month, and the
    # replay's newest day is today, so a month-to-date close ends at today.
    last_in_month = date.fromisoformat(next_start) - timedelta(days=1)
    month_end_date = min(last_in_month.isoformat(), today.isoformat())
    per_account = []
    for aid, a in accounts.items():
        if a.get("unsupported") or a["balance_cents"] is None or not a.get("currency"):
            continue
        liab = is_liability(a)
        vals = series.get(aid)
        entry = by_currency.setdefault(a["currency"], {"currency": a["currency"],
            "assets_open_cents": 0, "assets_close_cents": 0,
            "debt_open_cents": 0, "debt_close_cents": 0,
            "accounts": 0, "partial": False})
        entry["accounts"] += 1
        # The replay is honest for cash and credit: backwards across empty days carries the same balance,
        # which is what empty means. It is partial when stored history was truncated before the month or the
        # account has no entries at all — nothing then constrains what the balance did before the window.
        # An investment account with its own balance history replays from real prices, so a quiet ledger
        # is not missing evidence there. Cash, credit and loan accounts without entries assume a frozen balance.
        account_has_entries = any(t["account_id"] == aid for t in replay_rows) or bool(a.get("history"))
        if not vals or not account_has_entries or (cov.get("truncated") and days and month_start < days[0]):
            entry["partial"] = True
        if vals:
            # "Opening" is the balance the month started with: end of day on the last day of the prior
            # month. End-of-day on the 1st already counts the whole first day, so both sides of the
            # window must read the same end-of-day series or a busy 1st gets counted twice.
            prior_end_date = date.fromisoformat(month_start) - timedelta(days=1) if month_start > "0001-01-01" else None
            prior_end = prior_end_date.isoformat() if prior_end_date else ""
            start_i = idx.get(prior_end)
            end_i = idx.get(month_end_date)
            if end_i is None:
                end_i = idx.get(next((d for d in reversed(days) if d < next_start), month_start))
            if end_i is not None and start_i is None and month_start < days[0]:
                # Before the window the replay is flat: every recorded entry undoes out of the closing balance.
                # For cash the balance before all visible activity is close minus the visible net; what is owed
                # walks in reverse. Truncated storage already flags this reconstruction as partial.
                window_net = sum(t["amount_cents"] for t in replay_rows if t["account_id"] == aid)
                pre = vals[end_i] - window_net if not liab else vals[end_i] + window_net
                open_v, close_v = pre, vals[end_i]
            elif start_i is not None and end_i is not None:
                open_v, close_v = vals[start_i], vals[end_i]
            else:
                open_v = close_v = 0
            which = ("debt" if liab else "assets")
            entry[which + "_open_cents"] += open_v
            entry[which + "_close_cents"] += close_v
            mask = (" ·· " + str(a["mask"])) if a.get("mask") else ""
            # What this account's own posted in-month entries explain of its balance movement. Both legs
            # of a transfer or card payment count here — they really moved this balance — even though the
            # household-level flow arithmetic below must ignore them. For an asset the balance rises with
            # positive entries; for a debt a positive entry lowers what is owed, so the sign mirrors.
            own_entries = sum(t["amount_cents"] for t in replay_rows
                              if t["account_id"] == aid and month_start <= t["date"] <= month_end_date)
            net_v = close_v - open_v
            unexplained = net_v + own_entries if liab else net_v - own_entries
            per_account.append({"name": (a.get("name") or "Account") + mask, "currency": a["currency"],
                                "owes": liab, "open_cents": open_v, "close_cents": close_v,
                                "entries_cents": own_entries, "unexplained_cents": unexplained,
                                "has_entries": account_has_entries})
    out = []
    for curr, e in sorted(by_currency.items()):
        net_assets = e["assets_close_cents"] - e["assets_open_cents"]
        net_debt = e["debt_close_cents"] - e["debt_open_cents"]
        posted_in = posted_out = 0
        for t in month_rows:
            # Only flow buckets count toward what the household owns: transfer and card-settlement legs appear
            # twice in the ledger (once per account) and are movement of funds, not a change in assets or debt.
            if t.get("currency") == curr and t.get("bucket") in ("income", "spend", "other_in", "unclassified_out") and type(t.get("amount_cents")) is int and not t.get("pending"):
                if t["amount_cents"] >= 0:
                    posted_in += t["amount_cents"]
                else:
                    posted_out += t["amount_cents"]
        # posted_out accumulates signed (negative) amounts: the household's net flow is in plus out.
        posted_net = posted_in + posted_out
        own_net = net_assets - net_debt
        residual = own_net - posted_net
        out.append({"currency": curr, "assets_open_cents": e["assets_open_cents"], "assets_close_cents": e["assets_close_cents"],
                    "debt_open_cents": e["debt_open_cents"], "debt_close_cents": e["debt_close_cents"], "accounts": e["accounts"],
                    "assets_net_cents": net_assets, "debt_net_cents": net_debt,
                    "posted_net_cents": posted_net, "residual_cents": residual, "partial": e["partial"],
                    "items": [dict(m, net_cents=m["close_cents"] - m["open_cents"]) for m in per_account if m["currency"] == curr]})
    return {"rows": out} if out else None

def csv_bytes(fields, rows):
    def cell(v):
        if isinstance(v, str) and (v.startswith(('\t', '\r', '\n')) or v.lstrip().startswith(('=', '+', '-', '@', '＝', '＋', '－', '＠'))):
            return "'" + v
        return v
    buf = io.StringIO(newline='')
    writer = csv.writer(buf)
    writer.writerow(fields)
    writer.writerows([cell(row.get(k)) for k in fields] for row in rows)
    return buf.getvalue().encode('utf-8-sig')


CHECK_FIELDS = ('account_name', 'closing_date', 'currency', 'statement_cents', 'estimate_cents', 'variance_cents', 'comparison')


def _statement_checks(p):
    # Server projections only. Never allow demo exports to carry a member's saved reference, even on a caller error.
    if p['source'] != 'member':
        return []
    checks = []
    for row in p.get('statement_checks') or ():
        d = row.get('closing_date')
        if not valid_date(d) or d[:7] != p['month'] or d > p['as_of']:
            continue
        currency, reference = row.get('currency'), row.get('statement_cents')
        if type(reference) is not int or not isinstance(currency, str) or not re.fullmatch('[A-Z]{3}', currency):
            continue
        # export_rows provides a redacted display label. Never copy the underlying item/account keys.
        alias = row.get('account_name')
        alias = alias if isinstance(alias, str) and alias.strip() else 'Account'
        state = row.get('comparison')
        estimate, delta = row.get('estimate_cents'), row.get('variance_cents')
        if state not in ('possible_overlap', 'unavailable') and not (
            state in ('matches_estimate', 'difference') and type(estimate) is int and type(delta) is int
            and reference - estimate == delta and (state == 'matches_estimate') == (delta == 0)
        ):
            state = 'unavailable'
        if state in ('unavailable', 'possible_overlap'):
            estimate = delta = None
        checks.append(dict(account_name=alias, closing_date=d, currency=currency, statement_cents=reference,
                           estimate_cents=estimate, variance_cents=delta, comparison=state))
    return sorted(checks, key=lambda c: (c['closing_date'], c['account_name'], c['currency']))


def package(p):
    buf = io.BytesIO()
    label = 'synthetic demo sample' if p['source'] == 'demo' else 'member stored ledger (see row_source)'
    meta = dict(version=VERSION, month=p['month'], as_of=p['as_of'], source=label, period_state=p['period_state'])
    cov = p['coverage']
    accounts = {}
    for r in p['rows']:
        if r['bucket'] != 'excluded':
            key = (r['institution'], r['account'], r['row_source'], r['currency'])
            _accumulate(accounts, key, r['bucket'], r['currency'], r['amount_cents'], r.get('filing'))
    account_rows = [dict(institution=k[0], account=k[1], row_source=k[2], **g) for k, g in sorted(accounts.items())]
    with ZipFile(buf, 'w', ZIP_DEFLATED) as z:
        checks = _statement_checks(p)
        z.writestr('summary.html', close_sheet.render(p, account_rows, checks))
        if checks:
            check_meta = {**meta, 'row_source': 'member_entered_reference'}
            z.writestr('statement-checks.csv', csv_bytes((*check_meta, *CHECK_FIELDS),
                       ({**check_meta, **c} for c in checks)))
        account_fields = ('institution', 'account', 'row_source', *SUMMARY, 'confirmed_income_cents', 'confirmed_spend_cents')
        z.writestr('account-activity.csv', csv_bytes((*meta, *account_fields), ({**meta, **r} for r in account_rows)))
        movement_rows = (p.get('assets') or {}).get('rows') or []
        if movement_rows:
            z.writestr('balance-movement.csv', csv_bytes((*meta, *MOVEMENT), ({**meta, **m} for m in movement_rows)))
            item_rows = [{**i, 'currency': m['currency']} for m in movement_rows for i in m.get('items', [])]
            if item_rows:
                z.writestr('account-movement.csv', csv_bytes((*meta, 'currency', 'name', 'owes', 'open_cents', 'close_cents', 'net_cents', 'entries_cents', 'unexplained_cents', 'has_entries'), ({**meta, **i} for i in item_rows)))
        for filename, fields, rows in [('statement-summary.csv', SUMMARY, p['currencies']), ('ledger.csv', (*LEDGER, 'filing'), p['rows'])]:
            z.writestr(filename, csv_bytes((*meta, *fields), ({**meta, **r} for r in rows)))
        z.writestr('README.txt', f'''Month close v{VERSION} | {label} | {p['month']} | As of {p['as_of']}
This is an activity worksheet, not an official statement. Compare each account against its bank statement.
Activity totals do not establish opening or closing balances. A quiet day does not prove that all transactions arrived.
The ledger filing column identifies a member classification for this worksheet only, not a bank correction.
流水中的 filing 列标明会员对本月结的归类，不会改动银行记录。
confirmed_income_cents / confirmed_spend_cents total the entries the member confirmed by hand; everything else is the system's inference, not the member's review.
confirmed_income_cents／confirmed_spend_cents 汇总会员亲手确认的流水，其余为系统推断而非会员复核结果。
Open summary.html locally to print a worksheet and enter statement totals by hand.
Use account-activity.csv to compare gross posted receipts and payments for each bank/account label and currency.
Amounts are integer cents in the indicated currency. No exchange rate is applied. Summary totals are magnitudes;
ledger debits are negative. Posted receipts = income + other credits + transfers in + card settlements in.
Posted payments = spending + unclassified debits + transfers out + card settlements out. Transfers and card
settlements are ledger legs, not unique transfers. Pending activity is separate and can change or disappear.
Review unclassified and excluded rows. Rows without reliable account, amount, currency or posting status do not count.
First / last visible activity (across all months): {cov['first_date']} / {cov['last_date']}
History window (days): {cov['history_days'] or 'stored history only'}. History truncated: {cov['truncated']}.
Sync in progress: {cov['syncing']}. Stale banks: {len(cov['stale_banks'])}. Unavailable banks: {len(cov['missing_banks'])}.
Possible account overlap: {len(cov.get('possible_overlap_banks', []))} bank connections. If flagged, totals may count an account twice.
若多个登录可能包含同一账户，合计可能重复计入，请与银行核对。
Selected month excluded rows: {cov['excluded_count']}. Undated rows not assignable to any month: {cov['undated_count']}.
{('Saved statement checks: statement_cents is the member-entered closing balance on closing_date. Estimate is reconstructed, not bank-certified. Signed variance = statement minus estimate, in the stated currency. Blank estimates and variances mean comparison withheld. A zero difference does not verify individual transactions.' + chr(10)) if checks else ''}balance-movement.csv reconstructs balances by replaying visible entries backwards from the balance the bank last reported.
They are estimates, never statement values. residual_cents is what posted income minus spending cannot explain:
interest, dividends, market movement, fees, or entries missing from the ledger. partial means the stored history
does not cover the whole month; treat its open figures as unverified.
Spreadsheet formula-like text is prefixed with an apostrophe. Keep these files private.

月结工作表仅包括已获取的流水，不是银行对账单，收支合计不能证明期初或期末余额。
请按机构、账户和币种核对已入账的收支，待入账单列。金额以分为单位；负数是支出方向。
退款等其他入账不等于收入。转账和信用卡还款的两端分别列示，不计入收入或消费。
请核查未分类和未计入的交易，并与银行对账单核对缺失记录。示例家庭和沙盒数据均为模拟数据。
''')
    return buf.getvalue()
