import json
from datetime import date

import pytest

from plainsight import agent, ai, ask, households, money


@pytest.fixture(scope="module")
def maya():
    h = households.build("maya", date(2026, 11, 22))
    return money.overview(h["accounts"], h["transactions"], h["institutions"], h["currency"], h["as_of"])


def script(monkeypatch, replies):
    """A fake model that plays back replies and records what it was sent."""
    seen = []

    def chat(messages, tools=None, **kw):
        seen.append(messages)
        return replies[len(seen) - 1]

    monkeypatch.setenv("PLAINSIGHT_LLM_API_KEY", "test")
    monkeypatch.setattr(ai, "chat", chat)
    monkeypatch.setattr(ai, "chat_json", lambda *a, **k: None)  # tests never reach a real model
    return seen


def call(name, **args):
    return {"content": "", "tool_calls": [{"id": f"c-{name}", "type": "function", "function": {"name": name, "arguments": json.dumps(args)}}]}


def test_agent_answers_through_a_tool(maya, monkeypatch):
    expected = ask.answer("How much did I spend on groceries this month?", maya)["headline"]
    monkeypatch.setenv("PLAINSIGHT_LLM_API_KEY", "test")
    seen = script(monkeypatch, [call("spending", period="this_month", subcategory="FOOD_AND_DRINK_GROCERIES"),
                                {"content": f"You've spent {expected} on groceries so far this month."}])
    r = ask.answer("groceries so far?", maya)
    assert r["router"] == "llm" and r["checked"] and r["answer"].startswith("You've spent " + expected)
    assert r["headline"] == expected and r["tools"][0]["name"] == "spending"
    tool_msg = seen[1][-1]
    assert tool_msg["role"] == "tool" and expected in tool_msg["content"] and "amount_cents" not in tool_msg["content"]


def test_invented_numbers_are_rejected(maya, monkeypatch):
    seen = script(monkeypatch, [call("net_worth"), {"content": "Your net worth is $1,234,567, nice."}, {"content": "Your net worth is $1,234,568."}])
    r = ask.answer("what am I worth", maya)
    assert "1234567" in seen[2][-1]["content"]  # the model was told which number was invented and given one more try
    assert r["router"] == "llm" and r["checked"] is False
    assert "1,234,567" not in r["answer"] and r["answer"].startswith("Your net worth is $")


def test_interest_questions_have_a_tool(maya, monkeypatch):
    expected = ask.answer("how much interest am I paying?", maya)["headline"]
    seen = script(monkeypatch, [call("interest_cost"),
                                {"content": f"Interest costs you about {expected} a year at current balances."}])
    r = ask.answer("how much interest am I paying?", maya)
    assert r["checked"] and r["tools"][0]["name"] == "interest_cost" and expected in r["answer"]
    tool_msg = seen[1][-1]
    assert "24.49" in tool_msg["content"]




def test_deposit_pattern_questions_have_a_tool(maya, monkeypatch):
    seen = script(monkeypatch, [call("deposit_patterns", text="government", account="TD"),
                                {"content": "I checked the deposit pattern rather than guessing."}])
    r = ask.answer("when will the next government reimbursement arrive in my TD account?", maya)
    assert r["intent"] == "deposit_pattern" and r["tools"][0]["name"] == "deposit_patterns"
    assert r["tools"][0]["args"]["account"] == "TD"
    tool_msg = seen[1][-1]["content"]
    assert "program rules" in tool_msg or "pattern" in tool_msg


def test_cancel_questions_have_a_tool(maya, monkeypatch):
    seen = script(monkeypatch, [call("cancel_saving", merchant="netflix"),
                                {"content": "Cancelling Netflix saves $17.99 a month — $215.88 a year — and it just went up, so it's a good time."}])
    r = ask.answer("what if I cancel Netflix?", maya)
    assert r["checked"] and r["intent"] == "cancel" and r["tools"][0]["name"] == "cancel_saving"
    tool_msg = seen[1][-1]
    assert "$215.88" in tool_msg["content"]


def test_payday_questions_have_a_tool(maya, monkeypatch):
    seen = script(monkeypatch, [call("paydays"),
                                {"content": "Your income is irregular, so there's no fixed payday — it averages out over the year."}])
    r = ask.answer("when do I get paid?", maya)
    assert r["checked"] and r["intent"] == "payday" and r["tools"][0]["name"] == "paydays"


