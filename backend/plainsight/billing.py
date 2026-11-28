"""Plus subscriptions through Dodo Payments, over its HTTP API (no SDK). The one payment provider (owner, 2026-11-28).

Dodo Payments (preferred when configured) is a Merchant of Record: it is the legal seller, handles sales tax and VAT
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
from sqlalchemy import select, update

from . import store
from .auth import relying_party, current_user
from .errors import error
from . import config

router = APIRouter()
PRICES = {"month": 799, "year": 7999}


def enabled() -> bool:
    """Plus is on sale once Dodo's key and both products are configured."""
    return bool(config.get("DODO_PAYMENTS_API_KEY") and config.get("DODO_PRODUCT_MONTHLY") and config.get("DODO_PRODUCT_YEARLY"))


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
    interval = "month" if req.interval == "month" else "year"
    _, origin = relying_party(request)
    body = {"product_cart": [{"product_id": config.get("DODO_PRODUCT_MONTHLY" if interval == "month" else "DODO_PRODUCT_YEARLY"), "quantity": 1}],
            "return_url": f"{origin}/?billing=success", "metadata": {"user_id": u["id"]}}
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


def _member(user_id: str | None, customer: str | None) -> dict | None:
    """The member a billing event is about: by the id we put in its metadata, else by Dodo's customer id. With neither,
    nobody: a member who never paid has no customer id, and must never match an event that names none."""
    if user_id:
        return store.one(select(store.users).where(store.users.c.id == user_id))
    return store.one(select(store.users).where(store.users.c.stripe_customer == customer)) if customer else None

def verify_standard(payload: bytes, headers, secret: str, tolerance: int = 300) -> bool:
    """Standard Webhooks (used by Dodo Payments): HMAC-SHA256 over "id.timestamp.body" with the base64 secret after whsec_."""
    try:
        wid, ts, sigs = headers.get("webhook-id", ""), headers.get("webhook-timestamp", ""), headers.get("webhook-signature", "")
        if not wid or not ts or abs(time.time() - int(ts)) > tolerance:
            return False
        key = base64.b64decode(secret.split("_", 1)[1] if secret.startswith("whsec_") else secret)
        want = base64.b64encode(hmac.new(key, f"{wid}.{ts}.".encode() + payload, hashlib.sha256).digest()).decode()
        return any(hmac.compare_digest(want, s.split(",", 1)[1]) for s in sigs.split() if s.startswith("v1,"))
    except (ValueError, IndexError):
        return False


def _iso(ts: str | None) -> float | None:
    try:
        return datetime.fromisoformat(str(ts).replace("Z", "+00:00")).timestamp() if ts else None
    except ValueError:
        return None


@router.post("/api/dodo/webhook")
async def dodo_webhook(request: Request):
    event = await _verified_event(request)
    if isinstance(event, JSONResponse):
        return event
    kind, d = event.get("type", ""), event.get("data", {}) or {}
    if not kind.startswith("subscription."):
        return {"received": True}
    customer = (d.get("customer") or {}).get("customer_id")
    row = _member((d.get("metadata") or {}).get("user_id"), customer)
    if not row:
        return {"received": True}
    now = time.time()
    if kind in ("subscription.active", "subscription.renewed", "subscription.plan_changed", "subscription.updated") and d.get("status", "active") == "active":
        until = (_iso(d.get("next_billing_date")) or now + 32 * 86400) + 86400  # a day's grace for the renewal charge
        values = {"plan": "plus", "plan_until": until}
    elif kind == "subscription.on_hold":
        values = {"plan": "plus", "plan_until": now + 3 * 86400}  # payment failed: three days to fix the card
    elif kind in ("subscription.cancelled", "subscription.expired", "subscription.failed"):
        values = {"plan": "free", "plan_until": now}
    else:
        return {"received": True}
    store.run(update(store.users).where(store.users.c.id == row["id"]).values(**values, stripe_customer=customer or row.get("stripe_customer")))
    return {"received": True}
