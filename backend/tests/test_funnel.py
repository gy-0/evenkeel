
"""The first-party funnel: anonymous daily counts, a closed event set, and nothing about who."""

def test_funnel_accepts_closed_events_and_drops_the_rest(client):
    assert client.post("/api/funnel", json={"event": "match_run", "lang": "en"}).status_code == 200
    assert client.post("/api/funnel", json={"event": "match_run", "lang": "en"}).status_code == 200
    assert client.post("/api/funnel", json={"event": "user typed a long question with secrets", "lang": "en"}).status_code == 200  # dropped silently
    from plainsight import store
    rows = store.funnel_read(30)
    runs = [r for r in rows if r["event"] == "match_run"]
    assert runs and all(r["count"] >= 1 for r in runs)
    # the junk event never lands, however politely it asks
    assert not any("secret" in r["event"] or len(r["event"]) > 40 for r in rows)


def test_concurrent_ticks_on_a_fresh_database(tmp_path, monkeypatch):
    from concurrent.futures import ThreadPoolExecutor
    from plainsight import clock, store
    monkeypatch.setattr(store, "url", lambda: "sqlite:///" + str(tmp_path / "fresh.db"))
    day = clock.server_today().isoformat()
    with ThreadPoolExecutor(max_workers=8) as workers:
        list(workers.map(lambda _: store.funnel_bump("demo_opened", day, "en"), range(32)))
    assert store.funnel_read(1) == [{"day": day, "event": "demo_opened", "lang": "en", "count": 32}]


def test_schema_collision_does_not_cache_an_incomplete_database(monkeypatch, tmp_path):
    from sqlalchemy.exc import OperationalError
    from plainsight import store
    real_create = store.meta.create_all
    calls = []

    def competing_create(engine):
        calls.append(1)
        if len(calls) == 1:
            raise OperationalError("CREATE TABLE", {}, Exception("table already exists"))
        real_create(engine)

    monkeypatch.setattr(store.meta, "create_all", competing_create)
    db = store._engine("sqlite:///" + str(tmp_path / "collision.db"))
    with db.connect() as c:
        assert c.execute(store.funnel.select()).all() == []
    assert len(calls) == 2


def test_the_funnel_read_is_members_only(client):
    assert client.get("/api/me/funnel").status_code == 401


def test_only_exact_allowlisted_operator_reads_business_counts(client, monkeypatch):
    from tests.fakes import sign_in
    uid = sign_in(client, plan="plus")
    for allow in ("", "*", uid + "extra", "someone-else"):
        monkeypatch.setenv("PLAINSIGHT_OPERATOR_IDS", allow)
        r = client.get("/api/me/funnel")
        assert r.status_code == 403 and "rows" not in r.json()
    monkeypatch.setenv("PLAINSIGHT_OPERATOR_IDS", "other, " + uid + " ")
    client.post("/api/funnel", json={"event": "landing_viewed", "lang": "en"})
    r = client.get("/api/me/funnel")
    assert r.status_code == 200 and "rows" in r.json()
    assert r.headers["cache-control"] == "no-store"
    monkeypatch.delenv("PLAINSIGHT_OPERATOR_IDS")
    assert client.get("/api/me/funnel").status_code == 403


def test_close_metrics_count_events_without_payload_or_ids(client):
    from plainsight import store
    events = {"sample_open", "sample_download", "member_close_open", "member_close_download"}
    for event in events:
        assert client.post("/api/funnel", json={"event": event, "lang": "en", "account": "secret"}).is_success
    rows = [r for r in store.funnel_read(30) if r["event"] in events]
    assert {r["event"] for r in rows} == events
    assert all(set(r) == {"event", "day", "lang", "count"} and r["lang"] == "en" for r in rows)


def test_browser_privacy_headers_skip_first_party_funnel(client, monkeypatch):
    from plainsight import store
    monkeypatch.setattr(store, "funnel_bump", lambda *args: (_ for _ in ()).throw(AssertionError("counted")))
    for header in ("DNT", "Sec-GPC"):
        assert client.post("/api/funnel", json={"event": "sample_open"}, headers={header: "1"}).is_success
        assert client.post("/api/cards/click", json={"card_id": "amex-gold"}, headers={header: "1"}).is_success
        assert client.get("/api/cards/go/amex-gold", headers={header: "1"}, follow_redirects=False).status_code == 302
