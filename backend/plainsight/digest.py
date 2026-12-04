"""The weekly Personal CFO Board Memo: a member's week in money, written with wit, warmth, and editorial craft.

What it is not: a dry robotic data dump or a marketing drip. Every single number comes straight from
the deterministic overview dict (zero invented figures), wrapped in the voice of a sharp, deadpan,
deeply loyal Personal CFO who actually reads your ledger so you don't have to.
"""
from __future__ import annotations

from collections import defaultdict
from datetime import date, timedelta
from html import escape

from . import alerts as alerts_mod
from .explain import money as fmt
from .money import counts_as_flow, is_income


def _m(cents: int, cur: str) -> str:
    return fmt(cents, cur, places="cents")


def _top_spending(o: dict, week: list[dict], cur: str, today: date) -> tuple[list[tuple[str, int]], int, bool]:
    """Return (top 4 (merchant, cents), total_spent_cents, is_weekly_window). Falls back to 30d if week had no spend."""
    def _agg(rows: list[dict]) -> tuple[list[tuple[str, int]], int]:
        by_m: dict[str, int] = defaultdict(int)
        for t in rows:
            if not is_income(t) and t["amount_cents"] < 0:
                name = (t.get("merchant") or t.get("name") or "Other").strip()[:28]
                by_m[name] += -t["amount_cents"]
        total = sum(by_m.values())
        ranked = sorted(by_m.items(), key=lambda kv: kv[1], reverse=True)[:4]
        return ranked, total

    ranked, total = _agg(week)
    if ranked:
        return ranked, total, True
    since_30 = (today - timedelta(days=30)).isoformat()
    recent = [
        t for t in o["transactions"]
        if since_30 <= t["date"] <= today.isoformat()
        and (t.get("currency") or cur) == cur
        and counts_as_flow(t)
    ]
    ranked30, total30 = _agg(recent)
    return ranked30, total30, False


