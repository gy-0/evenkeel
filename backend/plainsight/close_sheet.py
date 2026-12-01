"""Private, offline worksheet for the close archive. No scripts, assets, fonts or network requests."""
from html import escape

from . import explain
from .brand import BRAND


STYLE = '''
*{box-sizing:border-box}html{font:16px/1.45 system-ui,sans-serif;color:#20211e;background:#f3f1eb}
body{max-width:54rem;margin:1.75rem auto;padding:clamp(1rem,5vw,3.75rem);background:#fffef9}
header{border-top:4px solid;padding-top:.75rem}header p:first-child{display:flex;justify-content:space-between;gap:1rem}
h1,h2,h3,p{margin:.5em 0}h1,h2{font-family:Georgia,serif;font-weight:500;line-height:1.16}
h1{font-size:clamp(2.25rem,6vw,3.35rem);margin:.35em 0}h2{font-size:1.8rem;margin-top:1.5em}h3{font-size:1.1rem}
.zh{color:#52534d;font-size:.84em;font-weight:400}.langblock{display:block}.zh.langblock{margin-top:.25em}h1 .zh,h2 .zh{font-family:system-ui,sans-serif}
.tag{border:1.5px solid;padding:.2rem .6rem;font-weight:650;display:inline-block}.meta,footer{font-size:.87rem}
section{margin:1.5rem 0}table{width:100%;border-collapse:collapse;font-variant-numeric:tabular-nums}
caption{text-align:left;margin:.7em 0;font-weight:650}th,td{border-bottom:1px solid #bcbcb4;text-align:left;vertical-align:top;padding:.55rem .3rem;overflow-wrap:anywhere}
thead th{border-bottom:1.5px solid}tbody th{font-weight:500}.amount{text-align:right}.total th,.total td{font-weight:700;border-top:2px solid}
.notes{border-left:2px solid;padding-left:.9rem}.account{margin:1.25rem 0}.blank{border-bottom:1px dotted;display:inline-block;min-width:4em}
footer{border-top:1px solid;padding-top:.75rem;margin-top:2rem}.muted{color:#52534d}.mark{font-weight:600}
.printline{display:none}@page{margin:17mm 15mm} @media print{html,body{margin:0;padding:0;max-width:none;background:white;color:black;font-size:10pt}
section{margin:9pt 0}.newpage{break-before:page}h1,h2,h3,caption,thead{break-after:avoid}tr,.account,.totals,.notes{break-inside:avoid}
.printline{display:block;position:fixed;top:-11mm;right:0;font-size:8pt;color:#555;border-bottom:1px solid}thead{display:table-header-group}h2{margin-top:.5em}p{orphans:3;widows:3}th,td{padding:4pt}}
@media(max-width:30rem){body{margin:0}.zh{display:block}.queue,.movement{font-size:.85rem}.blank{min-width:2em}}
'''


def text(value):
    return escape(str(value), quote=True)


def bi(en, zh):
    return f'{text(en)} <span class="zh" lang="zh-Hans">{text(zh)}</span>'


def bi_paragraphs(en, zh):
    return f'<span class="langblock">{text(en)}</span><span class="zh langblock" lang="zh-Hans">{text(zh)}</span>'


def amount(cents, currency):
    if type(cents) is not int or not currency:
        return '—'
    return text(explain.money(cents, currency, 'cents'))


def signed_amount(cents, currency):
    rendered = amount(cents, currency)
    return '+'+rendered if type(cents) is int and cents > 0 else rendered


SOURCES = {'demo_sample': ('Demo sample', '模拟示例'), 'member_bank': ('Linked bank', '已连接银行'),
           'member_sandbox': ('Sandbox sample', '沙盒示例')}
CHECK = {'pending': ('Pending', '待入账'), 'excluded': ('Excluded', '未计入'),
         'other_in': ('Other credit', '其他入账'), 'unclassified_out': ('Unclassified debit', '未分类支出')}


