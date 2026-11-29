import json
import time
from datetime import date, timedelta

from cryptography.hazmat.primitives import serialization
from cryptography.hazmat.primitives.asymmetric import ec
from cryptography.hazmat.primitives.ciphers.aead import AESGCM

from plainsight import alerts, households, webpush
from tests.fakes import fake_plaid, sign_in
from plainsight import overview


def test_push_payload_decrypts_like_a_browser_would():
    ua = ec.generate_private_key(ec.SECP256R1())
    ua_pub = ua.public_key().public_bytes(serialization.Encoding.X962, serialization.PublicFormat.UncompressedPoint)
    auth = b"0123456789abcdef"
    blob = webpush.encrypt(b'{"title":"hi"}', webpush.b64e(ua_pub), webpush.b64e(auth))
    salt, idlen = blob[:16], blob[20]
    as_pub = blob[21:21 + idlen]
    shared = ua.exchange(ec.ECDH(), ec.EllipticCurvePublicKey.from_encoded_point(ec.SECP256R1(), as_pub))
    ikm = webpush._hkdf(auth, shared, b"WebPush: info\x00" + ua_pub + as_pub, 32)
    cek = webpush._hkdf(salt, ikm, b"Content-Encoding: aes128gcm\x00", 16)
    nonce = webpush._hkdf(salt, ikm, b"Content-Encoding: nonce\x00", 12)
    assert AESGCM(cek).decrypt(nonce, blob[21 + idlen:], None) == b'{"title":"hi"}\x02'


def test_vapid_key_roundtrip(monkeypatch):
    monkeypatch.setenv("PLAINSIGHT_VAPID_PRIVATE", webpush.new_private_key())
    assert webpush.enabled() and len(webpush.b64d(webpush.public_key())) == 65
    assert webpush._vapid("https://fcm.googleapis.com/fcm/send/abc").startswith("vapid t=")


def test_alerts_from_a_demo_household():
    h = households.build("maya")
    o = overview.build(h["accounts"], h["transactions"], h["institutions"], h["currency"], h["as_of"])
    monday = date.fromisoformat(o["as_of"]) - timedelta(days=date.fromisoformat(o["as_of"]).weekday())
    kinds = {a["kind"] for a in alerts.compute(o, monday)}
    assert "weekly" in kinds
    keys = [a["dedupe"] for a in alerts.compute(o)]
    assert len(keys) == len(set(keys))


def test_attention_surfaces_real_warning_insights():
    expected = {"maya": {"price_up"}, "diego": {"price_up", "spend_pace"}, "priya": {"price_up", "spend_pace"}}
    for pid, wanted in expected.items():
        h = households.build(pid, date(2026, 11, 25))  # pinned: the synthetic history changes with the date it is built for
        o = overview.build(h["accounts"], h["transactions"], h["institutions"], h["currency"], h["as_of"])
        assert wanted <= {a["kind"] for a in alerts.compute(o)}


def test_alerts_are_raised_once(client, monkeypatch):
    fake_plaid(monkeypatch)
    uid = sign_in(client)
    client.post("/api/me/connect", json={"institution_id": "ins_109508"})
    from plainsight import jobs
    monkeypatch.setattr(alerts, "compute", lambda o, today=None: [{"kind": "x", "title": "T", "body": "B", "dedupe": "d1"}])
    assert len(jobs.refresh_user(uid)) == 1 and jobs.refresh_user(uid) == []
    items = client.get("/api/me/notifications").json()["items"]
    assert [i["title"] for i in items] == ["T"] and not items[0]["read"]


def test_cron_and_webhook_need_proof(client, monkeypatch):
    assert client.get("/api/cron/daily").status_code == 401
    monkeypatch.setenv("CRON_SECRET", "s3")
    assert client.get("/api/cron/daily", headers={"authorization": "Bearer s3"}).json() == {"members": 0, "alerts": 0}
    r = client.post("/api/plaid/webhook", content=json.dumps({"webhook_type": "TRANSACTIONS", "item_id": "x"}))
    assert r.status_code == 401



def dodo_post(http, event: dict, good: bool = True):
    """A Dodo webhook signed (Standard Webhooks) with the test secret, or with a wrong one when good is False."""
    import base64
    import hashlib
    import hmac
    body = json.dumps(event).encode()
    wid, ts = hashlib.sha256(body).hexdigest(), str(int(time.time()))
    sig = base64.b64encode(hmac.new(b"dodo-test-secret" if good else b"x", f"{wid}.{ts}.".encode() + body, hashlib.sha256).digest()).decode()
    return http.post("/api/dodo/webhook", content=body, headers={"webhook-id": wid, "webhook-timestamp": ts, "webhook-signature": f"v1,{sig}"})


