"""Everything a signed-in member does: link banks (kept server-side), sync them, see one overview, edit transactions,
ask questions, and delete it all. Free members get two banks, 90 days of history and 10 AI answers a month; Plus
lifts all three.
"""
from __future__ import annotations

import hashlib
import json
import time
import uuid
from datetime import date, datetime, timedelta

from fastapi import APIRouter, Request
from fastapi.responses import JSONResponse, PlainTextResponse
from pydantic import BaseModel, Field
from sqlalchemy import insert, or_, select, update

from . import account_identity, clock, config
from . import ai, alerts, ask, billing, cards, digest, enrich, money, plaid, store, taxpack, vault
from .auth import current_user, public_user
from . import overview
from . import safe
from .errors import error
from .limits import HourlyLimit
from .memory import SECRET_REFUSAL, SECRET_REFUSAL_ZH, clean_fact, clean_list, storable_fact
from .plan import forecast as _forecast, goals as _goals
from .review import build as _review

router = APIRouter()
# Explicit full-household refreshes make several provider calls per bank. Webhook and cron pulls are separate.
MANUAL_SYNC_LIMIT = HourlyLimit(per_key=12, total=2400)

REPAIR_LIMIT = HourlyLimit(per_key=8, total=1600)
VERIFY_LIMIT = HourlyLimit(per_key=12, total=2400)
REPAIR_CODES = {"ITEM_LOGIN_REQUIRED", "PENDING_EXPIRATION", "PENDING_DISCONNECT"}


def _item_error(row):
    raw = str(row.get("error") or "item_error")
    # Earlier signed webhook deliveries stored a JSON object/string; sync failures used CODE: detail.
    try:
        obj = json.loads(raw)
    except ValueError:
        obj = None
    code = obj.get("error_code") if isinstance(obj, dict) else obj if isinstance(obj, str) else raw.split(":", 1)[0]
    return code if isinstance(code, str) and code.replace("_", "").isalnum() and len(code) <= 64 else "item_error"


FREE_BANKS = 2
FREE_DAYS = 90
FREE_ASKS = 10


def signed_in_member(request: Request) -> dict | None:
    return current_user(request) if store.configured() else None


def is_plus(u: dict) -> bool:
    return public_user(u)["plan"] == "plus"


def _meta(row: dict) -> dict:
    """The connection metadata the overview expects, without the access token."""
    i = row["institution"]
    return {"item_id": row["id"], "status": row["status"], "i": i["id"], "inst": i.get("plaid_id"), "n": i["name"], "c": i.get("color"), "w": i.get("website"), "s": i.get("synthetic", False)}


def sync_item(row: dict, *, renewal_verified: bool = False) -> None:
    """Apply a delta only to the snapshot it was read from; webhooks, cron and a member may overlap."""
    conn = vault.unseal(row["sealed"])
    access = conn["a"]
    txns = dict(row.get("transactions") or {})
    try:
        added, modified, removed, cursor, status = plaid.sync_changes(access, row.get("cursor"))
        for t in added + modified:
            txns[t["transaction_id"]] = t
        for k in removed:
            txns.pop(k, None)
        accts = plaid.accounts(access)
        try:
            streams = plaid.recurring_or_raise(access)
        except plaid.PlaidError:
            # The bills the bank already told us about are still bills: one failed call must not wipe them (and
            # quietly raise safe to spend). A first sync with nothing stored yet simply has none.
            streams = row.get("streams") or []
        due = _item_error(row)
        # Updating transactions does not renew bank consent. Preserve its warning across routine pulls.
        pending = due if due in ("PENDING_EXPIRATION", "PENDING_DISCONNECT") and not renewal_verified else None
        values = {"cursor": cursor, "transactions": txns, "accounts": accts, "streams": streams, "synced_at": time.time(),
                  "status": "ok" if status in (None, "HISTORICAL_UPDATE_COMPLETE") else "syncing", "error": pending}
    except plaid.PlaidError as exc:
        values = {"status": "error", "error": exc.code}
    # Never rewind a newer cursor/balance or clear a connection error reported while the pull was in flight.
    c = store.items.c
    store.run(update(store.items).where(c.id == row["id"], c.cursor == row.get("cursor"),
                                        c.synced_at == row.get("synced_at"), c.status == row["status"],
                                        c.error == row.get("error")).values(**values))


