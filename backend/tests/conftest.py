"""Fixtures several test files share."""
from datetime import date

import pytest
from fastapi.testclient import TestClient

from plainsight import households, overview


@pytest.fixture(scope="module")
def maya():
    """Maya's overview as of 2026-11-22, the date most Ask tests are written against."""
    h = households.build("maya", date(2026, 11, 22))
    return overview.build(h["accounts"], h["transactions"], h["institutions"], h["currency"], h["as_of"])


def use_member_db(tmp_path, monkeypatch):
    """Point the app at a fresh SQLite member database with a test sealing key."""
    monkeypatch.setenv("PLAINSIGHT_DATABASE_URL", f"sqlite:///{tmp_path}/t.db")
    monkeypatch.setenv("PLAINSIGHT_SEAL_KEY", "test-seal")


@pytest.fixture(autouse=True)
def no_llm(monkeypatch):
    """No test reaches a real model: the keys are cleared, and a test that wants the agent scripts it (tests/fakes.py)."""
    monkeypatch.delenv("PLAINSIGHT_LLM_API_KEY", raising=False)
    monkeypatch.delenv("DEEPSEEK_API_KEY", raising=False)


@pytest.fixture()
def client(tmp_path, monkeypatch):
    """The app with a fresh member database and Plaid in sandbox: sign in with tests.fakes.sign_in."""
    use_member_db(tmp_path, monkeypatch)
    monkeypatch.setenv("PLAID_ENV", "sandbox")
    monkeypatch.setenv("PLAID_CLIENT_ID", "x")
    monkeypatch.setenv("PLAID_SECRET", "y")
    from plainsight import app as app_module
    return TestClient(app_module.app, base_url="https://testserver")
