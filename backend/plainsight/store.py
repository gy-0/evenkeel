"""Persistence for signed-in users: accounts, passkeys, sessions, linked banks with their synced data, preferences,
notifications and push subscriptions.

PLAINSIGHT_DATABASE_URL (or DATABASE_URL / POSTGRES_URL, as Vercel's Neon integration sets) points at Postgres in
production. Without one, a local SQLite file is used, which is fine for development and tests but not for a
serverless deployment. Plaid access tokens are stored only inside a sealed (encrypted, authenticated) blob.
"""
from __future__ import annotations

import os
import time
import uuid
from functools import lru_cache

from sqlalchemy import (JSON, Boolean, Column, Float, Integer, LargeBinary, MetaData, String, Table, Text, create_engine,
                        delete, insert, select, update)
from sqlalchemy.engine import Engine
from sqlalchemy.pool import NullPool
from . import config


meta = MetaData()

users = Table("ps_users", meta,
    Column("id", String(36), primary_key=True),
    Column("name", String(80), nullable=False),
    Column("created_at", Float, nullable=False),
    Column("plan", String(16), nullable=False, default="free"),
    Column("plan_until", Float),
    Column("stripe_customer", String(64)),
    Column("email", String(200)),
)
passkeys = Table("ps_passkeys", meta,
    Column("id", String(512), primary_key=True),          # base64url credential id
    Column("user_id", String(36), nullable=False, index=True),
    Column("public_key", LargeBinary, nullable=False),
    Column("sign_count", Integer, nullable=False, default=0),
    Column("transports", JSON),
    Column("created_at", Float, nullable=False),
)
sessions = Table("ps_sessions", meta,
    Column("token_hash", String(64), primary_key=True),
    Column("user_id", String(36), nullable=False, index=True),
    Column("expires_at", Float, nullable=False),
)
items = Table("ps_items", meta,
    Column("id", String(36), primary_key=True),
    Column("user_id", String(36), nullable=False, index=True),
    Column("plaid_item_id", String(128), index=True),
    Column("sealed", Text, nullable=False),               # vault.seal({...access token, institution...})
    Column("institution", JSON, nullable=False),          # id, name, color, website, synthetic
    Column("cursor", Text),
    Column("accounts", JSON),                             # last /accounts/get response
    Column("transactions", JSON),                         # {transaction_id: raw Plaid transaction}
    Column("streams", JSON),                              # recurring outflow streams
    Column("status", String(32), nullable=False, default="ok"),
    Column("error", Text),
    Column("synced_at", Float),
    Column("created_at", Float, nullable=False),
)
prefs = Table("ps_prefs", meta,
    Column("user_id", String(36), primary_key=True),
    Column("data", JSON, nullable=False),                 # hidden recurring, transaction edits, rules, goals, settings
)
notifications = Table("ps_notifications", meta,
    Column("id", String(36), primary_key=True),
    Column("user_id", String(36), nullable=False, index=True),
    Column("kind", String(32), nullable=False),
    Column("title", String(200), nullable=False),
    Column("body", Text, nullable=False),
    Column("dedupe", String(200), nullable=False),
    Column("created_at", Float, nullable=False),
    Column("read", Boolean, nullable=False, default=False),
    Column("pushed", Boolean, nullable=False, default=False),
)
push_subs = Table("ps_push", meta,
    Column("endpoint", String(1024), primary_key=True),
    Column("user_id", String(36), nullable=False, index=True),
    Column("p256dh", String(200), nullable=False),
    Column("auth", String(100), nullable=False),
    Column("created_at", Float, nullable=False),
)
usage = Table("ps_usage", meta,
    Column("user_id", String(36), primary_key=True),
    Column("month", String(7), primary_key=True),
    Column("asks", Integer, nullable=False, default=0),
)
merchant_names = Table("ps_merchant_names", meta,
    Column("key", String(120), primary_key=True),
    Column("name", String(80)),
    Column("domain", String(100)),
    Column("checked_at", Float, nullable=False),
)


def url() -> str:
    u = config.get("PLAINSIGHT_DATABASE_URL") or config.get("DATABASE_URL") or config.get("POSTGRES_URL") or ""
    if not u:
        # The Vercel-Neon integration names variables after a user-chosen prefix
        # (STORAGE_URL, NEON_URL, anything). Accept any variable holding a Postgres DSN.
        for k, v in config.environ_items():
            if k.endswith("_URL") and v.startswith(("postgres://", "postgresql://")):
                u = v
                break
    if u.startswith("postgres://"):
        u = "postgresql://" + u[len("postgres://"):]
    if u.startswith("postgresql://"):
        u = "postgresql+psycopg://" + u[len("postgresql://"):]
    return u or "sqlite:///" + os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), "plainsight.db")


def configured() -> bool:
    """True when a real database is set (accounts need one in a serverless deployment)."""
    return url().startswith("postgresql") or bool(config.get("PLAINSIGHT_ALLOW_SQLITE")) or not config.get("VERCEL")


@lru_cache(maxsize=4)
def _engine(u: str) -> Engine:
    # Serverless functions are short-lived: no pool, one connection per request.
    e = create_engine(u, poolclass=NullPool, future=True)
    meta.create_all(e)
    return e


def engine() -> Engine:
    return _engine(url())


def new_id() -> str:
    return str(uuid.uuid4())


def now() -> float:
    return time.time()


# ---- small helpers used by the routes ---------------------------------------------------------------------------

def one(stmt):
    with engine().connect() as c:
        r = c.execute(stmt).mappings().first()
        return dict(r) if r else None


def all_(stmt):
    with engine().connect() as c:
        return [dict(r) for r in c.execute(stmt).mappings().all()]


def run(*stmts):
    with engine().begin() as c:
        for s in stmts:
            c.execute(s)


def get_prefs(user_id: str) -> dict:
    r = one(select(prefs.c.data).where(prefs.c.user_id == user_id))
    return dict(r["data"]) if r else {}


def set_prefs(user_id: str, data: dict) -> None:
    with engine().begin() as c:
        if c.execute(select(prefs.c.user_id).where(prefs.c.user_id == user_id)).first():
            c.execute(update(prefs).where(prefs.c.user_id == user_id).values(data=data))
        else:
            c.execute(insert(prefs).values(user_id=user_id, data=data))


def delete_user(user_id: str) -> None:
    run(*[delete(t).where(t.c.user_id == user_id) for t in (passkeys, sessions, items, prefs, notifications, push_subs, usage)],
        delete(users).where(users.c.id == user_id))
