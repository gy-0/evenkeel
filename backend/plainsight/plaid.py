"""Minimal read-only Plaid client (Sandbox by default). Only the endpoints Plainsight needs."""
from __future__ import annotations

import base64
import binascii
import json
import re
from collections import OrderedDict
from datetime import timedelta

import time

import httpx
from . import config
from .brand import BRAND
from . import households, logos

ENVS = {"sandbox": "https://sandbox.plaid.com", "production": "https://production.plaid.com"}
SANDBOX_BANKS = (
    {"id": "ins_109508", "name": "First Platypus Bank"},
    {"id": "ins_109509", "name": "First Gingham Credit Union"},
    {"id": "ins_109511", "name": "Tartan Bank"},
)
# Each one-tap test bank gets a different demo household's accounts, so linking several adds distinct data.
SANDBOX_PERSONA = {"ins_109508": "maya", "ins_109509": "diego", "ins_109511": "priya"}


class PlaidError(Exception):
    def __init__(self, code: str, message: str, status: int = 502):
        super().__init__(message)
        self.code = code
        self.status = status


# A Plaid institution id, the only shape the bank-logo route and the overview accept.
BANK_ID = re.compile(r"ins_\d{1,12}")

def env() -> str:
    e = config.get("PLAID_ENV", "sandbox").lower()
    return e if e in ENVS else "sandbox"


def enabled() -> bool:
    return bool(config.get("PLAID_CLIENT_ID") and config.get("PLAID_SECRET"))


def call(path: str, body: dict, timeout: float = 30) -> dict:
    if not enabled():
        raise PlaidError("plaid_not_configured", "Bank linking is not configured on this server yet. Try a demo household instead.", 503)
    payload = {"client_id": config.get("PLAID_CLIENT_ID"), "secret": config.get("PLAID_SECRET"), **body}
    try:
        r = httpx.post(ENVS[env()] + path, json=payload, timeout=timeout)
    except httpx.HTTPError as exc:
        raise PlaidError("plaid_unreachable", "Could not reach Plaid. Try again in a minute.") from exc
    data = r.json() if r.headers.get("content-type", "").startswith("application/json") else {}
    if r.status_code >= 400:
        raise PlaidError(data.get("error_code", "plaid_error"), data.get("display_message") or data.get("error_message") or "Plaid returned an error.", 400 if r.status_code < 500 else 502)
    return data


def link_token(user_id: str, *, update_access: str | None = None) -> str:
    # Banks that sign in on their own site (Chase, Bank of America, Wells Fargo, Capital One, ...) send the user back to
    # this address with ?oauth_state_id=…; it must be registered under Allowed redirect URIs in the Plaid dashboard.
    redirect = config.get("PLAID_REDIRECT_URI")
    hook = config.get("PLAID_WEBHOOK_URL")
    return call("/link/token/create", {
        **({"redirect_uri": redirect} if redirect else {}),
        **({"webhook": hook} if hook else {}),
        "client_name": BRAND,
        "language": "en",
        "country_codes": ["US", "CA"],
        "user": {"client_user_id": user_id},
        # https://plaid.com/docs/link/update-mode/ — existing Item, no new products or account selection.
        **({"access_token": update_access} if update_access is not None else
           {"products": ["transactions"], "transactions": {"days_requested": 730}}),
    })["link_token"]


def custom_user(persona_id: str = "maya") -> str:  # amounts are sent as USD so linked banks share one currency
    """A Sandbox custom user whose accounts and last 89 days of transactions come from a demo household."""
    h = households.build(persona_id)
    cutoff = (h["as_of"] - timedelta(days=89)).isoformat()
    accts = []
    for a in h["accounts"]:
        txs = [t for t in h["transactions"] if t["account_id"] == a["id"] and not t["pending"] and t["date"] >= cutoff]
        moved = sum(t["amount_cents"] for t in txs)
        start = a["balance_cents"] - moved if a["type"] == "depository" else a["balance_cents"] + moved if a["type"] == "credit" else a["balance_cents"]
        o = {"type": a["type"], "subtype": a["subtype"], "starting_balance": round(start / 100, 2), "meta": {"name": a["name"], "mask": a["mask"]}}
        if a["limit_cents"]:
            o["meta"]["limit"] = a["limit_cents"] / 100
        if txs:
            o["transactions"] = [{"date_transacted": t["date"], "date_posted": t["date"], "amount": -t["amount_cents"] / 100, "description": t["name"], "currency": "USD"} for t in txs]
        accts.append(o)
    return json.dumps({"override_accounts": accts})


def sandbox_public_token(institution_id: str) -> str:
    base = {"institution_id": institution_id, "initial_products": ["transactions"]}
    hook = config.get("PLAID_WEBHOOK_URL")
    attempts = (
        {**base, "options": {"override_username": "user_custom", "override_password": custom_user(SANDBOX_PERSONA.get(institution_id, "maya")), "transactions": {"days_requested": 730}}},
        {**base, "options": {"override_username": "user_transactions_dynamic", "override_password": "pass_good", "transactions": {"days_requested": 730}}},
        {**base, "options": {"override_username": "user_good", "override_password": "pass_good"}},
    )
    if hook:
        attempts = tuple({**b, "options": {**b["options"], "webhook": hook}} for b in attempts)
    last: PlaidError | None = None
    for body in attempts:
        try:
            return call("/sandbox/public_token/create", body)["public_token"]
        except PlaidError as exc:
            last = exc
    raise last  # type: ignore[misc]


def exchange(public_token: str) -> tuple[str, str]:
    d = call("/item/public_token/exchange", {"public_token": public_token})
    return d["access_token"], d["item_id"]


