"""Answer cards: small, fixed visual templates Ask can show next to its words.

Every number in a card comes from the calculations here, never from the language model. The model only sees each
card's id and title and decides which ones (up to three) best support its answer, in what order. Five shapes cover
everything: bars (compare amounts), meter (months of cushion), split (where income goes), timeline (dated bills)
and trend (one value per month).
"""
from __future__ import annotations

from datetime import date

from .advisor import _month, _matches
from .money import counts_as_flow


def _id(kind: str, n: int) -> str:
    return f"{kind}_{n}"


def bars(title: str, rows: list[dict], note: str | None = None) -> dict:
    return {"type": "bars", "title": title, "rows": rows, **({"note": note} if note else {})}


def build(intent: str, res: dict, o: dict, txns: list[dict], ctx: dict | None = None) -> list[dict]:
    """The cards that fit one calculation's result. ctx carries what the calculation worked out on the way."""
    ctx = ctx or {}
    as_of = date.fromisoformat(o["as_of"])
    out: list[dict] = []

    if intent == "afford" and ctx.get("safe") and not ctx.get("purchase"):
        s = ctx["safe"]
        rows = [{"label": "Cash", "cents": s["cash_cents"], "muted": True}, {"label": "Bills before then", "cents": s["bills_cents"]}]
        if s["self_employed"]:
            rows.append({"label": "Tax set aside", "cents": s["tax_cents"]})
        rows += [{"label": "Safety cushion", "cents": s["cushion_cents"]}, {"label": "Safe to spend", "cents": max(0, s["cents"]), "highlight": True}]
        out.append(bars("How the safe-to-spend number is made", rows, "Cash minus bills, tax set aside and your cushion"))
    if intent == "afford" and ctx.get("purchase"):
        d = ctx["purchase"]
        if d.get("typical"):
            rows = [{"label": "This purchase", "cents": d["amount"], "highlight": True}, {"label": f"Your typical {d['one']}", "cents": d["typical"]}]
            if d.get("largest") and d["largest"] > d["typical"]:
                rows.append({"label": "Your biggest in a year", "cents": d["largest"]})
            out.append(bars(f"Against your usual {d['one']}", rows))
        if d.get("this_month") is not None and d.get("usual_month"):
            out.append(bars(f"{(d['label'] or 'This category').capitalize()} this month", [
                {"label": "So far", "cents": d["this_month"]},
                {"label": "With this purchase", "cents": d["this_month"] + d["amount"], "highlight": True},
                {"label": "A usual month", "cents": d["usual_month"], "muted": True}]))
        if d.get("surplus", 0) > 0:
            out.append(bars("Against what you keep each month", [
                {"label": "This purchase", "cents": d["amount"], "highlight": True},
                {"label": "Usually left over", "cents": d["surplus"]}]))
        if d.get("cushion_before") is not None and d.get("cushion_after") is not None:
            out.append({"type": "meter", "title": "Months of essentials your cash covers", "before": d["cushion_before"],
                        "after": d["cushion_after"], "max": 12, "marks": [3, 6], "unit": "months"})
    if intent in ("afford", "bills") and res.get("items"):
        rows = [{"date": i["date"], "label": i["merchant"], "cents": i["amount_cents"], "logo": i.get("logo")} for i in res["items"] if i.get("date")]
        if rows:
            out.append({"type": "timeline", "title": "Bills coming up", "rows": rows[:8]})

    if intent == "health" and ctx.get("profile"):
        p = ctx["profile"]
        parts = [{"label": "Essentials", "cents": p["essentials_cents"]}, {"label": "Everything else", "cents": p["flexible_cents"]}]
        if p["surplus_cents"] > 0:
            parts.append({"label": "Kept", "cents": p["surplus_cents"]})
        out.append({"type": "split", "title": "Where a typical month's income goes", "total": p["income_cents"], "parts": parts,
                    **({"note": "You spent more than you earned on average"} if p["surplus_cents"] < 0 else {})})
        if p["cushion_months"] is not None:
            out.append({"type": "meter", "title": "Months of essentials your cash covers", "before": p["cushion_months"], "after": None, "max": 12, "marks": [3, 6], "unit": "months"})
    if intent in ("health", "cash_flow", "income"):
        flows = [f for f in o["cash_flow"]][-6:]
        key = "income_cents" if intent == "income" else "net_cents"
        out.append({"type": "trend", "title": "Income by month" if intent == "income" else "Kept each month (in minus out)",
                    "rows": [{"label": f["month"], "cents": f[key], "partial": f["partial"]} for f in flows]})

    if intent in ("payday", "deposit_pattern") and res.get("items"):
        rows = [{"date": i["date"], "label": i["merchant"], "cents": i["amount_cents"], "logo": i.get("logo")} for i in res["items"] if i.get("date")]
        if rows:
            out.append({"type": "timeline", "title": "Money coming in", "rows": rows[:6]})

    if intent == "interest" and (ctx.get("debts") or ctx.get("yields")):
        rows = [{"label": d["name"], "cents": d["yearly_cents"], "highlight": i == 0} for i, d in enumerate(ctx["debts"])]
        rows += [{"label": y["name"], "cents": y["yearly_cents"], "muted": True} for y in ctx.get("yields", [])]
        out.append(bars("A year of interest, account by account", rows, "Cost in colour, savings yield muted — a simple estimate from today's balance and rate"))

    if intent == "spending":
        cat, sub = ctx.get("category"), ctx.get("subcategory")
        rows_in = ctx.get("rows")
        if rows_in is not None and not (cat or sub) and rows_in:
            out.append(_period_categories(o, rows_in, ctx))
        if rows_in:
            out.append(_transactions(rows_in, ctx))
        if cat or sub:
            rows = []
            for k in range(5, -1, -1):
                s, e = _month(as_of, k)
                v = -sum(t["amount_cents"] for t in txns if s.isoformat() <= t["date"] <= e.isoformat() and t["amount_cents"] < 0
                         and counts_as_flow(t) and _matches(t, cat, sub))
                rows.append({"label": s.isoformat()[:7], "cents": v, "partial": k == 0})
            out.append({"type": "trend", "title": "The same spending, month by month", "rows": rows})
        elif rows_in is None:
            out.append(_categories(o))
    if intent == "top_categories":
        out.append(_categories(o))

    if intent == "subscriptions" and res.get("items"):
        out.append(bars("Each subscription, per month", [{"label": i["merchant"], "cents": i["amount_cents"], "logo": i.get("logo")} for i in res["items"][:8]]))
    if intent == "credit" and (ctx.get("credit") or {}).get("cards"):
        rows = [{"label": r["name"], "cents": r["balance_cents"], "mark_cents": int(0.3 * r["limit_cents"]) if r["limit_cents"] else None,
                 "highlight": r["status"] == "high"} for r in ctx["credit"]["cards"]]
        out.append({**bars("Each card's balance, against 30% of its limit", rows, "The tick marks 30% of the limit"),
                    "title_zh": "每张卡的欠款，对照额度的 30%", "note_zh": "刻度线是额度的 30%"})
    if intent == "net_worth":
        nw = o["net_worth"]
        out.append(bars("What you own and owe", [{"label": "Assets", "cents": nw["assets_cents"]}, {"label": "Owed", "cents": nw["liabilities_cents"], "muted": True},
                                                 {"label": "Net worth", "cents": nw["net_cents"], "highlight": True}]))
        out.append({"type": "trend", "title": "Net worth by month", "rows": [{"label": h["month"], "cents": h["net_cents"]} for h in nw["history"][-6:]]})
    if intent == "cash":
        c = o["cash"]
        out.append(bars("Your cash", [{"label": "Available", "cents": c["available_cents"], "highlight": True},
                                      {"label": "Set aside", "cents": c["reserved_cents"], "muted": True}, {"label": "Bills, next 30 days", "cents": c["due_30_cents"]}]))

    for n, w in enumerate(out):
        w["id"] = _id(w["type"], n + 1)
    return out


