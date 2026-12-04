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
