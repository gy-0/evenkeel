"""Tests for email+password auth and OAuth provider discovery."""
from __future__ import annotations

import os
import tempfile
from fastapi.testclient import TestClient

from plainsight import store
from plainsight.app import app


def test_password_register_login_and_providers(monkeypatch):
    with tempfile.TemporaryDirectory() as tmp:
        db_url = f"sqlite:///{os.path.join(tmp, 'auth_test.db')}"
        monkeypatch.setenv("PLAINSIGHT_DATABASE_URL", db_url)
        monkeypatch.setenv("PLAINSIGHT_SEAL_KEY", "test-seal-key-for-password-auth-0123456789")
        store._engine.cache_clear()
        client = TestClient(app)

        p = client.get("/api/auth/providers")
        assert p.status_code == 200
        body = p.json()
        assert body["passkey"] is True
        assert body["password"] is True

        reg = client.post("/api/auth/password/register", json={
            "email": "Yuan@Example.com",
            "password": "strong-password-123",
            "name": "Yuan",
        })
        assert reg.status_code == 200
        assert reg.json()["user"]["name"] == "Yuan"
        assert "ps_session" in reg.cookies

        # Duplicate email rejected
        dup = client.post("/api/auth/password/register", json={
            "email": "yuan@example.com",
            "password": "another-password-123",
        })
        assert dup.status_code == 409

        # Wrong password rejected
        bad = client.post("/api/auth/password/login", json={
            "email": "yuan@example.com",
            "password": "wrong-password",
        })
        assert bad.status_code == 401

        # Correct password succeeds
        ok = client.post("/api/auth/password/login", json={
            "email": "yuan@example.com",
            "password": "strong-password-123",
        })
        assert ok.status_code == 200
        assert ok.json()["user"]["name"] == "Yuan"
        store._engine.cache_clear()
