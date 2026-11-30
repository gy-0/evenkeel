"""Read-only monthly worksheets. The member's source and export entitlement are server decisions."""
import hashlib
import json
import re
from collections import Counter
from datetime import timedelta
from decimal import Decimal, InvalidOperation

from fastapi import APIRouter, Request, Response
from pydantic import BaseModel, ConfigDict, Field
from sqlalchemy import select

from . import account_identity, clock, households, me, money, monthclose, plaid, store, synthetic
from . import statement_check
from .auth import current_user
from .errors import error

router = APIRouter()


class Sample(BaseModel):
    model_config = ConfigDict(extra='forbid')
    persona_id: str
    month: str


def _response(p, export):
    if not export:
        return p
    src = 'demo-sample' if p['source'] == 'demo' else 'member'
    filename = f"month-close-v{p['version']}-{src}-{p['month']}.zip"
    return Response(monthclose.package(p), media_type='application/zip',
                    headers={'Content-Disposition': f'attachment; filename="{filename}"', 'Cache-Control': 'no-store'})


def _bad_month():
    return error(422, 'invalid_month', 'Choose a calendar month in YYYY-MM format.', zh={'message_zh':'请选择 YYYY-MM 格式的有效月份。'})


def _sample(req, export):
    if not monthclose.valid_month(req.month):
        return _bad_month()
    if req.persona_id not in synthetic.PERSONAS:
        return error(422, 'invalid_persona', 'Choose a demo household.', zh={'message_zh':'请选择一个示例家庭。'})
    today = clock.today()
    h = households.build(req.persona_id, today)
    accounts = {a['id']: a for a in h['accounts']}
    banks = {i['id']: i['name'] for i in h['institutions']}
    rows = []
    for t in h['transactions']:
        a = accounts[t['account_id']]
        rows.append({**t, 'description': t.get('merchant') or t['name'], 'institution': banks[a['institution_id']],
                     'account': a['name'], 'currency': a['currency'], 'known_account': True, '_movement_key': t['account_id'],
                     'row_source': 'demo_sample', 'on_credit': a['type'] == 'credit'})
    cov = monthclose.coverage()
    projection = _project(rows, req.month, today, 'demo', cov)
    projection['assets'] = monthclose.asset_movement(
        dict(accounts), rows, projection['rows'], req.month, today, cov)
    return _response(projection, export)


def _amount(value):
    # Do not turn a missing value or a fractional cent into a zero/rounded charge.
    try:
        n = Decimal(str(value)) * -100
        return int(n) if n.is_finite() and abs(n) < 10**16 and n == n.to_integral_value() else None
    except (ValueError, InvalidOperation):
        return None


def _cleaner(accounts):
    tokens = {str(a[k]) for a in accounts for k in ('mask', 'account_id', 'persistent_account_id') if a.get(k)}
    pattern = re.compile('|'.join(re.escape(x) for x in sorted(tokens, key=len, reverse=True))) if tokens else None
    def clean(s):
        return pattern.sub('[redacted]', s or '') if pattern else s or ''
    return clean


