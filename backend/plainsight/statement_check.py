"""Explicit statement references, never bank-sourced balances or edits to the ledger."""

from datetime import date, datetime, timezone
import re

from fastapi import APIRouter, Request
from pydantic import BaseModel, Field
from sqlalchemy import delete, select
from sqlalchemy.dialects.postgresql import insert as pg_insert
from sqlalchemy.dialects.sqlite import insert as sqlite_insert

from . import account_identity, clock, me, store
from .errors import error

router = APIRouter(prefix="/api/me/statement-check")
t = store.statement_refs


class Key(BaseModel):
    item_id: str = Field(min_length=1, max_length=36)
    account_id: str = Field(min_length=1, max_length=256)
    day: str = Field(pattern=r"^[0-9]{4}-[0-9]{2}-[0-9]{2}$", max_length=10)
    currency: str = Field(pattern=r"^[A-Z]{3}$", max_length=3)


class Reference(Key):
    cents: int = Field(strict=True, ge=-99999999999999, le=99999999999999)


def _accounts(row):
    for a in (row["accounts"] or {}).get("accounts", []):
        cur = (a.get("balances") or {}).get("iso_currency_code") or ""
        if (
            a["account_id"] not in row.get("excluded", ())
            and a.get("type") in ("depository", "credit")
            and re.fullmatch("[A-Z]{3}", cur)
        ):
            yield {
                "item_id": row["id"],
                "institution_id": row["institution"]["id"],
                "account_id": a["account_id"],
                "currency": cur,
            }


def _prepare(items):
    tokens = {str(r["id"]) for r in items} | {
        str(r["institution"].get(k))
        for r in items
        for k in ("id", "plaid_id")
        if r["institution"].get(k)
    }
    tokens |= {
        str(a[k])
        for r in items
        for a in (r["accounts"] or {}).get("accounts", [])
        for k in ("mask", "account_id", "persistent_account_id")
        if a.get(k)
    }
    scrub = (
        re.compile(
            "|".join(re.escape(x) for x in sorted(tokens, key=len, reverse=True))
            + r"|[0-9]{3,}"
        )
        if tokens
        else None
    )

    def clean(text):
        return scrub.sub("[redacted]", text) if scrub else text

    bank_counts = {}
    for r, decision in zip(items, account_identity.stored_selections(items)):
        r.update(
            excluded=decision.excluded, overlap=decision.possible_overlap, labels={}
        )
        if decision.duplicate:
            continue
        bank = clean(r["institution"].get("name") or "Unknown bank")
        bank_counts[bank] = num = bank_counts.get(bank, 0) + 1
        bank += f" ({num})" if num > 1 else ""
        counts = {}
        for a in sorted(
            (r["accounts"] or {}).get("accounts", []), key=lambda a: a["account_id"]
        ):
            if a["account_id"] in decision.excluded:
                continue
            label = clean(a.get("name") or "Account")
            counts[label] = n = counts.get(label, 0) + 1
            r["labels"][a["account_id"]] = (
                bank + " · " + label + (f" ({n})" if n > 1 else "")
            )
    return items


def _inputs(user_id, month):
    i = store.items
    items = store.all_(
        select(i.c.id, i.c.accounts, i.c.institution, i.c.synced_at, i.c.status)
        .where(i.c.user_id == user_id)
        .order_by(i.c.created_at, i.c.id)
    )
    refs = store.all_(
        select(t.c.item_id, t.c.account_id, t.c.day, t.c.currency, t.c.cents)
        .where(t.c.user_id == user_id, t.c.day.startswith(month + "-"))
        .order_by(t.c.day, t.c.item_id, t.c.account_id)
    )
    return _prepare(items), refs