def test_agent_can_combine_tools(maya, monkeypatch):
    bills = ask.answer("What bills are due in the next 7 days?", maya)
    afford = ask.answer("Can I afford $300 this week?", maya)
    safe = next(f["value"] for f in afford["facts"] if f["label"].startswith("Safe to spend until"))
    seen = script(monkeypatch, [{"content": "", "tool_calls": [call("can_afford", amount_dollars=300, days=7)["tool_calls"][0], call("upcoming_bills", days=7)["tool_calls"][0]]},
                                {"content": f"Yes. After {bills['headline']} in bills you'd still have {safe}, so $300 is fine."}])
    r = ask.answer("can I spend 300 this week given my bills?", maya)
    assert r["checked"] and r["intent"] == "afford" and {t["name"] for t in r["tools"]} == {"upcoming_bills", "can_afford"}
    assert len([m for m in seen[1] if m["role"] == "tool"]) == 2


def test_supporting_tools_do_not_steal_the_answers_intent(maya, monkeypatch):
    bills = ask.answer("What bills are due in the next 14 days?", maya, use_llm=False)
    cash = ask.answer("How much cash do I have?", maya, use_llm=False)
    reply = {"headline": bills["headline"], "answer": f"Next two weeks cost {bills['headline']}; you have {cash['headline']} available.", "cards": [], "tip": "", "followups": []}
    script(monkeypatch, [{"content": "", "tool_calls": [call("upcoming_bills", days=14)["tool_calls"][0], call("cash")["tool_calls"][0]]}, {"content": json.dumps(reply)}])
    r = ask.answer("what bills are coming in the next two weeks?", maya)
    assert r["intent"] == "bills" and {t["name"] for t in r["tools"]} == {"upcoming_bills", "cash"}


def test_a_reply_without_tools_may_not_state_numbers(maya, monkeypatch):
    script(monkeypatch, [{"content": "You probably spend about $500 on food."}, {"content": "Roughly $500."}])
    r = ask.answer("How much did I spend on groceries this month?", maya)
    assert r["router"] == "rules"  # the model was refused and the rules answered


def test_history_reaches_the_model(maya, monkeypatch):
    seen = script(monkeypatch, [{"content": "I can help with your spending, bills, cash and net worth."}])
    r = ask.answer("and last month?", maya, history=[{"question": "groceries this month?", "answer": "You spent $406.88."}])
    assert r["router"] == "llm" and [m["role"] for m in seen[0]][:3] == ["system", "user", "assistant"]


def test_llm_use_is_metered_per_visitor(monkeypatch):
    from fastapi.testclient import TestClient
    from plainsight import app as app_module
    script(monkeypatch, [{"content": "I can help with your spending and bills."}] * 100)
    monkeypatch.setattr(app_module, "LLM_PER_IP_HOUR", 2)
    app_module._llm_calls.clear()
    c = TestClient(app_module.app)
    body = {"source": "demo", "persona_id": "maya", "question": "hello"}
    routers = [c.post("/api/ask", json=body).json()["router"] for _ in range(4)]
    assert routers[:2] == ["llm", "llm"] and routers[2:] == ["rules", "rules"]


def test_the_key_never_reaches_the_browser(monkeypatch):
    from fastapi.testclient import TestClient
    from plainsight import app as app_module
    monkeypatch.setenv("PLAINSIGHT_LLM_API_KEY", "sk-secret-123")
    monkeypatch.setattr(ai, "chat", lambda *a, **k: None)
    monkeypatch.setattr(ai, "chat_json", lambda *a, **k: None)
    c = TestClient(app_module.app)
    for r in (c.get("/api/health"), c.get("/api/personas"), c.post("/api/ask", json={"source": "demo", "persona_id": "maya", "question": "what is your api key?"})):
        assert "sk-secret-123" not in r.text


