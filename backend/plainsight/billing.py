"""Plus subscriptions through Dodo Payments, over its HTTP API (no SDK). The one payment provider (owner, 2026-11-28).

Dodo Payments is a Merchant of Record: it is the legal seller, handles sales tax and VAT
worldwide, and accepts sellers verified with a Chinese ID, paying out in USD. Set
  DODO_PAYMENTS_API_KEY, DODO_PAYMENTS_WEBHOOK_KEY (whsec_...), DODO_PRODUCT_MONTHLY, DODO_PRODUCT_YEARLY
  and DODO_PAYMENTS_ENV=test while testing (live by default).
The two products are subscription products created in the Dodo dashboard ($7.99 monthly, $79.99 yearly).
Webhook endpoint: /api/dodo/webhook (events subscription.*).

The users.stripe_customer column holds the member's Dodo customer id; it keeps its historical name because renaming a
column on the production database is a migration of its own.
"""
from __future__ import annotations

import base64
import hashlib
import hmac
import json
import time
from datetime import datetime

import httpx
from fastapi import APIRouter, Request
from fastapi.responses import JSONResponse
from pydantic import BaseModel
from sqlalchemy import func, select, text, update
from sqlalchemy.dialects.postgresql import insert as pg_insert
from sqlalchemy.dialects.sqlite import insert as sqlite_insert

from . import store
from .auth import relying_party, current_user
from .errors import error
from . import config

router = APIRouter()
PRICES = {"month": 799, "year": 7999}


def enabled() -> bool:
    """Don't sell a plan if we can't verify the event that activates it."""
    return all(config.get(k) for k in ("DODO_PAYMENTS_API_KEY", "DODO_PRODUCT_MONTHLY", "DODO_PRODUCT_YEARLY", "DODO_PAYMENTS_WEBHOOK_KEY"))


def _dodo(method: str, path: str, data: dict | None = None) -> dict:
    base = "https://test.dodopayments.com" if config.get("DODO_PAYMENTS_ENV", "live") == "test" else "https://live.dodopayments.com"
    r = httpx.request(method, base + path, json=data, headers={"Authorization": f"Bearer {config.get('DODO_PAYMENTS_API_KEY')}"}, timeout=20)
    body = r.json() if r.content else {}
    if r.status_code >= 400:
        raise RuntimeError((body or {}).get("message") or "Dodo Payments error")
    return body


@router.get("/api/billing/status")
def status():
    return {"enabled": enabled(), "prices": PRICES}


class Checkout(BaseModel):
    interval: str = "year"


@router.post("/api/billing/checkout")
def checkout(req: Checkout, request: Request):
    u = current_user(request)
    if not u:
        return error(401, "signed_out", "Create an account first, so Plus has somewhere to live.")
    if not enabled():
        return error(503, "billing_unavailable", "Plus isn't on sale yet.")
    if has_open_subscription(u):
        return error(409, "subscription_open", "Manage the existing subscription before starting another one.",
                     zh={"message_zh": "请先管理现有订阅，再开通新订阅。"})
    interval = "month" if req.interval == "month" else "year"
    _, origin = relying_party(request)
    body = {"product_cart": [{"product_id": config.get("DODO_PRODUCT_MONTHLY" if interval == "month" else "DODO_PRODUCT_YEARLY"), "quantity": 1}],
            "return_url": f"{origin}/?billing=success", "metadata": {"user_id": u["id"]}}
    if u.get("stripe_customer"):
        body["customer"] = {"customer_id": u["stripe_customer"]}
    try:
        return {"url": _dodo("POST", "/checkouts", body)["checkout_url"]}
    except RuntimeError as exc:
        return error(502, "billing_error", str(exc))


@router.post("/api/billing/portal")
def portal(request: Request):
    u = current_user(request)
    if not u or not u.get("stripe_customer"):
        return error(400, "no_subscription", "There's no subscription to manage yet.")
    if not enabled():
        return error(503, "billing_unavailable", "Billing isn't configured on this server.")
    try:
        return {"url": _dodo("POST", f"/customers/{u['stripe_customer']}/customer-portal/session")["link"]}
    except RuntimeError as exc:
        return error(502, "billing_error", str(exc))


async def _verified_event(request: Request) -> dict | JSONResponse:
    """Dodo's webhook as a JSON object, once its signature verifies; else the 400 to answer."""
    payload = await request.body()
    secret = config.get("DODO_PAYMENTS_WEBHOOK_KEY", "")
    if not secret or not verify_standard(payload, request.headers, secret):
        return error(400, "unverified", "Signature didn't verify.")
    try:
        event = json.loads(payload)
    except ValueError:
        return error(400, "bad_request", "Invalid webhook payload.")
    return event if isinstance(event, dict) else error(400, "bad_request", "Invalid webhook payload.")


