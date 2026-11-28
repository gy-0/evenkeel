"""Safe to spend: the one definition (AGENTS.md). Until the next predicted income (else 30 days): cash, minus bills due
by then (card payments included), minus tax set aside for the self-employed, minus a cushion that holds back only what
is left. Home, the purchase check, Ask, alerts and the reveal all read `safe_for` / `apply_safe`; nothing else computes it.

Sits above `money` (primitives), `plan` (paychecks) and `advisor` (the spending profile); below `overview`.
"""
from __future__ import annotations

import re
from collections import defaultdict
from datetime import date, timedelta

from .advisor import profile
from .money import card_payments_due, counts_as_flow, is_income, merchant_key, next_charge
from .plan import deposit_label, paychecks


DEFAULT_TAX_RATE_PCT = 25

FALLBACK_DAYS = 30         # the horizon when no income can be predicted

MAX_TAX_RATE_PCT = 60

NEXT_INCOME_DAYS = 45      # how far ahead a predicted paycheck may be to count as "the next money in"

# Money-in that self-employment tax never rests on, however it was filed: tax refunds, dividends, interest,
# pensions and benefits are taxed (or not) by their own rules, never by the quarterly-estimated rhythm this funds.
NOT_SELF_EMPLOYMENT = ("INCOME_TAX_REFUND", "INCOME_DIVIDENDS", "INCOME_INTEREST", "INCOME_RETIREMENT_PENSION", "INCOME_UNEMPLOYMENT")

PROVISIONAL_DAYS = 60      # less history than this and the number is marked provisional

WAGES = re.compile(r"payroll|dir(ect)? dep|salary", re.I)


def clean_tax(tax: object) -> dict | None:
    """The user's tax setting, validated: {"self_employed": True | False | None (work it out), "rate_pct": 0-60}."""
    if not isinstance(tax, dict):
        return None
    se = tax.get("self_employed")
    rate = tax.get("rate_pct")
    if isinstance(rate, float) and rate.is_integer():
        rate = int(rate)
    if not isinstance(rate, int) or isinstance(rate, bool) or not 0 <= rate <= MAX_TAX_RATE_PCT:
        rate = DEFAULT_TAX_RATE_PCT
    return {"self_employed": se if isinstance(se, bool) else None, "rate_pct": rate}


def clean_cushion_months(v: object) -> float | None:
    """A cushion override in months of essentials: 0 to 6, in half-month steps. None means "work it out"."""
    if isinstance(v, bool) or not isinstance(v, (int, float)) or v != v or not 0 <= v <= 6:
        return None
    return round(v * 2) / 2


def _is_wage(t: dict) -> bool:
    return (t.get("subcategory") or "").startswith("INCOME_WAGES") or bool(WAGES.search(f"{t.get('merchant') or ''} {t['name']}"))


def _self_employment_income(t: dict) -> bool:
    sub = t.get("subcategory") or ""
    return not any(sub.startswith(prefix) for prefix in NOT_SELF_EMPLOYMENT)


