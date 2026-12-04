"""The weekly digest email: a member's week in money, ready the moment a provider key lands.

What it is not: a marketing drip. It is the same honesty the app shows — the safe-to-spend number,
what bills are coming, what quietly changed — in a format that arrives without the member opening
anything. The renderer is pure and deterministic: every figure comes from the overview dict, never
invented, so tests can pin every number it writes. Sending lives behind a provider that does not
exist until the owner picks one and hands over a key; this module only renders.
"""
from __future__ import annotations

from datetime import date, timedelta

from . import alerts as alerts_mod
from .money import counts_as_flow, is_income
from .explain import money as fmt


def _m(cents: int, cur: str) -> str:
    return fmt(cents, cur, places="cents")


def render_digest(o: dict, week_start: date, lang: str = "en") -> dict:
    """The week's numbers for one member, as subject + plaintext + html. Deterministic: no model writes here."""
    cur = o.get("currency", "USD")
    zh = lang == "zh"
    safe = o["cash"]["safe"]
    today = date.fromisoformat(o["as_of"])
    week_end = week_start + timedelta(days=7)

    # The week's money in and out, by the one definition every other screen uses: transfers, card payoffs and pending
    # rows are neither (counts_as_flow), income is what is_income says it is, and a refund takes away from spending.
    # Only the overview's own currency is added up; another currency is never summed in unconverted.
    week = [t for t in o["transactions"] if week_start.isoformat() <= t["date"] < week_end.isoformat()
            and (t.get("currency") or cur) == cur and counts_as_flow(t)]
    income = sum(t["amount_cents"] for t in week if is_income(t))
    spent = -sum(t["amount_cents"] for t in week if not is_income(t))
    bills = [u for u in o["upcoming"] if today.isoformat() <= u["next_date"] <= (today + timedelta(days=7)).isoformat()]
    bills_total = sum(b["amount_cents"] for b in bills)

    if zh:
        subject = f"你的一周：能放心花 {_m(safe['cents'], cur)}"
        lines = [
            f"到 {safe['until']} 前能放心花：{_m(safe['cents'], cur)}",
            f"上周进账 {_m(income, cur)}，支出 {_m(spent, cur)}。",
            f"未来 7 天有 {len(bills)} 笔账单，合计 {_m(bills_total, cur)}。",
        ]
    else:
        subject = f"Your week: {_m(safe['cents'], cur)} safe to spend"
        lines = [
            f"Safe to spend until {safe['until']}: {_m(safe['cents'], cur)}",
            f"Last week: {_m(income, cur)} in, {_m(spent, cur)} out.",
            f"{len(bills)} bills due in the next 7 days, {_m(bills_total, cur)} together.",
        ]

    # The card observation: when their spending would clearly earn more on another card, say so with the number.
    # Under ~$25 a year it is noise, not a nudge.
    card_line = ""
    picks = o.get("card_picks") or {}
    foregone = picks.get("foregone_annual_cents") or 0
    if foregone >= 2500 and picks.get("cards"):
        top = next((c for c in picks["cards"] if c["id"] == picks.get("best_ongoing")), picks["cards"][0])
        interest = (o.get("credit") or {}).get("interest_ytd_cents") or 0
        if interest:
            card_line = ("你今年付了信用卡利息——一张 0% 余额转账卡能让利息立刻停下，比硬还省得多。" if zh else
                         "You paid card interest this year — a 0% balance-transfer card stops it right away, far cheaper than grinding it down at 20%+.")
        else:
            card_line = (f"按你的消费，{top['name']} 每年能比普通的 1% 卡多拿回约 {_m(foregone, cur)}。" if zh else
                         f"On your spending, the {top['name']} would earn about {_m(foregone, cur)} more a year than a plain 1% card.")
    if card_line:
        lines.append(card_line)

    # High-value rescue alerts caught for the member ("thank god you told me").
    caught = [a for a in alerts_mod.compute(o, today=today) if a.get("kind") != "weekly"][:3]
    for a in caught:
        t_a = a["title_zh"] if zh else a["title"]
        lines.append(f"• {t_a}")

    # Positive win of the week (guilt-free encouragement, grounded in real ledger numbers).
    interest_ytd = (o.get("credit") or {}).get("interest_ytd_cents") or 0
    has_cards = any(acc.get("group") == "credit" for acc in o.get("accounts") or [])
    win_line = ""
    if has_cards and interest_ytd == 0:
        win_line = "本周亮点：今年信用卡 0 利息，继续保持这个节奏。" if zh else "Win of the week: $0 in card interest so far this year — steady work."
    elif income > spent and income > 0:
        win_line = f"本周亮点：上周净守住 {_m(income - spent, cur)}。" if zh else f"Win of the week: you kept {_m(income - spent, cur)} last week."
    if win_line:
        lines.append(win_line)

    text = "\n".join(lines)
    rows = "".join(
        f"<tr><td style='padding:9px 0;color:#1e293b;border-bottom:1px solid #eef2f7'>{b['merchant'][:30]}</td>"
        f"<td style='text-align:right;font-variant-numeric:tabular-nums;font-weight:600;color:#0f172a;border-bottom:1px solid #eef2f7'>{_m(b['amount_cents'], cur)}</td>"
        f"<td style='text-align:right;color:#64748b;padding-left:16px;border-bottom:1px solid #eef2f7'>{b['next_date'][5:]}</td></tr>"
        for b in bills[:6]
    )
    alerts_html = ""
    if caught:
        items_html = "".join(
            f"<li style='margin:0 0 8px'><strong>{(a['title_zh'] if zh else a['title'])}</strong> — {(a['body_zh'] if zh else a['body'])}</li>"
            for a in caught
        )
        alerts_html = (
            f"<div style='margin:20px 0;padding:16px 18px;border-radius:16px;background:#fffbeb;border:1px solid #fde68a'>"
            f"<p style='margin:0 0 8px;font-size:12px;font-weight:600;color:#b45309'>{'替你盯到的救场提醒' if zh else 'Caught for you this week'}</p>"
            f"<ul style='margin:0;padding-left:18px;font-size:13.5px;line-height:1.6;color:#78350f'>{items_html}</ul></div>"
        )
    win_html = (
        f"<div style='margin:16px 0;padding:14px 16px;border-radius:14px;background:#ecfdf5;border:1px solid #a7f3d0;font-size:13.5px;color:#065f46'>{win_line}</div>"
        if win_line
        else ""
    )
    html = f"""<!doctype html><html><body style='margin:0;background:#f4f7fb;font-family:-apple-system,BlinkMacSystemFont,Segoe UI,sans-serif;color:#0f172a'>
<div style='max-width:540px;margin:0 auto;padding:28px 18px'>
  <div style='background:#ffffff;border-radius:24px;padding:28px 24px;border:1px solid #e2e8f0;box-shadow:0 8px 24px rgba(15,23,42,0.05)'>
    <p style='color:#4f7df3;font-size:12.5px;font-weight:600;margin:0'>Plainsight · {"你的一周财务简报" if zh else "Your week in money · CFO brief"}</p>
    <h1 style='font-weight:600;font-size:38px;letter-spacing:-0.03em;margin:10px 0 4px;color:#0f172a'>{_m(safe["cents"], cur)}</h1>
    <p style='color:#475569;font-size:14px;margin:0 0 20px'>{"到 " + safe["until"] + " 前能放心花" if zh else "safe to spend until " + safe["until"]}</p>
    {win_html}
    <p style='font-size:14.5px;line-height:1.65;color:#334155;margin:14px 0 6px'>{lines[1]}</p>
    <p style='font-size:14.5px;line-height:1.65;color:#334155;margin:0 0 12px'>{lines[2]}</p>
    {f"<table style='width:100%;border-collapse:collapse;font-size:13.5px;margin:12px 0 18px'>{rows}</table>" if rows else ""}
    {alerts_html}
    {f"<p style='font-size:14px;line-height:1.65;border-left:3px solid #4f7df3;padding-left:12px;color:#1e293b;margin:18px 0'>{card_line}</p>" if card_line else ""}
    <p style='font-size:12px;color:#64748b;border-top:1px solid #e2e8f0;padding-top:16px;margin:20px 0 0'>{"所有数字都由程序根据你的真实交易算出。随时可在应用内设置调整提醒或删除数据。" if zh else "Every figure is computed from your real transactions. Adjust alerts or erase everything anytime in Settings."}</p>
  </div>
</div></body></html>"""
    return {"subject": subject, "text": text, "html": html, "alerts": caught}
