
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


def test_signed_in_member_reads_their_funnel(client, monkeypatch):
    from tests.fakes import sign_in, fake_plaid
    fake_plaid(monkeypatch)
    sign_in(client)
    client.post("/api/funnel", json={"event": "landing_viewed", "lang": "en"})
    r = client.get("/api/me/funnel")
    assert r.status_code == 200 and "rows" in r.json()
