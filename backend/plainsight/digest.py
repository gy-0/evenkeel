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


def _m(cents: int, cur: str) -> str:
    sym = "$" if cur == "USD" else "C$" if cur == "CAD" else f"{cur} "
    return f"{sym}{abs(cents) / 100:,.2f}" if cents >= 0 else f"−{sym}{abs(cents) / 100:,.2f}"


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
<p style='font-size:12px;color:#8896a8;border-top:1px solid #e3eaf2;padding-top:16px'>{"数字由你的真实交易算出，未经过任何模型。退订或删除数据在应用内设置。" if zh else "Every figure is computed from your real transactions — nothing here was written by a model. Unsubscribe or erase everything in Settings."}</p>
</div></body></html>"""
    return {"subject": subject, "text": text, "html": html}