def _totals(g):
    rows = []
    for en, zh, incoming, outgoing in [
        ('Income / spending', '收入／消费', 'income', 'spend'),
        ('Other credits / unclassified debits', '其他入账／未分类支出', 'other_in', 'unclassified_out'),
        ('Transfer entries', '转账分录', 'transfer_in', 'transfer_out'),
        ('Card payment entries', '信用卡还款分录', 'card_payment_in', 'card_payment_out'),
        ('Posted total', '已入账合计', 'posted_in', 'posted_out'),
        ('Pending · outside totals', '待入账，不计入合计', 'pending_in', 'pending_out')]:
        cls = ' class="total"' if incoming == 'posted_in' else ''
        rows.append(f'<tr{cls}><th scope="row">{bi(en,zh)}</th>'
                    + ''.join(f'<td class="amount">{amount(g[k+"_cents"], g["currency"])}</td>' for k in (incoming,outgoing)) + '</tr>')
    conf_in, conf_out = g.get('confirmed_income_cents') or 0, g.get('confirmed_spend_cents') or 0
    if conf_in or conf_out:
        rows.append(f'<tr><th scope="row">{bi("Of which you confirmed", "其中您已确认")}</th>'
                    + f'<td class="amount">{amount(conf_in, g["currency"])}</td><td class="amount">{amount(conf_out, g["currency"])}</td></tr>')
    return f'''<table class="totals"><caption>{bi('Monthly activity', '本月流水')}</caption><thead><tr>
<th scope="col">{bi('Category','类别')}</th><th scope="col" class="amount">{bi('Money in','入账方向')}</th>
<th scope="col" class="amount">{bi('Money out','出账方向')}</th></tr></thead><tbody>{''.join(rows)}</tbody></table>'''


def _account(a):
    def numbers(record, zh, cells):
        return f'<tr><th scope="row">{bi(record, zh)}</th>' + ''.join('<td class="amount">'+c+'</td>' for c in cells) + '</tr>'
    blank = '<span class="blank">&nbsp;</span>'
    return f'''<article class="account"><h3>{text(a['institution'])} · {text(a['account'])}</h3>
<p class="meta">{bi(*SOURCES[a['row_source']])} · {text(a['currency'])}</p><table><thead><tr><th scope="col">{bi('Record','记录')}</th>
<th scope="col" class="amount">{bi('Posted in','已入账流入')}</th><th scope="col" class="amount">{bi('Posted out','已入账流出')}</th></tr></thead><tbody>
{numbers('Worksheet','本工作表',[amount(a[k+'_cents'],a['currency']) for k in ('posted_in','posted_out')])}
{(numbers('Of which you confirmed','其中您已确认',[amount(a.get('confirmed_income_cents') or 0,a['currency']),amount(a.get('confirmed_spend_cents') or 0,a['currency'])])) if (a.get('confirmed_income_cents') or a.get('confirmed_spend_cents')) else ''}
{numbers('Your bank statement','填写对账单金额',[blank,blank])}{numbers('Difference','填写差额',[blank,blank])}</tbody></table></article>'''


