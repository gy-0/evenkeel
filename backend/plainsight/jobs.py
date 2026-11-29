"""Keeping members' data fresh without them opening the app: Plaid's webhook syncs a bank the moment it has news,
a daily job catches everything else, and both raise alerts and send them as push notifications."""
from __future__ import annotations

import base64
import hashlib
import hmac
import json
import logging
import time
from urllib.parse import urlparse

from cryptography.hazmat.primitives.asymmetric import ec
from cryptography.hazmat.primitives import hashes
from cryptography.hazmat.primitives.asymmetric.utils import encode_dss_signature
from fastapi import APIRouter, Request
from pydantic import BaseModel, Field
from sqlalchemy import delete, insert, select, update

from . import alerts, billing, plaid, store, webpush
from .auth import current_user
from .me import build, sync_item
from .errors import error
from . import config

log = logging.getLogger(__name__)
router = APIRouter()


def _may_receive_push(u: dict) -> bool:
    """Push is the paid knock on the door: once Plus is on sale, it reaches Plus members. While billing is off
    nobody can subscribe, so nobody loses the knocks they already had. The in-app notification centre is never gated."""
    if not billing.enabled():
        return True
    return u.get("plan") == "plus" and (u.get("plan_until") or 0) > time.time()


def refresh_user(user_id: str, sync: bool = True) -> list[dict]:
    """Sync a member's banks, raise any new alerts and push them. Returns the alerts that were new."""
    u = store.one(select(store.users).where(store.users.c.id == user_id))
    if not u:
        return []
    if sync:
        for r in store.all_(select(store.items).where(store.items.c.user_id == user_id)):
            sync_item(r)
    o = build(u)
    seen = {r["dedupe"] for r in store.all_(select(store.notifications.c.dedupe).where(store.notifications.c.user_id == user_id))}
    new = [a for a in alerts.compute(o) if a["dedupe"] not in seen]
    for a in new:
        a["id"] = store.new_id()
        store.run(insert(store.notifications).values(id=a["id"], user_id=user_id, kind=a["kind"], title=a["title"], body=a["body"],
                                                     dedupe=a["dedupe"], created_at=time.time(), read=False, pushed=False))
    if new and webpush.enabled() and _may_receive_push(u):
        subs = store.all_(select(store.push_subs).where(store.push_subs.c.user_id == user_id))
        for a in new[:3]:  # never more than three buzzes at once
            for s in subs:
                try:
                    status = webpush.send(s, {"title": a["title"], "body": a["body"], "tag": a["kind"], "url": "/?tab=home"})
                    if status in (404, 410):
                        store.run(delete(store.push_subs).where(store.push_subs.c.endpoint == s["endpoint"]))
                except Exception as exc:  # noqa: BLE001 - one bad endpoint never stops the rest
                    log.warning("push failed: %s", exc)
            store.run(update(store.notifications).where(store.notifications.c.id == a["id"]).values(pushed=True))
    return new


# ---- push subscriptions and the notification centre ----------------------------------------------------------------

@router.get("/api/push/key")
def push_key():
    return {"key": webpush.public_key()}


class PushSub(BaseModel):
    endpoint: str = Field(max_length=1024)
    keys: dict


_PUSH_HOST_SUFFIXES = (
    ".push.apple.com",
    ".push.services.mozilla.com",
    ".notify.windows.com",
    ".push.samsungosp.com",
)
_PUSH_HOSTS = frozenset({
    "fcm.googleapis.com",
    "android.googleapis.com",
    "updates.push.services.mozilla.com",
    "web.push.apple.com",
})


def _valid_push_endpoint(endpoint: str) -> bool:
    u = urlparse(endpoint)
    host = (u.hostname or "").lower()
    if u.scheme != "https" or not host or u.username or u.password or u.port not in (None, 443):
        return False
    return host in _PUSH_HOSTS or any(host.endswith(s) for s in _PUSH_HOST_SUFFIXES)


@router.post("/api/me/push")
def push_subscribe(req: PushSub, request: Request):
    u = current_user(request)
    if not u:
        return error(401, "signed_out", "Sign in first.")
    p256dh = str(req.keys.get("p256dh") or "")
    auth = str(req.keys.get("auth") or "")
    if not _valid_push_endpoint(req.endpoint) or not p256dh or not auth:
        return error(400, "bad_request", "That push subscription is incomplete or unsupported.")
    try:
        ec.EllipticCurvePublicKey.from_encoded_point(ec.SECP256R1(), webpush.b64d(p256dh))
        if len(webpush.b64d(auth)) < 8:
            raise ValueError("auth too short")
    except Exception:  # noqa: BLE001
        return error(400, "bad_request", "Invalid push encryption keys.")
    store.run(delete(store.push_subs).where(store.push_subs.c.endpoint == req.endpoint),
              insert(store.push_subs).values(endpoint=req.endpoint, user_id=u["id"], p256dh=p256dh[:200],
                                             auth=auth[:100], created_at=time.time()))
    return {"ok": True}


