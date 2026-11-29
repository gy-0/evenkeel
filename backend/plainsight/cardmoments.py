"""Card moments: the timing layer of help-shaped monetization.

A moment is a card offer attached to something true in the household's own numbers — a welcome offer
that actually expires, a category where one card clearly dominates the rest. What this module refuses
to do matters as much as what it does: nothing here invents urgency, nothing repeats itself, and a
household carrying interest-bearing card debt hears about interest before it ever hears about rewards
(the suppression rule the recommendation engine has always had, applied to timing too).

Pure functions over the overview payload; the server decides which moments are shown once per day.
"""
from __future__ import annotations

from datetime import date

from . import clock
from .explain import money as fmt


def moments(o: dict, as_of: date | None = None) -> list[dict]:
    """Up to two card moments, highest value first. Each carries bilingual copy and the cents figure
    that justifies it — the UI renders, never computes."""
    as_of = as_of or clock.today()
    picks = o.get("card_picks") or {}
    rows = picks.get("cards") or []
    if not rows:
        return []
    cur = o.get("currency") or "USD"
    interest_ytd = (o.get("credit") or {}).get("interest_ytd_cents") or 0
    out: list[dict] = []

    # Moment: a welcome offer with a real expiry date is closing in. Urgency is only honest when the
    # deadline is printed in the issuer's own terms — which is the only kind we carry.
    best = rows[0]
    welcome = best.get("welcome") or {}
    expires = welcome.get("expires")
    if expires:
        try:
            days_left = (date.fromisoformat(expires) - as_of).days
        except ValueError:
            days_left = 999
        bonus = best.get("welcome_bonus_cents") or 0
        if 0 < days_left <= 60 and bonus > 0:
            out.append({
                "kind": "expiring_bonus",
                "card_id": best["id"],
                "card_name": best["name"],
                "value_cents": bonus,
                "days_left": days_left,
                "title_en": f"The {fmt(bonus, cur)} welcome offer on {best['name']} ends in {days_left} days",
                "title_zh": f"{best['name']} 的 {fmt(bonus, cur)} 开卡奖励还剩 {days_left} 天截止",
                "detail_en": "The deadline is the issuer's own, not ours. On your spending this is your best-valued card right now.",
                "detail_zh": "截止日期是发卡行官方条款里的，不是我们编的。按你的消费，它目前是最划算的一张。",
            })

    # Moment: the gap between a plain card and their best match, stated once as money they already
    # spent and didn't earn on. This is the engine's core truth told as a moment.
    foregone = picks.get("foregone_annual_cents") or 0
    if foregone >= 20000 and not interest_ytd and best.get("id"):
        out.append({
            "kind": "foregone",
            "card_id": best["id"],
            "card_name": best["name"],
            "value_cents": foregone,
            "title_en": f"Your spending pattern is worth about {fmt(foregone, cur)} more a year",
            "title_zh": f"你现在的消费模式，每年其实可以多拿回约 {fmt(foregone, cur)}",
            "detail_en": f"Same spending, same you — the {best['name']} just pays more for it. Valued on your real transactions.",
            "detail_zh": f"消费不变、习惯不变——{best['name']} 只是为同样的消费付得更多。按你的真实交易计算。",
        })

    out.sort(key=lambda m: -m["value_cents"])
    return out[:2]
