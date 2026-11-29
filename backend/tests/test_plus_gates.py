"""The Plus gates exist only when Plus can be bought: while billing is off, nothing is taken away from anyone.
Once billing is on sale, push knocks are a Plus feature and what-if projections answer with the honest gate.
ask.answer takes the caller's decision as `plus`; the composition with billing lives in me.py and jobs.py."""
import time
from datetime import date

from plainsight import ask, billing, households, jobs, overview


def demo_overview():
    h = households.build("diego", date(2026, 11, 22))
    return overview.build(h["accounts"], h["transactions"], h.get("streams", []), h.get("currency", "USD"), date(2026, 11, 22))


def _ask_whatif(o, plus):
    return ask.answer("what if I spend $300 less a month?", o, [], [], use_llm=False, plus=plus)


def test_whatif_answers_when_plus_features_are_open():
    res = _ask_whatif(demo_overview(), plus=True)
    assert "plus_gate" not in res
    assert res.get("widgets") or res.get("facts")  # the engine really answered


def test_whatif_is_gated_when_the_caller_says_so():
    res = _ask_whatif(demo_overview(), plus=False)
    assert res["plus_gate"] == "what_if"
    assert "Plus" in res["headline"]
    # the gate never shows a number it didn't run — and here it ran nothing
    assert not res.get("widgets") and not res.get("facts")


def test_member_ask_keeps_whatif_while_billing_is_off(client, monkeypatch):
    """The composition itself: a free member asking through the API loses nothing until Plus can be bought."""
    from tests.fakes import sign_in, fake_plaid
    fake_plaid(monkeypatch)
    monkeypatch.setattr(billing, "enabled", lambda: False)
    sign_in(client)
    r = client.post("/api/me/ask", json={"question": "what if I spend $300 less a month?"})
    assert r.status_code == 200 and "plus_gate" not in r.json()


def test_member_ask_is_gated_for_free_members_once_billing_is_on(client, monkeypatch):
    from tests.fakes import sign_in, fake_plaid
    fake_plaid(monkeypatch)
    monkeypatch.setattr(billing, "enabled", lambda: True)
    sign_in(client)
    r = client.post("/api/me/ask", json={"question": "what if I spend $300 less a month?"})
    body = r.json()
    assert r.status_code == 200 and body.get("plus_gate") == "what_if"


def test_push_follows_plus_only_once_billing_is_on(monkeypatch):
    free = {"id": "u1", "plan": "free", "plan_until": 0}
    plus_active = {"id": "u2", "plan": "plus", "plan_until": time.time() + 1000}
    plus_expired = {"id": "u3", "plan": "plus", "plan_until": time.time() - 1000}
    assert jobs._may_receive_push(free) is True  # billing off: nobody loses knocks
    monkeypatch.setattr(billing, "enabled", lambda: True)
    assert jobs._may_receive_push(free) is False
    assert jobs._may_receive_push(plus_active) is True
    assert jobs._may_receive_push(plus_expired) is False


def test_the_gate_speaks_chinese():
    res = ask.answer("假如我失业了会怎么样？", demo_overview(), [], [], use_llm=False, plus=False)
    assert res["plus_gate"] == "what_if" and "Plus" in res["headline"]
