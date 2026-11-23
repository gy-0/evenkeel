"""Ask, powered by a language model that can only answer through Plainsight's own calculations.

The model gets a set of tools, each one a deterministic calculation over the user's overview (spending,
affordability, bills, subscriptions, net worth, cash, income, cash flow, transaction search, accounts).
It decides which to call, may call several, and writes the reply. It never sees raw balances except
through tool results, and its reply is checked: every number in it must appear in a tool result, the
question or the earlier conversation, or the reply is replaced by the calculation's own wording.
"""
from __future__ import annotations

import json
import re
from datetime import date

from . import ai
from .ask import CATEGORY_NAMES, PERIODS, SUB_NAMES, Query, _respond, followups, merchant_key, window
from .explain import NUM, money as fmt

PERIOD_ENUM = list(PERIODS)
CATEGORY_ENUM = sorted(CATEGORY_NAMES)

TOOLS = [
    {"type": "function", "function": {"name": "spending", "description": "Total spent in a period, optionally only in one category, groceries/restaurants, or at one merchant. Lists the transactions.",
        "parameters": {"type": "object", "properties": {
            "period": {"type": "string", "enum": PERIOD_ENUM},
            "category": {"type": "string", "enum": CATEGORY_ENUM, "description": "Plaid primary category"},
            "subcategory": {"type": "string", "enum": list(SUB_NAMES), "description": "Groceries or restaurants within food"},
            "merchant": {"type": "string", "description": "One distinctive lowercase word from the merchant name, e.g. 'netflix'"}},
            "required": ["period"]}}},
    {"type": "function", "function": {"name": "can_afford", "description": "Whether a purchase fits in cash available after the bills due within the next N days. Without an amount, returns the safe-to-spend figure.",
        "parameters": {"type": "object", "properties": {"amount_dollars": {"type": "number"}, "days": {"type": "integer", "minimum": 1, "maximum": 90}}, "required": ["days"]}}},
    {"type": "function", "function": {"name": "upcoming_bills", "description": "Recurring bills and subscriptions expected in the next N days.",
        "parameters": {"type": "object", "properties": {"days": {"type": "integer", "minimum": 1, "maximum": 90}}, "required": ["days"]}}},
    {"type": "function", "function": {"name": "subscriptions", "description": "All subscriptions with their monthly and yearly cost, and any price increases.", "parameters": {"type": "object", "properties": {}}}},
    {"type": "function", "function": {"name": "net_worth", "description": "Net worth, assets, debts and the change since last month.", "parameters": {"type": "object", "properties": {}}}},
    {"type": "function", "function": {"name": "cash", "description": "Spendable cash, money set aside, and bills due in 30 days.", "parameters": {"type": "object", "properties": {}}}},
    {"type": "function", "function": {"name": "spending_breakdown", "description": "This month's spending by category against the usual month.", "parameters": {"type": "object", "properties": {}}}},
    {"type": "function", "function": {"name": "income", "description": "Money in for a month and the monthly average.",
        "parameters": {"type": "object", "properties": {"period": {"type": "string", "enum": ["this_month", "last_month"]}}, "required": ["period"]}}},
    {"type": "function", "function": {"name": "cash_flow", "description": "Money in, money out and what was kept for a month.",
        "parameters": {"type": "object", "properties": {"period": {"type": "string", "enum": ["this_month", "last_month"]}}, "required": ["period"]}}},
    {"type": "function", "function": {"name": "search_transactions", "description": "Find individual transactions whose merchant or description contains some text, newest first.",
        "parameters": {"type": "object", "properties": {"text": {"type": "string"}, "period": {"type": "string", "enum": PERIOD_ENUM}}, "required": ["text"]}}},
    {"type": "function", "function": {"name": "accounts", "description": "Every linked account with its bank, type and balance.", "parameters": {"type": "object", "properties": {}}}},
]

