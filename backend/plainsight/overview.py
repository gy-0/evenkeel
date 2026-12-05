"""The overview: everything one screen of Plainsight shows about a household, assembled from the domain modules.
The only place that knows how they fit together; it is the top of the domain layer, and nothing below imports it.
"""
from __future__ import annotations

import statistics
from collections import defaultdict
from datetime import date, timedelta

from . import card_offers, cardmoments, clock, logos, perks, yield_offers
from .cards import recommend as card_recommendations
from .credit import health as credit_health
from .explain import day, money as fmt
from .merchants import info as merchant_info
from .money import (CATEGORY_NAMES, NEUTRAL, months_between, assumed_monthly_bills, counts_as_flow, daily_balances,
                    from_plaid_streams, group_of, is_card_payment, is_income, is_liability, is_reserved, mean_cents,
                    merge_recurring, next_charge, pair_card_payments, paycheck_currency_for, recurring, smoothing_rows,
                    spendable_cents)
from .plan import forecast
from .review import build as build_review
from .safe import apply_safe


def _coverage(accounts: list[dict]) -> dict:
    """Known zeros count; a reported number without a unit does not."""
    counted = sum(a["balance_cents"] is not None and bool(a["currency"]) for a in accounts)
    total = len(accounts)
    return {"counted": counted, "total": total,
            "status": "complete" if counted == total else "partial" if counted else "unavailable"}


