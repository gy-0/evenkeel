"""Answer cards: small, fixed visual templates Ask can show next to its words.

Every number in a card comes from the calculations here, never from the language model. The model only sees each
card's id and title and decides which ones (up to three) best support its answer, in what order. Five shapes cover
everything: bars (compare amounts), meter (months of cushion), split (where income goes), timeline (dated bills)
and trend (one value per month).
"""
from __future__ import annotations

from datetime import date

from .advisor import month_bounds, in_category
from .explain import day, month
from .money import CATEGORY_NAMES_ZH, counts_as_flow


def _id(kind: str, n: int) -> str:
    return f"{kind}_{n}"


def bars(title: str, title_zh: str, rows: list[dict], note: str | None = None, note_zh: str | None = None) -> dict:
    """A bar card. Every card carries its words in both languages (ADR-022); row labels that are names (a merchant,
    an account) have no `label_zh` and read the same in both."""
    return {"type": "bars", "title": title, "title_zh": title_zh, "rows": rows, **({"note": note, "note_zh": note_zh} if note else {})}


def _row(label: str, label_zh: str, cents: int, **extra) -> dict:
    return {"label": label, "label_zh": label_zh, "cents": cents, **extra}


def _meter(before, after) -> dict:
    return {"type": "meter", "title": "Months of essentials your cash covers", "title_zh": "现金能覆盖几个月的必需开支",
            "before": before, "after": after, "max": 12, "marks": [3, 6], "unit": "months", "unit_zh": "个月"}