def apply_edits(rows: list[dict], prefs: dict) -> None:
    """The member's own corrections win over the bank's: renamed merchants, re-filed categories, notes, then rules."""
    edits = prefs.get("edits", {})
    rules = prefs.get("rules", [])
    for t in rows:
        text = f"{t.get('merchant') or ''} {t['name']}".lower()
        for r in rules:
            if r.get("match") and r["match"].lower() in text:
                if r.get("category") in money.CATEGORY_NAMES:
                    t["category"] = r["category"]
                if r.get("merchant"):
                    t["merchant"] = r["merchant"]
                    t.pop("display_name", None)
        e = edits.get(t["id"])
        if e:
            if e.get("category") in money.CATEGORY_NAMES:
                t["category"] = e["category"]
                t["subcategory"] = None
            if e.get("merchant"):
                t["merchant"] = e["merchant"]
                t.pop("display_name", None)
            if e.get("note"):
                t["note"] = e["note"]
            if "income" in e:
                t["_income"] = bool(e["income"])  # the member's word wins over the bank's filing, everywhere
            t["edited"] = True


def build(u: dict) -> dict:
    """The member's overview from stored data (no Plaid calls)."""
    rows = store.all_(select(store.items).where(store.items.c.user_id == u["id"]).order_by(store.items.c.created_at, store.items.c.id))
    prefs = store.get_prefs(u["id"])
    plus = is_plus(u)
    cutoff = (clock.today() - timedelta(days=FREE_DAYS)).isoformat()
    fetched = []
    for r in rows:
        if r["status"] == "error" and not r.get("accounts"):
            fetched.append((_meta(r), plaid.PlaidError(_item_error(r), "This bank needs attention.")))
            continue
        raw = list((r.get("transactions") or {}).values())
        if not plus:
            raw = [t for t in raw if (t.get("date") or "") >= cutoff]
        fetched.append((_meta(r), (r.get("accounts") or {"accounts": []}, (raw, r["status"] != "syncing"), r.get("streams") or [])))
    # When each bank last answered, and which ones have stopped: their last known balances are still shown, but never
    # as if they were fresh.
    freshness = {r["institution"]["id"]: {"synced_at": r.get("synced_at"),
                                          **({"stale": {"code": _item_error(r)}} if r["status"] == "error" else {}),
                                          **({"repair_id": r["id"]} if _item_error(r) in REPAIR_CODES else {})}
                 for r in rows}
    settings = {"hidden": prefs.get("hidden", []), "tax": safe.clean_tax(prefs.get("tax")), "cushion_months": safe.clean_cushion_months(prefs.get("cushion_months")),
                "card_profile": cards.clean_profile(prefs.get("card_profile"))}
    o = plaid_overview(fetched, edit=lambda rows: apply_edits(rows, prefs), settings=settings, limit_key=u["id"]) if fetched else \
        overview.build([], [], [], "USD", clock.today(), settings=settings)
    # Look up only the visible ledger window, not a member's lifetime of marks.
    keys = [t["review_key"] for t in o["transactions"] if "review_key" in t]
    review_table = store.transaction_reviews
    reviewed = {r["key"] for r in store.all_(select(review_table.c.key).where(
        review_table.c.user_id == u["id"], review_table.c.key.in_(keys)))} if keys else set()
    for t in o["transactions"]:
        t["reviewed"] = t.get("review_key") in reviewed
    for i in o.get("institutions", []):
        i.update(freshness.get(i["id"], {}))
    o["source"] = {**o.get("source", {}), "kind": "account", "env": plaid.env(),
                   "stale": [i["name"] for i in o.get("institutions", []) if i.get("stale")]}
    o["corrections"] = True  # members can confirm and correct income; attention items may ask them to
    o["member"] = {**public_user(u), "billing_subscription_open": billing.has_open_subscription(u), "limits": None if plus else {"banks": FREE_BANKS, "days": FREE_DAYS, "asks": FREE_ASKS},
                   "asks_used": _asks_used(u["id"]), "banks": len(rows),
                   # As old as the oldest bank: "synced a minute ago" must be true of every balance on screen.
                   "synced_at": min((r.get("synced_at") or 0 for r in rows), default=None)}
    o["prefs"] = {"hidden": prefs.get("hidden", []), "edits": prefs.get("edits", {}), "rules": prefs.get("rules", []), "goals": prefs.get("goals", []),
                  # The member's own safe-to-spend settings; None means "worked out from the data" (see cash.safe).
                  "tax": settings["tax"], "cushion_months": settings["cushion_months"],
                  "card_profile": settings["card_profile"],
                  "dismissed_attention": prefs.get("dismissed_attention", []),
                  # What the member asked Plainsight to remember: visible, editable, deletable. Never inferred.
                  "memory": clean_list(prefs.get("memory")),
                  # Whether this member asked to hear when Plus opens. The launch list lives in the same store.
                  "plus_interest": bool(prefs.get("plus_interest")),
                  "savings_log": [x for x in (prefs.get("savings_log") or []) if isinstance(x, dict) and x.get("id") and isinstance(x.get("yearly_cents"), int)]}
    if o["prefs"]["hidden"]:
        home_txns = [t for t in o["transactions"] if t["currency"] == o["currency"]]
        hidden_set = set(o["prefs"]["hidden"])
        o["forecast"] = _forecast(o, home_txns, hidden=hidden_set)
        o["review"] = _review(o, home_txns, hidden=hidden_set)
    o["goals"] = _goals(o, o["transactions"], prefs.get("goals", []))
    o["attention"] = [a for a in alerts.compute(o) if a["kind"] != "weekly"]
    return o