def render_digest(o: dict, week_start: date, lang: str = "en") -> dict:
    """The week's Personal CFO Board Memo for one member, as subject + plaintext + html. Deterministic."""
    cur = o.get("currency", "USD")
    zh = lang == "zh"
    safe = o["cash"]["safe"]
    today = date.fromisoformat(o["as_of"])
    week_end = week_start + timedelta(days=7)

    # Single source of truth for weekly cash flow (same rules as every app screen).
    week = [
        t for t in o["transactions"]
        if week_start.isoformat() <= t["date"] < week_end.isoformat()
        and (t.get("currency") or cur) == cur
        and counts_as_flow(t)
    ]
    income = sum(t["amount_cents"] for t in week if is_income(t))
    spent = -sum(t["amount_cents"] for t in week if not is_income(t))
    net = income - spent
    bills = [
        u for u in o["upcoming"]
        if today.isoformat() <= u["next_date"] <= (today + timedelta(days=7)).isoformat()
    ]
    bills_total = sum(b["amount_cents"] for b in bills)

    interest_ytd = (o.get("credit") or {}).get("interest_ytd_cents") or 0
    has_cards = any(acc.get("group") == "credit" for acc in o.get("accounts") or [])
    top_spend, top_total, is_week_spend = _top_spending(o, week, cur, today)

    # Plain-text core lines (kept clean & deterministic for tests and text-only mail clients).
    if zh:
        subject = f"【私人 CFO 周报】董事长，本周能放心花 {_m(safe['cents'], cur)}"
        lines = [
            f"到 {safe['until']} 前能放心花：{_m(safe['cents'], cur)}",
            f"上周进账 {_m(income, cur)}，支出 {_m(spent, cur)}。",
            f"未来 7 天有 {len(bills)} 笔账单，合计 {_m(bills_total, cur)}。",
        ]
    else:
        subject = f"CFO Board Memo: {_m(safe['cents'], cur)} safe to spend this week"
        lines = [
            f"Safe to spend until {safe['until']}: {_m(safe['cents'], cur)}",
            f"Last week: {_m(income, cur)} in, {_m(spent, cur)} out.",
            f"{len(bills)} bills due in the next 7 days, {_m(bills_total, cur)} together.",
        ]

    # Card / interest observation (owner rule: never tell anyone to wait; 0% transfer stops interest).
    card_line = ""
    picks = o.get("card_picks") or {}
    foregone = picks.get("foregone_annual_cents") or 0
    if foregone >= 2500 and picks.get("cards"):
        top = next((c for c in picks["cards"] if c["id"] == picks.get("best_ongoing")), picks["cards"][0])
        if interest_ytd:
            card_line = (
                "你今年付了信用卡利息——一张 0% 余额转账卡能让利息立刻停下，比硬还省得多。"
                if zh
                else "You paid card interest this year — a 0% balance-transfer card stops it right away, far cheaper than grinding it down at 20%+."
            )
        else:
            card_line = (
                f"按你的消费，{top['name']} 每年能比普通的 1% 卡多拿回约 {_m(foregone, cur)}。"
                if zh
                else f"On your spending, the {top['name']} would earn about {_m(foregone, cur)} more a year than a plain 1% card."
            )
    if card_line:
        lines.append(card_line)

    # High-value rescue alerts ("caught before it became a problem").
    caught = [a for a in alerts_mod.compute(o, today=today) if a.get("kind") != "weekly"][:3]
    for a in caught:
        t_a = a["title_zh"] if zh else a["title"]
        lines.append(f"• {t_a}")

    # Deadpan, affectionate Personal CFO opening letter (100% grounded in real ledger state).
    if zh:
        if interest_ytd > 0:
            headline = f"银行高管买游艇，不需要你众筹 {_m(interest_ytd, cur)}。"
            opening = (
                f"早安，董事长。趁你还没端起今天第一杯咖啡，我先把本周家庭财报拍你桌上了。"
                f"直说了吧：今年你已经白送给信用卡公司 {_m(interest_ytd, cur)} 利息。好在现金盘子还稳，"
                f"到 {safe['until']} 前仍有 {_m(safe['cents'], cur)} 可以放心支配——但下面那条止血建议，本周请务必看一眼。"
            )
        elif has_cards and interest_ytd == 0 and net > 0:
            headline = f"零利息 + 净落袋 {_m(net, cur)}，银行大概已经把你拉黑了。"
            opening = (
                f"早安，董事长。我刚替你把上周的账本过了一遍：进账 {_m(income, cur)}、花掉 {_m(spent, cur)}，"
                f"实打实守住 {_m(net, cur)}，而且今年信用卡利息依然是 $0.00。"
                f"靠利息吃饭的银行风控部门看到你大概会叹气——我姑且批准你今天中午多加一个蛋。"
            )
        elif has_cards and interest_ytd == 0:
            headline = "今年信用卡零利息，这周也照样稳。"
            opening = (
                f"早安，董事长。上周没赶上大额进账，账户里走出去 {_m(spent, cur)}。别慌，"
                f"你今年给银行交的信用卡利息依然是 $0.00，而且把未来 7 天的 {len(bills)} 笔账单提前扣掉后，"
                f"到 {safe['until']} 前还能放心花 {_m(safe['cents'], cur)}。账单我都摆下面了，免得你以为钱是自己长脚跑的。"
            )
        elif safe["cents"] < 0:
            headline = f"先踩一脚刹车：距离安全线还差 {_m(abs(safe['cents']), cur)}。"
            opening = (
                f"早安，董事长。今天不说客套话：把接下来要扣的账单和应急垫算进去，"
                f"到 {safe['until']} 前现金流偏紧，缺口大约 {_m(abs(safe['cents']), cur)}。"
                f"非刚需消费这周先缓一缓，我们把下面几笔到期账单先稳稳过掉。"
            )
        else:
            headline = f"本周账面很体面，{_m(safe['cents'], cur)} 随时可支配。"
            opening = (
                f"早安，董事长。上周进账 {_m(income, cur)}、支出 {_m(spent, cur)}。"
                f"我已经把未来 7 天要扣的 {len(bills)} 笔账单（合计 {_m(bills_total, cur)}）提前划出去了，"
                f"剩下的 {_m(safe['cents'], cur)} 在 {safe['until']} 前都是真正能安心花的钱。"
            )
        cfo_signoff = "买大件前拿不准，直接来 Plainsight 问我一句——总比刷完卡再装失忆强。"
        cfo_sig = "你的私人 CFO"
    else:
        if interest_ytd > 0:
            headline = f"Bank executives do not need your {_m(interest_ytd, cur)}."
            opening = (
                f"Good morning, Chair. Skipping the polite small talk this week: you have donated "
                f"{_m(interest_ytd, cur)} in credit card interest so far this year. Your cash position is still "
                f"solid ({_m(safe['cents'], cur)} safe until {safe['until']}), which makes the fix below even easier."
            )
        elif has_cards and interest_ytd == 0 and net > 0:
            headline = f"$0 in card interest and {_m(net, cur)} kept. Card issuers hate this."
            opening = (
                f"Good morning, Chair. I just closed the books on your week: {_m(income, cur)} came in, "
                f"{_m(spent, cur)} went out, leaving {_m(net, cur)} firmly in your corner — and still $0.00 "
                f"in credit card interest this year. I’m officially signing off on you feeling slightly smug today."
            )
        elif has_cards and interest_ytd == 0:
            headline = "Still $0 in card interest. The ledger approves."
            opening = (
                f"Good morning, Chair. Quiet payday week — {_m(spent, cur)} walked out the door, "
                f"and your year-to-date card interest is still a spotless $0.00. With the next {len(bills)} bills "
                f"already carved out, you have {_m(safe['cents'], cur)} genuinely free until {safe['until']}. "
                f"Receipts are below so nobody pretends it was ‘miscellaneous.’"
            )
        elif safe["cents"] < 0:
            headline = f"Gentle tap on the brakes: {_m(abs(safe['cents']), cur)} short of your cushion."
            opening = (
                f"Good morning, Chair. Straight talk: once upcoming bills and your safety cushion are accounted for, "
                f"cash is {_m(abs(safe['cents']), cur)} tight heading into {safe['until']}. "
                f"Hold off on discretionary swipes for a few days while the bills below clear cleanly."
            )
        else:
            headline = f"The books look tidy: {_m(safe['cents'], cur)} free until {safe['until']}."
            opening = (
                f"Good morning, Chair. Last week saw {_m(income, cur)} in and {_m(spent, cur)} out. "
                f"I have already set aside {_m(bills_total, cur)} for the {len(bills)} bills arriving in the next "
                f"seven days, leaving {_m(safe['cents'], cur)} genuinely safe to spend."
            )
        cfo_signoff = "Thinking about a ‘totally necessary’ purchase? Ask me in Plainsight before you swipe — much cheaper than selective amnesia."
        cfo_sig = "Your Personal CFO"

    # Positive win note (also appended to plaintext).
    win_line = ""
    if has_cards and interest_ytd == 0:
        win_line = "本周亮点：今年信用卡 0 利息，继续保持这个节奏。" if zh else "Board note: $0 in card interest year-to-date — textbook discipline."
    elif net > 0 and income > 0:
        win_line = f"本周亮点：上周净守住 {_m(net, cur)}。" if zh else f"Board note: you kept {_m(net, cur)} net last week."
    if win_line:
        lines.append(win_line)

    text = "\n".join(lines)

    # Top spending proportional bars (editorial ink bars, pure HTML tables for Gmail/Apple Mail compatibility).
    spend_html = ""
    if top_spend and top_total > 0:
        top_name, top_amt = top_spend[0]
        bar_rows = []
        for idx, (m_name, m_cents) in enumerate(top_spend):
            pct = max(4, round((m_cents / top_total) * 100))
            bar_color = "#1e293b" if idx == 0 else ("#2f6ae0" if idx == 1 else "#94a3b8")
            bar_rows.append(
                f"<tr><td style='padding:8px 0 3px;font-size:13.5px;color:#0f172a;font-weight:500'>{escape(m_name)}</td>"
                f"<td style='padding:8px 0 3px;text-align:right;font-size:13.5px;font-variant-numeric:tabular-nums;color:#0f172a;font-weight:600'>{_m(m_cents, cur)}"
                f"<span style='color:#64748b;font-weight:400;font-size:12px;margin-left:6px'>{pct}%</span></td></tr>"
                f"<tr><td colspan='2' style='padding:0 0 8px'>"
                f"<div style='height:5px;background:#eef1f5;border-radius:99px;overflow:hidden'>"
                f"<div style='height:5px;width:{pct}%;background:{bar_color};border-radius:99px'></div>"
                f"</div></td></tr>"
            )
        quips = (
            f"头号金主是 <strong>{escape(top_name)}</strong>（{_m(top_amt, cur)}）——希望它确实配得上董事长的偏爱。"
            if zh
            else f"Top line item: <strong>{escape(top_name)}</strong> ({_m(top_amt, cur)}) — I trust it cleared committee."
        )
        section_title = (
            ("钱都去哪了 · 上周前几笔" if is_week_spend else "钱都去哪了 · 近 30 天大头")
            if zh
            else ("Where the money went · Last 7 days" if is_week_spend else "Where the money went · Last 30 days")
        )
        spend_html = f"""
        <div style='margin:28px 0 0;padding-top:22px;border-top:1px solid #e5e7eb'>
          <p style='margin:0 0 6px;font-size:11px;letter-spacing:0.08em;text-transform:uppercase;color:#64748b;font-weight:600'>{section_title}</p>
          <p style='margin:0 0 14px;font-size:13.5px;line-height:1.55;color:#475569'>{quips}</p>
          <table style='width:100%;border-collapse:collapse'>{"".join(bar_rows)}</table>
        </div>"""

    # Rescue alerts ("Things I caught before they became a problem").
    alerts_html = ""
    if caught:
        items_html = "".join(
            f"<div style='margin:0 0 12px;padding:12px 14px;border-left:3px solid #d97706;background:#faf8f5'>"
            f"<p style='margin:0 0 3px;font-size:13.5px;font-weight:600;color:#0f172a'>{escape(a['title_zh'] if zh else a['title'])}</p>"
            f"<p style='margin:0;font-size:13px;line-height:1.55;color:#475569'>{escape(a['body_zh'] if zh else a['body'])}</p></div>"
            for a in caught
        )
        alerts_html = f"""
        <div style='margin:26px 0 0;padding-top:22px;border-top:1px solid #e5e7eb'>
          <p style='margin:0 0 12px;font-size:11px;letter-spacing:0.08em;text-transform:uppercase;color:#b45309;font-weight:600'>{'我替你拦下的几笔破事（不用谢）' if zh else 'Flagged before they slipped past you'}</p>
          {items_html}
        </div>"""

    # Upcoming 7-day bills table.
    bills_html = ""
    if bills:
        rows = "".join(
            f"<tr><td style='padding:10px 0;color:#0f172a;font-size:13.5px;border-bottom:1px solid #f1f5f9'>{escape(b['merchant'][:30])}</td>"
            f"<td style='padding:10px 12px;text-align:right;color:#64748b;font-size:12.5px;border-bottom:1px solid #f1f5f9'>{b['next_date'][5:]}</td>"
            f"<td style='padding:10px 0;text-align:right;font-variant-numeric:tabular-nums;font-weight:600;color:#0f172a;font-size:13.5px;border-bottom:1px solid #f1f5f9'>{_m(b['amount_cents'], cur)}</td></tr>"
            for b in bills[:6]
        )
        bills_html = f"""
        <div style='margin:26px 0 0;padding-top:22px;border-top:1px solid #e5e7eb'>
          <p style='margin:0 0 4px;font-size:11px;letter-spacing:0.08em;text-transform:uppercase;color:#64748b;font-weight:600'>{'未来 7 天待扣账单' if zh else 'Coming due in the next 7 days'}</p>
          <p style='margin:0 0 12px;font-size:13px;color:#64748b'>{'以下金额已从可放心花里提前扣除，不会被背刺。' if zh else 'Already carved out of your safe-to-spend number. No ambushes.'}</p>
          <table style='width:100%;border-collapse:collapse'>{rows}
            <tr><td colspan='2' style='padding:11px 0 0;font-size:12.5px;font-weight:600;color:#475569'>{'合计' if zh else 'Total due'}</td>
            <td style='padding:11px 0 0;text-align:right;font-variant-numeric:tabular-nums;font-size:14px;font-weight:700;color:#0f172a'>{_m(bills_total, cur)}</td></tr>
          </table>
        </div>"""

    # One smart move this week.
    move_html = ""
    if card_line:
        move_html = f"""
        <div style='margin:26px 0 0;padding:18px 20px;background:#f8fafc;border-left:3px solid #2f6ae0'>
          <p style='margin:0 0 6px;font-size:11px;letter-spacing:0.08em;text-transform:uppercase;color:#2f6ae0;font-weight:600'>{'本周唯一值得你动一根手指的建议' if zh else 'One move worth 60 seconds this week'}</p>
          <p style='margin:0;font-size:14px;line-height:1.65;color:#1e293b'>{escape(card_line)}</p>
        </div>"""

    date_label = today.strftime("%Y年%m月%d日") if zh else today.strftime("%b %d, %Y")
    safe_caption = f"到 {safe['until']} 前能放心花" if zh else f"Safe to spend until {safe['until']}"
    masthead_sub = "你的一周财务简报 · 私人 CFO 备忘录" if zh else "Weekly Board Memo · Office of your Personal CFO"

    html = f"""<!doctype html><html><body style='margin:0;background:#f3f4f6;font-family:-apple-system,BlinkMacSystemFont,"Segoe UI",Roboto,sans-serif;color:#0f172a;-webkit-font-smoothing:antialiased'>
<div style='max-width:580px;margin:0 auto;padding:28px 16px'>
  <div style='background:#ffffff;border:1px solid #e2e8f0;border-top:4px solid #0f172a;border-radius:6px;padding:34px 30px'>
    <table style='width:100%;border-collapse:collapse;border-bottom:1px solid #0f172a;padding-bottom:12px;margin-bottom:24px'>
      <tr>
        <td style='padding-bottom:12px'>
          <span style='font-size:15px;font-weight:700;letter-spacing:-0.02em;color:#0f172a'>Plainsight</span>
          <span style='display:block;font-size:11.5px;color:#64748b;margin-top:2px'>{masthead_sub}</span>
        </td>
        <td style='text-align:right;vertical-align:top;padding-bottom:12px;font-size:12px;color:#64748b;font-variant-numeric:tabular-nums'>{date_label}</td>
      </tr>
    </table>

    <h1 style='margin:0 0 14px;font-family:Georgia,"Times New Roman",serif;font-weight:400;font-size:26px;line-height:1.28;letter-spacing:-0.015em;color:#0f172a'>{escape(headline)}</h1>
    <p style='margin:0 0 24px;font-size:15px;line-height:1.72;color:#334155'>{escape(opening)}</p>

    <div style='padding:20px 0;border-top:1px solid #e5e7eb;border-bottom:1px solid #e5e7eb'>
      <p style='margin:0;font-size:11.5px;color:#64748b;font-weight:500'>{safe_caption}</p>
      <p style='margin:4px 0 18px;font-size:40px;font-weight:300;letter-spacing:-0.03em;font-variant-numeric:tabular-nums;color:#0f172a;line-height:1.08'>{_m(safe['cents'], cur)}</p>
      <table style='width:100%;border-collapse:collapse'>
        <tr>
          <td style='width:33%;padding-right:10px'>
            <span style='display:block;font-size:11px;color:#64748b'>{'上周进账' if zh else 'Last week in'}</span>
            <span style='display:block;margin-top:3px;font-size:15px;font-weight:600;font-variant-numeric:tabular-nums;color:#047857'>{_m(income, cur)}</span>
          </td>
          <td style='width:33%;padding:0 10px;border-left:1px solid #e5e7eb'>
            <span style='display:block;font-size:11px;color:#64748b'>{'上周支出' if zh else 'Last week out'}</span>
            <span style='display:block;margin-top:3px;font-size:15px;font-weight:600;font-variant-numeric:tabular-nums;color:#0f172a'>{_m(spent, cur)}</span>
          </td>
          <td style='width:34%;padding-left:10px;border-left:1px solid #e5e7eb'>
            <span style='display:block;font-size:11px;color:#64748b'>{'7 天待扣账单' if zh else 'Next 7d bills'}</span>
            <span style='display:block;margin-top:3px;font-size:15px;font-weight:600;font-variant-numeric:tabular-nums;color:#0f172a'>{_m(bills_total, cur)}</span>
          </td>
        </tr>
      </table>
    </div>

    {spend_html}
    {alerts_html}
    {bills_html}
    {move_html}

    <div style='margin:28px 0 0;padding-top:22px;border-top:1px solid #e5e7eb'>
      <p style='margin:0 0 12px;font-size:14.5px;line-height:1.65;color:#334155'>{escape(cfo_signoff)}</p>
      <p style='margin:0 0 22px;font-family:Georgia,"Times New Roman",serif;font-style:italic;font-size:15px;color:#0f172a'>— {cfo_sig}</p>
      <a href='https://plainsight.gaoyuan.work' style='display:inline-block;background:#2f6ae0;color:#f8faff;text-decoration:none;font-size:13.5px;font-weight:600;padding:11px 22px;border-radius:999px'>{'打开完整账本 →' if zh else 'Open your ledger →'}</a>
    </div>

    <p style='margin:26px 0 0;padding-top:16px;border-top:1px solid #f1f5f9;font-size:11.5px;line-height:1.6;color:#94a3b8'>{'每一笔数字都由程序根据你的真实银行流水算出，绝不编造。随时可在应用内「设置」调整频率或一键删除所有数据。' if zh else 'Every figure is computed deterministically from your real transactions. Adjust frequency or erase your data anytime in Settings.'}</p>
  </div>
</div></body></html>"""
    return {"subject": subject, "text": text, "html": html, "alerts": caught}
