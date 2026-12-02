"""The monthly traffic report for affiliate applications: daily unique visitors without cookies, counts only,
owner-key gated, and the salt that could tie a hash to an address lives for one day."""

from plainsight import clock, store

KEY = {"authorization": "Bearer test-key-123"}


def test_a_browser_counts_once_a_day_and_two_browsers_count_twice(client, monkeypatch):
    monkeypatch.setenv("PLAINSIGHT_OWNER_KEY", "test-key-123")
    month = clock.server_today().isoformat()[:7]
    before = client.get(f"/api/owner/traffic?month={month}", headers=KEY).json()["visitor_days"]
    a = {"user-agent": "browser-a-traffic-test", "x-vercel-forwarded-for": "203.0.113.7"}
    b = {"user-agent": "browser-b-traffic-test", "x-vercel-forwarded-for": "203.0.113.8"}
    for _ in range(3):
        client.post("/api/funnel", json={"event": "landing_viewed", "lang": "en"}, headers=a)
    client.post("/api/funnel", json={"event": "page_viewed", "lang": "zh"}, headers=b)
    r = client.get(f"/api/owner/traffic?month={month}", headers=KEY)
    assert r.status_code == 200
    body = r.json()
    assert body["visitor_days"] - before == 2
    assert body["page_views"] >= 4 and body["views_by_lang"]["zh"] >= 1
    today = [d for d in body["days"] if d["day"] == clock.server_today().isoformat()][0]
    assert today["visitors"] >= 2 and today["landing_viewed"] >= 3


def test_dropped_events_and_privacy_headers_mark_no_visitor(client, monkeypatch):
    marked = []
    monkeypatch.setattr(store, "visitor_mark", lambda *a: marked.append(a))
    client.post("/api/funnel", json={"event": "not a real event"})
    client.post("/api/funnel", json={"event": "landing_viewed"}, headers={"DNT": "1"})
    client.post("/api/funnel", json={"event": "landing_viewed"}, headers={"Sec-GPC": "1"})
    assert marked == []
    client.post("/api/funnel", json={"event": "landing_viewed"})
    assert len(marked) == 1


def test_only_the_hash_is_stored_and_old_salts_are_deleted(tmp_path, monkeypatch):
    monkeypatch.setattr(store, "url", lambda: "sqlite:///" + str(tmp_path / "visitors.db"))
    store.visitor_mark("198.51.100.4", "agent-x", "2026-11-30")
    store.visitor_mark("198.51.100.4", "agent-x", "2026-12-01")
    salts = store.all_(store.select(store.visitor_salts))
    assert [s["day"] for s in salts] == ["2026-12-01"]  # yesterday's salt is gone
    rows = store.all_(store.select(store.visitors))
    assert len(rows) == 2 and all(set(r) == {"day", "hash"} and len(r["hash"]) == 16 for r in rows)
    assert not any("198.51" in r["hash"] or "agent" in r["hash"] for r in rows)
    assert rows[0]["hash"] != rows[1]["hash"]  # a new day's salt makes the same browser unlinkable


def test_the_report_counts_apply_clicks_by_card_and_surface(client, monkeypatch):
    monkeypatch.setenv("PLAINSIGHT_OWNER_KEY", "test-key-123")
    month = clock.server_today().isoformat()[:7]
    client.get("/api/cards/go/amex-gold?surface=traffic-test", follow_redirects=False)
    body = client.get(f"/api/owner/traffic?month={month}", headers=KEY).json()
    assert body["apply_clicks"] >= 1
    assert body["apply_clicks_by_card"].get("amex-gold", 0) >= 1
    assert body["apply_clicks_by_surface"].get("traffic-test", 0) >= 1
    csv = client.get(f"/api/owner/traffic.csv?month={month}", headers=KEY)
    assert csv.status_code == 200 and csv.text.startswith("day,visitors,")
    assert csv.text.strip().splitlines()[-1].startswith("total,")


def test_the_report_hides_without_the_key(client, monkeypatch):
    monkeypatch.delenv("PLAINSIGHT_OWNER_KEY", raising=False)
    assert client.get("/api/owner/traffic").status_code == 404
    assert client.get("/api/owner/traffic.csv").status_code == 404
    monkeypatch.setenv("PLAINSIGHT_OWNER_KEY", "test-key-123")
    assert client.get("/api/owner/traffic", headers={"authorization": "Bearer nope"}).status_code == 404
