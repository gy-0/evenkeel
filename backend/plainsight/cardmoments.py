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
    # The household's own first-year winner, not the head of the list: partner cards can lead the list,
    # and this moment's copy says "your best-value card".
    best = next((c for c in rows if c["id"] == picks.get("best_year1")), rows[0])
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
                "detail_en": "This is the deadline in the issuer's own terms. On your spending, this is your best-value card right now.",
                "detail_zh": "这是发卡行条款里的截止日期。按你的消费，这张卡目前最划算。",
            })

    # Moment: the gap between a plain card and their best match, stated once as money they already
    # spent and didn't earn on. This is the engine's core truth told as a moment.
    # The gap is measured against the best *ongoing* card (cards.py), so the moment names that card: naming
    # the first-year winner would credit one card with another card's number.
    foregone = picks.get("foregone_annual_cents") or 0
    ongoing = next((c for c in rows if c["id"] == picks.get("best_ongoing")), best)
    if foregone >= 20000 and not interest_ytd and ongoing.get("id"):
        out.append({
            "kind": "foregone",
            "card_id": ongoing["id"],
            "card_name": ongoing["name"],
            "value_cents": foregone,
            "title_en": f"Your spending pattern is worth about {fmt(foregone, cur)} more a year",
            "title_zh": f"你现在的消费模式，每年其实可以多拿回约 {fmt(foregone, cur)}",
            "detail_en": f"Same spending, same you — the {ongoing['name']} just pays more for it. Valued on your real transactions.",
            "detail_zh": f"消费习惯不用变——{ongoing['name']} 只是为同样的消费付得更多。按你的真实交易计算。",
        })

    # Moment M3 — the interest truth, with the door held open. Interest is the real enemy and the math
    # gets said plainly, but the honest answer is never "don't get a card": a 0% intro-APR balance-transfer
    # card is precisely the card built for this situation — it stops the interest while the balance is
    # paid down. Rewards still wait on the other side, and we remember their value.
    if interest_ytd >= 5000:
        out.append({
            "kind": "interest_first",
            "card_id": "",
            "card_name": "",
            "value_cents": interest_ytd,
            "title_en": f"You've paid about {fmt(interest_ytd, cur)} in card interest this year",
            "title_zh": f"今年你已支付约 {fmt(interest_ytd, cur)} 的信用卡利息",
            "detail_en": (f"No rewards card out-earns 20%+ APR — but a card is still the fix: a 0% intro-APR balance-transfer card stops this interest "
                          f"while you pay the balance down (usually a one-time ~3% fee). Once it's gone, your spending is worth {fmt(foregone, cur)} a year in rewards. We'll remember."),
            "detail_zh": (f"20% 以上的利息面前没有返现能跑赢——但解法依然是一张卡：0% 余额转账卡能让利息立刻停下，欠款挪过去慢慢还（通常一次性约 3% 手续费）。"
                          f"等利息清零，你的消费每年值 {fmt(foregone, cur)} 的奖励。我们会记着。"),
        })

    out.sort(key=lambda m: -m["value_cents"])
    # The interest truth, when it speaks, speaks first — ahead of any reward moment.
    out.sort(key=lambda m: 0 if m["kind"] == "interest_first" else 1)
    return out[:2]