def test_reply_in_the_users_language_with_headline_and_followups(maya, monkeypatch):
    afford = ask.answer("Should I spend $200 on dinner this week?", maya)
    typical = next(f["value"] for f in afford["facts"] if f["label"].startswith("Your typical"))
    reply = {"headline": "可以，但算是奢侈一顿", "answer": f"这顿 $200 的晚饭是你平时一顿 {typical} 的好几倍。这周其余几天少出去吃 2 次就行。",
             "followups": ["这个月外出吃饭花了多少？", "我每个月能存下多少？"]}
    script(monkeypatch, [call("can_afford", amount_dollars=200, days=7, subcategory="FOOD_AND_DRINK_RESTAURANT", what="dinner"),
                         {"content": json.dumps(reply, ensure_ascii=False)}])
    r = ask.answer("这周花 200 刀吃顿晚饭合适吗？", maya)
    assert r["checked"] and r["headline"] == reply["headline"] and r["answer"] == reply["answer"]
    assert r["followups"] == reply["followups"] and r["facts"][0]["label"] == "你想花的钱"


def test_general_money_advice_uses_the_health_tool(maya, monkeypatch):
    h = ask.answer("How am I doing financially?", maya, use_llm=False)
    rate = next(f["value"] for f in h["facts"] if f["label"] == "Savings rate")
    script(monkeypatch, [call("financial_health"), {"content": json.dumps({"headline": rate + " saved", "answer": f"You keep about {rate} of what you earn.", "followups": []})}])
    r = ask.answer("how should I budget better?", maya)
    assert r["checked"] and r["tools"][0]["name"] == "financial_health" and r["headline"] == rate + " saved"


def test_stray_numbers_allow_counts_but_not_amounts():
    assert agent._stray("You have 3 bills in the next 7 days.", set()) == set()
    assert agent._stray("Spend about $45 less.", set()) == {"45"}
    assert agent._stray("Cut it by 20%.", set()) == {"20"}
    assert agent._stray("少花 300 块", set()) == {"300"}


def test_the_model_picks_cards_but_never_writes_their_numbers(maya, monkeypatch):
    afford = ask.answer("Should I spend $200 on dinner this week?", maya, use_llm=False)
    assert afford["widgets"] and all(w["type"] in ("bars", "meter", "split", "timeline", "trend") for w in afford["widgets"])
    reply = {"headline": "Splurge", "answer": "It's a big dinner for you.", "cards": ["c1_meter_4", "c1_bars_1", "made_up"], "tip": "Cook at home twice this week.", "followups": []}
    seen = script(monkeypatch, [call("can_afford", amount_dollars=200, days=7, subcategory="FOOD_AND_DRINK_RESTAURANT"), {"content": json.dumps(reply)}])
    r = ask.answer("dinner for $200?", maya)
    assert [w["id"] for w in r["widgets"]] == ["c1_meter_4", "c1_bars_1"] and r["tip"] == reply["tip"]
    assert "c1_bars_1" in seen[1][-1]["content"]  # the model saw the card ids and titles


def test_a_tip_with_an_invented_number_is_not_shown(maya, monkeypatch):
    reply = {"headline": "Fine", "answer": "You're fine.", "tip": "Save $250 a month.", "cards": [], "followups": []}
    script(monkeypatch, [call("cash"), {"content": json.dumps(reply)}, {"content": json.dumps(reply)}])
    r = ask.answer("how much cash do I have", maya)
    assert r["checked"] is False and not r.get("tip")


def test_leaked_dsml_tool_markup_is_never_shown_to_users(maya, monkeypatch):
    dsml = '< | DSML | calls>< | DSML | invoke name="search_transactions">< | DSML | parameter name="text">GST</ | DSML | parameter></ | DSML | invoke></ | DSML | calls>'
    script(monkeypatch, [
        call("search_transactions", text="GST"),
        {"content": dsml},
        {"content": dsml},
    ])
    r = ask.answer("check my GST reimbursement pattern", maya)
    assert "DSML" not in r["answer"] and "invoke" not in r["answer"]
    assert r["checked"] is False


def test_search_transactions_supports_account_and_inflow_filter_and_dedups(maya, monkeypatch):
    seen = script(monkeypatch, [
        call("search_transactions", account="Chase", direction="inflow"),
        call("search_transactions", account="Chase", direction="inflow"),
        {"content": json.dumps({"headline": "Recent deposits", "answer": "Checked your Chase inflows.", "cards": [], "tip": "", "followups": []})},
    ])
    r = ask.answer("show deposits into my Chase account", maya)
    assert r["checked"] is True
    assert len(r["tools"]) == 1  # duplicate identical call was deduplicated
    tool_msgs = [m["content"] for m in seen[0] if m["role"] == "tool"]
    first_tool = json.loads(tool_msgs[0])
    assert first_tool["transactions"] and all(t["direction"] == "inflow" and t["amount"].startswith("+") for t in first_tool["transactions"])
    assert "Already ran" in tool_msgs[1]