def _categories(o: dict) -> dict:
    cats = [c for c in o["spending"]["categories"] if c["cents"] > 0][:6]
    return bars("This month by category, against a usual month",
                [{"label": c["name"], "cents": c["cents"], "mark_cents": c["prior_avg_cents"] or None} for c in cats],
                note="The tick marks a usual full month")


def _label(ctx: dict) -> tuple[str, str]:
    """'October 2026' / '2026年10月' for a whole month, else the period as the answer named it."""
    start, end, when = ctx.get("start"), ctx.get("end"), ctx.get("when") or ""
    if start and end and start.day == 1 and start.month == end.month and start.year == end.year:
        return start.strftime("%B %Y"), f"{start.year}年{start.month}月"
    if start and end and start == end:
        return start.strftime("%b %-d"), f"{start.month}月{start.day}日"
    if start and end:
        return f"{start.strftime('%b %-d')} – {end.strftime('%b %-d')}", f"{start.month}月{start.day}日–{end.month}月{end.day}日"
    return when, when


def _period_categories(o: dict, rows: list[dict], ctx: dict) -> dict:
    """Spending in the asked-for window by category (refunds net), each against a usual full month."""
    from .ask import ZH_CATEGORIES
    by: dict[str, dict] = {}
    for t in rows:
        c = by.setdefault(t["category"], {"name": t.get("category_name") or t["category"], "cents": 0})
        c["cents"] -= t["amount_cents"]
    usual = {c["id"]: c.get("prior_avg_cents") for c in o["spending"]["categories"]}
    cats = sorted((v | {"id": k} for k, v in by.items() if v["cents"] > 0), key=lambda c: -c["cents"])[:6]
    en, zh = _label(ctx)
    return {**bars(f"{en} by category", [{"label": c["name"], "label_zh": ZH_CATEGORIES.get(c["id"], c["name"]), "cents": c["cents"],
                                          "mark_cents": usual.get(c["id"]) or None} for c in cats], note="The tick marks a usual full month"),
            "title_zh": f"{zh}按类别", "note_zh": "刻度线是平常一整个月的水平"}


def _transactions(rows: list[dict], ctx: dict) -> dict:
    """Every transaction behind the total, for the person to sort, filter and open."""
    from .ask import ZH_CATEGORIES
    en, zh = _label(ctx)
    items = [{"id": t["id"], "date": t["date"], "label": t.get("merchant") or t["name"], "statement": t["name"],
              "category": t.get("category_name") or t["category"], "category_zh": ZH_CATEGORIES.get(t["category"], t.get("category_name") or t["category"]),
              "account": t.get("account_name") or "", "cents": t["amount_cents"], "logo": t.get("logo")}
             for t in sorted(rows, key=lambda t: t["amount_cents"])[:200]]
    return {"type": "txns", "title": f"Every transaction, {en}", "title_zh": f"{zh}的每一笔", "rows": items, "count": len(rows)}