def _month() -> str:
    """The month an Ask counts against: the server's, so the visitor's date can't reopen a used-up allowance."""
    return clock.server_today().isoformat()[:7]


def _asks_used(user_id: str) -> int:
    r = store.one(select(store.usage.c.asks).where(store.usage.c.user_id == user_id, store.usage.c.month == _month()))
    return r["asks"] if r else 0


def _count_ask(user_id: str) -> None:
    with store.engine().begin() as c:
        if c.execute(select(store.usage.c.asks).where(store.usage.c.user_id == user_id, store.usage.c.month == _month())).first():
            c.execute(update(store.usage).where(store.usage.c.user_id == user_id, store.usage.c.month == _month()).values(asks=store.usage.c.asks + 1))
        else:
            c.execute(insert(store.usage).values(user_id=user_id, month=_month(), asks=1))


def plaid_overview(fetched: list, as_of: date | None = None, edit=None, settings: dict | None = None, limit_key: str = "plaid") -> dict:
    """One overview from several banks' data. Each entry is (connection meta, (accounts response, (transactions, ready),
    recurring streams)) or (meta, exception) for a bank that failed; a broken bank never hides the others."""
    accounts, rows, insts, syncing, streams = [], [], [], False, []
    items = [{"institution": {"plaid_id": (conn or {}).get("inst"), "name": (conn or {}).get("n")},
              "accounts": {} if isinstance(res, Exception) else res[0], "status": (conn or {}).get("status", "ok")}
             for conn, res in fetched]
    for idx, ((conn, res), selection) in enumerate(zip(fetched, account_identity.stored_selections(items))):
        base = {"id": conn["i"] if conn else f"invalid-{idx}", "name": conn["n"] if conn else "Unknown bank", "color": conn.get("c") if conn else None, "website": conn.get("w") if conn else None,
                "synthetic": bool(conn and conn.get("s")), "connection_index": idx,
                **({"logo": f"/api/bank-logo/{conn['inst']}"} if conn and plaid.BANK_ID.fullmatch(str(conn.get("inst") or "")) else {})}
        if isinstance(res, Exception):
            code = getattr(res, "code", "connection_invalid")
            insts.append({**base, "accounts": 0, "error": {"code": code, "message": str(res)}})
            continue
        acct_resp, (raw, ready), outflows = res
        if selection.duplicate:
            insts.append({**base, "accounts": 0, "duplicate": True})
            continue
        if selection.possible_overlap:
            base["possible_overlap"] = True
        acct_resp = {**acct_resp, "accounts": [a for a in acct_resp.get("accounts", []) if a.get("account_id") and a["account_id"] not in selection.excluded]}
        raw = [t for t in raw if t.get("account_id") not in selection.excluded]
        streams += [s for s in outflows if s.get("account_id") not in selection.excluded]
        syncing = syncing or not ready
        a, t = money.from_plaid(acct_resp, raw)
        for x in a:
            x["institution_id"] = conn["i"]
        if conn.get("item_id"):
            currency = {acct["id"]: acct["currency"] for acct in a}
            for row in t:
                # Before member edits or enrichment: changes to the bank's charge need a fresh review.
                version = [row["account_id"], row["id"], row["pending"], row["date"], row["amount_cents"],
                           currency.get(row["account_id"]), row["name"], row["merchant"]]
                digest = hashlib.sha256(json.dumps(version).encode()).hexdigest()
                row["review_key"] = f"{conn['item_id']}.{digest}"
        accounts += a
        rows += t
        insts.append({**base, "accounts": len(a)})
    enrich.apply(rows, limit_key=limit_key)
    if edit:
        edit(rows)
    o = overview.build(accounts, rows, insts, money.primary_currency(accounts, rows), as_of or clock.today(), streams, settings=settings)
    o["source"] = {"kind": "account", "env": plaid.env(), "syncing": syncing, "missing": [i["name"] for i in insts if i.get("error")]}
    return o


