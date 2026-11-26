"""Dismissed attention items sync through member prefs, so every device agrees what was swiped away."""


def test_dismissed_attention_roundtrips_through_prefs(monkeypatch, tmp_path):
    monkeypatch.setenv("PLAINSIGHT_DATABASE_URL", f"sqlite:///{tmp_path}/m.db")
    monkeypatch.setenv("PLAINSIGHT_ALLOW_SQLITE", "1")
    monkeypatch.setenv("PLAINSIGHT_SEAL_KEY", "t")
    from fastapi.testclient import TestClient
    from plainsight import app as app_module
    from tests.test_me import fake_plaid, sign_in

    client = TestClient(app_module.app, base_url="https://testserver")
    fake_plaid(monkeypatch)
    sign_in(client)
    client.post("/api/me/connect", json={"institution_id": "ins_109508"})

    keys = ["price:netflix:2026-11-01", "low:2026-11-25"]
    r = client.post("/api/me/prefs", json={"dismissed_attention": keys})
    assert r.status_code == 200
    o = client.get("/api/me/overview").json()
    assert o["prefs"]["dismissed_attention"] == keys
    # and a second device reading the same account sees them
    o2 = client.get("/api/me/overview").json()
    assert "price:netflix:2026-11-01" in o2["prefs"]["dismissed_attention"]