def build(accounts: list[dict], txns: list[dict], institutions: list[dict], currency: str, as_of: date | None = None,
             streams: list[dict] | None = None, settings: dict | None = None) -> dict:
    """Totals cover only accounts in `currency`; accounts in another currency are listed but never summed or converted.

    `settings` carries the user's own choices for the safe-to-spend number: {"hidden": [bill keys], "tax": {...},
    "cushion_months": float}. Anything missing is worked out from the data (see `safe_to_spend`)."""
    as_of = as_of or max((date.fromisoformat(t["date"]) for t in txns), default=clock.today())
    all_accts = {a["id"]: {**a, "group": group_of(a), "currency": a.get("currency", currency)} for a in accounts}
    for t in txns:
        t["category_name"] = CATEGORY_NAMES.get(t["category"], "Other")
        a = all_accts.get(t["account_id"])
        t["account_name"] = f'{a["name"]} •• {a["mask"]}' if a and a.get("mask") else (a["name"] if a else "")
        t["currency"] = t.get("currency", a["currency"] if a else currency)
        t["on_credit"] = bool(a and a["group"] == "credit")
        t["logo"] = t.get("logo") or logos.url(logos.merchant_domain(t.get("merchant") or t["name"]))
        if t["amount_cents"] > 0:
            t["income"] = is_income(t)          # the effective answer, bank filing plus any member correction
            if "_income" in t:
                t["income_override"] = bool(t["_income"])  # kept on the row too: is_income reads it
    txns.sort(key=lambda t: (t["date"], t["id"]), reverse=True)
    pair_card_payments(txns)
    # Transfers and card payoffs have no merchant: show the bank the money moves through.
    inst_logo = {i["id"]: i.get("logo") or logos.url(logos.domain_from_url(i.get("website")) or logos.bank_domain(i.get("name") or "")) for i in institutions}
    for t in txns:
        if not t.get("logo") and (t["category"] in NEUTRAL or is_card_payment(t)):
            a = all_accts.get(t["account_id"])
            t["logo"] = inst_logo.get((a or {}).get("institution_id") or (institutions[0]["id"] if len(institutions) == 1 else ""))
    all_txns = txns
    usable = {k: a for k, a in all_accts.items() if a["balance_cents"] is not None and a["currency"]}
    accts = {k: a for k, a in usable.items() if a["currency"] == currency}
    relevant = [a for a in all_accts.values() if a["currency"] in (None, currency)]
    coverage = _coverage(relevant)
    cash_coverage = _coverage([a for a in relevant if a["group"] == "cash"])
    planning_ready = coverage["status"] != "unavailable" and all(a["id"] in usable for a in relevant if a["group"] in ("cash", "credit"))
    txns = [t for t in all_txns if t["account_id"] in all_accts and t["currency"] == currency]
    foreign = sorted({a["currency"] for a in all_accts.values() if a["currency"] and a["currency"] != currency})
    # Paycheck runs on checking accounts in one currency, chosen by where the checking accounts are, not by the overview total.
    checking = [a for a in usable.values() if a["type"] == "depository" and a.get("subtype") in ("checking", "chequing", None)]
    paycheck_currency = paycheck_currency_for(checking, all_txns) if checking else currency
    paycheck_accts = [a for a in usable.values() if a["currency"] == paycheck_currency]

    assets = sum(a["balance_cents"] for a in accts.values() if not is_liability(a) and a["group"] != "other")
    liabilities = sum(a["balance_cents"] for a in accts.values() if is_liability(a))
    for a in all_accts.values():
        a["reserved"] = a["group"] == "cash" and is_reserved(a)
    cash = sum(a["balance_cents"] for a in accts.values() if a["group"] == "cash")
    # Spendable cash: the lower of what the bank calls available and the balance itself (see spendable_cents).
    available = sum(spendable_cents(a) for a in accts.values() if a["group"] == "cash" and not a["reserved"])
    reserved = sum(a["balance_cents"] for a in accts.values() if a["reserved"])

    # Daily balances for every account, replayed back from today's balances; net worth is their daily sum.
    first = min((date.fromisoformat(t["date"]) for t in txns), default=as_of)
    months = months_between(max(first, date(as_of.year - 1, as_of.month, 1)), as_of)
    anchored_rows = [t for t in all_txns if t["account_id"] in usable and t["currency"] == usable[t["account_id"]]["currency"]]
    days, series = daily_balances(accts, [t for t in anchored_rows if t["currency"] == currency], as_of)
    # Account history stays in each account's currency; net worth below keeps its home-only calendar.
    account_days, account_series = daily_balances(usable, anchored_rows, as_of) if foreign else (days, series)
    # A shared chart axis is not evidence of coverage for every account. Before its
    # first posted entry, replay merely carries a balance backwards. Investment
    # prices and loan principal cannot be inferred from account cash movements.
    review_from: dict[str, str] = {}
    for t in anchored_rows:  # newest first; last assignment is the earliest posted entry
        a = all_accts.get(t["account_id"])
        if a and a["group"] in ("cash", "credit") and not a.get("comparison_unavailable") and not t.get("pending"):
            review_from[a["id"]] = t["date"]
    nw_now = assets - liabilities
    counted = [a for a in accts.values() if a["group"] != "other"]
    daily = []
    for i, d in enumerate(days if counted else []):
        v = sum((-series[a["id"]][i] if is_liability(a) else series[a["id"]][i]) for a in counted)
        daily.append({"date": d, "net_cents": v})
    if daily:
        daily[-1]["net_cents"] = nw_now
    month_end: dict[str, int] = {}
    for row in daily:
        month_end[row["date"][:7]] = row["net_cents"]
    history = [{"month": m, "net_cents": v} for m, v in month_end.items()]

    flows: dict[str, dict[str, int]] = {m: {"income": 0, "spending": 0} for m in months}
    cats: dict[str, dict[str, int]] = defaultdict(lambda: defaultdict(int))
    mtd: dict[str, dict[str, int]] = defaultdict(lambda: defaultdict(int))
    for t in txns:
        m = t["date"][:7]
        if m not in flows or not counts_as_flow(t):
            continue
        if is_income(t):
            flows[m]["income"] += t["amount_cents"]
        else:
            flows[m]["spending"] -= t["amount_cents"]
            cats[t["category"]][m] -= t["amount_cents"]
            if int(t["date"][8:10]) <= as_of.day:
                mtd[t["category"]][m] -= t["amount_cents"]
    partial = {months[0], months[-1]} if len(months) > 1 and first.day > 1 else {months[-1]}
    cash_flow = [{"month": m, "income_cents": f["income"], "spending_cents": f["spending"], "net_cents": f["income"] - f["spending"], "partial": m in partial} for m, f in flows.items()]

    cur_m = months[-1]
    covered = f"{first.year:04d}-{first.month:02d}" if first.day == 1 else months_between(first, first + timedelta(days=31))[1]
    prior = [m for m in months[-4:-1] if m >= covered][-3:]
    categories = []
    for c, by_m in cats.items():
        now = by_m.get(cur_m, 0)
        avg = mean_cents(sum(by_m.get(m, 0) for m in prior), len(prior))
        if now == 0 and avg <= 0:
            continue
        to_date = mean_cents(sum(mtd[c].get(m, 0) for m in prior), len(prior)) if prior else None
        categories.append({"id": c, "name": CATEGORY_NAMES.get(c, "Other"), "cents": now, "prior_avg_cents": avg, "prior_to_date_cents": to_date})
    categories.sort(key=lambda r: -r["cents"])

    rec = recurring(txns, as_of)
    if streams:
        home = {a["id"] for a in accounts if a.get("currency", currency) == currency}
        rec = merge_recurring(rec, [r for r in from_plaid_streams(streams, txns, as_of) if r["account_id"] in home])
    assumed = assumed_monthly_bills(txns, as_of, rec)
    for r in rec:
        r["merchant_info"] = merchant_info(r["merchant"], r.get("logo"), r.get("domain"))
    horizon = as_of + timedelta(days=30)
    upcoming = []
    for r in rec + assumed:
        d = date.fromisoformat(r["next_date"])
        while d <= horizon:
            upcoming.append({**r, "next_date": d.isoformat()})
            d = next_charge(r, d)
    upcoming.sort(key=lambda r: r["next_date"])
    due_30 = sum(r["amount_cents"] for r in upcoming)

    full = [f for f in cash_flow if not f["partial"]]
    incomes = [f["income_cents"] for f in full]
    mean_inc = statistics.mean(incomes) if incomes else 0
    cv = (statistics.pstdev(incomes) / mean_inc) if mean_inc > 0 and len(incomes) >= 3 else 0.0

    insights = []
    if planning_ready and due_30 > available:
        insights.append({"tone": "bad", "title": "Bills due soon exceed your cash", "body": f"{len(upcoming)} recurring payments due in the next 30 days add up to more than the cash available in your linked accounts."})
    for r in rec:
        if r["price_change"]:
            insights.append({"tone": "warn", "title": f'{r["merchant"]} went up', "body": f'Charged {fmt(abs(r["price_change"]["to_cents"]), currency, places="whole")} on {day(r["price_change"]["date"])}, up from {fmt(abs(r["price_change"]["from_cents"]), currency, places="whole")}.'})
    high = []
    for c in categories[:8]:
        same_point = mean_cents(sum(mtd[c["id"]].get(m, 0) for m in prior), len(prior))
        if same_point >= 5000 and c["cents"] > 1.3 * same_point and c["cents"] - same_point >= 10000:
            high.append((c["cents"] - same_point, {"tone": "warn", "title": f'{c["name"]} is running high', "body": f'{fmt(abs(c["cents"]), currency, places="whole")} so far this month. By this day of the month you usually spend {fmt(abs(same_point), currency, places="whole")}.'}))
    insights += [i for _, i in sorted(high, key=lambda x: -x[0])[:2]]
    for a in accts.values():
        if a["group"] == "credit" and a.get("limit_cents"):
            u = a["balance_cents"] / a["limit_cents"]
            if u >= 0.3:
                insights.append({"tone": "warn", "title": f'{a["name"]} is {round(u * 100)}% used', "body": "Keeping card balances under 30% of the limit helps your credit score."})
    if cv >= 0.25:
        insights.append({"tone": "info", "title": "Your income swings month to month", "body": f"Monthly income varied by about {round(cv * 100)}% over the last year. Safe to spend keeps a thicker cushion while it does.", "action": "plan"})
    subs = [r for r in rec if r["kind"] == "subscription"]
    if subs:
        insights.append({"tone": "info", "title": f"{len(subs)} subscription{'s' if len(subs) != 1 else ''}, {fmt(abs(sum(r['monthly_cents'] for r in subs)), currency, places="whole")} a month", "body": "Listed under Bills, with the next charge date for each."})
    home_txns = txns
    assets_known = _coverage([a for a in relevant if not is_liability(a) and a["group"] != "other"])["status"] != "unavailable"
    liabilities_known = _coverage([a for a in relevant if is_liability(a)])["status"] != "unavailable"
    result = {
        "as_of": as_of.isoformat(),
        "assumed_bills": assumed,
        "currency": currency,
        "institutions": [{**i, "logo": i.get("logo") or logos.url(logos.domain_from_url(i.get("website")) or logos.bank_domain(i.get("name") or ""))} for i in institutions],
        "accounts": sorted(({k: v for k, v in a.items() if k != "history"} for a in all_accts.values()), key=lambda a: (["cash", "credit", "investments", "loans", "other"].index(a["group"]), a["balance_cents"] is None, -(a["balance_cents"] or 0))),
        "balance_coverage": coverage,
        "balances": {"days": account_days, "series": account_series, "review_from": review_from},
        "net_worth": {"assets_cents": assets if assets_known and coverage["status"] != "unavailable" else None,
                      "liabilities_cents": liabilities if liabilities_known and coverage["status"] != "unavailable" else None,
                      "net_cents": nw_now if coverage["status"] != "unavailable" else None, "history": history, "daily": daily,
                      "change_cents": nw_now - history[-2]["net_cents"] if len(history) > 1 else (None if coverage["status"] == "unavailable" else 0)},
        "cash": {"balance_status": cash_coverage["status"], "planning_available": planning_ready,
                 "balance_cents": cash if cash_coverage["status"] != "unavailable" else None,
                 "available_cents": available if cash_coverage["status"] != "unavailable" else None,
                 "reserved_cents": reserved if cash_coverage["status"] != "unavailable" else None, "due_30_cents": due_30},
        "cash_flow": cash_flow,
        "spending": {"month": cur_m, "total_cents": flows[cur_m]["spending"], "prior_months": prior, "categories": categories,
                     # What the prior months had spent by this same day of the month: a fair "usual by now" (rent on the 1st included).
                     "usual_to_date_cents": mean_cents(sum(sum(by.get(m, 0) for by in mtd.values()) for m in prior), len(prior))},
        "recurring": rec,
        "upcoming": upcoming,
        "income": {"monthly_avg_cents": int(mean_inc), "variability": round(cv, 2), "irregular": cv >= 0.25},
        "insights": insights,
        "transactions": all_txns[:1500],
        "smoothing_rows": smoothing_rows(paycheck_accts, [t for t in all_txns if t["currency"] == paycheck_currency and t["account_id"] in {a["id"] for a in paycheck_accts}]),
        "smoothing_currency": paycheck_currency,
        "other_currencies": foreign,
        "counts": {"transactions": len(txns), "accounts": sum(a["currency"] == currency for a in all_accts.values())},
    }
    # Safe to spend: the one number every screen, Ask, the purchase check and alerts read. Computed before the
    # forecast and the review so both can quote it.
    settings = settings or {}
    if not planning_ready:
        result["cash"].update(safe=None, free_cents=None, cushion_cents=None, cushion_months=None)
    else:
        apply_safe(result, home_txns, hidden=settings.get("hidden"), tax=settings.get("tax"), cushion_months=settings.get("cushion_months"))
    result["forecast"] = forecast(result, home_txns)
    # Credit health and the card picks come before the review: the review's money moves can then weigh interest
    # paid against what a better-matched card would earn, and never suggest a card to someone paying interest.
    result["credit"] = credit_health(result, home_txns)
    result["card_picks"] = card_recommendations(result, home_txns, profile=settings.get("card_profile"),
                                                commission=card_offers.commission_cents)
    # Moments are the timing layer: the same truths, attached to what is true this week — a deadline
    # the issuer printed, a gap the household is already paying for. At most two, highest value first.
    result["card_moments"] = cardmoments.moments(result)
    result["review"] = build_review(result, home_txns)
    essentials_mo = (result.get("review") or {}).get("profile", {}).get("essentials_cents") or 0
    result["perks"] = perks.match(home_txns, currency, as_of)
    result["yield_offers"] = yield_offers.recommend(list(all_accts.values()), currency, essentials_monthly_cents=essentials_mo)
    # Each merchant's website and manage link, worked out once here (a table lookup), so opening a transaction shows
    # them at once instead of waiting on a second request. Only merchants with something to show are listed.
    sites: dict[str, dict] = {}
    for t in result["transactions"]:
        k = t.get("merchant") or t.get("name") or ""
        if k and k not in sites:
            mi = merchant_info(k, t.get("logo"), t.get("domain"))
            if mi.get("domain"):
                sites[k] = {f: mi[f] for f in ("domain", "website", "name", "manage_url", "manage_label", "phone", "tip") if mi.get(f)}
    result["merchant_sites"] = sites
    return result