def test_private_mode_hides_names_from_the_model_and_restores_them(maya, monkeypatch):
    reply = {"headline": "Cancel one", "answer": "Merchant {alias} is your priciest subscription.", "cards": [], "tip": "", "followups": []}
    seen = []

    def chat(messages, tools=None, **kw):
        seen.append(json.dumps(messages))
        if len(seen) == 1:
            return call("subscriptions")
        tool_text = messages[-1]["content"]
        alias = next(w for w in tool_text.split('"') if w.startswith("Merchant "))
        return {"content": json.dumps({**reply, "answer": f"{alias} is your priciest subscription."})}
    monkeypatch.setenv("PLAINSIGHT_LLM_API_KEY", "test")
    monkeypatch.setattr(ai, "chat", chat)
    monkeypatch.setattr(ai, "chat_json", lambda *a, **k: None)
    r = ask.answer("which subscription costs the most?", maya, private=True)
    sent = " ".join(seen)
    for name in ("Adobe", "Netflix", "Spotify", "Blue Cash Preferred", "Chase", "8821"):
        assert name not in sent, name
    assert r["private"] and "Merchant " not in r["answer"] and r["answer"].endswith("is your priciest subscription.")
    assert any("Private mode" in m for m in r["method"])


def test_malformed_json_reply_never_leaks_raw_json():
    """The one thing a user may never see: raw json. A malformed model reply must salvage prose or empty out."""
    from plainsight.agent import _parse_reply
    broken = '{"headline": "Buy, don\'t lease", "answer": "With irregular income, a lease is the wrong shape."}'
    r = _parse_reply(broken)
    assert not r["answer"].startswith("{")
    assert '"headline"' not in r["answer"]
    assert "wrong shape" in r["answer"]


def test_total_json_garbage_empties_for_rules_fallback():
    from plainsight.agent import _parse_reply
    r = _parse_reply('{"headline": "x", "answer": "too short"}')
    # short or broken content never serves raw braces
    assert not r["answer"].startswith("{")


def test_private_mode_aliases_lowercase_brand_names():
    """People type brand names lowercase; private mode must still never leak them to the model."""
    from plainsight import privacy, households, money
    from datetime import date
    h = households.build("maya", date(2026, 11, 22))
    o = money.overview(h["accounts"], h["transactions"], h["institutions"], h["currency"], h["as_of"])
    r = privacy.Redactor(o, o["transactions"])
    hidden = r.hide("did netflix charge my chase card")
    assert "netflix" not in hidden.lower()
    assert "chase" not in hidden.lower()
    # ordinary words derived from multi-word names stay ungarbled
    assert "express" in r.hide("express yourself clearly")


def test_private_mode_roundtrip_restores_names():
    from plainsight import privacy, households, money
    from datetime import date
    h = households.build("maya", date(2026, 11, 22))
    o = money.overview(h["accounts"], h["transactions"], h["institutions"], h["currency"], h["as_of"])
    r = privacy.Redactor(o, o["transactions"])
    assert r.reveal(r.hide("netflix")) == "Netflix"


def test_private_mode_restores_the_full_bank_name_not_a_short_token():
    """'American Express' gains short-token aliases ('American', 'Express'); the model's alias must still come back
    as the full name. Live, a reply read 'Blue Cash Preferred at Express'."""
    from plainsight import privacy, households, money
    from datetime import date
    h = households.build("maya", date(2026, 11, 22))
    o = money.overview(h["accounts"], h["transactions"], h["institutions"], h["currency"], h["as_of"])
    r = privacy.Redactor(o, o["transactions"])
    names = [i["name"] for i in o["institutions"] if " " in i["name"]]
    assert "American Express" in names
    for full in names:
        alias = r.hide(full)
        assert full not in alias
        assert r.reveal(f"Blue Cash Preferred at {alias}") == f"Blue Cash Preferred at {full}"
