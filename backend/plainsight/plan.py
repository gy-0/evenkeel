"""Looking ahead: the next 30 days of cash, day by day, and progress on the member's own spending goals."""
from __future__ import annotations

from datetime import date, timedelta

from .advisor import _matches, _month
from .money import CATEGORY_NAMES, counts_as_flow, next_charge, recurring


def paychecks(txns: list[dict], as_of: date) -> list[dict]:
    """Income that arrives on a steady rhythm (salary, regular client retainers). Irregular income is left out on
    purpose: a forecast that counts money that may not come is worse than one that's cautious."""
    flipped = [{**t, "amount_cents": -t["amount_cents"], "category": "GENERAL_SERVICES"} for t in txns
               if t["amount_cents"] > 0 and t["category"] == "INCOME" and not t.get("pending")]
    return [{**r, "category": "INCOME"} for r in recurring(flipped, as_of) if not r["variable"] or r["cadence"] != "monthly"]


def forecast(o: dict, txns: list[dict], hidden: set[str] | None = None, days: int = 30) -> dict:
    as_of = date.fromisoformat(o["as_of"])
    hidden = hidden or set()
    events: dict[str, list[dict]] = {}
    for u in o["upcoming"]:
        if f'{u["account_id"]}|{u["merchant"]}' in hidden:
            continue
        events.setdefault(u["next_date"], []).append({"label": u["merchant"], "cents": -u["amount_cents"], "kind": "bill", "logo": u.get("logo")})
    pays = paychecks(txns, as_of)
    end = as_of + timedelta(days=days)
    for p in pays:
        d = date.fromisoformat(p["next_date"])
        while d <= end:
            events.setdefault(d.isoformat(), []).append({"label": p["merchant"], "cents": p["amount_cents"], "kind": "income", "logo": p.get("logo")})
            d = next_charge(p, d)
    bal = o["cash"]["available_cents"]
    rows, low = [], None
    for k in range(days + 1):
        d = (as_of + timedelta(days=k)).isoformat()
        ev = events.get(d, [])
        bal += sum(e["cents"] for e in ev) if k > 0 else 0
        rows.append({"date": d, "cents": bal, "events": ev if k > 0 else []})
        if low is None or bal < low["cents"]:
            low = {"date": d, "cents": bal}
    return {"days": rows, "low": low, "income_counted": [p["merchant"] for p in pays], "start_cents": o["cash"]["available_cents"]}


def goals(o: dict, txns: list[dict], goal_list: list[dict]) -> list[dict]:
    """Monthly spending caps: spent so far, the cap, and whether the current pace lands under it."""
    as_of = date.fromisoformat(o["as_of"])
    home = {a["id"] for a in o["accounts"] if a["currency"] == o["currency"]}
    txns = [t for t in txns if t["account_id"] in home]
    start, end = _month(as_of, 0)
    days_in, day = (end - start).days + 1, as_of.day
    out = []
    for g in goal_list:
        if not isinstance(g, dict):
            continue
        cat, sub = g.get("category"), g.get("subcategory")
        cents = g.get("cents")
        if g.get("kind", "cap") != "cap" or not isinstance(cents, int) or isinstance(cents, bool) or cents <= 0:
            continue
        spent = -sum(t["amount_cents"] for t in txns if start.isoformat() <= t["date"] <= as_of.isoformat() and t["amount_cents"] < 0 and counts_as_flow(t)
                     and (cat or sub) and _matches(t, cat, sub))
        pace = int(spent / day * days_in) if day else spent
        out.append({**g, "spent_cents": spent, "pace_cents": pace, "left_cents": cents - spent,
                    "status": "over" if spent > cents else "at_risk" if pace > cents else "on_track",
                    "label": str(g.get("label") or CATEGORY_NAMES.get(cat or "", "Spending"))[:60]})
    return out
