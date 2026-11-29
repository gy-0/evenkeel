"""Credit health from what linked accounts show: no bureau data, no score, nothing guessed.

What a bank feed can honestly tell about the things that move a credit score:
- how much of each card's limit is in use (utilization), and what paying down would change;
- interest paid on card balances this year (a balance carried from month to month);
- late-payment and overdraft/NSF fees in the last 12 months (signs of missed or bounced payments);
- an overdraft in use on a chequing account.
Everything else that shapes a score (length of history, hard inquiries, accounts the user hasn't linked) is out of
sight, and the result says so. All amounts are integer cents. Each line has an English and a Chinese version.
"""
from __future__ import annotations

import re
from datetime import date, timedelta

from .explain import money as fmt

INTEREST = re.compile(r"\binterest\b.*\b(charge|purchase|cash adv|balance)|\b(purchase|cash advance|balance transfer)\s+interest|interest charge|intérêts?\b", re.I)
LATE = re.compile(r"late (payment )?fee|late charge|frais de retard", re.I)
NSF = re.compile(r"\bnsf\b|non.?sufficient|insufficient funds|returned (item|payment)|overdraft (fee|charge|handling)|\bod fee\b", re.I)
GOOD, FAIR = 0.10, 0.30


def _is(t: dict, sub: tuple[str, ...], pattern: re.Pattern) -> bool:
    return (t.get("subcategory") or "") in sub or bool(pattern.search(t.get("name") or ""))