def _project(ref, items, o):
    # Only compare when one visible account and one raw binding name the same thing.
    aid, cur, day = ref["account_id"], ref["currency"], ref["day"]
    idx = [
        k
        for k, a in enumerate(o.get("accounts", []), 1)
        if a["id"] == aid and a["currency"] == cur
    ]
    account = o["accounts"][idx[0] - 1] if len(idx) == 1 else {}
    inst = account.get("institution_id")
    banks = [b for b in o.get("institutions", []) if b["id"] == inst]
    bindings = [
        r
        for r in items
        if r["institution"]["id"] == inst
        and any(a["account_id"] == aid and a["currency"] == cur for a in _accounts(r))
    ]
    item = next((r for r in bindings if r["id"] == ref["item_id"]), {})
    label = item.get("labels", {}).get(aid, "Unavailable account")
    status, n = "unavailable", None
    balances = o.get("balances") or {}
    days = balances.get("days") or []
    values = (balances.get("series") or {}).get(aid) or []
    first = (balances.get("review_from") or {}).get(aid)
    stamp = item.get("synced_at")
    if item.get("overlap") or any(b.get("possible_overlap") for b in banks):
        status = "possible_overlap"
    elif (
        len(bindings) == len(banks) == 1
        and len([a for a in o["accounts"] if a["id"] == aid]) == 1
        and stamp
        and 0 <= store.now() - stamp <= 86400
        and item.get("status") == "ok"
        and not any(banks[0].get(k) for k in ("stale", "duplicate", "error"))
        and not o["source"].get("syncing")
        and account.get("group") in ("cash", "credit")
        and first
        and first <= day <= o["as_of"]
        and day <= datetime.fromtimestamp(stamp, timezone.utc).date().isoformat()
        and len(values) == len(days)
        and day in days
        and type(values[days.index(day)]) is int
    ):
        n = values[days.index(day)]
        status = "matches_estimate" if ref["cents"] == n else "difference"
    return {
        "account_name": label,
        "closing_date": day,
        "currency": cur,
        "statement_cents": ref["cents"],
        "estimate_cents": n,
        "variance_cents": None if n is None else ref["cents"] - n,
        "comparison": status,
    }


def export_rows(user_id: str, month: str, overview: dict) -> list[dict]:
    """Redacted rows for the private member ZIP; never called with a demo or a browser payload."""
    if (overview.get("member") or {}).get("id") != user_id or (
        overview.get("source") or {}
    ).get("kind") != "account":
        return []
    items, refs = _inputs(user_id, month)
    return [_project(r, items, overview) for r in refs]


@router.get("")
def read_month(month: str, request: Request):
    u = me.signed_in_member(request)
    if not u:
        return error(401, "signed_out", "Sign in first.")
    if not re.fullmatch(r"[0-9]{4}-(0[1-9]|1[0-2])", month) or month.startswith("0000"):
        return error(400, "invalid_month", "Choose a calendar month.")
    items, refs = _inputs(u["id"], month)
    overview = me.build(u) if refs else {}
    return {
        "accounts": [a for r in items for a in _accounts(r)],
        "refs": [{**r, "result": _project(r, items, overview)} for r in refs],
    }


@router.put("")
def put_ref(body: Reference, request: Request):
    u = me.signed_in_member(request)
    if not u:
        return error(401, "signed_out", "Sign in first.")
    try:
        if date.fromisoformat(body.day) > clock.today():
            raise ValueError
    except ValueError:
        return error(
            400, "invalid_date", "Choose a closing date that has already occurred."
        )
    i = store.items
    with store.engine().begin() as c:
        query = (
            select(i.c.id, i.c.accounts, i.c.institution, i.c.status)
            .where(i.c.user_id == u["id"])
            .order_by(i.c.created_at, i.c.id)
            .with_for_update()
        )
        items = _prepare([dict(row) for row in c.execute(query).mappings()])
        row = next((r for r in items if r["id"] == body.item_id), None)
        if not row or not any(
            a["account_id"] == body.account_id and a["currency"] == body.currency
            for a in _accounts(row)
        ):
            return error(404, "account_missing", "This linked account is unavailable.")
        ins = pg_insert if c.dialect.name == "postgresql" else sqlite_insert
        c.execute(
            ins(t)
            .values(user_id=u["id"], **body.model_dump())
            .on_conflict_do_update(
                index_elements=list(t.primary_key), set_={"cents": body.cents}
            )
        )
    return read_month(body.day[:7], request)


@router.delete("")
def remove_ref(body: Key, request: Request):
    u = me.signed_in_member(request)
    if not u:
        return error(401, "signed_out", "Sign in first.")
    store.run(
        delete(t).where(
            t.c.user_id == u["id"], *(t.c[k] == v for k, v in body.model_dump().items())
        )
    )
    return {"ok": True}
