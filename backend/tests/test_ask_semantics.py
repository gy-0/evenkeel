"""Semantic evals for Ask: not only "is every number one a tool produced" but "is it the number this question needs".

Each row is a household, a question and what a correct answer must say. The rules answer every row; the agent tests
stub the model (no real model is ever called) and check that a reply quoting the wrong tool number is refused.
"""
import json
from datetime import date

import pytest

from plainsight import agent, ai, ask, households, money
from plainsight.explain import money as fmt

AS_OF = date(2026, 11, 26)


@pytest.fixture(scope="module")
def homes() -> dict:
    out = {}
    for pid in ("maya", "diego", "priya"):
        h = households.build(pid, AS_OF)
        out[pid] = money.overview(h["accounts"], h["transactions"], h["institutions"], h["currency"], h["as_of"])
    return out


@pytest.fixture(autouse=True)
def no_llm(monkeypatch):
    monkeypatch.delenv("PLAINSIGHT_LLM_API_KEY", raising=False)
    monkeypatch.delenv("DEEPSEEK_API_KEY", raising=False)


# (question, language, what it asks for): "safe" = the safe-to-spend number; "safe_tax" = the same, and it must say
# what tax was set aside (or that none was); "purchase" = a verdict weighed against the safe number.
EVALS = [
    ("How much can I spend?", "en", "safe"),
    ("How much can I safely spend until I get paid?", "en", "safe"),
    ("What's my free to spend?", "en", "safe"),
    ("How much is left after taxes?", "en", "safe_tax"),
    ("after tax, how much money do I have left?", "en", "safe_tax"),
    ("Can I afford $3000?", "en", "purchase"),
    ("Should I buy a $3,000 laptop?", "en", "purchase"),
    ("我能放心花多少？", "zh", "safe"),
    ("我现在能花多少钱？", "zh", "safe"),
    ("我下个月交完税还剩多少钱？", "zh", "safe_tax"),
    ("税后还剩多少？", "zh", "safe_tax"),
    ("我能买 3000 刀的电脑吗？", "zh", "purchase"),
    ("3000 美元的东西现在适合买吗？", "zh", "purchase"),
]


@pytest.mark.parametrize("pid", ["maya", "diego", "priya"])
@pytest.mark.parametrize("question,lang,kind", EVALS)
def test_rules_quote_the_safe_number(homes, pid, question, lang, kind):
    o = homes[pid]
    s = o["cash"]["safe"]
    m = lambda c: fmt(c, o["currency"])  # noqa: E731
    r = ask.answer(question, o, use_llm=False)
    assert r["intent"] == "afford", question
    until = ask.zh_day(date.fromisoformat(s["until"])) + "前能放心花" if lang == "zh" else f"Safe to spend until {ask._day(s['until'])}"
    assert {"label": until, "value": m(s["cents"])} in r["facts"]
    assert ask.chinese(r["answer"]) == (lang == "zh")
    if kind in ("safe", "safe_tax"):
        assert r["headline"] == m(s["cents"]) and m(s["cents"]) in r["answer"]
        assert m(s["cash_cents"]) in r["answer"] and m(s["bills_cents"]) in r["answer"] and m(s["cushion_cents"]) in r["answer"]
        # Never the old composition: cash minus bills offered as what's spendable.
        assert m(s["cash_cents"] - s["bills_cents"]) not in r["answer"]
    if kind == "safe_tax":
        if s["self_employed"]:
            assert m(s["tax_cents"]) in r["answer"]
            assert ("扣完税" in r["answer"]) if lang == "zh" else ("after tax" in r["answer"])
        else:
            assert ("没有预留税款" in r["answer"]) if lang == "zh" else ("No tax is set aside" in r["answer"])
    if kind == "purchase":
        assert r["verdict"] in ("no", "tight", "stretch", "big", "splurge", "yes", "comfortable")
        amount = 300_000
        room = s["cash_cents"] - s["bills_cents"] - s["tax_cents"]
        expected = "no" if amount > s["cash_cents"] else "tight" if amount > room else "stretch" if amount > s["cents"] else None
        if expected:
            assert r["verdict"] == expected
        else:
            assert r["verdict"] not in ("no", "tight", "stretch")


def test_after_tax_answer_without_self_employment_says_no_tax_is_set_aside(homes):
    h = households.build("maya", AS_OF)
    o = money.overview(h["accounts"], h["transactions"], h["institutions"], h["currency"], h["as_of"], settings={"tax": {"self_employed": False}})
    s = o["cash"]["safe"]
    en = ask.answer("How much is left after taxes?", o, use_llm=False)
    zh = ask.answer("我下个月交完税还剩多少钱？", o, use_llm=False)
    assert s["tax_cents"] == 0 and "No tax is set aside" in en["answer"] and "没有预留税款" in zh["answer"]
    assert en["headline"] == zh["headline"] == fmt(s["cents"], "USD")
    assert not any("Tax set aside" in f["label"] for f in en["facts"]) and not any("预留税款" in f["label"] for f in zh["facts"])


def test_provisional_numbers_say_so_in_both_languages():
    accounts = [{"id": "c", "name": "Checking", "mask": "1", "type": "depository", "subtype": "checking", "balance_cents": 200_000,
                 "available_cents": 200_000, "currency": "USD", "institution_id": "b"}]
    txns = [{"id": "t1", "account_id": "c", "date": "2026-11-10", "name": "MAPLE PROPERTIES RENT", "merchant": None, "amount_cents": -90_000,
             "category": "RENT_AND_UTILITIES", "subcategory": None, "pending": False}]
    o = money.overview(accounts, txns, [{"id": "b", "name": "Bank"}], "USD", AS_OF)
    assert o["cash"]["safe"]["provisional"]
    assert "Provisional:" in ask.answer("How much can I spend?", o, use_llm=False)["answer"]
    assert "暂定" in ask.answer("我能放心花多少？", o, use_llm=False)["answer"]


