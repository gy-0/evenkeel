"""Monthly Money Brief and Silent Leaks audit: deterministic integer-cent summaries of what moved each month
and where money is quietly slipping away (high-APR interest, subscription price rises, bank fees).
"""
from __future__ import annotations

from collections import defaultdict
from datetime import date, timedelta

from .advisor import HIGH_APR, _essential, profile
from .explain import money as fmt
from .money import CATEGORY_NAMES, counts_as_flow, pretty_merchant

YEARLY_MULT = {"weekly": 52, "every 2 weeks": 26, "twice a month": 24, "monthly": 12, "quarterly": 4, "yearly": 1}
TAX_FEE_CATS = {"GOVERNMENT_AND_NON_PROFIT", "BANK_FEES"}


def _leaks(o: dict, txns: list[dict], hidden: set[str]) -> dict:
    as_of = date.fromisoformat(o["as_of"])
    cur = o["currency"]
    items: list[dict] = []

    # 1. High-APR debt interest cost (simple annual estimate from current balance and APR).
    for a in o.get("accounts", []):
        if a.get("currency") != cur or a.get("group") not in ("credit", "loans"):
            continue
        apr = a.get("apr")
        bal = abs(a.get("balance_cents") or 0)
        if apr and apr >= HIGH_APR and bal > 0:
            yearly = int(round(bal * apr / 100))
            if yearly >= 1000:
                items.append({
                    "id": f"interest:{a['id']}",
                    "kind": "interest",
                    "title": f"{a['name']} interest",
                    "detail": f"{fmt(bal, cur)} balance at {apr:.2f}% APR",
                    "yearly_cents": yearly,
                    "action": "account",
                    "target": a["id"],
                })

    # 2. Recurring price rises from the last 180 days (excluding hidden false positives).
    cutoff_rise = (as_of - timedelta(days=180)).isoformat()
    for r in o.get("recurring", []):
        rk = f"{r['account_id']}|{r['merchant']}"
        if rk in hidden:
            continue
        pc = r.get("price_change")
        if pc and pc["date"] >= cutoff_rise:
            mult = YEARLY_MULT.get(r.get("cadence") or "", 1)
            yearly = max(0, (pc["to_cents"] - pc["from_cents"]) * mult)
            if yearly >= 500:
                items.append({
                    "id": f"price:{rk}:{pc['date']}",
                    "kind": "price_up",
                    "title": f"{pretty_merchant(r['merchant'])} price rise",
                    "detail": f"{fmt(pc['from_cents'], cur)} → {fmt(pc['to_cents'], cur)} per charge",
                    "yearly_cents": yearly,
                    "action": "recurring",
                    "target": rk,
                    "manage_url": (r.get("merchant_info") or {}).get("manage_url"),
                    "logo": r.get("logo"),
                })

    # 3. Bank fees & overdrafts over the past 365 days.
    year_ago = (as_of - timedelta(days=365)).isoformat()
    fees = [t for t in txns if t["category"] == "BANK_FEES" and t["amount_cents"] < 0 and t["date"] >= year_ago and counts_as_flow(t)]
    fee_total = -sum(t["amount_cents"] for t in fees)
    if fee_total >= 500:
        items.append({
            "id": "fees:bank",
            "kind": "fees",
            "title": "Bank & overdraft fees",
            "detail": f"{len(fees)} {'charge' if len(fees) == 1 else 'charges'} over the last 12 months",
            "yearly_cents": fee_total,
            "action": "category",
            "target": CATEGORY_NAMES["BANK_FEES"],
        })

    # Honest offset: what savings accounts earn at APY.
    yield_yearly = sum(
        int(round(max(0, a.get("balance_cents") or 0) * a["apy"] / 100))
        for a in o.get("accounts", [])
        if a.get("currency") == cur and a.get("group") == "cash" and a.get("apy")
    )

    items.sort(key=lambda x: -x["yearly_cents"])
    return {
        "total_yearly_cents": sum(x["yearly_cents"] for x in items),
        "yield_yearly_cents": yield_yearly,
        "items": items,
    }