# ---- routes -------------------------------------------------------------------------------------------------------

@router.get("/api/me")
def me(request: Request):
    if not store.configured():
        return {"user": None, "accounts_enabled": False}
    u = signed_in_member(request)
    return {"user": {**public_user(u), "billing_subscription_open": billing.has_open_subscription(u)} if u else None, "accounts_enabled": True}


@router.get("/api/me/overview")
def my_overview(request: Request):
    u = signed_in_member(request)
    if not u:
        return error(401, "signed_out", "Sign in to see your accounts.")
    return build(u)


@router.post("/api/me/sync")
def my_sync(request: Request):
    u = signed_in_member(request)
    if not u:
        return error(401, "signed_out", "Sign in to see your accounts.")
    if not MANUAL_SYNC_LIMIT.allow(u["id"]):
        return error(429, "sync_rate_limited", "Too many bank refreshes this hour. Your saved ledger is still available.",
                     zh={"message_zh": "本小时已多次检查银行更新。已保存的账本仍然可用，请稍后再试。"})
    for r in store.all_(select(store.items).where(store.items.c.user_id == u["id"])):
        sync_item(r)
    return build(u)


class VerifyRepair(BaseModel):
    proof: str = Field(min_length=1, max_length=2048)


def _repair_item(uid, item_id):
    return store.one(select(store.items).where(store.items.c.id == item_id, store.items.c.user_id == uid))


def _access(row):
    conn = vault.unseal(row["sealed"])
    # Don't bind a malformed/legacy connection to an unrelated provider Item.
    if not (isinstance(conn, dict) and row.get("plaid_item_id") and conn.get("i") == row["plaid_item_id"]
            and isinstance(conn.get("a"), str) and conn["a"]):
        raise vault.SealError("Invalid bank connection")
    return conn["a"]


@router.post("/api/me/items/{item_id}/repair")
def repair_item(item_id: str, request: Request):
    u = signed_in_member(request)
    if not u:
        return error(401, "signed_out", "Sign in first.")
    row = _repair_item(u["id"], item_id)
    if not row:
        return error(404, "not_found", "Bank connection not found.")
    code = _item_error(row)
    if code not in REPAIR_CODES or (code == "ITEM_LOGIN_REQUIRED" and row["status"] != "error"):
        return error(409, "repair_unavailable", "This bank does not currently need reauthorization.", zh={"message_zh":"这家银行目前不需要重新授权。"})
    if not REPAIR_LIMIT.allow(u["id"]):
        return error(429, "repair_limit", "Too many attempts. Try again later.", zh={"message_zh":"尝试次数过多，请稍后再试。"})
    try:
        token = plaid.link_token(u["id"], update_access=_access(row))
        expires = int(time.time()) + 1800
        proof = vault.seal({"purpose":"repair", "uid":u["id"], "item":item_id, "reason":code, "exp":expires})
    except (vault.SealError, plaid.PlaidError):
        return error(502, "repair_unavailable", "Could not start reauthorization. Your saved history is unchanged.", zh={"message_zh":"暂时无法开始重新授权，已保存的记录不受影响。"})
    return {"link_token":token, "proof":proof, "expires_at":expires}


@router.post("/api/me/items/{item_id}/repair/verify")
def verify_repair(item_id: str, req: VerifyRepair, request: Request):
    u = signed_in_member(request)
    if not u:
        return error(401, "signed_out", "Sign in first.")
    row = _repair_item(u["id"], item_id)
    if not row:
        return error(404, "not_found", "Bank connection not found.")
    try:
        proof = vault.unseal(req.proof)
    except vault.SealError:
        proof = {}
    if not (isinstance(proof, dict) and proof.get("purpose") == "repair" and proof.get("uid") == u["id"]
            and proof.get("item") == item_id and proof.get("exp", 0) > time.time()):
        return error(409, "repair_expired", "Start reauthorization again.", zh={"message_zh":"请重新开始授权。"})
    if not VERIFY_LIMIT.allow(u["id"]):
        return error(429, "repair_limit", "Too many attempts. Try again later.", zh={"message_zh":"尝试次数过多，请稍后再试。"})
    status = "unconfirmed"
    if row["status"] == "error" and _item_error(row) not in REPAIR_CODES:
        return {"status":status, "overview":build(u)}  # e.g. permission revoked after Link opened
    try:
        info = plaid.call("/item/get", {"access_token": _access(row)}).get("item") or {}
        # A completed Link window is not proof of renewed consent or fresh bank data.
        valid = info.get("item_id") == row["plaid_item_id"] and not info.get("error")
        expiration = info.get("consent_expiration_time")
        if proof["reason"] in ("PENDING_EXPIRATION", "PENDING_DISCONNECT") or expiration:
            valid = valid and bool(expiration) and datetime.fromisoformat(expiration.replace("Z", "+00:00")).timestamp() > time.time() + 7 * 86400
        if valid:
            sync_item(row, renewal_verified=True)
            current = _repair_item(u["id"], item_id)
            if current and not current.get("error") and current.get("synced_at") and current["synced_at"] > (row.get("synced_at") or 0):
                status = {"ok":"updated", "syncing":"syncing"}.get(current["status"], "unconfirmed")
    except (plaid.PlaidError, vault.SealError, ValueError):
        pass  # Never forward provider diagnostics or secrets; preserve the last known ledger.
    return {"status":status, "overview":build(u)}


