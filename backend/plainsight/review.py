"""Monthly Money Brief and Silent Leaks audit: deterministic integer-cent summaries of what moved each month
and where money is quietly slipping away (high-APR interest, subscription price rises, bank fees).
"""
from __future__ import annotations

from collections import defaultdict
from datetime import date, timedelta

from .advisor import HIGH_APR, is_essential, profile
from .explain import money as fmt
from .money import CATEGORY_NAMES_ZH, CATEGORY_NAMES, counts_as_flow, is_income, mean_cents, pretty_merchant, spendable_cents

YEARLY_MULT = {"weekly": 52, "every 2 weeks": 26, "twice a month": 24, "monthly": 12, "quarterly": 4, "yearly": 1}
TAX_FEE_CATS = {"GOVERNMENT_AND_NON_PROFIT", "BANK_FEES"}
# Indicative reference rates per 1 USD — never applied automatically; used only when a user opts into a combined estimate.
REF_FX_PER_USD = {"USD": 1.0, "CAD": 1.38, "CNY": 7.22, "EUR": 0.92, "GBP": 0.79, "JPY": 152.0, "AUD": 1.54, "HKD": 7.78}
# Simplified Chinese category names, keyed like money.CATEGORY_NAMES. Every sentence this module writes has a `_zh` twin
# so the app can show the brief in either language without another request.


def _idle_cash(o: dict, essentials_cents: int) -> dict:
    """Spot checking cash sitting at near-zero yield well above near-term bills and a sensible checking buffer.

    Cash here is spendable cash, by the same rule as safe to spend (`money.spendable_cents`): money a pending payment
    already holds, or an overdraft line the bank calls available, is never "idle"."""
    cur = o["currency"]
    due_30 = o.get("cash", {}).get("due_30_cents", 0)
    accts = [a for a in o.get("accounts", []) if a.get("currency") == cur and a.get("group") == "cash" and not a.get("reserved")]
    checking = [a for a in accts if (a.get("apy") or 0) < 1.0 and spendable_cents(a) > 0]
    checking_total = sum(spendable_cents(a) for a in checking)
    best_savings_apy = max((a.get("apy") or 0 for a in accts if (a.get("apy") or 0) >= 1.0), default=0.0)
    target_apy = best_savings_apy if best_savings_apy >= 3.0 else 4.25
    # Recommended checking floor: max(1.5 months of essentials, 30-day bills + $1,500).
    rec_buffer = max(int(round(essentials_cents * 1.5)), due_30 + 150_000)
    excess = max(0, checking_total - rec_buffer)
    missed_yearly = int(round(excess * target_apy / 100))
    return {
        "checking_cents": checking_total,
        "recommended_buffer_cents": rec_buffer,
        "excess_cents": excess,
        "target_apy": round(target_apy, 2),
        "uses_own_apy": best_savings_apy >= 3.0,
        "missed_yearly_cents": missed_yearly,
        "accounts": [{"id": a["id"], "name": a["name"], "balance_cents": a["balance_cents"], "spendable_cents": spendable_cents(a),
                      "apy": a.get("apy") or 0.0} for a in checking],
    }


def _debt_accounts(o: dict) -> list[dict]:
    cur = o["currency"]
    out = []
    for a in o.get("accounts", []):
        if a.get("currency") != cur or a.get("group") not in ("credit", "loans"):
            continue
        bal = abs(a.get("balance_cents") or 0)
        if bal <= 0:
            continue
        apr = a.get("apr")
        is_card = a.get("group") == "credit"
        rate = float(apr) if apr else (22.0 if is_card else 6.5)
        min_pay = max(2500, int(round(bal * (0.03 if is_card else 0.015))))
        out.append({
            "id": a["id"],
            "name": a["name"],
            "group": a["group"],
            "balance_cents": bal,
            "apr": round(rate, 2),
            "apr_estimated": apr is None,
            "min_payment_cents": min(bal, min_pay),
        })
    out.sort(key=lambda x: (-x["apr"], -x["balance_cents"]))
    return out