def institution(institution_id: str | None) -> dict:
    if not institution_id:
        return {"name": "Your bank", "color": None}
    try:
        d = call("/institutions/get_by_id", {"institution_id": institution_id, "country_codes": ["US", "CA"], "options": {"include_optional_metadata": True}})["institution"]
        # Plaid's own logo (a base64 PNG, when it has one) beats guessing the bank's favicon from its website
        return {"name": d.get("name") or "Your bank", "color": d.get("primary_color"), "url": d.get("url"), "logo": d.get("logo")}
    except PlaidError:
        return {"name": next((b["name"] for b in SANDBOX_BANKS if b["id"] == institution_id), "Your bank"), "color": None}



_LOGOS: OrderedDict[str, tuple[bytes, str] | str | None] = OrderedDict()   # institution id -> logo, per instance


def logo(institution_id: str) -> tuple[bytes, str] | str | None:
    """A bank's logo: Plaid's own PNG as (bytes, "image/png") when it has one, else the domain of the bank's site
    (for logos.icon), else None. Needs only the institution id, so it works for banks linked before logos were kept."""
    if institution_id not in _LOGOS:
        inst = institution(institution_id)
        hit: tuple[bytes, str] | str | None = None
        if inst.get("logo"):
            try:
                png = base64.b64decode(inst["logo"], validate=True)
                if png.startswith(b"\x89PNG") and len(png) < logos.MAX_IMAGE_BYTES:
                    hit = (png, "image/png")
            except (ValueError, binascii.Error):
                hit = None
        if hit is None:
            hit = logos.domain_from_url(inst.get("url")) or logos.bank_domain(inst.get("name") or "")
        _LOGOS[institution_id] = hit
        if len(_LOGOS) > 500:
            _LOGOS.popitem(last=False)
    return _LOGOS[institution_id]

def accounts(access_token: str) -> dict:
    return call("/accounts/get", {"access_token": access_token})


def transactions(access_token: str, wait_seconds: float = 20, settle_new: bool = False) -> tuple[list[dict], bool]:
    """Full history via /transactions/sync. Returns (transactions, ready). Waits briefly for a new Item's first pull.

    Plaid reports HISTORICAL_UPDATE_COMPLETE a few seconds before every transaction is visible, so for a
    brand-new Item (settle_new) it also waits until two polls in a row return the same count.
    """
    deadline = time.monotonic() + wait_seconds
    settle: int | None = -1 if settle_new else None
    while True:
        cursor, added, modified, removed, status = None, {}, {}, set(), None
        while True:
            body = {"access_token": access_token, "count": 500}
            if cursor:
                body["cursor"] = cursor
            try:
                d = call("/transactions/sync", body)
            except PlaidError as exc:
                if exc.code != "TRANSACTIONS_SYNC_MUTATION_DURING_PAGINATION" or time.monotonic() > deadline + 20:
                    raise
                cursor, added, modified, removed = None, {}, {}, set()
                continue
            status = d.get("transactions_update_status")
            for t in d.get("added", []):
                added[t["transaction_id"]] = t
            for t in d.get("modified", []):
                modified[t["transaction_id"]] = t
            removed |= {t["transaction_id"] for t in d.get("removed", [])}
            cursor = d.get("next_cursor")
            if not d.get("has_more"):
                break
        added.update(modified)
        rows = [t for k, t in added.items() if k not in removed]
        ready = status == "HISTORICAL_UPDATE_COMPLETE" or (status is None and bool(rows))
        if ready and settle is not None:
            ready = len(rows) == settle and len(rows) > 0
            settle = len(rows)
        if ready or time.monotonic() > deadline:
            return rows, ready
        time.sleep(2.5 if settle is not None else 1.5)


def remove(access_token: str) -> None:
    call("/item/remove", {"access_token": access_token})


def recurring_or_raise(access_token: str) -> list[dict]:
    """Plaid's own recurring outflow streams. They see the bank's full history, so they work even when a new link has
    only a few weeks of transactions. Raises when Plaid can't answer, so a caller that already holds an earlier answer
    can keep it instead of mistaking an outage for "no bills"."""
    return call("/transactions/recurring/get", {"access_token": access_token}, timeout=20).get("outflow_streams", [])


def recurring(access_token: str) -> list[dict]:
    """The same, for a caller with nothing to fall back on: any error (product not enabled, not ready yet) means none."""
    try:
        return recurring_or_raise(access_token)
    except PlaidError:
        return []


def sync_changes(access_token: str, cursor: str | None) -> tuple[list[dict], list[dict], list[str], str | None, str | None]:
    """Changes since `cursor` via /transactions/sync: (added, modified, removed ids, next cursor, update status).
    A mutation during pagination restarts from the same cursor, as Plaid asks."""
    for _ in range(4):
        added, modified, removed, cur, status = [], [], [], cursor, None
        try:
            while True:
                body = {"access_token": access_token, "count": 500, **({"cursor": cur} if cur else {})}
                d = call("/transactions/sync", body)
                added += d.get("added", [])
                modified += d.get("modified", [])
                removed += [t["transaction_id"] for t in d.get("removed", [])]
                status = d.get("transactions_update_status") or status
                cur = d.get("next_cursor")
                if not d.get("has_more"):
                    return added, modified, removed, cur, status
        except PlaidError as exc:
            if exc.code != "TRANSACTIONS_SYNC_MUTATION_DURING_PAGINATION":
                raise
    raise PlaidError("plaid_busy", "Plaid is updating this bank right now. Try again in a minute.")


def webhook_verification_key(key_id: str) -> dict:
    return call("/webhook_verification_key/get", {"key_id": key_id}).get("key", {})