class Connect(BaseModel):
    expected_member_id: str | None = Field(default=None, max_length=36)
    public_token: str | None = Field(default=None, max_length=200)
    institution_id: str | None = Field(default=None, max_length=40)
    sealed: str | None = Field(default=None, max_length=4000)      # a connection made before signing in, to keep


@router.post("/api/me/connect")
def my_connect(req: Connect, request: Request):
    u = signed_in_member(request)
    if not u:
        return error(401, "signed_out", "Sign in first.")
    if req.expected_member_id and req.expected_member_id != u["id"]:
        return error(409, "member_changed", "Start bank linking again from your own account.")
    existing = store.all_(select(store.items).where(store.items.c.user_id == u["id"]))
    if not is_plus(u) and len(existing) >= FREE_BANKS:
        return error(402, "plan_limit", f"The free plan links {FREE_BANKS} banks. Plus links as many as you have.")
    try:
        fresh_access: str | None = None
        account_response = {}
        if req.sealed:
            conn = vault.unseal(req.sealed)
            if not isinstance(conn, dict) or not all(isinstance(conn.get(k), str) and conn.get(k) for k in ("a", "i", "n")):
                return error(400, "connection_invalid", "This bank connection is no longer valid. Connect it again.")
        else:
            public_token = req.public_token
            synthetic = not public_token
            if not public_token:
                if plaid.env() != "sandbox" or not any(b["id"] == req.institution_id for b in plaid.SANDBOX_BANKS):
                    return error(400, "bad_request", "Pick one of the Sandbox test banks.")
                public_token = plaid.sandbox_public_token(req.institution_id)
            access, item_id = plaid.exchange(public_token)
            fresh_access = access
            account_response = plaid.accounts(access)
            inst_id = account_response.get("item", {}).get("institution_id")
            inst = plaid.institution(inst_id)
            conn = {"a": access, "i": item_id, "inst": inst_id, "n": inst["name"], "c": inst["color"], "w": inst.get("url"), "s": synthetic}
        same_item = any(e["plaid_item_id"] == conn["i"] for e in existing)
        if req.sealed and not same_item and existing:
            account_response = plaid.accounts(conn["a"])
        candidate = {"institution": {"plaid_id": conn.get("inst"), "name": conn["n"]}, "accounts": account_response, "status": "ok"}
        if same_item or account_identity.stored_selections([*existing, candidate])[-1].duplicate:
            # Never revoke an Item that is already serving the member's existing connection.
            if fresh_access and not same_item:
                try:
                    plaid.remove(fresh_access)
                except plaid.PlaidError:
                    pass
            return error(409, "already_linked", "These accounts are already linked.", zh={"message_zh": "这些账户已经关联。"})
        row = {"id": store.new_id(), "user_id": u["id"], "plaid_item_id": conn["i"], "sealed": vault.seal(conn),
               "institution": {"id": conn["i"], "plaid_id": conn.get("inst"), "name": conn["n"], "color": conn.get("c"), "website": conn.get("w"), "synthetic": conn.get("s", False)},
               "status": "syncing", "created_at": time.time(), "transactions": {}}
        store.run(insert(store.items).values(**row))
        if not req.sealed:
            plaid.transactions(conn["a"], wait_seconds=30, settle_new=True)  # let a new Item finish its first pull
        sync_item(row)
        return build(u)
    except vault.SealError as exc:
        return error(400, "connection_invalid", str(exc))
    except plaid.PlaidError as exc:
        return error(exc.status, exc.code, str(exc))