def _highlights(o: dict, txns: list[dict], prof: dict, leaks_total: int) -> dict:
    """Privacy-safe personal stats for shareable cards (counts, ratios, archetypes — no balances required)."""
    as_of = date.fromisoformat(o["as_of"])
    year_ago = (as_of - timedelta(days=365)).isoformat()
    visits: dict[str, dict] = {}
    for t in txns:
        if t["amount_cents"] >= 0 or not counts_as_flow(t) or t["date"] < year_ago:
            continue
        if t["category"] in ("RENT_AND_UTILITIES", "LOAN_PAYMENTS", "GOVERNMENT_AND_NON_PROFIT", "GENERAL_SERVICES"):
            continue
        label = pretty_merchant(t.get("merchant") or t["name"])
        if not label:
            continue
        slot = visits.setdefault(label, {"merchant": label, "count": 0, "total_cents": 0, "logo": t.get("logo")})
        slot["count"] += 1
        slot["total_cents"] += -t["amount_cents"]
    top_spots = sorted(visits.values(), key=lambda x: (-x["count"], -x["total_cents"]))[:3]

    sr = prof.get("savings_rate")
    cush = prof.get("cushion_months") or 0
    if prof.get("irregular") and cush >= 6:
        archetype, archetype_zh = "Calm Freelancer", "稳健自由职业者"
    elif sr is not None and sr >= 30 and cush >= 6:
        archetype, archetype_zh = "Steady Builder", "稳健复利派"
    elif sr is not None and sr >= 15:
        archetype, archetype_zh = "Balanced Saver", "理性储蓄派"
    elif cush >= 3:
        archetype, archetype_zh = "Cushion Keeper", "安全垫守护者"
    else:
        archetype, archetype_zh = "Cashflow Focused", "现金流冲刺期"

    subs_count = sum(1 for r in o.get("recurring", []) if r.get("kind") == "subscription")
    return {
        "archetype": archetype,
        "archetype_zh": archetype_zh,
        "top_spots": top_spots,
        "subscriptions_count": subs_count,
        "leaks_yearly_cents": leaks_total,
    }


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
                    "title_zh": f"{a['name']} 的利息",
                    "detail": f"{fmt(bal, cur)} balance at {apr:.2f}% APR",
                    "detail_zh": f"欠款 {fmt(bal, cur)}，年利率 {apr:.2f}%",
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
                    "title_zh": f"{pretty_merchant(r['merchant'])} 涨价了",
                    "merchant": pretty_merchant(r["merchant"]),
                    "detail": f"{fmt(pc['from_cents'], cur)} → {fmt(pc['to_cents'], cur)} per charge",
                    "detail_zh": f"每次 {fmt(pc['from_cents'], cur)} → {fmt(pc['to_cents'], cur)}",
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
            "title_zh": "银行手续费和透支费",
            "detail": f"{len(fees)} {'charge' if len(fees) == 1 else 'charges'} over the last 12 months",
            "detail_zh": f"过去 12 个月共 {len(fees)} 笔",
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


