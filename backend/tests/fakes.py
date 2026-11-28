"""A scripted stand-in for the language model, so Ask's agent can be tested without one."""
import hashlib
import json
import time

from sqlalchemy import insert

from plainsight import ai, plaid, store


def script(monkeypatch, replies):
    """A fake model that plays back replies in order and records a copy of every request it was sent."""
    seen = []

    def chat(messages, tools=None, **kw):
        seen.append(list(messages))
        return replies[len(seen) - 1]

    monkeypatch.setenv("PLAINSIGHT_LLM_API_KEY", "test")
    monkeypatch.setattr(ai, "chat", chat)
    monkeypatch.setattr(ai, "chat_json", lambda *a, **k: None)  # tests never reach a real model
    return seen


def script_json(monkeypatch, replies):
    """A fake JSON-mode model (`ai.chat_json`) that plays back dict replies in order and records every call."""
    seen = []

    def chat_json(system, user, **kw):
        seen.append({"system": system, "user": user, **kw})
        return replies[len(seen) - 1] if len(seen) <= len(replies) else None

    monkeypatch.setenv("PLAINSIGHT_LLM_API_KEY", "test")
    monkeypatch.setattr(ai, "chat_json", chat_json)
    monkeypatch.setattr(ai, "chat", lambda *a, **k: None)
    return seen


def call(name, **args):
    """A model reply that calls one tool."""
    return {"content": "", "tool_calls": [{"id": f"c-{name}", "type": "function", "function": {"name": name, "arguments": json.dumps(args)}}]}


def sign_in(client, plan="free"):
    uid = store.new_id()
    token = "tok-" + uid
    store.run(insert(store.users).values(id=uid, name="Test", created_at=time.time(), plan=plan, plan_until=time.time() + 86400 if plan == "plus" else None),
              insert(store.sessions).values(token_hash=hashlib.sha256(token.encode()).hexdigest(), user_id=uid, expires_at=time.time() + 3600))
    client.cookies.set("ps_session", token)
    return uid


def fake_plaid(monkeypatch):
    n = {"i": 0}

    def exchange(pt):
        n["i"] += 1
        return f"access-{n['i']}", f"item-{n['i']}"
    acct = lambda a: {"item": {"institution_id": "ins_" + a[-1]}, "accounts": [  # noqa: E731
        {"account_id": "acc-" + a[-1], "name": "Checking", "mask": "0001", "type": "depository", "subtype": "checking",
         "balances": {"current": 1000.0, "available": 1000.0, "iso_currency_code": "USD"}}]}
    txns = lambda a, c: ([{"transaction_id": f"t-{a[-1]}-{k}", "account_id": "acc-" + a[-1], "date": f"2026-11-{10 + k:02d}", "name": "BLUE BOTTLE COFFEE",  # noqa: E731
                           "merchant_name": "Blue Bottle", "amount": 6.5, "personal_finance_category": {"primary": "FOOD_AND_DRINK"}} for k in range(3)], [], [], "cur-1", "HISTORICAL_UPDATE_COMPLETE")
    monkeypatch.setattr(plaid, "sandbox_public_token", lambda i: "public-" + i)
    monkeypatch.setattr(plaid, "exchange", exchange)
    monkeypatch.setattr(plaid, "accounts", acct)
    monkeypatch.setattr(plaid, "institution", lambda i: {"name": "Bank " + str(i), "color": None, "url": None})
    monkeypatch.setattr(plaid, "transactions", lambda *a, **k: ([], True))
    monkeypatch.setattr(plaid, "sync_changes", txns)
    monkeypatch.setattr(plaid, "recurring", lambda a: [])
    monkeypatch.setattr(plaid, "recurring_or_raise", lambda a: [])   # what a sync calls; never the network in a test
    monkeypatch.setattr(plaid, "remove", lambda a: None)