def health(o: dict, txns: list[dict]) -> dict:
    """A deterministic credit check-up for the home currency's accounts."""
    cur = o["currency"]
    as_of = date.fromisoformat(o["as_of"])
    m = lambda c: fmt(c, cur)  # noqa: E731
    home = [a for a in o["accounts"] if a.get("currency", cur) == cur]
    cards = [a for a in home if a["group"] == "credit"]
    rows = []
    for a in cards:
        if a["balance_cents"] is None:
            continue
        bal, lim = max(0, a["balance_cents"]), a.get("limit_cents")
        u = bal / lim if lim else None
        rows.append({
            "id": a["id"], "name": a["name"], "mask": a.get("mask"), "balance_cents": bal, "limit_cents": lim,
            "utilization": round(u, 4) if u is not None else None,
            "pay_to_fair_cents": max(0, bal - int(FAIR * lim)) if lim else None,
            "pay_to_good_cents": max(0, bal - int(GOOD * lim)) if lim else None,
            "status": None if u is None else "good" if u < GOOD else "fair" if u < FAIR else "high",
        })
    with_limit = [r for r in rows if r["limit_cents"]]
    total_bal = sum(r["balance_cents"] for r in with_limit)
    total_lim = sum(r["limit_cents"] for r in with_limit)
    overall = total_bal / total_lim if total_lim else None

    year_start = date(as_of.year, 1, 1).isoformat()
    since_12m = (as_of - timedelta(days=365)).isoformat()
    out = [t for t in txns if t["amount_cents"] < 0 and not t.get("pending")]
    interest = [t for t in out if t["date"] >= year_start and _is(t, ("BANK_FEES_INTEREST_CHARGE",), INTEREST)]
    late = [t for t in out if t["date"] >= since_12m and LATE.search(t.get("name") or "")]
    nsf = [t for t in out if t["date"] >= since_12m and _is(t, ("BANK_FEES_INSUFFICIENT_FUNDS", "BANK_FEES_OVERDRAFT_FEES"), NSF)]
    interest_cents = -sum(t["amount_cents"] for t in interest)
    overdrawn = [a for a in home if a["group"] == "cash" and a["balance_cents"] is not None and a["balance_cents"] < 0]

    factors = []
    linked_cards = [a for a in o["accounts"] if a["group"] == "credit" and a.get("currency", cur) in (cur, None)]
    if not linked_cards:
        factors.append({"id": "no_card", "status": "act",
                        "title": "No credit card linked", "title_zh": "没有连接信用卡",
                        "detail": "A score is built by a card used lightly and paid in full every month. New to the country? Most people start with a secured card or a bank's newcomer card.",
                        "detail_zh": "信用分靠一张少量使用、每月全额还清的信用卡慢慢建立。刚来北美的话，多数人从担保信用卡或银行的新移民信用卡开始。"})
    if overall is not None:
        pct = round(overall * 100)
        st = "good" if overall < GOOD else "watch" if overall < FAIR else "act"
        factors.append({"id": "utilization", "status": st,
                        "title": f"Using {pct}% of your card limits", "title_zh": f"信用卡额度用了 {pct}%",
                        "detail": ("Under 10% is the best range for your score." if st == "good" else
                                   "Under 30% is fine; under 10% is better." if st == "watch" else
                                   f"Over 30% weighs on your score. Paying {m(max(0, total_bal - int(FAIR * total_lim)))} would bring all cards under 30%."),
                        "detail_zh": ("低于 10% 对信用分最好。" if st == "good" else
                                      "低于 30% 没问题，低于 10% 更好。" if st == "watch" else
                                      f"超过 30% 会拉低信用分。再还 {m(max(0, total_bal - int(FAIR * total_lim)))}，所有卡就都能降到 30% 以下。")})
    if cards:
        factors.append({"id": "interest", "status": "act" if interest_cents else "good",
                        "title": f"{m(interest_cents)} in card interest this year" if interest_cents else "No card interest this year",
                        "title_zh": f"今年付了 {m(interest_cents)} 信用卡利息" if interest_cents else "今年没有付信用卡利息",
                        "detail": "Interest means a balance was carried past the due date. Paying the full statement balance stops it." if interest_cents else
                                  "Paying the full statement balance each month keeps it that way.",
                        "detail_zh": "有利息说明有欠款拖过了还款日。每月全额还清账单就不会再有。" if interest_cents else "每月全额还清账单，就能一直保持。"})
    late_n = len(late) + len(nsf)
    factors.append({"id": "payments", "status": "act" if late_n else "good",
                    "title": f"{late_n} late or bounced payment fee{'s' if late_n != 1 else ''} in a year" if late_n else "No late or bounced payments seen",
                    "title_zh": f"过去一年有 {late_n} 笔滞纳金或退票费" if late_n else "没有看到逾期或退票",
                    "detail": "Payment history matters most for a score. Autopay of at least the minimum stops a miss." if late_n else
                              "Payment history matters most for a score; your linked accounts show none missed in the last 12 months.",
                    "detail_zh": "还款记录对信用分影响最大。设置自动还款，至少还最低还款额，就不会再错过。" if late_n else
                                 "还款记录对信用分影响最大；过去 12 个月，你连接的账户里没有错过的还款。"})
    if overdrawn:
        owed = -sum(a["balance_cents"] for a in overdrawn)
        factors.append({"id": "overdraft", "status": "act", "title": f"{m(owed)} overdrawn", "title_zh": f"透支了 {m(owed)}",
                        "detail": "An overdraft is a loan with fees. Bringing the account back above zero comes first.",
                        "detail_zh": "透支是带手续费的借款，先把账户补回到零以上。"})

    worth = lambda r, cents: cents >= max(500, (r["limit_cents"] or 0) // 100)  # noqa: E731  (not a $0.80 chore)
    actions = []
    for r in sorted((r for r in rows if r["status"] == "high" and worth(r, r["pay_to_fair_cents"])), key=lambda r: -(r["utilization"] or 0)):
        actions.append({"card": r["name"], "cents": r["pay_to_fair_cents"],
                        "text": f"Pay {m(r['pay_to_fair_cents'])} on {r['name']} before its statement closes to bring it under 30%.",
                        "text_zh": f"在 {r['name']} 出账单之前再还 {m(r['pay_to_fair_cents'])}，就能降到 30% 以下。"})
    for r in sorted((r for r in rows if r["status"] == "fair" and worth(r, r["pay_to_good_cents"])), key=lambda r: -(r["utilization"] or 0)):
        actions.append({"card": r["name"], "cents": r["pay_to_good_cents"],
                        "text": f"Pay {m(r['pay_to_good_cents'])} on {r['name']} before its statement closes to bring it under 10%.",
                        "text_zh": f"在 {r['name']} 出账单之前再还 {m(r['pay_to_good_cents'])}，就能降到 10% 以下。"})
    order = {"act": 0, "watch": 1, "good": 2}
    factors.sort(key=lambda f: order[f["status"]])
    return {
        "cards": rows, "total_balance_cents": total_bal if rows or not linked_cards else None,
        "total_limit_cents": total_lim if rows or not linked_cards else None,
        "utilization": round(overall, 4) if overall is not None else None,
        "interest_ytd_cents": interest_cents, "late_fees_12m": len(late), "nsf_fees_12m": len(nsf),
        "factors": factors, "actions": actions[:4],
        "note": "From your linked accounts only. A score also depends on things banks don't share with us, like how long you've had credit and recent applications.",
        "note_zh": "只根据你连接的账户计算。信用分还取决于银行不提供给我们的信息，比如信用记录的长短和最近的申请次数。",
    }