def _movement(p):
    mv = p.get('assets')
    if not mv or not mv.get('rows'):
        return ''
    out = ['<section><h2>'+bi('Asset movement','资产变动')+'</h2>',
           '<p class="notes">'+bi_paragraphs('Opening and closing balances are reconstructed by replaying visible entries backwards from the balance the bank last reported. They are estimates, never statement values. The unexplained difference is what posted income and spending cannot explain: interest, dividends, market movement, fees, or entries missing from this ledger.',
                                  '期初与期末余额由可见流水自银行最后报告的余额向前回放重建，仅为估算值，绝非对账单数字。未解释差额为已入账收支无法解释的部分：利息、分红、市值波动、手续费或未进账本的流水。')+'</p>']
    for row in mv['rows']:
        curr = row['currency']
        flag = (' <span class="mark">'+bi('· partial: some accounts have no transaction evidence','· 不完整：部分账户无流水佐证')+'</span>') if row.get('partial') else ''
        out.append(f'<article class="account movement"><h3>{text(curr)} · {row["accounts"]} '+bi('accounts','个账户')+flag+'</h3><table><tbody>')
        rows = [
            ('Cash and investments at month start','月初现金与投资','assets_open_cents'),
            ('Cash and investments at month end','月末现金与投资','assets_close_cents'),
            ('Net change in assets','资产净变化','assets_net_cents'),
            ('Owed at month start','月初欠款','debt_open_cents'),
            ('Owed at month end','月末欠款','debt_close_cents'),
            ('Net change in what is owed','欠款净变化','debt_net_cents'),
            ('Posted income minus spending','已入账收入减支出','posted_net_cents'),
            ('Unexplained difference','未解释差额','residual_cents'),
        ]
        for en, zh, key in rows:
            v = row[key]
            out.append(f'<tr><th scope="row">{bi(en,zh)}</th><td class="amount">{signed_amount(v,curr) if key.endswith(("net_cents","residual_cents")) or key == "posted_net_cents" else amount(v,curr)}</td></tr>')
        out.append('</tbody></table>')
        if row.get('items'):
            out.append('<table><caption>'+bi('Account by account','逐账户')+'</caption><thead><tr>'
                       '<th scope="col">'+bi('Account','账户')+'</th>'
                       '<th scope="col" class="amount">'+bi('Explained by posted entries','由已入账流水解释')+'</th>'
                       '<th scope="col" class="amount">'+bi('Unexplained difference','未解释差额')+'</th></tr></thead><tbody>')
            for item in row['items']:
                entries = item.get('entries_cents')
                entries = -entries if item.get('owes') and type(entries) is int else entries
                detail = amount(item.get('open_cents'), curr)+' → '+amount(item.get('close_cents'), curr)
                if not item.get('has_entries'):
                    detail += ' · '+bi('no ledger evidence','无流水佐证')
                out.append(f'<tr><th scope="row">{text(item["name"])}<br><small>{detail}</small></th>'
                           f'<td class="amount">{signed_amount(entries,curr)}</td>'
                           f'<td class="amount">{signed_amount(item.get("unexplained_cents"),curr)}</td></tr>')
            out.append('</tbody></table><p class="meta">'+bi_paragraphs(
                'Posted entries include transfers and card settlements that moved the account balance. For what you owe, the entries column follows the debt: negative means the debt shrank. The two breakdown columns add to the change from opening to closing balance.',
                '已入账流水包括真正改变账户余额的转账与信用卡还款。欠款账户中，流水列按欠款方向列示：负值表示欠款减少。两列分解相加等于期初到期末的变化。')+'</p>')
        out.append('<p class="meta">'+bi_paragraphs('A negative unexplained difference means the household owns less than its posted income minus spending implies — interest, fees or market losses left the accounts without a visible entry.',
                                        '未解释差额为负说明实际拥有少于“收入减支出”的推算——利息、手续费或市值缩水以看不见的条目流出了账户。')+'</p></article>')
    return ''.join(out)+'</section>'


def _queue(p):
    flagged = [r for r in p['rows'] if r['bucket'] in CHECK and not r.get('filing')]
    page = "newpage" if flagged else ""
    result = [f'<section class="{page}"><h2>{bi("Entries to check", "待核对流水")}</h2>']
    if not flagged:
        return ''.join(result) + '<p>' + bi_paragraphs('No visible entries were flagged. Check the statement for missing entries.', '可见流水中没有待核对项，请仍与银行对账单核查遗漏。') + '</p></section>'
    result += [f'<p>{bi_paragraphs("Check other credits against refunds or reimbursements. Revisit pending entries after they post.","核实其他入账是否为退款或报销；待入账交易请在入账后复查。")}</p>',
               '<table class="queue"><caption>'+bi(f'{len(flagged)} entries', f'{len(flagged)} 笔')+'</caption><thead><tr>']
    for en, zh in [('Entry','流水'),('Check','核对项'),('Signed amount','带符号金额')]:
        result.append('<th scope="col">'+bi(en,zh)+'</th>')
    result.append('</tr></thead><tbody>')
    for r in flagged:
        result.append(f'''<tr><th scope="row">{text(r['date'])} · {text(r['description'])}<br><small>{text(r['institution'])} · {text(r['account'])}</small></th>
<td>{bi(*CHECK[r['bucket']])}</td><td class="amount">{amount(r['amount_cents'],r['currency'])}</td></tr>''')
    return ''.join(result) + '</tbody></table></section>'