def build(intent: str, res: dict, o: dict, txns: list[dict], ctx: dict | None = None) -> list[dict]:
    """The cards that fit one calculation's result. ctx carries what the calculation worked out on the way."""
    ctx = ctx or {}
    as_of = date.fromisoformat(o["as_of"])
    out: list[dict] = []

    if intent == "afford" and ctx.get("safe") and not ctx.get("purchase"):
        s = ctx["safe"]
        rows = [_row("Cash", "现金", s["cash_cents"], muted=True), _row("Bills before then", "那之前的账单", s["bills_cents"])]
        if s["self_employed"]:
            rows.append(_row("Tax set aside", "留给税", s["tax_cents"]))
        rows += [_row("Safety cushion", "安全垫", s["cushion_cents"]), _row("Safe to spend", "能放心花", max(0, s["cents"]), highlight=True)]
        out.append(bars("How the safe-to-spend number is made", "能放心花的数是这么算出来的", rows,
                        "Cash minus bills, tax set aside and your cushion", "现金减去账单、留出的税和你的安全垫"))
    if intent == "afford" and ctx.get("purchase"):
        d = ctx["purchase"]
        what_zh = ctx.get("what_zh") or "这类消费"
        if d.get("typical"):
            rows = [_row("This purchase", "这笔消费", d["amount"], highlight=True), _row(f"Your typical {d['one']}", f"你平常的{what_zh}", d["typical"])]
            if d.get("largest") and d["largest"] > d["typical"]:
                rows.append(_row("Your biggest in a year", "一年里最大的一笔", d["largest"]))
            out.append(bars(f"Against your usual {d['one']}", f"和你平常的{what_zh}比", rows))
        if d.get("this_month") is not None and d.get("usual_month"):
            out.append(bars(f"{(d['label'] or 'This category').capitalize()} this month", f"本月的{what_zh}", [
                _row("So far", "到目前为止", d["this_month"]),
                _row("With this purchase", "算上这笔", d["this_month"] + d["amount"], highlight=True),
                _row("A usual month", "平常的一个月", d["usual_month"], muted=True)]))
        if d.get("surplus", 0) > 0:
            out.append(bars("Against what you keep each month", "和你每月能攒下的比", [
                _row("This purchase", "这笔消费", d["amount"], highlight=True),
                _row("Usually left over", "通常能剩下", d["surplus"])]))
        if d.get("cushion_before") is not None and d.get("cushion_after") is not None:
            out.append(_meter(d["cushion_before"], d["cushion_after"]))
    if intent in ("afford", "bills") and res.get("items"):
        rows = [{"date": i["date"], "label": i["merchant"], "cents": i["amount_cents"], "logo": i.get("logo")} for i in res["items"] if i.get("date")]
        if rows:
            out.append({"type": "timeline", "title": "Bills coming up", "title_zh": "接下来要付的账单", "rows": rows[:8]})

    if intent == "health" and ctx.get("profile"):
        p = ctx["profile"]
        parts = [_row("Essentials", "必需开支", p["essentials_cents"]), _row("Everything else", "其他花销", p["flexible_cents"])]
        if p["surplus_cents"] > 0:
            parts.append(_row("Kept", "攒下的", p["surplus_cents"]))
        out.append({"type": "split", "title": "Where a typical month's income goes", "title_zh": "一个月的收入通常去哪", "total": p["income_cents"], "parts": parts,
                    **({"note": "You spent more than you earned on average", "note_zh": "平均下来，你花的比挣的多"} if p["surplus_cents"] < 0 else {})})
        if p["cushion_months"] is not None:
            out.append(_meter(p["cushion_months"], None))
    if intent in ("health", "cash_flow", "income"):
        flows = [f for f in o["cash_flow"]][-6:]
        key = "income_cents" if intent == "income" else "net_cents"
        out.append({"type": "trend", "title": "Income by month" if intent == "income" else "Kept each month (in minus out)",
                    "title_zh": "每月收入" if intent == "income" else "每月攒下的（进减出）",
                    "rows": [{"label": f["month"], "cents": f[key], "partial": f["partial"]} for f in flows]})

    if intent in ("payday", "deposit_pattern") and res.get("items"):
        rows = [{"date": i["date"], "label": i["merchant"], "cents": i["amount_cents"], "logo": i.get("logo")} for i in res["items"] if i.get("date")]
        if rows:
            out.append({"type": "timeline", "title": "Money coming in", "title_zh": "将要到账的钱", "rows": rows[:6]})

    if intent == "debt" and ctx.get("debts"):
        rows = [{"label": d["name"], "cents": d["balance_cents"], "highlight": i == 0} for i, d in enumerate(ctx["debts"])]
        out.append(bars("What you owe, account by account", "各项负债明细", rows,
                        "Ordered by interest rate, highest first", "按利率从高到低排列"))

    if intent == "interest" and (ctx.get("debts") or ctx.get("yields")):
        rows = [{"label": d["name"], "cents": d["yearly_cents"], "highlight": i == 0} for i, d in enumerate(ctx["debts"])]
        rows += [{"label": y["name"], "cents": y["yearly_cents"], "muted": True} for y in ctx.get("yields", [])]
        out.append(bars("A year of interest, account by account", "一年的利息，逐账户", rows,
                        "Cost in colour, savings yield muted — a simple estimate from today's balance and rate",
                        "彩色是利息成本，灰色是存款收益——按当前余额和利率的粗略估算"))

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
                s, e = month_bounds(as_of, k)
                v = -sum(t["amount_cents"] for t in txns if s.isoformat() <= t["date"] <= e.isoformat() and t["amount_cents"] < 0
                         and counts_as_flow(t) and in_category(t, cat, sub))
                rows.append({"label": s.isoformat()[:7], "cents": v, "partial": k == 0})
            out.append({"type": "trend", "title": "The same spending, month by month", "title_zh": "同样的花法，逐月对比", "rows": rows})
        elif rows_in is None:
            out.append(_categories(o))
    if intent == "top_categories":
        out.append(_categories(o))

    if intent == "subscriptions" and res.get("items"):
        out.append(bars("Each subscription, per month", "每个订阅，每月", [{"label": i["merchant"], "cents": i["amount_cents"], "logo": i.get("logo")} for i in res["items"][:8]]))
    if intent == "credit" and (ctx.get("credit") or {}).get("cards"):
        rows = [{"label": r["name"], "cents": r["balance_cents"], "mark_cents": int(0.3 * r["limit_cents"]) if r["limit_cents"] else None,
                 "highlight": r["status"] == "high"} for r in ctx["credit"]["cards"]]
        out.append(bars("Each card's balance, against 30% of its limit", "每张卡的欠款，对照额度的 30%", rows,
                        "The tick marks 30% of the limit", "刻度线是额度的 30%"))
    if intent == "net_worth":
        nw = o["net_worth"]
        out.append(bars("What you own and owe", "你的资产与负债", [_row("Assets", "资产", nw["assets_cents"]), _row("Owed", "负债", nw["liabilities_cents"], muted=True),
                                                             _row("Net worth", "净资产", nw["net_cents"], highlight=True)]))
        out.append({"type": "trend", "title": "Net worth by month", "title_zh": "净资产逐月", "rows": [{"label": h["month"], "cents": h["net_cents"]} for h in nw["history"][-6:]]})
    if intent == "cash":
        c = o["cash"]
        out.append(bars("Your cash", "你的现金", [_row("Available", "可用", c["available_cents"], highlight=True),
                                                _row("Set aside", "已留出来", c["reserved_cents"], muted=True),
                                                _row("Bills, next 30 days", "未来 30 天的账单", c["due_30_cents"])]))

    for n, w in enumerate(out):
        w["id"] = _id(w["type"], n + 1)
    return out


