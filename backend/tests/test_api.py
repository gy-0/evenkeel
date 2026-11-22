from fastapi.testclient import TestClient

from evenkeel.app import app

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