def _variance_candidates(c, rows):
    # Entries in the ledger that could explain part of a nonzero difference: still pending, or debits the
    # system could not classify. They never prove anything about the bank's books — they are leads,
    # and the sheet says so in both languages.
    curr, upto = c['currency'], c['closing_date']
    leads = [r for r in rows if r.get('currency') == curr and r['bucket'] in ('pending', 'unclassified_out') and
             type(r.get('amount_cents')) is int and r['date'] <= upto]
    leads.sort(key=lambda r: -abs(r['amount_cents']))
    if not leads:
        return ''
    out = ['<p>'+bi_paragraphs('Ledger entries that may explain part of the difference — leads, not proof:',
                    '流水中有可能解释部分差额的条目——仅是线索，不是证明：')+'</p>',
           '<table class="queue"><thead><tr><th scope="col">'+bi('Entry','流水')+'</th><th scope="col">'+bi('Why flagged','列入原因')+'</th><th scope="col" class="amount">'+bi('Signed amount','带符号金额')+'</th></tr></thead><tbody>']
    for r in leads[:3]:
        why = CHECK['pending'] if r['bucket'] == 'pending' else CHECK['unclassified_out']
        out.append(f'<tr><th scope="row">{text(r["date"])} · {text(r["description"])}<br><small>{text(r["institution"])} · {text(r["account"])}</small></th><td>{bi(*why)}</td><td class="amount">{amount(r["amount_cents"],curr)}</td></tr>')
    return ''.join(out)+'</tbody></table>'


def _saved_checks(checks, rows=()):
    if not checks:
        return ''
    out = [f'<section class="newpage"><h2>{bi("Saved closing balances", "已保存的期末余额")}</h2>',
           '<p class="notes">'+bi_paragraphs('Each reference is a closing balance you entered for one account and date, not a total of the month’s receipts or payments.',
                                 '每笔参考值均为您填写的单个账户在指定日期的期末余额，并非本月收支合计。')+'</p>',
           '<p>'+bi_paragraphs('Difference = your closing balance minus the reconstructed estimate. A zero difference does not confirm every transaction.',
                    '差额＝您填写的期末余额减去重建估算值。差额为零不能证明每笔流水均无误。')+'</p>']
    for c in checks:
        curr = c['currency']
        out.append(f'<article class="account"><h3>{text(c["account_name"])} · {text(curr)}</h3><p>{bi("Closing date", "结账日期")}: {text(c["closing_date"])}</p><table><tbody>')
        for en, zh, key in [('Your statement balance','您填写的对账单余额','statement_cents'), ('Estimated balance','重建的估算余额','estimate_cents'),
                            ('Signed difference','有符号差额','variance_cents')]:
            out.append(f'<tr><th scope="row">{bi(en,zh)}</th><td class="amount">{amount(c[key],curr)}</td></tr>')
        out.append('</tbody></table>')
        if c['comparison'] == 'possible_overlap':
            out.append('<p>'+bi('Comparison withheld: linked accounts may overlap.', '已暂缓比较：关联账户可能重复。')+'</p>')
        elif c['comparison'] == 'unavailable':
            out.append('<p>'+bi('No reliable estimate for this date.', '此日期没有可靠的估算值。')+'</p>')
        if c.get('variance_cents'):
            out.append(_variance_candidates(c, rows))
        out.append('</article>')
    return ''.join(out)+'</section>'