def _actions(o: dict, leaks: dict, optimize: dict) -> dict:
    """Ranked next-best money moves, using only already verified deterministic inputs.

    yearly_cents is an annual opportunity estimate, not a promise: debt interest falls as the balance falls,
    price rises require the user to act, and APY is a current-rate estimate.
    """
    cur = o["currency"]
    out: list[dict] = []

    # Moving money out of checking is only sound advice once bills are actually known. While the number is
    # provisional (a thin first link), the move stays out of the ranking: the surprise rent it can't see yet
    # is exactly what the checking balance is for.
    provisional = o.get("cash", {}).get("planning_available") is False or bool((o.get("cash", {}).get("safe") or {}).get("provisional"))
    idle = optimize.get("idle_cash", {})
    if not provisional and idle.get("missed_yearly_cents", 0) >= 5000 and idle.get("excess_cents", 0) > 0:
        out.append({
            "id": "idle-cash",
            "kind": "idle_cash",
            "title": "Put idle checking cash to work",
            "title_zh": "让活期闲置现金开始生息",
            "detail": f"{fmt(round(idle['excess_cents'], -2), cur)} sits above your prudent checking buffer; at {idle['target_apy']:.2f}% APY it could earn about {fmt(round(idle['missed_yearly_cents'], -2), cur)} a year.",
            "detail_zh": f"在保留谨慎活期缓冲后，仍有约 {fmt(round(idle['excess_cents'], -2), cur)} 闲置；按 {idle['target_apy']:.2f}% 年化估算，一年可多赚约 {fmt(round(idle['missed_yearly_cents'], -2), cur)}。",
            "yearly_cents": idle["missed_yearly_cents"],
            "confidence": "medium" if idle.get("uses_own_apy") else "low",
            "surface": "planner",
            "target": "idle-cash",
            "ask": "How much cash should I keep in checking, and how much should move to high-yield savings?",
            "ask_zh": "活期里应该留多少钱？多少可以转去高息储蓄？",
        })

    debts = optimize.get("debts", [])
    if debts:
        debt = max(debts, key=lambda d: d["balance_cents"] * d["apr"])
        yearly = int(round(debt["balance_cents"] * debt["apr"] / 100))
        if yearly >= 5000:
            out.append({
                "id": f"debt:{debt['id']}",
                "kind": "debt",
                "title": f"Pay down {debt['name']} first",
                "title_zh": f"优先处理 {debt['name']}",
                "detail": f"At today's balance, {debt['apr']:.2f}% APR is a simple annual cost of about {fmt(round(yearly, -2), cur)}. Every extra dollar there saves the most.",
                "detail_zh": f"按当前余额简单估算，{debt['apr']:.2f}% 年利率一年成本约 {fmt(round(yearly, -2), cur)}；优先多还它收益最确定。",
                "yearly_cents": yearly,
                "confidence": "medium" if debt.get("apr_estimated") else "high",
                "surface": "planner",
                "target": debt["id"],
                "ask": "Which debt should I pay off first and how much should I pay extra each month?",
                "ask_zh": "我应该先还哪笔债？每个月多还多少合适？",
            })

    for leak in leaks.get("items", []):
        if leak["kind"] == "price_up":
            merchant = leak.get("merchant") or leak["title"].replace(" price rise", "")
            out.append({
                "id": f"action:{leak['id']}",
                "kind": "subscription_price",
                "title": f"Review the {leak['title']}",
                "title_zh": f"检查 {merchant} 的涨价",
                "detail": f"{leak['detail']}; staying on the new price costs about {fmt(leak['yearly_cents'], cur)} more a year.",
                "detail_zh": f"{leak.get('detail_zh', leak['detail'])}；如果继续按新价格支付，一年大约多花 {fmt(leak['yearly_cents'], cur)}。",
                "yearly_cents": leak["yearly_cents"],
                "confidence": "high",
                "surface": "recurring",
                "target": leak["target"],
                "ask": f"What if I cancel {merchant}?",
                "ask_zh": f"如果我取消 {merchant} 会怎样？",
            })
        elif leak["kind"] == "fees":
            out.append({
                "id": "action:bank-fees",
                "kind": "bank_fees",
                "title": "Stop recurring bank fees",
                "title_zh": "停止重复发生的银行手续费",
                "detail": f"{leak['detail']}, costing about {fmt(leak['yearly_cents'], cur)} over 12 months.",
                "detail_zh": f"{leak.get('detail_zh', leak['detail'])}，一共大约 {fmt(leak['yearly_cents'], cur)}。",
                "yearly_cents": leak["yearly_cents"],
                "confidence": "high",
                "surface": "activity",
                "target": leak["target"],
                "ask": "Which bank fees am I paying and how can I avoid them?",
                "ask_zh": "我在付哪些银行手续费？怎么才能避免？",
            })

    # The card move: when the household's real spending would clearly earn more on another card, the switch is a
    # money move like any other. It never outranks paying down interest-bearing debt — that is the honest ordering,
    # and the debt entry above already carries the bigger number when a balance is revolved.
    picks = o.get("card_picks") or {}
    foregone = picks.get("foregone_annual_cents") or 0
    interest_ytd = (o.get("credit") or {}).get("interest_ytd_cents") or 0
    if foregone >= 5000 and not interest_ytd and picks.get("cards"):
        best = next((c for c in picks["cards"] if c["id"] == picks.get("best_ongoing")), picks["cards"][0])
        out.append({
            "id": "card-switch",
            "kind": "card_switch",
            "title": "Your spending earns more on another card",
            "title_zh": "换张卡，同样的消费拿更多返现",
            "detail": f"On your real spending, the {best['name']} would earn about {fmt(foregone, cur)} more a year than a plain 1% card — valued by code on your transactions, and applying through the app costs you nothing extra.",
            "detail_zh": f"按你的真实消费，{best['name']} 每年能比普通的 1% 卡多拿回约 {fmt(foregone, cur)}——全部由程序按你的交易计算，通过应用申请不会多花一分钱。",
            "yearly_cents": foregone,
            "confidence": "high",
            "surface": "planner",
            "target": "credit",
            "ask": "Which credit card is best for my spending?",
            "ask_zh": "按我的消费，办哪张信用卡最划算？",
        })

    out.sort(key=lambda x: -x["yearly_cents"])
    out = out[:4]
    return {"total_yearly_cents": sum(x["yearly_cents"] for x in out), "items": out}


