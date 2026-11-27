"""The memory behind "Plainsight remembers you": user-stated facts only, visible and editable, never inferred."""
from datetime import date

import pytest

from plainsight import agent, ask, households, memory, money
from plainsight.memory import clean_fact, clean_list, remember_fact


def build(persona):
    h = households.build(persona, date(2026, 11, 26))
    return money.overview(h["accounts"], h["transactions"], h["institutions"], h["currency"], h["as_of"])


def test_clean_fact_shape():
    assert clean_fact("  I'm  moving   to Austin in June.  ") == "I'm moving to Austin in June"
    assert clean_fact("ab") is None          # too short to be a fact
    assert clean_fact(None) is None
    assert clean_fact("x" * 200) is None     # one short line, capped


def test_remember_fact_parses_en_and_zh():
    assert remember_fact("remember that I get paid weekly") == "I get paid weekly"
    assert remember_fact("Please remember: my rent is due on the 1st") == "my rent is due on the 1st"
    # the chinese memory commands: without these a whole language had no memory at all
    assert remember_fact("记一下我要搬家了") == "我要搬家了"
    assert remember_fact("记住我三月份要生孩子") == "我三月份要生孩子"
    assert remember_fact("帮我记住房租12月涨到2200") == "房租12月涨到2200"
    assert remember_fact("别忘了孩子明年上学") == "孩子明年上学"
    assert remember_fact("记得我每周五给妈转账") == "我每周五给妈转账"
    assert remember_fact("记住我三月份要搬家") == "我三月份要搬家"
    assert remember_fact("帮我记住：房租每月1号交") == "房租每月1号交"
    assert remember_fact("how much did I spend on groceries?") is None
    assert remember_fact("note") is None     # no fact content


def test_clean_list_validates_and_dedupes():
    items = clean_list([{"id": "a", "text": "one fact"}, {"id": "b", "text": "one fact"}, {"id": "", "text": "no id"},
                        "junk", {"id": "c", "text": "two fact"}])
    assert [m["text"] for m in items] == ["one fact", "two fact"]


def test_secretish_text_is_flagged():
    assert memory.looks_secret("my SSN is 123-45-6789")
    assert memory.looks_secret("银行卡密码 888888")
    assert not memory.looks_secret("I'm moving to Austin in June")


def _answer(question, o, **kw):
    return ask.answer(question, o, use_llm=False, **kw)


def test_remember_message_produces_proposal_not_lookup():
    o = build("maya")
    res = _answer("remember that I'm expecting a baby in March", o)
    assert res["intent"] == "remember"
    assert res["memory"]["fact"] == "I'm expecting a baby in March"
    assert res["memory"]["duplicate"] is False
    assert not res["transactions"]          # it is never mistaken for a money lookup
    assert "confirmation" in res["answer"] or "confirm" in res["answer"]


def test_duplicate_is_named():
    o = build("maya")
    res = _answer("remember that I'm expecting a baby in March", o,
                  memory=[{"id": "x", "text": "I'm expecting a baby in March"}])
    assert res["memory"]["duplicate"] is True
    assert "already" in res["answer"].lower()


def test_zh_remember_answers_in_chinese():
    o = build("maya")
    res = _answer("记住我每个月15号还房贷", o)
    assert res["intent"] == "remember"
    assert "确认" in res["answer"]


def test_secret_never_saved_by_tool():
    o = build("maya")
    with pytest.raises(ValueError):
        agent._run_tool("remember", {"fact": "my password is hunter22"}, "q", o, o["transactions"], set())


def test_remember_tool_produces_confirmable_proposal():
    o = build("maya")
    res, q = agent._run_tool("remember", {"fact": "I'm expecting a baby in March"}, "q", o, o["transactions"], set())
    assert res["memory"]["fact"] == "I'm expecting a baby in March"
    assert q is None                     # remembering never hijacks the intent of a money question


def test_memory_is_aliased_in_private_mode():
    from plainsight.privacy import Redactor
    o = build("maya")
    red = Redactor(o, o["transactions"])
    hidden = red.hide("I shop at Whole Foods every week")
    assert "Whole Foods" not in hidden or "Whole Foods" not in red.forward
    # whatever the fact contains, reveal round-trips aliases back
    assert red.reveal(red.hide("x")) == "x"