def render(p, account_rows, checks=()):
    cov = p['coverage']
    demo = p['source'] == 'demo'
    label = bi('Synthetic sample', '模拟示例') if demo else bi('Member ledger','会员流水')
    if not demo and any(r['row_source'] == 'member_sandbox' for r in p['rows']):
        label += ' · ' + bi('Includes sandbox data', '含沙盒数据')
    intro = (bi_paragraphs('Compare account activity over the same dates. Saved closing balances below are references you entered, not bank-verified balances.',
                '请核对相同日期范围的账户流水。下方保存的期末余额由您填写，未经银行验证。') if checks else
             bi_paragraphs('Compare each account with its bank statement for the same dates. This worksheet has no opening or closing balances.',
                '请逐个账户与相同日期范围的银行对账单核对。本表不提供期初或期末余额。'))
    out = [f'''<!doctype html><html lang="en"><head><meta charset="utf-8">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; base-uri 'none'; form-action 'none'">
<meta name="viewport" content="width=device-width, initial-scale=1"><title>Month close worksheet</title><style>{STYLE}</style></head>
<body><aside class="printline" aria-hidden="true">{text(p['month'])} · {label}</aside><main><header><p><b>{text(BRAND)}</b><span class="tag">{label}</span></p><h1>{bi('Month close','月结核对表')}</h1>
<p>{bi(explain.month(p['month']), explain.month(p['month'],zh=True))} · {bi('As of','截至')} {text(p['as_of'])}</p></header>
<p class="notes">{intro}</p>
<p class="meta">{bi('First and last visible entries across all months','全部可见流水的起止日期')}:
{text(cov['first_date'] or '—')} / {text(cov['last_date'] or '—')}. {bi('Unlinked accounts and missing entries are not included.', '不包含未连接账户或缺失流水。')}</p>''']
    flags = []
    if p.get('period_state') == 'month_to_date':
        flags.append(bi('Month to date. Activity can change before month-end.', '本月尚未结束，后续流水仍可能变化。'))
    if p.get('period_state') == 'future':
        flags.append(bi('This month has not started.', '该月份尚未开始。'))
    if cov['truncated'] or cov['history_days']:
        flags.append(bi('History window limits this view.', '此视图受历史记录范围限制。'))
    if cov['syncing']:
        flags.append(bi('A bank is still syncing.', '有银行仍在同步。'))
    for key, en, zh in [('stale_banks','Last known data','数据可能已过期'),('missing_banks','Unavailable banks','不可用银行'),
                        ('possible_overlap_banks','Possible overlap: ledger totals may count an entry twice','账户可能重复，流水合计可能重复计算')]:
        if cov.get(key):
            flags.append(bi(en,zh)+': '+text(', '.join(cov[key])))
    flags.append(bi('Excluded this month / undated across history', '本月未计入／历史中无有效日期')+f": {text(cov['excluded_count'])} / {text(cov['undated_count'])}")
    out.append('<p class="meta">'+'<br>'.join(flags)+'</p>')
    out.append(_movement(p))
    for i,g in enumerate(p['currencies']):
        currency = g['currency']
        out.append(f'<section class="{"newpage" if i else "currency"}"><h2>{text(currency)} · {bi("Activity","流水")}</h2>'+_totals(g))
        out.append('<p class="meta">'+bi_paragraphs('Transfer and card payment entries show each visible leg, not unique movements.', '转账和还款按可见的收支两端分别列示，不代表独立转账次数。')+'</p>')
        out.append('<h2>'+bi('Statement comparison','逐户核对')+'</h2>')
        out.extend(_account(a) for a in account_rows if a['currency']==currency)
        out.append('</section>')
    if not p['currencies']:
        out.append('<p>'+bi_paragraphs('No activity could be totalled for this month. This does not establish a zero balance.', '本月没有可汇总的流水，这不代表账户余额为零。')+'</p>')
    out.append(_saved_checks(checks, p['rows']))
    out.append(_queue(p))
    out.append(f'<footer>{label} · {bi("Private worksheet","私人工作表")} · v{text(p["version"])}</footer></main></body></html>')
    return ''.join(out)