def stored_rows(items, prefs, today, plus):
    cov = monthclose.coverage(None if plus else me.FREE_DAYS)
    cutoff = (today - timedelta(days=me.FREE_DAYS)).isoformat()
    rows = []
    movement_accounts = {}
    bank_counts = Counter()
    for item, selection in zip(items, account_identity.stored_selections(items)):
        inst = item['institution']
        accts = (item.get('accounts') or {}).get('accounts') or []
        clean = _cleaner(accts)
        bank = clean(inst.get('name') or 'Unknown bank')
        if selection.duplicate:
            continue
        bank_counts[bank] += 1
        if bank_counts[bank] > 1:
            bank += f' ({bank_counts[bank]})'
        if item['status'] == 'error':
            cov['stale_banks' if accts else 'missing_banks'].append(bank)
        if selection.possible_overlap:
            cov['possible_overlap_banks'].append(bank)
        cov['syncing'] |= item['status'] == 'syncing'
        row_source = 'member_sandbox' if inst.get('synthetic') or plaid.env() == 'sandbox' else 'member_bank'
        accounts = {a['account_id']: a for a in accts if a.get('account_id') and a['account_id'] not in selection.excluded}
        for aid, acct in accounts.items():
            b = acct.get('balances') or {}
            unit = b.get('iso_currency_code') or b.get('unofficial_currency_code')
            cur = b.get('current')
            movement_accounts[aid] = {'id': aid, 'type': acct.get('type'), 'subtype': acct.get('subtype'),
                'name': acct.get('name') or acct.get('official_name') or 'Account', 'mask': acct.get('mask'),
                'balance_cents': int(round(cur * 100)) if type(cur) in (int, float) and unit else None, 'currency': unit}
        labels, counts = {}, Counter()
        for aid, acct in sorted(accounts.items()):
            label = clean(acct.get('name') or 'Account')
            counts[label] += 1
            labels[aid] = label if counts[label] == 1 else f'{label} ({counts[label]})'
        for key, raw in (item.get('transactions') or {}).items():
            if raw.get('account_id') in selection.excluded:
                continue
            day = raw.get('date')
            if not plus and monthclose.valid_date(day) and day < cutoff:
                cov['truncated'] = True
                continue
            a = accounts.get(raw.get('account_id')) or {}
            # Use the feed's native transaction denomination. An unofficial currency must never fall back to USD.
            currency = raw.get('iso_currency_code') or (not raw.get('unofficial_currency_code') and
                       (a.get('balances') or {}).get('iso_currency_code'))
            amt = _amount(raw.get('amount'))
            pfc = raw.get('personal_finance_category') or {}
            name = raw.get('name') or ''
            category = pfc.get('primary') or 'OTHER'
            # With no bank category, use explicit transfer/card signals but don't guess that a credit is salary.
            sub = pfc.get('detailed')
            if not pfc.get('primary') and amt is not None:
                inferred, detail = money.categorize(name, amt)
                if inferred in money.NEUTRAL or detail in money.NEUTRAL_DETAILED:
                    category, sub = inferred, detail
            t = dict(id=raw.get('transaction_id') or key, name=name, merchant=raw.get('merchant_name'),
                     category=category, subcategory=sub, amount_cents=amt, date=day, pending=raw.get('pending'),
                     known_account=bool(a), currency=currency if re.fullmatch('[A-Z]{3}', currency or '') else None,
                     institution=bank, account=labels.get(raw.get('account_id'), 'Unknown account'), row_source=row_source,
                     on_credit=a.get('type') == 'credit', _movement_key=raw.get('account_id') if a else None)
            if item.get('id') and raw.get('account_id') and raw.get('transaction_id'):
                # The store key distinguishes malformed duplicate provider IDs. Bind the bank version too:
                # a changed date, amount, currency, name or status must be inspected again.
                identity = [item['id'], raw['account_id'], key, raw['transaction_id'], day, amt, t['currency'],
                            t['pending'], name, t['merchant'], category, sub]
                t['candidate_ref'] = hashlib.sha256(json.dumps(identity, ensure_ascii=True).encode()).hexdigest()
                t['item_id'] = item['id']
            me.apply_edits([t], prefs)
            t['description'] = clean(t.get('merchant') or name)
            rows.append(t)
    return rows, cov, movement_accounts


# Close-only debit filings never reclassify movement of funds as spending.
SPEND_FILINGS = money.CATEGORY_NAMES.keys() - money.NEUTRAL - {'INCOME', 'OTHER', 'LOAN_PAYMENTS'}


def _project(rows, month, today, source, cov, filings=None, editable=None):
    # Match generic loan debits only against valid, posted credits (including just outside the selected month).
    candidates = [t for t in rows if t['pending'] is False and t['known_account'] and t['currency'] and
                  type(t['amount_cents']) is int and monthclose.valid_date(t['date']) and t['date'] <= today.isoformat()]
    money.pair_card_payments(candidates)
    if source == 'member':
        for t in candidates:
            if not t.get('candidate_ref') or not t['date'].startswith(month + '-') or not t['amount_cents']:
                continue
            base = monthclose.classify(t)
            choices = {'INCOME', 'OTHER_CREDIT'} if base in ('income', 'other_in') else SPEND_FILINGS if base == 'unclassified_out' else set()
            if not choices:
                continue
            # A changed effective category (e.g. the member edited their primary ledger) invalidates the prior filing.
            ref = hashlib.sha256(json.dumps([t['candidate_ref'], t['category'], t.get('_income'), base]).encode()).hexdigest()
            t['filing_ref'] = ref
            if editable is not None:
                editable[ref] = (t['item_id'], choices)
            filing = (filings or {}).get(ref)
            if filing in choices:
                t['filing'] = filing
                if t['amount_cents'] > 0:
                    t['_income'] = filing == 'INCOME'
                else:
                    t['category'], t['subcategory'] = filing, None
    return monthclose.project(rows, month, today, source, cov)