def _revoke_item(row: dict) -> list[str]:
    """Return the bank name when remote revocation was not confirmed; never expose the token or provider error."""
    try:
        plaid.remove(vault.unseal(row["sealed"])["a"])
        return []
    except plaid.PlaidError as exc:
        if exc.code == "ITEM_NOT_FOUND":  # Provider confirmed the item no longer exists.
            return []
    except vault.SealError:
        pass
    return [str((row.get("institution") or {}).get("name") or "a bank")]


@router.delete("/api/me/items/{item_id}")
def my_remove(item_id: str, request: Request):
    u = signed_in_member(request)
    if not u:
        return error(401, "signed_out", "Sign in first.")
    r = store.one(select(store.items).where(store.items.c.user_id == u["id"], or_(store.items.c.id == item_id, store.items.c.plaid_item_id == item_id)))
    if not r:
        return error(404, "not_found", "Bank connection not found.")
    unconfirmed = _revoke_item(r)
    store.delete_item(u["id"], r["id"])
    return {**build(u), "plaid_unconfirmed": unconfirmed}


class TransactionReview(BaseModel):
    key: str = Field(pattern=r"^[a-f0-9-]{36}\.[a-f0-9]{64}$", max_length=101)
    reviewed: bool = Field(strict=True)


@router.post("/api/me/transaction-review")
def my_transaction_review(req: TransactionReview, request: Request):
    u = signed_in_member(request)
    if not u:
        return error(401, "signed_out", "Sign in first.")
    o = build(u)
    t = next((t for t in o["transactions"] if t.get("review_key") == req.key), None)
    if not t:
        return error(404, "transaction_changed", "This transaction is no longer in your ledger. Refresh to see the latest version.")
    store.set_transaction_review(u["id"], req.key, req.reviewed)
    t["reviewed"] = req.reviewed
    return o


class Prefs(BaseModel):
    hidden: list[str] | None = Field(default=None, max_length=300)
    edit: dict | None = None        # {"id": txn id, "category"?, "merchant"?, "note"?, "income"?: bool|null} ; empty fields clear
    rule: dict | None = None        # {"match", "category"?, "merchant"?}
    remove_rule: int | None = None
    goals: list[dict] | None = Field(default=None, max_length=20)
    dismissed_attention: list[str] | None = Field(default=None, max_length=250)   # attention dedupe keys the member swiped away
    # Safe-to-spend settings. Sending null resets to "work it out from my data".
    tax: dict | None = None             # {"self_employed": true | false | null, "rate_pct": 0-60}
    cushion_months: float | None = Field(default=None, ge=0, le=6)
    # The member's own answers about their credit standing, for card recommendations.
    card_profile: dict | None = None
    memory_add: str | None = Field(default=None, max_length=140)   # one fact to remember
    memory_remove: str | None = Field(default=None, max_length=40)  # its id
    # "Tell me when Plus is on sale": the demand signal for a member who hit the paywall. True sets it, false clears.
    plus_interest: bool | None = None
    # Verified money-saved ROI ledger (visible & editable by the member): {"title", "yearly_cents", "kind"?}
    savings_add: dict | None = None
    savings_remove: str | None = Field(default=None, max_length=40)


