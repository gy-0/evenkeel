"""Real-user natural question audit and Ask log persistence tests."""
from __future__ import annotations

import os
import tempfile
from fastapi.testclient import TestClient

from plainsight import store
from plainsight.app import app


def test_real_user_questions_never_refuse_and_are_logged(monkeypatch):
    with tempfile.TemporaryDirectory() as tmp:
        monkeypatch.setenv("PLAINSIGHT_DATABASE_URL", f"sqlite:///{os.path.join(tmp, 'asklog.db')}")
        monkeypatch.setenv("PLAINSIGHT_SEAL_KEY", "test-seal-key-for-ask-log-0123456789")
        store._engine.cache_clear()
        client = TestClient(app)

        questions = [
            "What should I do",
            "What should I do next?",
            "我该怎么办？",
            "给我一些理财建议",
            "Help me save more money",
            "How much debt do I have?",
            "我负债有多少？",
            "Can I afford a $1,200 iPhone?",
            "Where is my money going this month?",
            "What bills are coming up?",
            "When is my next paycheck?",
            "Am I going to run out of money?",
            "Which credit card should I get?",
            "我下个月还能存多少钱？",
        ]
        for q in questions:
            r = client.post("/api/ask", json={"question": q, "source": "demo", "persona_id": "maya"})
            assert r.status_code == 200, (q, r.text)
            d = r.json()
            ans = d.get("answer") or ""
            assert d.get("intent") != "help", f"Refused question: {q} -> {ans}"
            assert "I can answer questions about" not in ans, f"Canned refusal: {q} -> {ans}"
            assert len(ans) > 20, f"Empty answer for {q}"

        logs = store.all_(store.select(store.ask_logs))
        assert len(logs) == len(questions)
        assert all(row["question"] in questions for row in logs)
        assert all(row["fallback"] is False for row in logs)

        # Verify signed-in member can read ask logs via /api/me/ask-logs
        reg = client.post("/api/auth/password/register", json={
            "email": "audit@example.com",
            "password": "strong-password-123",
            "name": "Audit",
        })
        assert reg.status_code == 200
        me_logs = client.get("/api/me/ask-logs?limit=20", cookies={"ps_session": reg.cookies["ps_session"]})
        assert me_logs.status_code == 200
        assert "logs" in me_logs.json()
        store._engine.cache_clear()


def test_unrated_credit_card_debt_never_claims_no_interest():
    """Real Plaid cards often omit APR: Ask must NEVER tell the user they carry no interest-bearing debt."""
    from plainsight import agent, ask, households, overview

    h = households.build("maya")
    o = overview.build(h["accounts"], h["transactions"], h["institutions"], h["currency"], h["as_of"])
    # Simulate real Plaid credit cards with apr=None and real YTD interest paid (like Scotia VISA C$2,002.10 + C$286.93 YTD)
    o["currency"] = "CAD"
    o["accounts"] = [
        {"id": "chk", "institution_id": "i1", "name": "Chequing", "group": "cash", "currency": "CAD", "balance_cents": 120000, "available_cents": 120000},
        {"id": "cc1", "institution_id": "i1", "name": "Scotia Momentum No-Fee VISA", "group": "credit", "currency": "CAD", "balance_cents": 200210, "limit_cents": 500000, "apr": None},
        {"id": "cc2", "institution_id": "i2", "name": "Amex", "group": "credit", "currency": "CAD", "balance_cents": 66578, "limit_cents": 300000, "apr": None},
    ]
    o["credit"] = {**(o.get("credit") or {}), "interest_ytd_cents": 28693, "utilization": 0.3335}

    res_zh = ask.answer("我的信用卡利息是多少？", o, use_llm=False)
    assert "没有计息负债" not in res_zh["answer"]
    assert "Scotia Momentum No-Fee VISA" in res_zh["answer"]
    assert "2,002.10" in res_zh["answer"]
    assert "286.93" in res_zh["answer"]

    res_en = ask.answer("What does my credit card interest cost me?", o, use_llm=False)
    assert "no interest-bearing debt" not in res_en["answer"].lower()
    assert "Scotia Momentum No-Fee VISA" in res_en["answer"]
    assert "2,002.10" in res_en["answer"]
    assert "286.93" in res_en["answer"]

    snap = agent._ledger_snapshot(o, o["transactions"], set())
    assert "Scotia Momentum No-Fee VISA" in snap
    assert "2,002.10" in snap
    assert "APR not reported by bank" in snap
    assert "286.93" in snap