class Filing(BaseModel):
    model_config = ConfigDict(extra='forbid')
    month: str = Field(max_length=7)
    ref: str = Field(pattern=r'^[a-f0-9]{64}$')
    previous: str | None = Field(max_length=40)
    filing: str | None = Field(max_length=40)


def _member(request, month, export, change=None):
    user = current_user(request) if store.configured() else None
    if not user:
        return error(401, 'signed_out', 'Sign in to see your accounts.', zh={'message_zh':'请登录后查看账户。'})
    if not monthclose.valid_month(month):
        return _bad_month()
    plus = me.is_plus(user)
    if export and not plus:
        return error(402, 'plan_limit', 'The month close package requires Plus.', zh={'message_zh':'月结文件包需要 Plus。'})
    today = clock.today()
    items = store.all_(select(store.items.c.id, store.items.c.synced_at, store.items.c.institution, store.items.c.accounts, store.items.c.transactions,
                              store.items.c.status).where(store.items.c.user_id == user['id']).order_by(store.items.c.created_at, store.items.c.id))
    rows, cov, movement_accounts = stored_rows(items, store.get_prefs(user['id']), today, plus)
    table = store.close_filings
    filings = {r['ref']:r['filing'] for r in store.all_(select(table.c.ref, table.c.filing).where(
        table.c.user_id == user['id'], table.c.month == month))}
    editable = {} if change is not None else None
    projection = _project(rows, month, today, 'member', cov, filings, editable)
    projection['assets'] = monthclose.asset_movement(movement_accounts, rows, projection['rows'], month, today, cov)
    if change is not None:
        target = editable.get(change.ref)
        observed_sync = next((i['synced_at'] for i in items if target and i['id'] == target[0]), None)
        if not target or (change.filing is not None and change.filing not in target[1]) or not store.change_close_filing(
                user['id'], target[0], observed_sync, month, change.ref, change.previous, change.filing):
            return error(409, 'filing_changed', 'Reload this month and check the entry again.',
                         zh={'message_zh':'请重新读取本月流水，再核对此笔记录。'})
        return _member(request, month, False)
    if export and store.one(select(store.statement_refs.c.day).where(store.statement_refs.c.user_id == user['id'],
                            store.statement_refs.c.day.startswith(month + '-')).limit(1)):
        projection['statement_checks'] = statement_check.export_rows(user['id'], month, me.build(user))
    # The revisit habit: opening the close in a fresh month points at the month that just ended
    # when it holds entries nobody has filed or checked against a statement yet.
    this_month = today.isoformat()[:7]
    if month == this_month:
        first = today.replace(day=1)
        prev_end = first - timedelta(days=1)
        prev_month = monthclose.prior_month(this_month)
        touched = store.one(select(table.c.ref).where(table.c.user_id == user['id'], table.c.month == prev_month).limit(1)) or \
                  store.one(select(store.statement_refs.c.day).where(store.statement_refs.c.user_id == user['id'],
                            store.statement_refs.c.day.startswith(prev_month + '-')).limit(1))
        if not touched:
            last_day = prev_end.isoformat()
            if any(not t['pending'] and t['amount_cents'] is not None and monthclose.valid_date(t['date']) and
                   t['date'] <= last_day and t['date'].startswith(prev_month + '-') for t in rows):
                projection['prior_untouched'] = prev_month
    return _response(projection, export)


@router.post('/api/month-close')
def sample(req: Sample):
    return _sample(req, False)


@router.post('/api/month-close/export')
def sample_export(req: Sample):
    return _sample(req, True)


@router.get('/api/me/month-close')
def member(request: Request, month: str):
    return _member(request, month, False)


@router.post('/api/me/month-close/filing')
def member_filing(req: Filing, request: Request):
    return _member(request, req.month, False, req)


@router.get('/api/me/month-close/export')
def member_export(request: Request, month: str):
    return _member(request, month, True)
