from concurrent.futures import ThreadPoolExecutor
from datetime import datetime, timezone

import pytest
from sqlalchemy import select

from plainsight import store
from tests.fakes import sign_in
from tests.test_jobs import dodo_post, use_dodo_secret


@pytest.fixture
def member(client, monkeypatch):
    use_dodo_secret(monkeypatch)
    monkeypatch.setenv("DODO_PRODUCT_MONTHLY", "pdt_m")
    return sign_in(client)


def event(uid, day, kind="active", status="active", **fields):
    return {"timestamp": f"2026-01-{day:02}T00:00:00Z", "type": "subscription." + kind,
            "data": {"status": status, "customer": {"customer_id": "cus_test"}, "subscription_id": "sub_test",
                     "product_id": "pdt_m", "metadata": {"user_id": uid}, "next_billing_date": "2099-01-01T00:00:00Z", **fields}}


def row(uid):
    return store.one(select(store.users).where(store.users.c.id == uid))


def test_schedule_hold_recovery_and_terminal(client, member):
    def send(e):
        assert dodo_post(client, e).status_code == 200
        return row(member)

    assert send(event(member, 1))["plan"] == "plus"
    scheduled = event(member, 2, "updated", cancel_at_next_billing_date=True)
    assert send(scheduled)["plan_until"] == datetime(2099, 1, 1, tzinfo=timezone.utc).timestamp()
    due = event(member, 3, "past_due", "past_due", past_due_ends_at="2098-01-01T00:00:00Z")
    assert send(due)["plan_until"] == datetime(2098, 1, 1, tzinfo=timezone.utc).timestamp()
    held = event(member, 4, "on_hold", "on_hold")
    assert send(held)["plan"] == "free"
    assert client.delete("/api/me").status_code == 409
    renewed = event(member, 5, "renewed")
    assert send(renewed)["plan"] == "plus"
    assert send(held) == send(renewed)
    assert send(event(member, 6, "cancelled", "cancelled"))["plan"] == "free"
    assert send(renewed)["plan"] == "free"
    assert client.delete("/api/me").status_code == 200
    assert not store.all_(select(store.billing_subscriptions))


def test_other_subscriptions_and_unmatched_identity(client, member):
    def send(e):
        assert dodo_post(client, e).status_code == 200
    send(event(member, 1))
    other = sign_in(client)
    for fields in [dict(metadata={"user_id": other}), dict(customer={"customer_id": "other"}), dict(product_id="other")]:
        send(event(member, 2, "cancelled", "cancelled", **fields))
    send(event(other, 3, subscription_id="sub_other"))
    assert row(other)["plan"] == "free" and row(member)["plan"] == "plus"
    send(event(member, 4, subscription_id="sub_repurchase"))
    send(event(member, 5, "expired", "expired", metadata={}))
    assert row(member)["plan"] == "plus"
    send(event(member, 6, "paused", "paused", subscription_id="sub_repurchase"))
    assert row(member)["plan"] == "free"


def test_concurrent_redelivery_newest_snapshot_wins(client, member):
    events = [event(member, 4, "on_hold", "on_hold"), event(member, 2), event(member, 3, "renewed")] * 4
    with ThreadPoolExecutor(max_workers=6) as pool:
        assert all(r.status_code == 200 for r in pool.map(lambda e: dodo_post(client, e), events))
    assert row(member)["plan"] == "free"
    snapshots = store.all_(select(store.billing_subscriptions))
    assert len(snapshots) == 1 and snapshots[0]["status"] == "on_hold"


def test_returning_checkout_reuses_bound_customer(client, member, monkeypatch):
    from plainsight import billing
    assert dodo_post(client, event(member, 1)).status_code == 200
    monkeypatch.setenv("DODO_PRODUCT_YEARLY", "pdt_y")
    monkeypatch.setenv("DODO_PAYMENTS_API_KEY", "synthetic")
    posts = []
    def fake(method, path, body):
        posts.append(body)
        return {"checkout_url": "https://example.invalid/test"}
    monkeypatch.setattr(billing, "_dodo", fake)
    assert dodo_post(client, event(member, 2, "on_hold", "on_hold")).status_code == 200
    user = client.get("/api/me").json()["user"]
    assert user["can_manage_billing"] and user["billing_subscription_open"] and user["plan"] == "free"
    assert client.post("/api/billing/checkout", json={"interval": "month"}).status_code == 409
    assert not posts
    assert dodo_post(client, event(member, 3, "cancelled", "cancelled")).status_code == 200
    user = client.get("/api/me").json()["user"]
    assert user["can_manage_billing"] and not user["billing_subscription_open"]
    assert client.post("/api/billing/checkout", json={"interval": "month"}).status_code == 200
    assert posts[0]["customer"] == {"customer_id": "cus_test"}
    assert posts[0]["metadata"] == {"user_id": member}


def test_invalid_signing_key_never_verifies(client, member, monkeypatch):
    monkeypatch.setenv("DODO_PAYMENTS_WEBHOOK_KEY", "whsec_!!!!")
    assert dodo_post(client, event(member, 1)).status_code == 400
    assert row(member)["plan"] == "free"
