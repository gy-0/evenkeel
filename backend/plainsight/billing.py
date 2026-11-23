"""Plus subscriptions through Stripe Checkout and the Stripe customer portal, over Stripe's HTTP API (no SDK).

STRIPE_SECRET_KEY turns billing on; prices are created inline ($6.99 a month or $69 a year), so nothing has to be
set up in the Stripe dashboard first. STRIPE_WEBHOOK_SECRET verifies the webhook that switches a member to Plus.
"""
from __future__ import annotations

import hashlib
import hmac
import json
import os
import time

import httpx
from fastapi import APIRouter, Request
from fastapi.responses import JSONResponse
from pydantic import BaseModel
from sqlalchemy import select, update

from . import store
from .auth import _rp, current_user

router = APIRouter()
PRICES = {"month": 699, "year": 6900}


def enabled() -> bool:
    return bool(os.environ.get("STRIPE_SECRET_KEY"))


def _err(status: int, code: str, msg: str) -> JSONResponse:
    return JSONResponse({"error": {"code": code, "message": msg, "details": []}}, status_code=status)


def _stripe(path: str, data: dict) -> dict:
    r = httpx.post(f"https://api.stripe.com/v1{path}", data=data, auth=(os.environ["STRIPE_SECRET_KEY"], ""), timeout=20)
    body = r.json()
    if r.status_code >= 400:
        raise RuntimeError(body.get("error", {}).get("message", "Stripe error"))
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
        return _err(401, "signed_out", "Create an account first, so Plus has somewhere to live.")
    if not enabled():
        return _err(503, "billing_unavailable", "Plus isn't on sale yet.")
    interval = "month" if req.interval == "month" else "year"
    _, origin = _rp(request)
    data = {
        "mode": "subscription", "client_reference_id": u["id"], "allow_promotion_codes": "true",
        "success_url": f"{origin}/?billing=success", "cancel_url": f"{origin}/?billing=cancelled",
        "line_items[0][quantity]": "1",
        "line_items[0][price_data][currency]": "usd",
        "line_items[0][price_data][unit_amount]": str(PRICES[interval]),
        "line_items[0][price_data][recurring][interval]": interval,
        "line_items[0][price_data][product_data][name]": "Plainsight Plus",
        "subscription_data[metadata][user_id]": u["id"],
    }
    if u.get("stripe_customer"):
        data["customer"] = u["stripe_customer"]
    try:
        return {"url": _stripe("/checkout/sessions", data)["url"]}
    except RuntimeError as exc:
        return _err(502, "stripe_error", str(exc))


@router.post("/api/billing/portal")
def portal(request: Request):
    u = current_user(request)
    if not u or not u.get("stripe_customer"):
        return _err(400, "no_subscription", "There's no subscription to manage yet.")
    _, origin = _rp(request)
    try:
        return {"url": _stripe("/billing_portal/sessions", {"customer": u["stripe_customer"], "return_url": f"{origin}/?tab=settings"})["url"]}
    except RuntimeError as exc:
        return _err(502, "stripe_error", str(exc))


def verify(payload: bytes, header: str, secret: str, tolerance: int = 300) -> bool:
    try:
        parts = dict(p.split("=", 1) for p in header.split(",") if "=" in p)
        t = int(parts["t"])
        sigs = [v for k, v in (p.split("=", 1) for p in header.split(",")) if k == "v1"]
        want = hmac.new(secret.encode(), f"{t}.".encode() + payload, hashlib.sha256).hexdigest()
        return abs(time.time() - t) <= tolerance and any(hmac.compare_digest(want, s) for s in sigs)
    except (KeyError, ValueError):
        return False


def _period_end(sub: dict) -> float | None:
    end = sub.get("current_period_end") or next((i.get("current_period_end") for i in (sub.get("items") or {}).get("data", []) if i.get("current_period_end")), None)
    return float(end) if end else None


@router.post("/api/stripe/webhook")
async def webhook(request: Request):
    payload = await request.body()
    secret = os.environ.get("STRIPE_WEBHOOK_SECRET", "")
    if not secret or not verify(payload, request.headers.get("stripe-signature", ""), secret):
        return _err(400, "unverified", "Signature didn't verify.")
    event = json.loads(payload)
    obj = event.get("data", {}).get("object", {})
    kind = event.get("type", "")
    if kind == "checkout.session.completed" and obj.get("client_reference_id"):
        store.run(update(store.users).where(store.users.c.id == obj["client_reference_id"]).values(
            stripe_customer=obj.get("customer"), plan="plus", plan_until=time.time() + 3 * 86400))  # firmed up by the subscription event
    elif kind.startswith("customer.subscription."):
        uid = (obj.get("metadata") or {}).get("user_id")
        row = store.one(select(store.users).where(store.users.c.id == uid)) if uid else store.one(select(store.users).where(store.users.c.stripe_customer == obj.get("customer")))
        if row:
            active = obj.get("status") in ("active", "trialing", "past_due") and kind != "customer.subscription.deleted"
            store.run(update(store.users).where(store.users.c.id == row["id"]).values(
                plan="plus" if active else "free", plan_until=_period_end(obj) if active else time.time(), stripe_customer=obj.get("customer") or row.get("stripe_customer")))
    return {"received": True}