@router.get("/api/me/notifications")
def notifications(request: Request):
    u = current_user(request)
    if not u:
        return error(401, "signed_out", "Sign in first.")
    rows = store.all_(select(store.notifications).where(store.notifications.c.user_id == u["id"]).order_by(store.notifications.c.created_at.desc()).limit(50))
    return {"items": [{k: r[k] for k in ("id", "kind", "title", "body", "created_at", "read")} for r in rows]}


@router.post("/api/me/notifications/read")
def notifications_read(request: Request):
    u = current_user(request)
    if not u:
        return error(401, "signed_out", "Sign in first.")
    store.run(update(store.notifications).where(store.notifications.c.user_id == u["id"]).values(read=True))
    return {"ok": True}


# ---- Plaid webhook and the daily job --------------------------------------------------------------------------------

def _verify_plaid(request: Request, body: bytes) -> bool:
    """Plaid signs each webhook with a short-lived ES256 JWT over the body's SHA-256 (Plaid-Verification header)."""
    token = request.headers.get("plaid-verification")
    if not token:
        return False
    try:
        def d(s: str) -> bytes:
            return base64.urlsafe_b64decode(s + "=" * (-len(s) % 4))
        h64, c64, s64 = token.split(".")
        header = json.loads(d(h64))
        if header.get("alg") != "ES256":
            return False
        jwk = plaid.webhook_verification_key(header["kid"])
        pub = ec.EllipticCurvePublicNumbers(int.from_bytes(d(jwk["x"]), "big"), int.from_bytes(d(jwk["y"]), "big"), ec.SECP256R1()).public_key()
        sig = d(s64)
        if len(sig) != 64:
            return False
        pub.verify(encode_dss_signature(int.from_bytes(sig[:32], "big"), int.from_bytes(sig[32:], "big")), f"{h64}.{c64}".encode(), ec.ECDSA(hashes.SHA256()))
        claims = json.loads(d(c64))
        return abs(time.time() - claims["iat"]) < 300 and hmac.compare_digest(claims["request_body_sha256"], hashlib.sha256(body).hexdigest())
    except Exception:  # noqa: BLE001
        return False


@router.post("/api/plaid/webhook")
async def plaid_webhook(request: Request):
    body = await request.body()
    if not _verify_plaid(request, body):
        return error(401, "unverified", "Webhook signature didn't verify.")
    try:
        msg = json.loads(body)
    except ValueError:
        return error(400, "bad_request", "Invalid webhook payload.")
    if not isinstance(msg, dict):
        return error(400, "bad_request", "Invalid webhook payload.")
    if msg.get("webhook_type") in ("TRANSACTIONS", "ITEM") and msg.get("item_id"):
        row = store.one(select(store.items).where(store.items.c.plaid_item_id == msg["item_id"]))
        if row:
            if msg.get("webhook_code") in ("SYNC_UPDATES_AVAILABLE", "DEFAULT_UPDATE", "INITIAL_UPDATE", "HISTORICAL_UPDATE"):
                sync_item(row)
                refresh_user(row["user_id"], sync=False)
            elif msg.get("webhook_code") in ("ERROR", "PENDING_EXPIRATION", "PENDING_DISCONNECT", "USER_PERMISSION_REVOKED"):
                code = msg["webhook_code"]
                if code == "ERROR":
                    details = msg.get("error")
                    code = details.get("error_code") if isinstance(details, dict) else None
                code = code if isinstance(code, str) and len(code) <= 64 and code.replace("_", "").isalnum() else "item_error"
                if code in ("PENDING_EXPIRATION", "PENDING_DISCONNECT"):
                    # A renewal deadline is not a failed bank pull; don't mask an existing real error.
                    store.run(update(store.items).where(store.items.c.id == row["id"], store.items.c.status != "error").values(error=code))
                else:
                    store.run(update(store.items).where(store.items.c.id == row["id"]).values(status="error", error=code))
    return {"ok": True}


@router.get("/api/cron/daily")
def daily(request: Request):
    secret = config.get("CRON_SECRET")
    auth_header = request.headers.get("authorization") or ""
    if not secret or not hmac.compare_digest(auth_header, f"Bearer {secret}"):
        return error(401, "unauthorized", "Not allowed.")
    started, done, raised = time.time(), 0, 0
    for u in store.all_(select(store.users.c.id)):
        if time.time() - started > 250:  # stay inside the function's time limit; the rest run tomorrow first
            break
        try:
            raised += len(refresh_user(u["id"]))
            done += 1
        except Exception as exc:  # noqa: BLE001
            log.warning("daily refresh failed for a member: %s", exc)
    return {"members": done, "alerts": raised}
