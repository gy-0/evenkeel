"""The weekly digest email: a member's week in money, ready the moment a provider key lands.

What it is not: a marketing drip. It is the same honesty the app shows — the safe-to-spend number,
what bills are coming, what quietly changed — in a format that arrives without the member opening
anything. The renderer is pure and deterministic: every figure comes from the overview dict, never
invented, so tests can pin every number it writes. Sending lives behind a provider that does not
exist until the owner picks one and hands over a key; this module only renders.
"""
from __future__ import annotations

from datetime import date, timedelta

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
    text = "\n".join(lines)
    rows = "".join(f"<tr><td style='padding:8px 0;color:#425466'>{b['merchant'][:30]}</td><td style='text-align:right;font-variant-numeric:tabular-nums'>{_m(b['amount_cents'], cur)}</td><td style='text-align:right;color:#8896a8;padding-left:16px'>{b['next_date'][5:]}</td></tr>" for b in bills[:6])
    html = f"""<!doctype html><html><body style='margin:0;background:#f7fafc;font-family:-apple-system,Georgia,serif'>
<div style='max-width:520px;margin:0 auto;padding:32px 20px'>
<p style='color:#5b6b82;font-size:13px'>{"你的一周财务简报" if zh else "Your week in money"}</p>
<h1 style='font-family:Georgia,serif;font-weight:400;font-size:40px;margin:8px 0 4px'>{_m(safe["cents"], cur)}</h1>
<p style='color:#425466;margin:0 0 24px'>{"到 " + safe["until"] + " 前能放心花" if zh else "safe to spend until " + safe["until"]}</p>
<p style='font-size:15px;line-height:1.7'>{lines[1]}</p>
<p style='font-size:15px;line-height:1.7'>{lines[2]}</p>
<table style='width:100%;border-collapse:collapse;font-size:14px;margin:12px 0 24px'>{rows}</table>
{f"<p style='font-size:15px;line-height:1.7;border-left:3px solid #2b2b28;padding-left:12px'>{card_line}</p>" if card_line else ""}
<p style='font-size:12px;color:#8896a8;border-top:1px solid #e3eaf2;padding-top:16px'>{"所有数字都由程序根据你的交易算出。退订或删除数据在应用内设置。" if zh else "Every figure is computed from your transactions. Unsubscribe or erase everything in Settings."}</p>
</div></body></html>"""
    return {"subject": subject, "text": text, "html": html}
