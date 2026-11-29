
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


def test_the_funnel_read_is_members_only(client):
    assert client.get("/api/me/funnel").status_code == 401


def test_signed_in_member_reads_their_funnel(client, monkeypatch):
    from tests.fakes import sign_in, fake_plaid
    fake_plaid(monkeypatch)
    sign_in(client)
    client.post("/api/funnel", json={"event": "landing_viewed", "lang": "en"})
    r = client.get("/api/me/funnel")
    assert r.status_code == 200 and "rows" in r.json()