SYSTEM = """You are Plainsight's money assistant, inside a read-only personal finance app.
Rules:
- For any question about the user's money, call at least one tool first, even if you think you know the answer. Never compute, estimate or invent an amount yourself; quote amounts and dates exactly as the tools return them.
- Answer in 1-3 short sentences of plain English, the way a sharp friend who is good with money would. Lead with the answer.
- If a question needs two facts, call two tools. If the question is not about the user's money, do not answer it; say in one sentence what you can help with.
- Never give investment, tax or legal advice beyond what the numbers show. Never suggest moving money; the app is read-only.
Today is {today}. Amounts are in {currency}."""


def _brief(res: dict) -> dict:
    """What the model sees from a tool: formatted text only, never raw cents."""
    cur = res.get("currency", "USD")
    out = {"answer": res.get("answer"), "facts": res.get("facts", [])}
    if res.get("items"):
        out["items"] = [{"name": i["merchant"], "amount": fmt(i["amount_cents"], cur), **({"date": i["date"]} if i.get("date") else {})} for i in res["items"][:12]]
    if res.get("transactions"):
        out["transactions"] = [{"name": t.get("merchant") or t["name"], "date": t["date"], "amount": fmt(-t["amount_cents"], cur)} for t in res["transactions"][:12]]
    return out


def _search(o: dict, txns: list[dict], text: str, period: str | None) -> dict:
    cur = o["currency"]
    needle = text.lower().strip()
    start, end = window(period, date.fromisoformat(o["as_of"])) if period else (None, None)
    rows = [t for t in txns if needle and (needle in (t.get("merchant") or "").lower() or needle in t["name"].lower())
            and (not start or start.isoformat() <= t["date"] <= end.isoformat())][:15]
    return {"question": text, "intent": "search", "currency": cur, "as_of": o["as_of"], "headline": f"{len(rows)} found",
            "answer": f"{len(rows)} transactions match “{text}”.", "facts": [], "items": [],
            "transactions": [{k: t.get(k) for k in ("id", "date", "name", "merchant", "amount_cents", "category_name", "account_name", "logo")} for t in rows],
            "method": [f"Searched transaction names for “{text}”" + (f" in {period.replace('_', ' ')}" if period else "") + "."], "suggestions": []}


def _accounts(o: dict) -> dict:
    cur = o["currency"]
    inst = {i["id"]: i["name"] for i in o["institutions"]}
    debt = lambda a: a.get("group") in ("credit", "loans")  # noqa: E731
    rows = [{"merchant": f'{a["name"]} ({inst.get(a.get("institution_id", ""), "")})'.replace(" ()", ""), "amount_cents": a["balance_cents"], "logo": None} for a in o["accounts"]]
    by_inst: dict[str, int] = {}
    for a in o["accounts"]:
        if a["currency"] == cur:
            name = inst.get(a.get("institution_id", ""), "Other")
            by_inst[name] = by_inst.get(name, 0) + (-a["balance_cents"] if debt(a) else a["balance_cents"])
    facts = [{"label": f"Total at {k}", "value": fmt(v, cur)} for k, v in by_inst.items()]
    return {"question": "accounts", "intent": "accounts", "currency": cur, "as_of": o["as_of"], "headline": f'{len(rows)} accounts',
            "answer": f'{len(rows)} accounts at {len(o["institutions"])} institutions.', "facts": facts, "items": rows, "transactions": [],
            "method": ["Listed every linked account with today's balance, and each institution's total (debts count as negative)."], "suggestions": []}