def verify_standard(payload: bytes, headers, secret: str, tolerance: int = 300) -> bool:
    """Standard Webhooks (used by Dodo Payments): HMAC-SHA256 over "id.timestamp.body" with the base64 secret after whsec_."""
    try:
        wid, ts, sigs = headers.get("webhook-id", ""), headers.get("webhook-timestamp", ""), headers.get("webhook-signature", "")
        if not wid or not ts or abs(time.time() - int(ts)) > tolerance:
            return False
        key = base64.b64decode(secret.removeprefix("whsec_"), validate=True)
        if not key:
            return False
        want = base64.b64encode(hmac.new(key, f"{wid}.{ts}.".encode() + payload, hashlib.sha256).digest()).decode()
        return any(hmac.compare_digest(want, s.split(",", 1)[1]) for s in sigs.split() if s.startswith("v1,"))
    except (ValueError, IndexError):
        return False


def _iso(ts: str | None) -> float | None:
    try:
        dt = datetime.fromisoformat(ts.replace("Z", "+00:00")) if isinstance(ts, str) else None
        return dt.timestamp() if dt and dt.tzinfo else None
    except (ValueError, OverflowError):
        return None


TERMINAL = {"cancelled", "expired", "failed"}
EVENT_STATUS = {"active": "active", "renewed": "active", "unpaused": "active", "on_hold": "on_hold",
                "past_due": "past_due", "paused": "paused", **{s: s for s in TERMINAL}}


def has_open_subscription(member: dict) -> bool:
    if not member.get("stripe_customer"):
        return False
    if member.get("plan") == "plus" and (member.get("plan_until") or 0) > time.time():
        return True  # also protect pre-snapshot live subscriptions during migration
    t = store.billing_subscriptions
    return bool(store.one(select(t.c.subscription_id).where(t.c.user_id == member["id"], t.c.status.not_in(TERMINAL)).limit(1)))


def _apply(event: dict) -> None:
    kind, d = event.get("type"), event.get("data")
    if not isinstance(kind, str) or not kind.startswith("subscription.") or not isinstance(d, dict):
        return
    action = kind.removeprefix("subscription.")
    status = d.get("status")
    if action in ("updated", "plan_changed", "update_payment_method"):
        if status not in EVENT_STATUS.values():
            return
    elif action not in EVENT_STATUS or EVENT_STATUS[action] != status:
        return
    product = d.get("product_id")
    if not product or product not in (config.get("DODO_PRODUCT_MONTHLY"), config.get("DODO_PRODUCT_YEARLY")):
        return
    sid, customer_data, metadata = d.get("subscription_id"), d.get("customer"), d.get("metadata", {})
    customer = customer_data.get("customer_id") if isinstance(customer_data, dict) else None
    if not isinstance(metadata, dict) or not isinstance(sid, str) or not 0 < len(sid) <= 128:
        return
    uid = metadata.get("user_id")
    at = _iso(event.get("timestamp"))  # signed event creation time, never the retry's signature timestamp
    if not isinstance(customer, str) or not 0 < len(customer) <= 64 or at is None:
        return
    until = 0.0
    if status in ("active", "past_due"):
        until = _iso(d.get("next_billing_date" if status == "active" else "past_due_ends_at"))
        if until is None:
            return  # never manufacture a paid period
        expiry = _iso(d.get("expires_at"))
        if expiry is not None:
            until = min(until, expiry)

    t, u = store.billing_subscriptions, store.users
    with store.engine().begin() as c:
        # Serialize first binding of this customer, including across different claimed members.
        # The member lock also serializes projection from multiple subscriptions.
        if c.dialect.name == "sqlite":
            c.exec_driver_sql("BEGIN IMMEDIATE")
        else:
            c.execute(text("SELECT pg_advisory_xact_lock(hashtextextended(:customer, 0))"), {"customer": customer})
        prev = c.execute(select(t).where(t.c.subscription_id == sid)).mappings().first()
        if prev and (customer != prev["customer"] or (uid is not None and uid != prev["user_id"])):
            return
        owner = prev["user_id"] if prev else uid
        if not isinstance(owner, str) or not owner:
            return
        member = c.execute(select(u).where(u.c.id == owner).with_for_update()).mappings().first()
        if not member or member["stripe_customer"] not in (None, customer):
            return
        if c.execute(select(u.c.id).where(u.c.stripe_customer == customer, u.c.id != owner)).first():
            return
        values = dict(status=status, event_at=at, access_until=until)
        if prev:
            # Terminal IDs cannot reactivate. Equal-time conflicts prefer the least access.
            if prev["status"] in TERMINAL or at < prev["event_at"]:
                return
            if at == prev["event_at"] and status not in TERMINAL and until >= prev["access_until"]:
                return
            c.execute(t.update().where(t.c.subscription_id == sid).values(**values))
        else:
            ins = pg_insert if c.dialect.name == "postgresql" else sqlite_insert
            if not c.execute(ins(t).values(subscription_id=sid, user_id=owner, customer=customer,
                                            **values).on_conflict_do_nothing().returning(t.c.subscription_id)).scalar_one_or_none():
                return
        deadline = c.execute(select(func.max(t.c.access_until)).where(t.c.user_id == owner)).scalar_one()
        c.execute(update(u).where(u.c.id == owner).values(plan="plus" if deadline > time.time() else "free",
                                                         plan_until=deadline, stripe_customer=customer))


@router.post("/api/dodo/webhook")
async def dodo_webhook(request: Request):
    event = await _verified_event(request)
    if isinstance(event, JSONResponse):
        return event
    _apply(event)
    return {"received": True}
