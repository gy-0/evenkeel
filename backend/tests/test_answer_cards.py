"""'Where did my money go in October?' — the cards must show October, list every transaction behind the total, and
never pull in an unrelated chart from another tool call (a live bug: a 'kept each month' trend and this month's
categories under an October answer)."""
import json
from datetime import date

import pytest

from plainsight import ai, ask, households
from plainsight import overview

AS_OF = date(2026, 11, 26)


@pytest.fixture(scope="module")
def maya():
    h = households.build("maya", AS_OF)
    return overview.build(h["accounts"], h["transactions"], h["institutions"], h["currency"], h["as_of"])


@pytest.fixture(autouse=True)
def no_llm(monkeypatch):
    monkeypatch.delenv("PLAINSIGHT_LLM_API_KEY", raising=False)
    monkeypatch.delenv("DEEPSEEK_API_KEY", raising=False)


def _cards(r):
    return {w["type"]: w for w in r["widgets"]}


@pytest.mark.parametrize("q", ["10月份钱花哪了", "How much did I spend in October?", "where did my money go in october"])
def test_october_cards_are_october_and_add_up(maya, q):
    r = ask.answer(q, maya, use_llm=False)
    cards = _cards(r)
    assert set(cards) == {"bars", "txns"}, r["widgets"]
    cats, txns = cards["bars"], cards["txns"]
    assert cats["title"] == "October 2026 by category" and cats["title_zh"] == "2026年10月按类别"
    assert txns["title_zh"] == "2026年10月的每一笔"
    assert all(t["date"].startswith("2026-10") for t in txns["rows"])
    total = int(round(float(r["headline"].replace("$", "").replace(",", "")) * 100))
    assert txns["count"] == len(txns["rows"])
    assert -sum(t["cents"] for t in txns["rows"]) == total     # the list adds up to the answer's total, to the cent
    oct_by_cat = {}
    for t in txns["rows"]:
        oct_by_cat[t["category"]] = oct_by_cat.get(t["category"], 0) - t["cents"]
    for c in cats["rows"]:
        assert c["cents"] == oct_by_cat[c["label"]]          # the category card is October's, not this month's
        assert c["label_zh"] and c["label_zh"] != c["label"]


def test_transaction_rows_carry_what_the_list_needs(maya):
    r = ask.answer("How much did I spend in October?", maya, use_llm=False)
    row = _cards(r)["txns"]["rows"][0]
    assert set(row) >= {"id", "date", "label", "statement", "category", "category_zh", "account", "cents", "logo"}
    assert row["cents"] == min(t["cents"] for t in _cards(r)["txns"]["rows"])   # largest first


def test_the_agent_keeps_spending_cards_over_an_unrelated_chart(maya, monkeypatch):
    seen = []

    def chat(messages, tools=None, **kw):
        seen.append(messages)
        if len(seen) == 1:
            return {"content": "", "tool_calls": [
                {"id": "a", "type": "function", "function": {"name": "spending", "arguments": json.dumps({"period": "this_month", "month": 10})}},
                {"id": "b", "type": "function", "function": {"name": "cash_flow", "arguments": "{}"}}]}
        tool_texts = [m["content"] for m in messages if m.get("role") == "tool"]
        trend = next(c["id"] for t in tool_texts for c in json.loads(t).get("cards", []) if "trend" in c["id"])
        return {"content": json.dumps({"headline": "October", "answer": "Rent was the biggest line in October.", "cards": [trend], "tip": "", "followups": []})}
    monkeypatch.setenv("PLAINSIGHT_LLM_API_KEY", "test")
    monkeypatch.setattr(ai, "chat", chat)
    monkeypatch.setattr(ai, "chat_json", lambda *a, **k: None)
    r = ask.answer("10月份钱花哪了", maya)
    types = [w["type"] for w in r["widgets"]]
    assert "txns" in types and "trend" not in types
    assert all(t["date"].startswith("2026-10") for t in next(w for w in r["widgets"] if w["type"] == "txns")["rows"])