def safe_to_spend(as_of: date, available_cents: int, recurring_items: list[dict], txns: list[dict], essentials_cents: int,
                  irregular: bool, accounts: list[dict] | None = None, hidden: set[str] | list[str] | None = None,
                  tax: dict | None = None, cushion_months: float | None = None, irregular_unknown: bool = False,
                  currency: str | None = None) -> dict:
    """How much is safe to spend until money next comes in. Integer cents throughout.

        cents = cash − bills − tax − cushion   (the cushion only holds back what's left: cents is 0 when cash can't fill
                                                it, and negative only for a real shortfall before the next income)

    - until: the earliest predicted steady income (the same paychecks the 30-day forecast counts) after today and
      within 45 days; when none can be predicted, today + 30 days ("30d").
    - cash: spendable cash (`available_cents`: checking and savings, without CDs, HSAs or tax-earmarked accounts).
    - bills: every recurring outflow due from today through `until` (bills the user ignored are left out), plus any
      later bills within 30 days that the predicted income landing before them won't cover (`bills_after_income_cents`),
      so a small paycheck tomorrow can't make next week's rent look spendable today.
    - tax: only when the user pays their own tax. `tax.self_employed` None means detect it: True when estimated-tax
      payments are found. The set-aside is an estimate: rate (default 25%) × income received since the latest
      estimated-tax payment (or since the start of the quarter when there is none), wages left out because their tax
      is withheld; never less than an estimated-tax payment already due within the window; minus what already sits
      in a tax savings account. Estimated-tax payments are then not counted again as bills. When the user doesn't
      pay their own tax, detected tax payments stay ordinary bills.
    - cushion: months of essentials (living costs without tax), 1 for steady income and 2 when income is irregular,
      unless the user chose 0-6 months.
    - provisional: fewer than 60 days of history behind it.
    - currency: the currency every amount here is in. Accounts in any other currency are left out entirely, so a tax
      account or a card in another currency is never added to (or taken from) this one unconverted.
    """

    hidden = set(hidden or ())
    if currency:
        accounts = [a for a in accounts or [] if (a.get("currency") or currency) == currency]
    tax = clean_tax(tax) or {"self_employed": None, "rate_pct": DEFAULT_TAX_RATE_PCT}
    posted = [t for t in txns if not t.get("pending")]

    # Next money in.
    pays = paychecks(posted, as_of)
    incoming: list[tuple[date, int, str]] = []
    for p in pays:
        d = date.fromisoformat(p["next_date"])
        while d <= as_of + timedelta(days=NEXT_INCOME_DAYS):
            if d > as_of:
                incoming.append((d, p["amount_cents"], p["merchant"]))
            d = next_charge(p, d)
    incoming.sort(key=lambda x: (x[0], -x[1]))
    if incoming:
        until, kind = incoming[0][0], "income"
        next_income = {"merchant": deposit_label(incoming[0][2]), "cents": incoming[0][1], "date": until.isoformat()}
    else:
        until, kind, next_income = as_of + timedelta(days=FALLBACK_DAYS), "30d", None
    days = max(1, (until - as_of).days)

    # Who pays their own tax.
    tax_items = [r for r in recurring_items if r.get("kind") == "tax" and f'{r["account_id"]}|{r["merchant"]}' not in hidden]
    detected = bool(tax_items)
    self_employed = tax["self_employed"] if tax["self_employed"] is not None else detected

    # Bills through `until`, then later bills the income before them won't cover. Assumed bills (fixed essentials
    # seen once in a thin history) count exactly like confirmed ones, but stay labelled as estimates everywhere.
    end = max(until, as_of + timedelta(days=FALLBACK_DAYS))
    by_day: dict[date, int] = defaultdict(int)
    bill_rows: list[dict] = []
    tax_due_in_window = 0
    assumed_rows: list[dict] = []
    for r in recurring_items:
        if f'{r["account_id"]}|{r["merchant"]}' in hidden:
            continue
        assumed_here = bool(r.get("assumed"))
        d = date.fromisoformat(r["next_date"])
        while d < as_of:
            d = next_charge(r, d)
        while d <= end:
            if r.get("kind") == "tax" and self_employed:
                tax_due_in_window = max(tax_due_in_window, r["amount_cents"])
            else:
                by_day[d] += r["amount_cents"]
                if d <= until:
                    row = {"merchant": r["merchant"], "cents": r["amount_cents"], "date": d.isoformat(),
                           "account_id": r["account_id"], "logo": r.get("logo"), "kind": r.get("kind", "bill")}
                    if assumed_here:
                        row["assumed"] = True
                        assumed_rows.append(r)
                    bill_rows.append(row)
            d = next_charge(r, d)
    # Card payments. Paying a card moves money between your own accounts, so it is never spending, but it does take
    # cash: a card paid every month will be paid again before long. Each card's habit (from the payments credited to it
    # over the last ~3 months) predicts the next one; it counts when it lands by `until`, capped at what the card owes.
    for card_row in card_payments_due(accounts or [], posted, as_of, until):
        by_day[date.fromisoformat(card_row["date"])] += card_row["cents"]
        bill_rows.append(card_row)
    bills_by_until = sum(v for d, v in by_day.items() if d <= until)
    later = 0
    if kind == "income":
        income_by_day: dict[date, int] = defaultdict(int)
        for d, cents, _ in incoming:
            income_by_day[d] += cents
        running = 0
        d = until
        while d <= end:
            running += income_by_day.get(d, 0)
            if d > until:
                running -= by_day.get(d, 0)
            later = max(later, -running)
            d += timedelta(days=1)
    bill_rows.sort(key=lambda b: (b["date"], -b["cents"]))

    # Tax set aside (estimate).
    tax_estimate = tax_held = 0
    if self_employed:
        paid = [r["last_date"] for r in tax_items if r.get("last_date")]
        if paid:
            since = date.fromisoformat(max(paid))
        else:
            since = date(as_of.year, 3 * ((as_of.month - 1) // 3) + 1, 1) - timedelta(days=1)
        base = sum(t["amount_cents"] for t in posted if is_income(t) and counts_as_flow(t) and _self_employment_income(t)
                   and since < date.fromisoformat(t["date"]) <= as_of and not _is_wage(t))
        tax_estimate = max(base * tax["rate_pct"] // 100, tax_due_in_window)
        tax_held = sum(a["balance_cents"] for a in accounts or [] if a.get("group") == "cash" and a.get("reserved")
                       and re.search(r"\btax", a.get("name") or "", re.I) and a["balance_cents"] > 0)
    tax_cents = max(0, tax_estimate - tax_held)

    # Safety cushion. Steady income keeps one month of essentials, irregular income keeps two. When the history
    # is too thin to tell which it is, keep a month and a half: cautious without treating a first link as broken.
    chosen = clean_cushion_months(cushion_months)
    months = chosen if chosen is not None else (2.0 if irregular else 1.5 if irregular_unknown else 1.0)
    cushion = max(0, essentials_cents) * int(months * 2) // 2

    bills = bills_by_until + later
    # The cushion is a target, not a debt: it holds back only what's left after bills and tax, so a person with little
    # cash sees "nothing safe to spend yet" (0) instead of a frightening negative. A negative number means a real
    # shortfall: bills and tax before the next income are more than the cash there is.
    before_cushion = available_cents - bills - tax_cents
    cushion_held = min(cushion, max(0, before_cushion))
    cents = before_cushion - cushion_held

    # How much history this rests on.
    first = min((date.fromisoformat(t["date"]) for t in posted), default=None)
    history_days = (as_of - first).days + 1 if first else 0
    reason = reason_zh = None
    if not first:
        reason, reason_zh = "No transactions yet, so bills and income can't be predicted.", "还没有交易记录，无法预测账单和收入。"
    elif history_days < PROVISIONAL_DAYS:
        if assumed_rows:
            reason = (f"Only {history_days} days of history so far. Rent, insurance and loan payments seen once are counted as monthly "
                      f"until they repeat twice, so this errs on the careful side.")
            reason_zh = f"目前只有 {history_days} 天的记录。只出现过一次的房租、保险和贷款还款会先按每月一次保守计入，等它们重复出现后会更准。"
        else:
            reason = f"Only {history_days} days of history so far; bills and income may be missing until there are {PROVISIONAL_DAYS}."
            reason_zh = f"目前只有 {history_days} 天的记录，满 {PROVISIONAL_DAYS} 天前可能漏掉部分账单和收入。"

    return {
        "cents": cents,
        "until": until.isoformat(),
        "until_kind": kind,
        "next_income": next_income,
        "days": days,
        # A daily figure only when the next income is predicted: a 30-day fallback window would invite spending it all.
        "per_day_cents": max(0, cents) // days if kind == "income" else 0,
        "cash_cents": available_cents,
        "bills_cents": bills,
        "bills_after_income_cents": later,
        "bills": bill_rows,
        "tax_cents": tax_cents,
        "tax_estimate_cents": tax_estimate,
        "tax_held_cents": tax_held,
        "tax_rate_pct": tax["rate_pct"],
        "self_employed": self_employed,
        "self_employed_source": "user" if tax["self_employed"] is not None else ("detected" if detected else "default"),
        "cushion_cents": cushion_held,
        "cushion_target_cents": cushion,
        "shortfall": before_cushion < 0,
        "cushion_months": months,
        "cushion_source": "user" if chosen is not None else "auto",
        "irregular_unknown": irregular_unknown and not irregular,
        "essentials_cents": max(0, essentials_cents),
        "assumed_cents": sum(a["amount_cents"] for a in {f'{a["account_id"]}|{a["merchant"]}': a for a in assumed_rows}.values()) if assumed_rows else 0,
        "irregular": irregular,
        "history_days": history_days,
        "provisional": reason is not None,
        "provisional_reason": reason,
        "provisional_reason_zh": reason_zh,
        "settings": {"tax": {"self_employed": tax["self_employed"], "rate_pct": tax["rate_pct"]}, "cushion_months": chosen,
                     "hidden": sorted(hidden)},
    }


def _profile_essentials(o: dict, txns: list[dict]) -> int:
    return profile(o, txns)["essentials_ex_tax_cents"]


def profile_prudence(o: dict, txns: list[dict]) -> tuple[int, bool, bool]:
    """The inputs safe_to_spend can't guess from averages alone: (essentials per month, irregular income, unknown).

    Essentials: the full-month average from `advisor.profile`, but never less than the observed essential spending
    projected to a full month. A first bank link is one partial month; treating it as a whole month zeroes rent for
    everyone who paid it before the window, and the cushion silently collapses. The window projection shrinks 15%
    because not every week has an insurance payment.

    Irregular: monthly income variability over a rolling 90-day window instead of whole months, so two sparse
    months read correctly as irregular. Unknown is true when there aren't three full months of history and the
    90-day window can't decide either: safe_to_spend then keeps a month and a half of cushion instead of one.
    """
    prof = profile(o, txns)
    essentials = prof["essentials_ex_tax_cents"]
    as_of = date.fromisoformat(o["as_of"])
    posted = [t for t in txns if counts_as_flow(t) and not t.get("pending") and (t.get("currency") or o["currency"]) == o["currency"]]
    if posted:
        first = min(date.fromisoformat(t["date"]) for t in posted)
        span_days = max(1, (as_of - first).days + 1)
        from .advisor import is_essential  # same definition of essentials as the profile
        ess_obs = -sum(t["amount_cents"] for t in posted if t["amount_cents"] < 0 and is_essential(t)
                       and t["category"] != "GOVERNMENT_AND_NON_PROFIT")
        projected = int(ess_obs * 30.44 / span_days * 0.85)
        essentials = max(essentials, projected)

    # Income steadiness. Whole-month variability (o.income.irregular) needs three full months, so a first bank
    # link can't confirm or deny it. The honest statement then is "unknown", and safe_to_spend sizes the cushion
    # between steady and irregular. A 45-day income-free gap inside a shorter history is evidence on its own:
    # steady pay never disappears that long, so that reads irregular even without three full months.
    irregular = bool(o.get("income", {}).get("irregular"))
    unknown = False
    if posted:
        first = min(date.fromisoformat(t["date"]) for t in posted)
        hist_days = (as_of - first).days + 1
        full_months = len([f for f in o.get("cash_flow", []) if not f.get("partial")])
        if not irregular and hist_days >= 45:
            in_days = sorted(date.fromisoformat(t["date"]) for t in posted if is_income(t))
            if in_days:
                gaps = [first] + in_days + [as_of]
                longest = max((b - a).days for a, b in zip(gaps, gaps[1:]))
                # A gap that covers most of the observed history is irregular income however short the history is:
                # salaried pay never disappears for that long. 45 days at 90 days of history, 30 at 45.
                if longest >= max(30, int(hist_days * 0.5)):
                    irregular = True
        if full_months < 3 and hist_days < 92:
            unknown = not irregular
            if unknown:
                # A confirmed steady paycheck rhythm is itself the evidence of steadiness; thin history or not,
                # it answers the question whole-month variability couldn't.
                from .plan import paychecks  # late import: plan builds on this module
                if paychecks(posted, as_of):
                    unknown = False
    return max(0, essentials), irregular, unknown


def merged_items(o: dict) -> list[dict]:
    """Confirmed recurring items plus the assumed monthly bills they don't already explain."""
    items = list(o.get("recurring", []))
    seen = {merchant_key(r["merchant"]) for r in items}
    items += [r for r in o.get("assumed_bills", []) if merchant_key(r["merchant"]) not in seen]
    return items


def apply_safe(o: dict, txns: list[dict], hidden: set[str] | list[str] | None = None, tax: dict | None = None,
               cushion_months: float | None = None) -> dict:
    """Compute the safe-to-spend number for an overview and store it on `o["cash"]` (with the legacy mirrors
    free_cents, cushion_cents and cushion_months). Returns it."""
    essentials, irregular, unknown = profile_prudence(o, txns)
    items = merged_items(o)
    safe = safe_to_spend(date.fromisoformat(o["as_of"]), o["cash"]["available_cents"], items, txns,
                         essentials, irregular, o.get("accounts"),
                         hidden=hidden, tax=tax, cushion_months=cushion_months, irregular_unknown=unknown, currency=o["currency"])
    o["cash"].update({"safe": safe, "free_cents": safe["cents"], "cushion_cents": safe["cushion_cents"], "cushion_months": safe["cushion_months"]})
    return safe


def safe_for(o: dict, txns: list[dict], hidden: set[str] | None = None) -> dict:
    """The overview's safe-to-spend number. Recomputed, with the same tax and cushion settings, only when the caller
    ignores bills the stored number still counts."""
    safe = o["cash"].get("safe")
    if safe is None:
        return apply_safe(o, txns, hidden=hidden)
    have = set(safe["settings"]["hidden"])
    if not hidden or set(hidden) <= have:
        return safe
    st = safe["settings"]
    essentials, irregular, unknown = profile_prudence(o, txns)
    return safe_to_spend(date.fromisoformat(o["as_of"]), o["cash"]["available_cents"], merged_items(o), txns,
                         essentials, irregular, o.get("accounts"),
                         hidden=have | set(hidden), tax=st["tax"], cushion_months=st["cushion_months"], irregular_unknown=unknown,
                         currency=o["currency"])