def build(o: dict, txns: list[dict], hidden: set[str] | None = None) -> dict:
    """Build up to 6 monthly briefs (newest first), household baseline profile, and silent leaks."""
    hidden = hidden or set()
    cur = o["currency"]
    home_ids = {a["id"] for a in o.get("accounts", []) if a.get("currency") == cur}
    home_txns = [t for t in txns if t["account_id"] in home_ids]

    prof = profile(o, home_txns)
    cash_flow = o.get("cash_flow", [])
    nw_by_month = {h["month"]: h["net_cents"] for h in o.get("net_worth", {}).get("history", [])}

    # Pre-group spending by month & category across all available months for accurate prior-3-month baselines.
    by_month_txns: dict[str, list[dict]] = defaultdict(list)
    by_month_cat: dict[str, dict[str, int]] = defaultdict(lambda: defaultdict(int))
    for t in home_txns:
        if not counts_as_flow(t):
            continue
        ym = t["date"][:7]
        by_month_txns[ym].append(t)
        if not (t["category"] == "INCOME" and t["amount_cents"] > 0):
            by_month_cat[ym][t["category"]] -= t["amount_cents"]

    all_months = [f["month"] for f in cash_flow]
    recent = cash_flow[-6:]
    briefs: list[dict] = []

    for f in reversed(recent):
        ym = f["month"]
        idx = all_months.index(ym)
        prior_months = [m for m in all_months[max(0, idx - 3):idx] if not cash_flow[all_months.index(m)]["partial"]]

        m_txns = by_month_txns.get(ym, [])
        spend_txns = [t for t in m_txns if not (t["category"] == "INCOME" and t["amount_cents"] > 0)]
        tax_fees = -sum(t["amount_cents"] for t in spend_txns if t["category"] in TAX_FEE_CATS)
        essentials = -sum(t["amount_cents"] for t in spend_txns if _essential(t) and t["category"] not in TAX_FEE_CATS)
        flexible = max(0, f["spending_cents"] - essentials - tax_fees)

        # Category swings vs prior complete months.
        movers_up, movers_down = [], []
        if prior_months:
            all_cats = set(by_month_cat[ym]) | {c for pm in prior_months for c in by_month_cat[pm]}
            for c in all_cats:
                now_c = by_month_cat[ym].get(c, 0)
                usual_c = int(round(sum(by_month_cat[pm].get(c, 0) for pm in prior_months) / len(prior_months)))
                delta = now_c - usual_c
                if abs(delta) < 5000:
                    continue
                row = {"id": c, "name": CATEGORY_NAMES.get(c, "Other"), "cents": now_c, "usual_cents": usual_c, "delta_cents": delta}
                if delta > 0:
                    movers_up.append(row)
                else:
                    movers_down.append(row)
            movers_up.sort(key=lambda r: -r["delta_cents"])
            movers_down.sort(key=lambda r: r["delta_cents"])

        # Top 5 biggest expense charges that month.
        charges = sorted((t for t in spend_txns if t["amount_cents"] < 0), key=lambda t: t["amount_cents"])[:5]
        top_charges = [{
            "id": t["id"],
            "date": t["date"],
            "merchant": pretty_merchant(t.get("merchant") or t["name"]),
            "raw_name": t["name"],
            "amount_cents": -t["amount_cents"],
            "category_name": t["category_name"],
            "account_name": t["account_name"],
            "logo": t.get("logo"),
        } for t in charges]

        prior_spend_avg = int(round(sum(cash_flow[all_months.index(pm)]["spending_cents"] for pm in prior_months) / len(prior_months))) if prior_months else None
        spend_delta = (f["spending_cents"] - prior_spend_avg) if prior_spend_avg is not None else None
        nw_end = nw_by_month.get(ym)
        prev_ym = all_months[idx - 1] if idx > 0 else None
        nw_delta = (nw_end - nw_by_month[prev_ym]) if (nw_end is not None and prev_ym in nw_by_month) else None
        rate = round(f["net_cents"] / f["income_cents"] * 100) if f["income_cents"] > 0 else None

        # Plain, deterministic executive summary line.
        if f["net_cents"] > 0:
            s = f"You kept {fmt(f['net_cents'], cur)}" + (f" ({rate}% of income)" if rate is not None else "") + "."
        elif f["net_cents"] < 0:
            s = f"Spending outpaced income by {fmt(-f['net_cents'], cur)}" + (" so far this month." if f["partial"] else " this month.")
        else:
            s = "Income and spending broke even."
        if movers_up and not f["partial"]:
            top_up = movers_up[0]
            s += f" {top_up['name']} led the increase (+{fmt(top_up['delta_cents'], cur)} vs. usual)."
        elif movers_down and not f["partial"]:
            top_dn = movers_down[0]
            s += f" {top_dn['name']} came in {fmt(-top_dn['delta_cents'], cur)} below usual."

        briefs.append({
            "month": ym,
            "partial": f["partial"],
            "income_cents": f["income_cents"],
            "spending_cents": f["spending_cents"],
            "net_cents": f["net_cents"],
            "savings_rate": rate,
            "essentials_cents": essentials,
            "flexible_cents": flexible,
            "tax_fees_cents": tax_fees,
            "prior_spending_avg_cents": prior_spend_avg,
            "spending_delta_cents": spend_delta,
            "net_worth_end_cents": nw_end,
            "net_worth_delta_cents": nw_delta,
            "top_charges": top_charges,
            "movers_up": movers_up[:3],
            "movers_down": movers_down[:3],
            "summary": s,
        })

    return {
        "profile": {
            "months": prof["months"],
            "income_cents": prof["income_cents"],
            "spending_cents": prof["spending_cents"],
            "essentials_cents": prof["essentials_cents"],
            "flexible_cents": prof["flexible_cents"],
            "surplus_cents": prof["surplus_cents"],
            "savings_rate": prof["savings_rate"],
            "cushion_months": prof["cushion_months"],
            "cash_cents": prof["cash_cents"],
            "irregular": prof["irregular"],
        },
        "months": briefs,
        "leaks": _leaks(o, home_txns, hidden),
    }