def test_the_spending_tool_takes_a_named_month(maya, monkeypatch):
    def chat(messages, tools=None, **kw):
        if not any(m.get("role") == "tool" for m in messages):
            return {"content": "", "tool_calls": [{"id": "a", "type": "function", "function": {"name": "spending", "arguments": json.dumps({"period": "this_month", "month": 9})}}]}
        return {"content": json.dumps({"headline": "September", "answer": "Here is September.", "cards": [], "tip": "", "followups": []})}
    monkeypatch.setenv("PLAINSIGHT_LLM_API_KEY", "test")
    monkeypatch.setattr(ai, "chat", chat)
    monkeypatch.setattr(ai, "chat_json", lambda *a, **k: None)
    r = ask.answer("What did I spend in September?", maya)
    rows = next(w for w in r["widgets"] if w["type"] == "txns")["rows"]
    assert rows and all(t["date"].startswith("2026-09") for t in rows)


def test_the_model_may_quote_any_real_charge_in_the_window(maya, monkeypatch):
    """Live bug: a specific Chinese answer naming a smaller October charge was thrown away by the number guard,
    because the model only saw the top 8 transactions. Every transaction in the window is now in what it sees."""
    r = ask.answer("How much did I spend in October?", maya, use_llm=False)
    rows = next(w for w in r["widgets"] if w["type"] == "txns")["rows"]
    small = rows[10]                                   # not among the 8 largest
    amount = f"${-small['cents'] / 100:,.2f}"

    def chat(messages, tools=None, **kw):
        if not any(m.get("role") == "tool" for m in messages):
            return {"content": "", "tool_calls": [{"id": "a", "type": "function", "function": {"name": "spending", "arguments": json.dumps({"period": "last_month"})}}]}
        return {"content": json.dumps({"headline": "October", "answer": f"Among the smaller ones, {small['label']} took {amount} on {small['date']}.",
                                       "cards": [], "tip": "", "followups": []})}
    monkeypatch.setenv("PLAINSIGHT_LLM_API_KEY", "test")
    monkeypatch.setattr(ai, "chat", chat)
    monkeypatch.setattr(ai, "chat_json", lambda *a, **k: None)
    out = ask.answer("10月份钱花哪了", maya)
    assert out["checked"] is True and amount in out["answer"]


def test_a_sum_the_model_made_up_is_still_rejected(maya, monkeypatch):
    def chat(messages, tools=None, **kw):
        if not any(m.get("role") == "tool" for m in messages):
            return {"content": "", "tool_calls": [{"id": "a", "type": "function", "function": {"name": "spending", "arguments": json.dumps({"period": "last_month"})}}]}
        return {"content": json.dumps({"headline": "October", "answer": "Groceries came to $1,234.56 in October.", "cards": [], "tip": "", "followups": []})}
    monkeypatch.setenv("PLAINSIGHT_LLM_API_KEY", "test")
    monkeypatch.setattr(ai, "chat", chat)
    monkeypatch.setattr(ai, "chat_json", lambda *a, **k: None)
    out = ask.answer("10月份钱花哪了", maya)
    assert "1,234.56" not in out["answer"]


def test_every_card_carries_its_words_in_both_languages():
    """ADR-022: the server writes each card's Chinese beside its English; the browser only picks one. A card without
    title_zh (or note_zh, unit_zh) would show English to a Chinese reader."""
    from datetime import date
    from plainsight import advisor, overview, safe, widgets
    missing = set()
    for pid in ("maya", "diego", "priya"):
        h = households.build(pid, date(2026, 11, 27))
        o = overview.build(h["accounts"], h["transactions"], h["institutions"], h["currency"], h["as_of"])
        sf = safe.safe_for(o, h["transactions"])
        purchase = advisor.purchase(o, h["transactions"], 20000, "FOOD_AND_DRINK", "FOOD_AND_DRINK_RESTAURANT", safe=sf)
        ctxs = {"afford": [{"safe": sf}, {"purchase": purchase["data"], "safe": sf, "what_zh": "外出吃饭"}],
                "health": [{"profile": advisor.profile(o, h["transactions"])}]}
        for intent in ("afford", "bills", "health", "cash_flow", "income", "payday", "spending", "top_categories",
                       "subscriptions", "net_worth", "cash", "credit", "interest"):
            for ctx in ctxs.get(intent, [{}]):
                for w in widgets.build(intent, {"items": o["upcoming"][:3]}, o, h["transactions"], ctx):
                    missing |= {(w["type"], w[f]) for f in ("title", "note", "unit") if f in w and not w.get(f + "_zh")}
                    missing |= {(w["type"], r["label"]) for r in w.get("parts", []) if not r.get("label_zh")}
    assert not missing, f"cards without Chinese: {sorted(missing)}"