def _categories(o: dict) -> dict:
    cats = [c for c in o["spending"]["categories"] if c["cents"] > 0][:6]
    return bars("This month by category, against a usual month", "本月各类别，对照平常一个月",
                [_row(c["name"], CATEGORY_NAMES_ZH.get(c["id"], c["name"]), c["cents"], mark_cents=c["prior_avg_cents"] or None) for c in cats],
                "The tick marks a usual full month", "刻度线是平常一整个月的水平")


def _label(ctx: dict) -> tuple[str, str]:
    """'October 2026' / '2026年10月' for a whole month, else the period as the answer named it."""
    start, end, when = ctx.get("start"), ctx.get("end"), ctx.get("when") or ""
    if start and end and start.day == 1 and start.month == end.month and start.year == end.year:
        return month(start), month(start, zh=True)
    if start and end and start == end:
        return day(start), day(start, zh=True)
    if start and end:
        return f"{day(start)} – {day(end)}", f"{day(start, zh=True)}–{day(end, zh=True)}"
    return when, when


def _period_categories(o: dict, rows: list[dict], ctx: dict) -> dict:
    """Spending in the asked-for window by category (refunds net), each against a usual full month."""
    by: dict[str, dict] = {}
    for t in rows:
        c = by.setdefault(t["category"], {"name": t.get("category_name") or t["category"], "cents": 0})
        c["cents"] -= t["amount_cents"]
    usual = {c["id"]: c.get("prior_avg_cents") for c in o["spending"]["categories"]}
    cats = sorted((v | {"id": k} for k, v in by.items() if v["cents"] > 0), key=lambda c: -c["cents"])[:6]
    en, zh = _label(ctx)
    return bars(f"{en} by category", f"{zh}按类别", [_row(c["name"], CATEGORY_NAMES_ZH.get(c["id"], c["name"]), c["cents"],
                                                        mark_cents=usual.get(c["id"]) or None) for c in cats],
                "The tick marks a usual full month", "刻度线是平常一整个月的水平")


def _transactions(rows: list[dict], ctx: dict) -> dict:
    """Every transaction behind the total, for the person to sort, filter and open."""
    en, zh = _label(ctx)
    items = [{"id": t["id"], "date": t["date"], "label": t.get("merchant") or t["name"], "statement": t["name"],
              "category": t.get("category_name") or t["category"], "category_zh": CATEGORY_NAMES_ZH.get(t["category"], t.get("category_name") or t["category"]),
              "account": t.get("account_name") or "", "cents": t["amount_cents"], "logo": t.get("logo")}
             for t in sorted(rows, key=lambda t: t["amount_cents"])[:200]]
    return {"type": "txns", "title": f"Every transaction, {en}", "title_zh": f"{zh}的每一笔", "rows": items, "count": len(rows)}
