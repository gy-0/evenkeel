from fastapi.testclient import TestClient

from plainsight import app as app_module, logos


def test_known_names_map_to_domains():
    assert logos.merchant_domain("NETFLIX.COM 866-579-7172") == "netflix.com"
    assert logos.merchant_domain("UBER EATS ORDER") == "ubereats.com"
    assert logos.merchant_domain("UBER TRIP") == "uber.com"
    assert logos.merchant_domain("ZELLE PAYMENT TO RIVERSIDE PROPERTIES RENT") is None
    assert logos.bank_domain("TD Canada Trust") == "td.com"


def test_logo_endpoint_only_fetches_listed_domains(monkeypatch):
    calls = []

    class R:
        status_code = 200
        headers = {"content-type": "image/png"}
        content = b"\x89PNG fake"

    def fake_get(url, **kw):
        calls.append(url)
        return R()

    monkeypatch.setattr(app_module.httpx, "get", fake_get)
    app_module._LOGOS.clear()
    c = TestClient(app_module.app)
    assert c.get("/api/logo/attacker.example").status_code == 404
    assert calls == []
    r = c.get("/api/logo/netflix.com")
    assert r.status_code == 200 and r.content == b"\x89PNG fake" and "max-age" in r.headers["cache-control"]
    c.get("/api/logo/netflix.com")
    assert len(calls) == 1  # cached after the first fetch