@router.post("/api/me/prefs")
def my_prefs(req: Prefs, request: Request):
    u = signed_in_member(request)
    if not u:
        return error(401, "signed_out", "Sign in first.")
    p = store.get_prefs(u["id"])
    if req.hidden is not None:
        p["hidden"] = [str(h)[:200] for h in req.hidden]
    if req.dismissed_attention is not None:
        p["dismissed_attention"] = [str(k)[:160] for k in req.dismissed_attention][-200:]
    if req.edit and req.edit.get("id"):
        e = {k: str(v)[:80] for k, v in req.edit.items() if k in ("category", "merchant", "note") and v}
        # Income confirmation is its own axis: true = this is money I earned, false = it isn't, null/absent = back to the bank's filing.
        if "income" in req.edit and req.edit["income"] is not None:
            e["income"] = bool(req.edit["income"])
        edits = dict(p.get("edits", {}))
        if e:
            if len(edits) >= 500 and str(req.edit["id"])[:128] not in edits:
                edits.pop(next(iter(edits)))
            edits[str(req.edit["id"])[:128]] = e
        else:
            edits.pop(str(req.edit["id"]), None)
        p["edits"] = edits
    if req.rule and req.rule.get("match"):
        rule = {"match": str(req.rule["match"])[:60].strip(), **{k: str(req.rule[k])[:60] for k in ("category", "merchant") if req.rule.get(k)}}
        p["rules"] = ([r for r in p.get("rules", []) if r["match"].lower() != rule["match"].lower()] + [rule])[-100:]
    if req.remove_rule is not None:
        p["rules"] = [r for i, r in enumerate(p.get("rules", [])) if i != req.remove_rule]
    if req.goals is not None:
        clean_goals = []
        for g in req.goals[:20]:
            if not isinstance(g, dict):
                continue
            cents = g.get("cents")
            if not isinstance(cents, int) or isinstance(cents, bool) or cents <= 0 or cents > 100_000_000:
                continue
            cat = g.get("category") if g.get("category") in money.CATEGORY_NAMES else None
            sub = str(g["subcategory"])[:60] if isinstance(g.get("subcategory"), str) and g["subcategory"] else None
            if not (cat or sub):
                continue
            clean_goals.append({
                "id": str(g.get("id") or store.new_id())[:64],
                "kind": "cap",
                "category": cat,
                "subcategory": sub,
                "cents": cents,
                "label": str(g.get("label") or money.CATEGORY_NAMES.get(cat or "", "Spending"))[:60],
            })
        p["goals"] = clean_goals
    if "tax" in req.model_fields_set:
        tax = safe.clean_tax(req.tax)
        if tax is None or (tax["self_employed"] is None and tax["rate_pct"] == safe.DEFAULT_TAX_RATE_PCT):
            p.pop("tax", None)
        else:
            p["tax"] = tax
    if "cushion_months" in req.model_fields_set:
        months = safe.clean_cushion_months(req.cushion_months)
        if months is None:
            p.pop("cushion_months", None)
        else:
            p["cushion_months"] = months
    if "card_profile" in req.model_fields_set:
        prof = cards.clean_profile(req.card_profile)
        if prof is None:
            p.pop("card_profile", None)
        else:
            p["card_profile"] = prof
    if req.plus_interest is not None:
        if req.plus_interest:
            p["plus_interest"] = {"at": time.time()}
        else:
            p.pop("plus_interest", None)
    if req.memory_add or req.memory_remove:
        items = clean_list(p.get("memory"))
        if req.memory_remove:
            items = [m for m in items if m["id"] != req.memory_remove]
        if req.memory_add:
            fact = storable_fact(req.memory_add)
            if fact is None and clean_fact(req.memory_add):
                # A real line of text that looks like a password or an ID number: say so, and save nothing from this request.
                return error(422, "memory_secret", SECRET_REFUSAL, zh={"message_zh": SECRET_REFUSAL_ZH})
            if fact and fact.lower() not in {m["text"].lower() for m in items}:
                items = (items + [{"id": store.new_id()[:12], "text": fact}])[-50:]
        p["memory"] = items
    if req.savings_add or req.savings_remove:
        log = [x for x in (p.get("savings_log") or []) if isinstance(x, dict) and x.get("id") and isinstance(x.get("yearly_cents"), int)]
        if req.savings_remove:
            log = [x for x in log if x["id"] != req.savings_remove]
        if isinstance(req.savings_add, dict):
            title = str(req.savings_add.get("title") or "").strip()[:80]
            yc = req.savings_add.get("yearly_cents")
            kind = str(req.savings_add.get("kind") or "subscription")[:24]
            if title and isinstance(yc, int) and not isinstance(yc, bool) and 0 < yc <= 100_000_000:
                if title.lower() not in {x["title"].lower() for x in log}:
                    log = (log + [{"id": store.new_id()[:12], "title": title, "yearly_cents": yc, "kind": kind, "at": int(time.time())}])[-50:]
        p["savings_log"] = log
    store.set_prefs(u["id"], p)
    return build(u)


class MyAsk(BaseModel):
    question: str = Field(min_length=1, max_length=300)
    history: list[dict] = Field(default_factory=list, max_length=12)


@router.get("/api/me/digest-preview")
def my_digest_preview(request: Request, lang: str = "en"):
    u = signed_in_member(request)
    if not u:
        return error(401, "signed_out", "Sign in first.")
    o = build(u["id"])
    today = date.fromisoformat(o["as_of"])
    week_start = today - timedelta(days=7)
    return digest.render_digest(o, week_start, lang="zh" if lang == "zh" else "en")


@router.get("/api/me/tax-pack")
def my_tax_pack(request: Request, year: int | None = None):
    u = signed_in_member(request)
    if not u:
        return error(401, "signed_out", "Sign in first.")
    o = build(u["id"])
    return taxpack.build(o, year=year)