def _summary_zh(f: dict, rate: int | None, movers_up: list[dict], movers_down: list[dict], cur: str) -> str:
    """The brief's one-line summary in Simplified Chinese, from the same figures as the English line."""
    if f["net_cents"] > 0:
        s = f"这个月存下了 {fmt(f['net_cents'], cur)}" + (f"，占收入的 {rate}%" if rate is not None else "") + "。"
    elif f["net_cents"] < 0:
        s = ("本月到目前为止，" if f["partial"] else "这个月") + f"支出比收入多了 {fmt(-f['net_cents'], cur)}。"
    else:
        s = "这个月收支刚好打平。"
    if movers_up and not f["partial"]:
        top_up = movers_up[0]
        s += f"涨得最多的是{top_up['name_zh']}，比平时多 {fmt(top_up['delta_cents'], cur)}。"
    elif movers_down and not f["partial"]:
        top_dn = movers_down[0]
        s += f"{top_dn['name_zh']}比平时少花了 {fmt(-top_dn['delta_cents'], cur)}。"
    return s


def build(o: dict, txns: list[dict], hidden: set[str] | None = None) -> dict:
    """Build up to 6 monthly briefs (newest first), household baseline profile, and silent leaks."""
    hidden = hidden or set()
    cur = o["currency"]
    home_ids = {a["id"] for a in o.get("accounts", []) if a.get("currency") == cur}
    home_txns = [t for t in txns if t.get("currency", cur if t["account_id"] in home_ids else None) == cur]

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
        if not is_income(t):
            by_month_cat[ym][t["category"]] -= t["amount_cents"]

    all_months = [f["month"] for f in cash_flow]
    recent = cash_flow[-6:]
    briefs: list[dict] = []

    for f in reversed(recent):
        ym = f["month"]
        idx = all_months.index(ym)
        prior_months = [m for m in all_months[max(0, idx - 3):idx] if not cash_flow[all_months.index(m)]["partial"]]

        m_txns = by_month_txns.get(ym, [])
        spend_txns = [t for t in m_txns if not is_income(t)]
        tax_fees = -sum(t["amount_cents"] for t in spend_txns if t["category"] in TAX_FEE_CATS)
        essentials = -sum(t["amount_cents"] for t in spend_txns if is_essential(t) and t["category"] not in TAX_FEE_CATS)
        flexible = max(0, f["spending_cents"] - essentials - tax_fees)

        # Category swings vs prior complete months.
        movers_up, movers_down = [], []
        if prior_months:
            all_cats = set(by_month_cat[ym]) | {c for pm in prior_months for c in by_month_cat[pm]}
            for c in all_cats:
                now_c = by_month_cat[ym].get(c, 0)
                usual_c = mean_cents(sum(by_month_cat[pm].get(c, 0) for pm in prior_months), len(prior_months))
                delta = now_c - usual_c
                if abs(delta) < 5000:
                    continue
                row = {"id": c, "name": CATEGORY_NAMES.get(c, "Other"), "name_zh": CATEGORY_NAMES_ZH.get(c, "其他"), "cents": now_c, "usual_cents": usual_c, "delta_cents": delta}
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
            "category_name_zh": CATEGORY_NAMES_ZH.get(t["category"], "其他"),
            "account_name": t["account_name"],
            "logo": t.get("logo"),
        } for t in charges]

        prior_spend_avg = mean_cents(sum(cash_flow[all_months.index(pm)]["spending_cents"] for pm in prior_months), len(prior_months)) if prior_months else None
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

        s_zh = _summary_zh(f, rate, movers_up, movers_down, cur)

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
            "summary_zh": s_zh,
        })

    leaks = _leaks(o, home_txns, hidden)
    optimize = {
        "idle_cash": _idle_cash(o, prof["essentials_cents"]),
        "debts": _debt_accounts(o),
    }
    return {
        "profile": {
            "months": prof["months"],
            "income_cents": prof["income_cents"],
            "spending_cents": prof["spending_cents"],
            "essentials_cents": prof["essentials_cents"],
            "essentials_ex_tax_cents": prof.get("essentials_ex_tax_cents"),
            "tax_paid_cents": prof.get("tax_paid_cents", 0),
            "flexible_cents": prof["flexible_cents"],
            "surplus_cents": prof["surplus_cents"],
            "savings_rate": prof["savings_rate"],
            "cushion_months": prof["cushion_months"],
            "cash_cents": prof["cash_cents"],
            "irregular": prof["irregular"],
        },
        "months": briefs,
        "leaks": leaks,
        "optimize": optimize,
        "actions": _actions(o, leaks, optimize),
        "highlights": _highlights(o, home_txns, prof, leaks["total_yearly_cents"]),
        "fx_per_usd": REF_FX_PER_USD,
    }