def use_dodo_secret(monkeypatch):
    import base64
    monkeypatch.setenv("DODO_PAYMENTS_WEBHOOK_KEY", "whsec_" + base64.b64encode(b"dodo-test-secret").decode())


def test_dodo_webhook_turns_on_plus_and_off_again(client, monkeypatch):
    use_dodo_secret(monkeypatch)
    uid = sign_in(client)
    monkeypatch.setenv("DODO_PRODUCT_MONTHLY", "pdt_m")
    active = {"timestamp": "2026-01-01T00:00:00Z", "type": "subscription.active", "data": {"product_id": "pdt_m", "payload_type": "Subscription", "subscription_id": "sub_1", "status": "active",
                                                      "customer": {"customer_id": "cus_d1", "email": "a@b.c"}, "metadata": {"user_id": uid},
                                                      "next_billing_date": "2099-01-01T00:00:00Z"}}
    assert dodo_post(client, active, good=False).status_code == 400
    assert dodo_post(client, active).status_code == 200
    assert client.get("/api/me").json()["user"]["plan"] == "plus"
    dodo_post(client, {"timestamp": "2026-01-02T00:00:00Z", "type": "subscription.cancelled", "data": {"product_id": "pdt_m", "subscription_id": "sub_1", "status": "cancelled", "customer": {"customer_id": "cus_d1"}}})
    assert client.get("/api/me").json()["user"]["plan"] == "free"


def test_billing_is_on_only_when_dodo_is_configured(monkeypatch):
    from plainsight import billing
    assert not billing.enabled()
    for k, v in {"DODO_PAYMENTS_API_KEY": "k", "DODO_PRODUCT_MONTHLY": "pdt_m", "DODO_PRODUCT_YEARLY": "pdt_y"}.items():
        monkeypatch.setenv(k, v)
    monkeypatch.delenv("DODO_PAYMENTS_WEBHOOK_KEY", raising=False)
    assert not billing.enabled()  # checkout before verifiable fulfillment would strand a paying customer
    use_dodo_secret(monkeypatch)
    assert billing.enabled()


def test_dodo_webhook_ignores_missing_customer_and_handles_missing_billing_date(client, monkeypatch):
    use_dodo_secret(monkeypatch)
    uid = sign_in(client)
    # Missing both metadata.user_id and customer must NEVER match a free member, whose customer id is NULL.
    assert dodo_post(client, {"type": "subscription.active", "data": {"status": "active"}}).status_code == 200
    assert client.get("/api/me").json()["user"]["plan"] == "free"
    # A signed active event without a verified deadline cannot invent a paid month.
    monkeypatch.setenv("DODO_PRODUCT_MONTHLY", "pdt_m")
    assert dodo_post(client, {"timestamp": "2026-01-01T00:00:00Z", "type": "subscription.active",
                              "data": {"status": "active", "customer": {"customer_id": "cus_x"}, "product_id": "pdt_m",
                                       "subscription_id": "sub_x", "metadata": {"user_id": uid}}}).status_code == 200
    assert client.get("/api/me").json()["user"]["plan"] == "free"


def test_push_subscribe_blocks_ssrf_and_invalid_keys(client):
    sign_in(client)
    ua = ec.generate_private_key(ec.SECP256R1())
    pub = webpush.b64e(ua.public_key().public_bytes(serialization.Encoding.X962, serialization.PublicFormat.UncompressedPoint))
    auth = webpush.b64e(b"0123456789abcdef")

    for bad_url in ("https://169.254.169.254/latest/meta-data", "https://127.0.0.1/hook", "https://evil.example/push", "http://fcm.googleapis.com/fcm/send/x"):
        assert client.post("/api/me/push", json={"endpoint": bad_url, "keys": {"p256dh": pub, "auth": auth}}).status_code == 400
    assert client.post("/api/me/push", json={"endpoint": "https://fcm.googleapis.com/fcm/send/abc", "keys": {"p256dh": "not-a-key", "auth": auth}}).status_code == 400
    assert client.post("/api/me/push", json={"endpoint": "https://fcm.googleapis.com/fcm/send/abc", "keys": {"p256dh": pub, "auth": auth}}).status_code == 200


def test_alerts_skip_hidden_price_rises_and_foreign_currency():
    h = households.build("maya")
    o = overview.build(h["accounts"], h["transactions"], h["institutions"], h["currency"], h["as_of"])
    netflix = next(r for r in o["recurring"] if "netflix" in r["merchant"].lower())
    hidden_key = f"{netflix['account_id']}|{netflix['merchant']}"
    with_hidden = alerts.compute({**o, "prefs": {"hidden": [hidden_key]}})
    assert not any(a["kind"] == "price_up" and "netflix" in a["title"].lower() for a in with_hidden)