@router.get("/api/me/tax-pack/csv")
def my_tax_pack_csv(request: Request, year: int | None = None):
    u = signed_in_member(request)
    if not u:
        return error(401, "signed_out", "Sign in first.")
    o = build(u["id"])
    pack = taxpack.build(o, year=year)
    return PlainTextResponse(
        taxpack.to_csv(pack),
        media_type="text/csv; charset=utf-8",
        headers={"Content-Disposition": f"attachment; filename=tax-pack-{pack['year']}.csv", "Cache-Control": "no-store"},
    )


@router.get("/api/me/funnel")
def my_funnel(request: Request, days: int = 30):
    u = signed_in_member(request)
    if not u:
        return error(401, "signed_out", "Sign in first.")
    allowed = {uid.strip() for uid in (config.get("PLAINSIGHT_OPERATOR_IDS") or "").split(",") if uid.strip()}
    if u["id"] not in allowed:
        return error(403, "operator_only", "Operator access required.")
    return {"rows": store.funnel_read(max(1, min(days, 90)))}


@router.get("/api/me/ask-logs")
def my_ask_logs(request: Request, limit: int = 100):
    u = signed_in_member(request)
    if not u:
        return error(401, "signed_out", "Sign in first.")
    allowed = {uid.strip() for uid in (config.get("PLAINSIGHT_OPERATOR_IDS") or "").split(",") if uid.strip()}
    if allowed and u["id"] not in allowed:
        return error(403, "operator_only", "Operator access required.")
    q = select(store.ask_logs).order_by(store.ask_logs.c.created_at.desc()).limit(max(1, min(limit, 500)))
    if not allowed:
        q = select(store.ask_logs).where(store.ask_logs.c.user_id == u["id"]).order_by(store.ask_logs.c.created_at.desc()).limit(max(1, min(limit, 500)))
    return {"logs": store.all_(q)}


@router.post("/api/me/ask")
def my_ask(req: MyAsk, request: Request):
    u = signed_in_member(request)
    if not u:
        return error(401, "signed_out", "Sign in first.")
    t0 = time.monotonic()
    o = build(u)
    used = _asks_used(u["id"])
    use_llm = ai.enabled() and (is_plus(u) or used < FREE_ASKS)
    q_text = req.question.strip()
    res = ask.answer(q_text, o, o["prefs"]["hidden"], req.history, use_llm=use_llm, memory=o["prefs"].get("memory"),
                     plus=is_plus(u) or not billing.enabled())
    if res.get("router") == "llm":
        _count_ask(u["id"])
    res["asks_left"] = None if is_plus(u) else max(0, FREE_ASKS - used - (1 if res.get("router") == "llm" else 0))
    record_ask_log(user_id=u["id"], source="account", question=q_text, res=res, latency_ms=int((time.monotonic() - t0) * 1000))
    return res


def record_ask_log(user_id: str | None, source: str, question: str, res: dict, latency_ms: int) -> None:
    if not store.configured():
        return
    try:
        store.run(insert(store.ask_logs).values(
            id=str(uuid.uuid4()),
            user_id=user_id,
            source=source,
            question=question[:500],
            intent=res.get("intent"),
            router=res.get("router"),
            headline=(res.get("headline") or "")[:300] or None,
            answer=(res.get("answer") or "")[:4000] or None,
            fallback=res.get("intent") == "help" or res.get("checked") is False,
            tools=[t.get("name") for t in (res.get("tools") or []) if isinstance(t, dict)][:8],
            latency_ms=latency_ms,
            created_at=time.time(),
        ))
    except Exception:  # noqa: BLE001 - logging must never break a live Ask answer
        pass


@router.delete("/api/me")
def delete_me(request: Request):
    u = signed_in_member(request)
    if not u:
        return error(401, "signed_out", "Sign in first.")
    # A paid plan is cancelled first, from Settings, while there is still an account to manage it from: deleting an
    # account must never leave a subscription that keeps charging with nowhere to stop it.
    if billing.has_open_subscription(u):
        return error(409, "subscription_active", "Cancel Plus first (Settings, Manage plan), then delete your account. That way nothing keeps charging you.",
                     zh={"message_zh": "请先取消 Plus（设置里的“管理套餐”），再删除账户，这样就不会继续扣费。"})
    # Every bank is disconnected at Plaid. One Plaid doesn't confirm is reported by name instead of passed over in
    # silence: the records are erased either way, and the person is told which link to check.
    unconfirmed: list[str] = []
    for r in store.all_(select(store.items).where(store.items.c.user_id == u["id"])):
        unconfirmed.extend(_revoke_item(r))
    store.delete_user(u["id"])
    resp = JSONResponse({"deleted": True, "plaid_unconfirmed": unconfirmed})
    resp.delete_cookie("ps_session", path="/")
    return resp

