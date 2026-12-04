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