def test_high_price_and_fx_subscriptions_detected():
    """AI/SaaS subscriptions above $100 or with FX fluctuation (OpenAI, Anthropic, Perlego) must not be dropped."""
    from datetime import date
    from plainsight import agent, money

    txns = [
        {"id": "1", "date": "2026-09-06", "merchant": "OpenAI", "name": "OPENAI *CHATGPT", "amount_cents": -23725, "category": "GENERAL_SERVICES", "currency": "CAD", "account_id": "a1"},
        {"id": "2", "date": "2026-10-07", "merchant": "OpenAI", "name": "OPENAI *CHATGPT", "amount_cents": -13770, "category": "GENERAL_SERVICES", "currency": "CAD", "account_id": "a1"},
        {"id": "3", "date": "2026-11-07", "merchant": "OpenAI", "name": "OPENAI *CHATGPT", "amount_cents": -14481, "category": "GENERAL_SERVICES", "currency": "CAD", "account_id": "a1"},
        {"id": "4", "date": "2026-09-23", "merchant": "Anthropic", "name": "ANTHROPIC", "amount_cents": -2884, "category": "GENERAL_SERVICES", "currency": "CAD", "account_id": "a1"},
        {"id": "5", "date": "2026-11-24", "merchant": "Anthropic", "name": "ANTHROPIC", "amount_cents": -28000, "category": "GENERAL_SERVICES", "currency": "CAD", "account_id": "a1"},
        {"id": "6", "date": "2026-09-30", "merchant": "Perlego", "name": "PERLEGO", "amount_cents": -2947, "category": "GENERAL_SERVICES", "currency": "CAD", "account_id": "a1"},
        {"id": "7", "date": "2026-10-30", "merchant": "Perlego", "name": "PERLEGO", "amount_cents": -2885, "category": "GENERAL_SERVICES", "currency": "CAD", "account_id": "a1"},
        {"id": "8", "date": "2026-11-30", "merchant": "Perlego", "name": "PERLEGO", "amount_cents": -1535, "category": "GENERAL_SERVICES", "currency": "CAD", "account_id": "a1"},
    ]
    rec = money.recurring(txns, date(2026, 12, 4))
    sub_names = {r["merchant"] for r in rec if r["kind"] == "subscription"}
    assert "OpenAI" in sub_names
    assert "Perlego" in sub_names

    o = {"currency": "CAD", "as_of": "2026-12-04"}
    rep = agent._repeated_merchants(o, txns, {"days": 180})
    rep_names = {i["merchant"] for i in rep["items"]}
    assert {"OpenAI", "Anthropic", "Perlego"} <= rep_names


def test_custom_visuals_grounded_and_rejects_unverified_numbers():
    """Bespoke visuals compile for verified numbers and drop any card containing an invented number."""
    from plainsight import agent

    allowed = {"280", "280.00", "144.81", "2667.88", "2002.10", "665.78"}
    raw = [
        {"type": "bars", "title": "AI 订阅支出对比", "rows": [{"label": "Anthropic", "value": "C$280.00", "highlight": True}, {"label": "OpenAI", "value": "C$144.81"}]},
        {"type": "table", "title": "信用卡欠款", "columns": ["卡片", "欠款"], "rows": [["Scotia VISA", "C$2,002.10"], ["Amex", "C$665.78"]]},
        {"type": "metrics", "title": "虚构数据应被拦截", "items": [{"label": "编造的存款", "value": "C$99,999.00", "tone": "positive"}]},
        {"type": "steps", "title": "下一步行动", "steps": [{"title": "优先处理高额订阅", "detail": "先核对 Anthropic C$280.00 和 OpenAI C$144.81", "impact": "C$280.00"}]},
    ]
    compiled = agent._compile_visuals(raw, allowed)
    types = [c["type"] for c in compiled]
    assert types == ["bars", "table", "steps"]
    assert all("虚构" not in c["title"] for c in compiled)


def test_full_ledger_returns_complete_merchants_monthly_and_transactions():
    """full_ledger gives the model complete merchant totals, monthly flow, and recent transactions in one tool call."""
    from datetime import date
    from plainsight import agent, households, overview

    h = households.build("maya", date(2026, 11, 22))
    o = overview.build(h["accounts"], h["transactions"], h["institutions"], h["currency"], h["as_of"])
    res = agent._full_ledger(o, o["transactions"], {"days": 180})
    brief = agent._brief(res)
    assert brief.get("merchants_summary") and len(brief["merchants_summary"]) >= 5
    assert brief.get("monthly_summary") and len(brief["monthly_summary"]) >= 2
    assert brief.get("transactions") and len(brief["transactions"]) >= 10
    snap = agent._ledger_snapshot(o, o["transactions"], set())
    assert "Monthly cash flow (recent 12 months):" in snap


def test_savings_log_prefs_roundtrip():
    """Verified money-saved ROI entries persist in member prefs and can be removed."""
    import uuid
    from fastapi.testclient import TestClient
    from plainsight.app import app

    client = TestClient(app, base_url="https://testserver")
    email = f"roi-saver-{uuid.uuid4().hex[:8]}@example.com"
    r = client.post("/api/auth/password/register", json={"email": email, "password": "correct horse battery staple", "name": "ROI Tester"})
    assert r.status_code == 200
    assert "ps_session" in r.cookies

    add = client.post("/api/me/prefs", json={"savings_add": {"title": "Cut ChatGPT Plus", "yearly_cents": 24000, "kind": "subscription"}})
    assert add.status_code == 200
    log = add.json()["prefs"]["savings_log"]
    assert len(log) == 1
    assert log[0]["title"] == "Cut ChatGPT Plus"
    assert log[0]["yearly_cents"] == 24000

    entry_id = log[0]["id"]
    rem = client.post("/api/me/prefs", json={"savings_remove": entry_id})
    assert rem.status_code == 200
    assert rem.json()["prefs"]["savings_log"] == []




