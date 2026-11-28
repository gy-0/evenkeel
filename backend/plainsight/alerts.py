"""What's worth interrupting someone for, decided from their overview. Each alert has a dedupe key, so it is raised
once however often the daily job or a bank webhook runs.
"""
from __future__ import annotations

import statistics
from collections import defaultdict
from datetime import date, timedelta

from .explain import money as fmt
from .money import CATEGORY_NAMES_ZH, counts_as_flow, is_income, merchant_key

CAT_ZH = {"Food & drink": "餐饮", "Shopping": "购物", "Entertainment": "娱乐", "Travel": "旅行", "Transportation": "交通", "Health": "医疗健康",
          "Personal care": "个人护理", "Home": "家居", "Services & subscriptions": "服务与订阅", "Rent & utilities": "房租水电",
          "Loan payments": "贷款还款", "Bank fees": "银行费用", "Taxes & government": "税费", "Other": "其他"}


def zd(d: date) -> str:
    return f"{d.month}月{d.day}日"


def compute(o: dict, today: date | None = None) -> list[dict]:
    today = today or date.fromisoformat(o["as_of"])
    cur = o["currency"]
    m = lambda c: fmt(c, cur)  # noqa: E731
    out: list[dict] = []
    hidden = set(o.get("prefs", {}).get("hidden", []))
    upcoming = [u for u in o.get("upcoming", []) if f'{u["account_id"]}|{u["merchant"]}' not in hidden]

    # Bills in the next three days that the spendable cash can't cover.
    soon = [u for u in upcoming if today.isoformat() <= u["next_date"] <= (today + timedelta(days=3)).isoformat()]
    due = sum(u["amount_cents"] for u in soon)
    cash = o["cash"]["available_cents"]
    if soon and due > cash:
        out.append({"kind": "low_balance", "title": "Not enough cash for bills due soon",
                    "body": f"{len(soon)} bills totalling {m(due)} are due by {(today + timedelta(days=3)):%b %-d}, and you have {m(cash)} available.",
                    "title_zh": "现金不够付马上到期的账单",
                    "body_zh": f"{zd(today + timedelta(days=3))}前有 {len(soon)} 笔账单共 {m(due)} 要付，账上可用 {m(cash)}。",
                    "dedupe": f"low:{today.isoformat()}"})

    # Nothing safe to spend: the same number as Home and Ask (cash − bills before the next income − tax − cushion).
    safe = o["cash"].get("safe")
    if safe and safe["cents"] < 0:
        until = date.fromisoformat(safe["until"])
        # A negative safe number is a real shortfall now: the cushion never pushes it below zero.
        held_en = "The bills" + (" and tax set aside" if safe["self_employed"] else "")
        held_zh = "这期间的账单" + ("和预留税款" if safe["self_employed"] else "")
        out.append({"kind": "safe_short", "title": f"{m(-safe['cents'])} short before {until:%b} {until.day}",
                    "body": f"{held_en} due before then come to {m(-safe['cents'])} more than your cash. Pay the essentials first and hold off on extras.",
                    "title_zh": f"{zd(until)}前还差 {m(-safe['cents'])}",
                    "body_zh": f"{held_zh}比你手上的现金多 {m(-safe['cents'])}。先付必需的，其他消费先缓一缓。",
                    "dedupe": f"safe:{safe['until']}"})

    # Large bills due tomorrow.
    for u in upcoming:
        if u["next_date"] == (today + timedelta(days=1)).isoformat() and u["amount_cents"] >= 5000:
            out.append({"kind": "bill_tomorrow", "title": f"{u['merchant'][:40]} is due tomorrow",
                        "body": f"{'About ' if u.get('variable') else ''}{m(u['amount_cents'])} from your linked account.",
                        "title_zh": f"{u['merchant'][:40]} 明天扣款",
                        "body_zh": f"{'约 ' if u.get('variable') else ''}{m(u['amount_cents'])}，从你关联的账户扣。",
                        "dedupe": f"due:{u['merchant']}:{u['next_date']}", "merchant": u["merchant"], "logo": u.get("logo"), "cents": u["amount_cents"]})

    # Price rises on recurring charges from the last quarter: still worth acting on even if nobody opened the app that week.
    yearly_mult = {"weekly": 52, "every 2 weeks": 26, "twice a month": 24, "monthly": 12, "quarterly": 4, "yearly": 1}
    for r in o.get("recurring", []):
        if f'{r["account_id"]}|{r["merchant"]}' in hidden:
            continue
        pc = r.get("price_change")
        if pc and pc["date"] >= (today - timedelta(days=90)).isoformat():
            mult = yearly_mult.get(r.get("cadence") or "", 1)
            out.append({"kind": "price_up", "title": f"{r['merchant'][:40]} went up",
                        "body": f"From {m(pc['from_cents'])} to {m(pc['to_cents'])} a charge, about {m((pc['to_cents'] - pc['from_cents']) * mult)} more a year.",
                        "title_zh": f"{r['merchant'][:40]} 涨价了",
                        "body_zh": f"每次从 {m(pc['from_cents'])} 涨到 {m(pc['to_cents'])}，一年大约多花 {m((pc['to_cents'] - pc['from_cents']) * mult)}。",
                        "dedupe": f"price:{r['merchant']}:{pc['date']}",
                        # for the card: who, and the two prices
                        "merchant": r["merchant"], "logo": r.get("logo"), "from_cents": pc["from_cents"], "to_cents": pc["to_cents"],
                        "cents": (pc["to_cents"] - pc["from_cents"]) * mult, "unit": "year"})

    # A category running meaningfully ahead of its usual month-to-date pace.
    days_in_month = (date(today.year + (today.month == 12), today.month % 12 + 1, 1) - today.replace(day=1)).days
    pace_alerts = []
    for c in o.get("spending", {}).get("categories", [])[:8]:
        usual_month = c.get("prior_avg_cents") or 0
        # What earlier months had spent in this category by the same day; a straight-line share only as a fallback.
        usual_so_far = c.get("prior_to_date_cents") if c.get("prior_to_date_cents") is not None else (int(usual_month * today.day / days_in_month) if usual_month else 0)
        if usual_so_far >= 5000 and c["cents"] > 1.3 * usual_so_far and c["cents"] - usual_so_far >= 10000:
            pace_alerts.append((c["cents"] - usual_so_far, {"kind": "spend_pace", "title": f"{c['name']} is running high",
                "body": f"{m(c['cents'])} so far this month; by today you usually spend {m(usual_so_far)}.",
                "title_zh": f"{CATEGORY_NAMES_ZH.get(c['id'], c['name'])}花得比平时快", "body_zh": f"这个月已经花了 {m(c['cents'])}，往常到今天一般是 {m(usual_so_far)}。",
                "dedupe": f"pace:{c['id']}:{today.isoformat()[:7]}",
                "category": c["name"], "cents": c["cents"], "usual_cents": usual_so_far}))
    out.extend(a for _, a in sorted(pace_alerts, reverse=True)[:1])

    # Unusual charges in the last two days: far above what that merchant usually costs, or big and new.
    txns = [t for t in o.get("transactions", []) if t["amount_cents"] < 0 and counts_as_flow(t) and not t.get("pending") and (t.get("currency") or cur) == cur]
    by = defaultdict(list)
    for t in txns:
        by[merchant_key(t.get("merchant") or t["name"])].append(-t["amount_cents"])
    for t in txns:
        if t["date"] < (today - timedelta(days=2)).isoformat():
            continue
        amt = -t["amount_cents"]
        past = by[merchant_key(t.get("merchant") or t["name"])]
        others = [a for a in past if a != amt] or []
        typical = statistics.median(others) if len(others) >= 3 else None
        if (typical and amt >= 10_000 and amt > typical * 3) or (not others and amt >= 50_000):
            name = t.get("merchant") or t["name"]
            out.append({"kind": "unusual", "title": f"Unusual charge: {name[:40]}",
                        "body": f"{m(amt)} on {date.fromisoformat(t['date']):%b %-d}" + (f", about {round(amt / typical)}× what it usually costs." if typical else ", the first charge from them."),
                        "title_zh": f"异常扣款：{name[:40]}",
                        "body_zh": f"{zd(date.fromisoformat(t['date']))} 扣了 {m(amt)}" + (f"，大约是平时的 {round(amt / typical)} 倍。" if typical else "，这是第一次来自这个商家的扣款。"),
                        "dedupe": f"unusual:{t['id']}", "merchant": name, "logo": t.get("logo"), "cents": amt})

    # Paycheck (or client payment) landed.
    for t in o.get("transactions", []):
        if t["amount_cents"] >= 50_000 and is_income(t) and (t.get("currency") or cur) == cur and t["date"] >= (today - timedelta(days=1)).isoformat():
            out.append({"kind": "income", "title": "Money in", "body": f"{m(t['amount_cents'])} from {(t.get('merchant') or t['name'])[:40]} landed.",
                        "title_zh": "钱到账了", "body_zh": f"{(t.get('merchant') or t['name'])[:40]} 的 {m(t['amount_cents'])} 已到账。",
                        "dedupe": f"income:{t['id']}", "merchant": t.get("merchant") or t["name"], "logo": t.get("logo"), "cents": t["amount_cents"]})

    # Money in that nobody has confirmed. The bank files every deposit as it sees fit; a tax refund, a rebate or a
    # transfer someone forgot about counted as income inflates everything downstream. Only members can confirm or
    # correct, so the item appears only where corrections are possible (corrections is set by me.build).
    if o.get("corrections"):
        cutoff = (today - timedelta(days=60)).isoformat()
        unreviewed = [t for t in o.get("transactions", [])
                      if t["amount_cents"] >= 2_000 and t["category"] == "INCOME" and "_income" not in t and not t.get("pending")
                      and (t.get("currency") or cur) == cur and t["date"] >= cutoff]
        if unreviewed:
            total = sum(t["amount_cents"] for t in unreviewed)
            out.append({"kind": "income_review", "title": f"Confirm {len(unreviewed)} deposit{'s' if len(unreviewed) != 1 else ''}",
                        "body": f"{m(total)} came in recently. Is it all income you earned? Whatever is misfiled distorts your safe-to-spend and your tax set-aside.",
                        "title_zh": f"确认 {len(unreviewed)} 笔进账",
                        "body_zh": f"最近有 {m(total)} 进账。都是你挣的收入吗？记错的账会让能放心花的钱和预留税款失真。",
                        "cta": "review_income",
                        "dedupe": "income-review:" + ",".join(sorted(t["id"] for t in unreviewed))})

    # Monday recap of the past week.
    if today.weekday() == 0:
        week = [t for t in txns if (today - timedelta(days=7)).isoformat() <= t["date"] < today.isoformat()]
        spent = sum(-t["amount_cents"] for t in week)
        weeks = []
        for k in range(2, 10):
            s, e = today - timedelta(days=7 * k), today - timedelta(days=7 * (k - 1))
            weeks.append(sum(-t["amount_cents"] for t in txns if s.isoformat() <= t["date"] < e.isoformat()))
        usual = int(statistics.median(weeks)) if any(weeks) else 0
        delta = "" if not usual else f", {round(abs(spent - usual) / usual * 100)}% {'more' if spent > usual else 'less'} than a usual week ({m(usual)})"
        out.append({"kind": "weekly", "title": "Your week in money", "body": f"You spent {m(spent)} last week{delta}. {len([u for u in upcoming if u['next_date'] <= (today + timedelta(days=7)).isoformat()])} bills are due this week.",
                    "dedupe": f"weekly:{today.isoformat()}"})
    return out
