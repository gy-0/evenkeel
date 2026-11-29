"""Ask Plainsight: the one entry point for a question.

Picks the route and nothing else: "remember that…" becomes a save proposal (memory.py); with a language model, the
tool-calling agent answers (agent.py); otherwise, or if the agent gives up, the deterministic rules answer
(rules.py). Every number comes from the same calculations either way.

Sits above `agent` and `rules`; neither imports this module.
"""
from __future__ import annotations

from .brand import BRAND

from . import agent, ai
from . import memory as mem
from .rules import respond, chinese, followups, parse_llm, parse_rules


def answer(question: str, o: dict, hidden: list[str] | None = None, history: list[dict] | None = None, use_llm: bool = True,
           memory: list[dict] | None = None, plus: bool = True) -> dict:
    """Answer one question from an overview dict (overview.build output).

    With a language model configured, the tool-calling agent answers; if it fails, the model only routes the
    question; without a model, rules do. Every number comes from the same calculations either way.
    `memory` is the list the user asked Plainsight to remember (visible and editable, see memory.py).
    `plus` is whether Plus features are open for this ask. The caller decides: a member on the free plan
    loses the projection engine only once billing is on sale and they haven't subscribed; the demo never gates.
    """

    # "Remember that…" isn't a money question: it produces a save proposal, never a lookup.
    fact = mem.remember_fact(question)
    if fact and mem.storable_fact(fact) is None:
        # A password or an account or ID number is never proposed, never echoed back and never sent on to a model.
        zh = chinese(question)
        return {"question": question, "intent": "remember", "router": "rules", "currency": o["currency"], "as_of": o["as_of"],
                "headline": "这条我不会记" if zh else "I won't remember that",
                "answer": mem.SECRET_REFUSAL_ZH if zh else mem.SECRET_REFUSAL,
                "facts": [], "method": ["Memory is only ever what you ask to be remembered; passwords and account or ID numbers are never kept."],
                "transactions": [], "items": [], "suggestions": [], "widgets": [],
                "followups": (["我现在能放心花多少？", "未来两周有什么账单？"] if zh else
                              ["How much can I safely spend?", "What bills are due in the next 2 weeks?"])}
    if fact:
        zh = chinese(question)
        dup = fact.lower() in {str(m.get("text", "")).lower() for m in (memory or [])}
        if zh:
            answer_text = (f"这条已经在我的记忆里了。你可以在「记得的事」里看到和修改它：{fact}" if dup
                           else f"{fact}——确认后我会记住它，之后的回答会考虑进去。随时可以在「记得的事」里改或删。")
        else:
            answer_text = (f"That's already in my memory. You can see or change it under “Things {BRAND} remembers”." if dup
                           else f"“{fact}” — confirm and I'll remember it and take it into account in later answers. You can see, edit or delete it anytime under “Things {BRAND} remembers”.")
        return {"question": question, "intent": "remember", "router": "rules", "currency": o["currency"], "as_of": o["as_of"],
                "headline": ("已记住了" if zh else "Already remembered") if dup else ("确认后，我会记住" if zh else "I'll remember — once you confirm"),
                "answer": answer_text,
                "facts": [], "method": ["Memory is only ever what you ask to be remembered; nothing is inferred or stored silently."],
                "transactions": [], "items": [], "suggestions": [], "widgets": [],
                "memory": {"fact": fact, "duplicate": dup},
                "followups": (["我现在能放心花多少？", "未来两周有什么账单？"] if zh else
                              ["How much can I safely spend?", "What bills are due in the next 2 weeks?"])}

    cur = o["currency"]
    home_ids = {a["id"] for a in o["accounts"] if a["currency"] == cur}
    txns = [t for t in o["transactions"] if t.get("currency", cur if t["account_id"] in home_ids else None) == cur]
    incomplete = o.get("balance_coverage", {}).get("status") in ("partial", "unavailable")
    # The same gate as saving: an entry that looks like a secret (kept on a visitor's device, or saved before the gate
    # existed) stays where the user put it, but is never passed to a model or quoted back in an answer.
    memories = [m["text"] for m in (memory or []) if isinstance(m, dict) and m.get("text") and mem.storable_fact(m["text"])][:20]
    router = "rules"
    q = None
    gated_plus = not plus
    is_plus_user = plus
    if not incomplete and use_llm and ai.enabled():
        res = agent.run(question, o, txns, set(hidden or []), history, memory=memories)
        if res is not None:
            if res.get("intent") == "what_if" and gated_plus and not is_plus_user:
                pass  # fall through to the gate below, which reuses the same honest answer
            else:
                return res
        q = parse_llm(question, txns)
        router = "llm" if q else "rules"
    q = q or parse_rules(question, txns)
    # Balance-sensitive tools cannot present a subtotal as a complete answer. The
    # deterministic ledger tools still work, without a model picking a different tool.
    if incomplete and q.intent not in ("spending", "income", "cash_flow", "bills", "subscriptions", "top_categories", "deposit_pattern", "readonly"):
        zh = chinese(question)
        return {"question": question, "intent": q.intent, "router": router, "currency": cur, "as_of": o["as_of"],
                "headline": "账户余额不完整" if zh else "Account balances are incomplete",
                "answer": ("银行未提供部分账户的余额或币种。你仍可查看已收到的交易。" if zh else
                           "Your bank hasn’t reported a balance or currency for every account. You can still review the transactions it sent."),
                "facts": [], "method": [], "transactions": [], "items": [], "suggestions": [], "widgets": [], "followups": []}
    if q.intent == "what_if" and gated_plus and not is_plus_user:
        zh = chinese(question)
        return {"question": question, "intent": "what_if", "router": router, "currency": o["currency"], "as_of": o["as_of"],
                "headline": "模拟推演属于 Plus" if zh else "What-if projections are part of Plus",
                "answer": ("Plus 的 24 个月推演引擎会算清这笔变化对你现金的每一步影响——包括最低点出现在哪个月。免费计划里，你仍然可以问我现在能放心花多少。"
                           if zh else
                           "Plus runs the 24-month projection engine: exactly how this change moves your cash, month by month, including where the low point lands. On the free plan I can still tell you what's safe to spend today."),
                "facts": [], "method": [], "transactions": [], "items": [], "suggestions": [], "widgets": [],
                "plus_gate": "what_if",
                "followups": (["我现在能放心花多少？"] if zh else ["How much can I safely spend?"])}
    res = respond(question, q, router, o, txns, set(hidden or []))
    # Memory is context for judgement, never input to a calculation. In a rules answer nothing computes with it,
    # so it is never implied that it changed the figure; for decisions that live context genuinely bears on, the
    # facts you asked to be kept are surfaced beside the arithmetic as a note to you — framed as yours to weigh.
    if q.intent in ("afford", "health") and memories:
        # The note names at most the first couple of facts — a decision note, not a memory dump.
        shown = memories[:2] if q.intent == "health" else memories[:3]
        zh = chinese(question)
        note = (f"你让它记住的事，做决定时别忘了：{('；'.join(shown))}。数字没有因此改变——值不值得，由你判断。"
                if zh else
                f"While you decide, keep in mind what you asked me to remember: {'; '.join(shown)}. The number doesn't change — whether it's worth it is your call.")
        res["memory_note"] = {"facts": shown, "text": note}
    res["widgets"] = res["widgets"][:3]
    res["followups"] = followups(q, res, o)
    return res
