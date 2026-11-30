from fastapi.testclient import TestClient

from plainsight import app as app_module, logos


def test_known_names_map_to_domains():
    assert logos.merchant_domain("NETFLIX.COM 866-579-7172") == "netflix.com"
    assert logos.merchant_domain("UBER EATS ORDER") == "ubereats.com"
    assert logos.merchant_domain("UBER TRIP") == "uber.com"
    assert logos.merchant_domain("ZELLE PAYMENT TO RIVERSIDE PROPERTIES RENT") is None
    assert logos.bank_domain("TD Canada Trust") == "td.com"


def test_logo_endpoint_only_calls_the_icon_services(monkeypatch):
    calls = []

    class R:
        status_code = 200
        headers = {"content-type": "image/png"}
        content = b"\x89PNG fake"

    def fake_get(url, **kw):
        calls.append(url)
        return R()

    monkeypatch.setattr(logos.httpx, "get", fake_get)
    logos._ICONS.clear()
    c = TestClient(app_module.app)
    for bad in ("localhost", "a..b.com", "-x.com", "evil.com:8080"):
        assert c.get(f"/api/logo/{bad}").status_code == 404
    assert calls == []
    r = c.get("/api/logo/netflix.com")
    assert r.status_code == 200 and r.content == b"\x89PNG fake" and "max-age" in r.headers["cache-control"]
    c.get("/api/logo/netflix.com")
    assert len(calls) == 1  # cached after the first fetch
    assert all(u.startswith(("https://t1.gstatic.com/", "https://icons.duckduckgo.com/")) for u in calls)


def test_logo_miss_is_negative_cached_and_timeout_is_short(monkeypatch):
    calls = []

    def fake_get(url, **kw):
        calls.append((url, kw.get("timeout")))
        raise logos.httpx.ConnectError("offline")

    monkeypatch.setattr(logos.httpx, "get", fake_get)
    logos._ICONS.clear()
    logos._ICON_MISSES.clear()
    c = TestClient(app_module.app)
    assert c.get("/api/logo/missing.example").status_code == 404
    assert c.get("/api/logo/missing.example").status_code == 404
    assert len(calls) == len(logos.ICON_SOURCES)
    assert all(isinstance(timeout, (int, float)) and timeout <= 1.0 for _, timeout in calls)


def test_plaid_website_gives_a_logo():
    assert logos.domain_from_url("https://www.starbucks.com/store-locator") == "starbucks.com"
    assert logos.domain_from_url("not a url") is None


def test_logo_rejects_svg_and_sets_security_headers(monkeypatch):
    class Svg:
        status_code = 200
        headers = {"content-type": "image/svg+xml"}
        content = b"<svg onload=alert(1)></svg>"

    monkeypatch.setattr(logos.httpx, "get", lambda url, **kw: Svg())
    logos._ICONS.clear()
    c = TestClient(app_module.app)
    assert c.get("/api/logo/evilsvg.example").status_code == 404

    class Png:
        status_code = 200
        headers = {"content-type": "image/png; charset=binary"}
        content = b"\x89PNG safe"

    monkeypatch.setattr(logos.httpx, "get", lambda url, **kw: Png())
    r = c.get("/api/logo/safe.example")
    assert r.status_code == 200
    assert r.headers["x-content-type-options"] == "nosniff"
    assert "sandbox" in r.headers["content-security-policy"]
    assert r.headers["x-frame-options"] == "DENY"


def test_merchant_info_validates_logo_domain():
    from plainsight import merchants
    info = merchants.info("Unknown Shop", "/api/logo/javascript:alert(1)")
    assert info["domain"] is None and info["website"] is None
    good = merchants.info("Unknown Shop", "/api/logo/example.com")
    assert good["domain"] == "example.com" and good["website"] == "https://example.com"
