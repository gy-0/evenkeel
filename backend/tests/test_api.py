from fastapi.testclient import TestClient

from plainsight.app import app

client = TestClient(app)


def test_demo_and_errors():
    assert client.get("/api/health").json()["ok"]
    r = client.post("/api/analyze", json={"source": "demo", "persona_id": "maya"})
    assert r.status_code == 200 and r.json()["paycheck"]["amount_cents"] > 0
    r = client.post("/api/analyze", json={"source": "csv", "csv_text": "hello"})
    assert r.status_code == 422 and r.json()["error"]["code"] == "csv_invalid"
    r = client.post("/api/analyze", json={"source": "demo", "persona_id": "nobody"})
    assert r.status_code == 400


def test_evals():
    e = client.get("/api/evals").json()
    assert e["explanations"]["rate"] == 1.0


def test_settings_accept_the_former_env_names(monkeypatch):
    from plainsight.config import env
    monkeypatch.delenv("PLAINSIGHT_SEAL_KEY", raising=False)
    monkeypatch.setenv("EVENKEEL_SEAL_KEY", "old")
    assert env("SEAL_KEY") == "old"
    monkeypatch.setenv("PLAINSIGHT_SEAL_KEY", "new")
    assert env("SEAL_KEY") == "new"


def test_demo_hero_snapshot_is_small_truthful_and_signed():
    r = client.get("/api/demo_snapshot/maya")
    assert r.status_code == 200
    d = r.json()
    assert set(d) == {"as_of", "currency", "net_cents", "safe_cents", "due_30_cents", "subscriptions_monthly_cents", "accounts"}
    assert len(d["accounts"]) == 6 and "transactions" not in d
    assert sum(a["cents"] for a in d["accounts"]) == d["net_cents"]
    assert next(a for a in d["accounts"] if a["name"] == "Blue Cash Preferred")["cents"] < 0
    assert d["subscriptions_monthly_cents"] == 12796
    assert d["safe_cents"] >= 0
    assert client.get("/api/demo_snapshot/nobody").status_code == 404