def test_member_memory_roundtrip(client=None):
    """Members' memory persists in prefs; visitors keep theirs on the device. Tested through /api/me/prefs."""
    import hashlib
    import time
    import pytest
    from fastapi.testclient import TestClient
    from sqlalchemy import insert
    from plainsight import store
    import os
    os.environ.setdefault("PLAINSIGHT_DATABASE_URL", "sqlite:////tmp/plainsight-memory-test.db")
    if os.path.exists("/tmp/plainsight-memory-test.db"):
        os.remove("/tmp/plainsight-memory-test.db")
    os.environ["PLAINSIGHT_SEAL_KEY"] = "test-seal"
    from plainsight import app as app_module
    c = TestClient(app_module.app, base_url="https://testserver")
    uid = store.new_id()
    token = "tok-" + uid
    store.run(insert(store.users).values(id=uid, name="T", created_at=time.time(), plan="free"),
              insert(store.sessions).values(token_hash=hashlib.sha256(token.encode()).hexdigest(), user_id=uid, expires_at=time.time() + 3600))
    c.cookies.set("ps_session", token)

    out = c.post("/api/me/prefs", json={"memory_add": "I'm expecting a baby in March"})
    assert out.status_code == 200
    mem = out.json()["prefs"]["memory"]
    assert len(mem) == 1 and mem[0]["text"] == "I'm expecting a baby in March"
    # duplicates collapse
    out = c.post("/api/me/prefs", json={"memory_add": "i'm expecting a baby in march"})
    assert len(out.json()["prefs"]["memory"]) == 1
    # a second fact, then removal by id
    c.post("/api/me/prefs", json={"memory_add": "rent is due on the 1st"})
    mem = c.get("/api/me/overview").json()["prefs"]["memory"]
    assert len(mem) == 2
    out = c.post("/api/me/prefs", json={"memory_remove": mem[0]["id"]})
    remaining = out.json()["prefs"]["memory"]
    assert len(remaining) == 1 and remaining[0]["text"] == "rent is due on the 1st"


def test_memory_reaches_the_model_prompt(maya=None):
    """The user's facts are in the system prompt as context; in private mode they're aliased first."""
    import json
    from datetime import date as _date
    from plainsight import agent, ai, households, money as money_mod

    h = households.build("maya", _date(2026, 11, 22))
    o = money_mod.overview(h["accounts"], h["transactions"], h["institutions"], h["currency"], h["as_of"])

    import pytest as _pytest
    seen = []

    def chat(messages, tools=None, **kw):
        seen.append(messages)
        return {"content": "", "tool_calls": [{"id": "c1", "type": "function", "function": {"name": "remember", "arguments": json.dumps({"fact": "I'm expecting a baby in March"})}}]} if len(seen) == 1 \
            else {"content": "Noted — congratulations! I'll keep that in mind."}

    import os
    os.environ["PLAINSIGHT_LLM_API_KEY"] = "test"
    orig_chat, orig_json = ai.chat, ai.chat_json
    ai.chat, ai.chat_json = chat, lambda *a, **k: None
    try:
        r = agent.run("please remember that I'm expecting a baby in March", o, o["transactions"], set(), memory=["rent is due on the 1st"])
    finally:
        ai.chat, ai.chat_json = orig_chat, orig_json
        os.environ.pop("PLAINSIGHT_LLM_API_KEY", None)

    system = seen[0][0]["content"]
    assert "rent is due on the 1st" in system                 # memory is in the model's context
    assert "never as facts to invent numbers" in system       # with the guardrail attached
    assert r is not None and r.get("memory", {}).get("fact") == "I'm expecting a baby in March"


def test_memory_is_aliased_in_private_mode_reaches_model():
    import json
    from datetime import date as _date
    from plainsight import agent, ai, households, money as money_mod

    h = households.build("maya", _date(2026, 11, 22))
    o = money_mod.overview(h["accounts"], h["transactions"], h["institutions"], h["currency"], h["as_of"])

    seen = []

    def chat(messages, tools=None, **kw):
        seen.append(messages)
        return {"content": "", "tool_calls": [{"id": "c1", "type": "function", "function": {"name": "safe_to_spend", "arguments": "{}"}}]} if len(seen) == 1 \
            else {"content": "ok"}

    import os
    os.environ["PLAINSIGHT_LLM_API_KEY"] = "test"
    orig_chat, orig_json = ai.chat, ai.chat_json
    ai.chat, ai.chat_json = chat, lambda *a, **k: None
    try:
        merchant = next((t.get("merchant") for t in o["transactions"] if t.get("merchant")), None)
        agent.run("how much can I spend", o, o["transactions"], set(), private=True, memory=[f"I shop at {merchant} every week"] if merchant else [])
    finally:
        ai.chat, ai.chat_json = orig_chat, orig_json
        os.environ.pop("PLAINSIGHT_LLM_API_KEY", None)

    if merchant:
        system = seen[0][0]["content"]
        assert merchant not in system                        # the fact's merchant name never reaches the model
        assert "Merchant" in system                          # but the aliased fact does