def test_followups_are_answerable_in_the_same_language(homes):
    o = homes["maya"]
    for q in ("How much can I spend?", "Can I afford $3000?", "我能放心花多少？", "我能买 3000 刀的电脑吗？"):
        fus = ask.answer(q, o, use_llm=False)["followups"]
        assert fus and all(ask.chinese(f) == ask.chinese(q) for f in fus)
        for f in fus:
            assert ask.answer(f, o, use_llm=False)["intent"] != "help", f


# --- the agent -----------------------------------------------------------------------------------------------------

def script(monkeypatch, replies):
    seen = []

    def chat(messages, tools=None, **kw):
        seen.append(messages)
        return replies[len(seen) - 1]

    monkeypatch.setenv("PLAINSIGHT_LLM_API_KEY", "test")
    monkeypatch.setattr(ai, "chat", chat)
    monkeypatch.setattr(ai, "chat_json", lambda *a, **k: None)
    return seen


def call(name, **args):
    return {"content": "", "tool_calls": [{"id": f"c-{name}", "type": "function", "function": {"name": name, "arguments": json.dumps(args)}}]}


def test_system_prompt_defines_the_terms():
    assert "safe to spend" in agent.SYSTEM and "能放心花" in agent.SYSTEM and "Tax set aside" in agent.SYSTEM
    names = [t["function"]["name"] for t in agent.TOOLS]
    assert "safe_to_spend" in names


def test_safe_to_spend_tool_returns_every_part(homes, monkeypatch):
    o = homes["maya"]
    s = o["cash"]["safe"]
    m = lambda c: fmt(c, "USD")  # noqa: E731
    seen = script(monkeypatch, [call("safe_to_spend"), {"content": json.dumps({"headline": m(s["cents"]), "answer": f"交完税后到{ask.zh_day(date.fromisoformat(s['until']))}前能放心花 {m(s['cents'])}，税款已留好 {m(s['tax_cents'])}。"})}])
    r = ask.answer("我下个月交完税还剩多少钱？", o)
    tool = seen[1][-1]["content"]
    for part in ("cash_cents", "bills_cents", "tax_cents", "cushion_cents", "cents"):
        assert m(s[part]) in tool, part
    assert "amount_cents" not in tool and "_cents" not in tool
    assert r["checked"] and r["intent"] == "afford" and r["headline"] == m(s["cents"]) and r["tools"][0]["name"] == "safe_to_spend"


def test_after_tax_reply_quoting_cash_is_refused(homes, monkeypatch):
    """The live bug: "交完税约剩 $27,787" quoted a real tool number (cash) as the after-tax figure."""
    o = homes["maya"]
    s = o["cash"]["safe"]
    cash = fmt(o["cash"]["available_cents"], "USD")
    wrong = {"content": json.dumps({"headline": f"交完税约剩 {cash}", "answer": f"已经把税款算进去了，交完税约剩 {cash}。"})}
    seen = script(monkeypatch, [call("cash"), wrong, wrong])
    r = ask.answer("我下个月交完税还剩多少钱？", o)
    assert "safe_to_spend" in seen[2][-1]["content"]  # told once which figure the question needs
    assert r["checked"] is False and r["intent"] == "afford"
    assert r["headline"] == fmt(s["cents"], "USD") and cash not in r["headline"]
    assert ask.chinese(r["answer"]) and fmt(s["tax_cents"], "USD") in r["answer"]


def test_after_tax_reply_is_kept_once_corrected(homes, monkeypatch):
    o = homes["diego"]
    s = o["cash"]["safe"]
    cash = fmt(o["cash"]["available_cents"], "USD")
    right = fmt(s["cents"], "USD")
    script(monkeypatch, [call("cash"), {"content": f"After taxes you have {cash} left."}, call("safe_to_spend"),
                         {"content": json.dumps({"headline": right, "answer": f"After bills, the {fmt(s['tax_cents'], 'USD')} set aside for tax and your cushion, {right} is safe to spend."})}])
    r = ask.answer("How much is left after taxes?", o)
    assert r["checked"] and r["headline"] == right and right in r["answer"]


def test_purchase_questions_are_not_forced_to_quote_the_safe_number(homes, monkeypatch):
    o = homes["maya"]
    afford = ask.answer("Can I afford $300 this week?", o, use_llm=False)
    script(monkeypatch, [call("can_afford", amount_dollars=300), {"content": json.dumps({"headline": afford["headline"], "answer": "Yes, $300 fits comfortably."})}])
    r = ask.answer("Can I afford $300 this week?", o)
    assert r["checked"] and r["intent"] == "afford"


def test_no_tool_offers_cash_minus_bills_as_spendable(homes):
    """Whatever the model calls, cash minus bills never appears as a spendable figure."""
    for o in homes.values():
        s = o["cash"]["safe"]
        bad = fmt(s["cash_cents"] - s["bills_cents"], o["currency"])
        txns = [t for t in o["transactions"] if t["account_id"] in {a["id"] for a in o["accounts"] if a["currency"] == o["currency"]}]
        for name, args in (("safe_to_spend", {}), ("cash", {}), ("can_afford", {"amount_dollars": 3000}), ("can_afford", {})):
            res, _ = agent._run_tool(name, args, "q", o, txns, set())
            assert bad not in json.dumps(agent._brief(res), ensure_ascii=False), (name, args)
