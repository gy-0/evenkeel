import json
from datetime import date

import pytest

from plainsight import ai, ask, households, money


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
    script(monkeypatch, [call("net_worth"), {"content": "Your net worth is $1,234,567, nice."}])
    r = ask.answer("what am I worth", maya)
    assert r["router"] == "llm" and r["checked"] is False
    assert "1,234,567" not in r["answer"] and r["answer"].startswith("Your net worth is $")


def test_agent_can_combine_tools(maya, monkeypatch):
    bills = ask.answer("What bills are due in the next 7 days?", maya)
    afford = ask.answer("Can I afford $300 this week?", maya)
    safe = next(f["value"] for f in afford["facts"] if f["label"] == "Safe to spend")
    seen = script(monkeypatch, [{"content": "", "tool_calls": [call("upcoming_bills", days=7)["tool_calls"][0], call("can_afford", amount_dollars=300, days=7)["tool_calls"][0]]},
                                {"content": f"Yes. After {bills['headline']} in bills you'd still have {safe}, so $300 is fine."}])
    r = ask.answer("can I spend 300 this week given my bills?", maya)
    assert r["checked"] and {t["name"] for t in r["tools"]} == {"upcoming_bills", "can_afford"}
    assert len([m for m in seen[1] if m["role"] == "tool"]) == 2


def test_a_reply_without_tools_may_not_state_numbers(maya, monkeypatch):
    script(monkeypatch, [{"content": "You probably spend about $500 on food."}])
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