def _run_tool(name: str, args: dict, question: str, o: dict, txns: list[dict], hidden: set[str]) -> tuple[dict, Query | None]:
    q: Query | None = None
    if name == "spending":
        q = Query("spending", args.get("category") if args.get("category") in CATEGORY_NAMES else None,
                  args.get("subcategory") if args.get("subcategory") in SUB_NAMES else None, None, args.get("period") if args.get("period") in PERIODS else "this_month")
        m = str(args.get("merchant") or "").lower().strip()
        if re.fullmatch(r"[a-z]{3,}", m) and any(m in merchant_key(t.get("merchant") or t["name"]).split() for t in txns):
            q.merchant = m
        if q.subcategory:
            q.category = "FOOD_AND_DRINK"
    elif name == "can_afford":
        amt = args.get("amount_dollars")
        q = Query("afford", days=max(1, min(90, int(args.get("days") or 7))),
                  amount_cents=int(round(float(amt) * 100)) if isinstance(amt, (int, float)) and amt > 0 else None)
    elif name == "upcoming_bills":
        q = Query("bills", days=max(1, min(90, int(args.get("days") or 30))))
    elif name in ("subscriptions", "net_worth", "cash"):
        q = Query(name)
    elif name == "spending_breakdown":
        q = Query("top_categories")
    elif name in ("income", "cash_flow"):
        q = Query(name, period=args.get("period") if args.get("period") in ("this_month", "last_month") else "last_month")
    elif name == "search_transactions":
        return _search(o, txns, str(args.get("text") or "")[:40], args.get("period") if args.get("period") in PERIODS else None), None
    elif name == "accounts":
        return _accounts(o), None
    else:
        raise ValueError(f"unknown tool {name}")
    return _respond(question, q, "llm", o, txns, hidden), q


def _numbers(text: str) -> set[str]:
    return {n.replace(",", "").rstrip(".") for n in NUM.findall(text or "")}


def run(question: str, o: dict, txns: list[dict], hidden: set[str], history: list[dict] | None = None, max_steps: int = 4) -> dict | None:
    """Answer with the model and tools, or None to let the rules answer instead."""
    if not ai.enabled():
        return None
    messages: list[dict] = [{"role": "system", "content": SYSTEM.format(today=o["as_of"], currency=o["currency"])}]
    for h in (history or [])[-6:]:
        if h.get("question") and h.get("answer"):
            messages += [{"role": "user", "content": str(h["question"])[:300]}, {"role": "assistant", "content": str(h["answer"])[:600]}]
    messages.append({"role": "user", "content": question})
    calls: list[tuple[str, dict, dict, Query | None]] = []
    allowed = _numbers(question) | {n for h in (history or []) for n in _numbers(str(h.get("answer", "")) + " " + str(h.get("question", "")))}
    for _ in range(max_steps):
        msg = ai.chat(messages, TOOLS)
        if msg is None:
            return None
        tool_calls = msg.get("tool_calls") or []
        if not tool_calls:
            text = (msg.get("content") or "").strip()
            if not text:
                return None
            primary = calls[-1] if calls else None
            if primary is None:
                # An answer with no tool behind it may carry no numbers at all.
                if _numbers(text):
                    return None
                return {"question": question, "intent": "help", "router": "llm", "currency": o["currency"], "as_of": o["as_of"], "headline": None,
                        "answer": text, "facts": [], "method": [], "transactions": [], "items": [], "suggestions": [], "followups": [], "tools": []}
            name, args, res, q = primary
            for _, _, r, _ in calls:
                allowed |= _numbers(json.dumps(_brief(r)))
            res = dict(res)
            if _numbers(text) <= allowed:
                res["answer"] = text
                res["checked"] = True
            else:
                res["checked"] = False  # the model's wording carried a number no tool produced; keep the calculation's own words
            res["router"] = "llm"
            res["tools"] = [{"name": n, "args": a} for n, a, _, _ in calls]
            res["method"] = list(res.get("method", [])) + [f"Ask called {', '.join(sorted({n for n, *_ in calls}))} to answer this."]
            res["followups"] = followups(q, res, o) if q else []
            return res
        messages.append({"role": "assistant", "content": msg.get("content") or "", "tool_calls": tool_calls})
        for tc in tool_calls[:4]:
            fn = tc.get("function", {})
            try:
                args = json.loads(fn.get("arguments") or "{}")
                res, q = _run_tool(fn.get("name", ""), args if isinstance(args, dict) else {}, question, o, txns, hidden)
                calls.append((fn.get("name", ""), args, res, q))
                content = json.dumps(_brief(res))
            except Exception as exc:  # a bad call is reported back to the model, not to the user
                content = json.dumps({"error": str(exc)[:200]})
            messages.append({"role": "tool", "tool_call_id": tc.get("id", ""), "content": content})
    return None
