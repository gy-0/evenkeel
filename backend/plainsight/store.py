"""Persistence for signed-in users: accounts, passkeys, sessions, linked banks with their synced data, preferences,
notifications and push subscriptions.

PLAINSIGHT_DATABASE_URL (or DATABASE_URL / POSTGRES_URL, as Vercel's Neon integration sets) points at Postgres in
production. Without one, a local SQLite file is used, which is fine for development and tests but not for a
serverless deployment. Plaid access tokens are stored only inside a sealed (encrypted, authenticated) blob.
"""
from __future__ import annotations

import hashlib
import os
import secrets
import time
import uuid
from datetime import timedelta
from functools import lru_cache

from sqlalchemy import (JSON, BigInteger, Boolean, Column, Float, ForeignKey, Integer, LargeBinary, MetaData, String, Table, Text, create_engine,
                        delete, func, insert, select, update)
from sqlalchemy.dialects.postgresql import insert as pg_insert
from sqlalchemy.dialects.sqlite import insert as sqlite_insert
from sqlalchemy.engine import Engine
from sqlalchemy.exc import IntegrityError, OperationalError

from . import clock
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
billing_subscriptions = Table("ps_billing_subscriptions", meta,
    Column("subscription_id", String(128), primary_key=True),
    Column("user_id", String(36), ForeignKey("ps_users.id", ondelete="CASCADE"), nullable=False, index=True),
    Column("customer", String(64), nullable=False),
    Column("status", String(16), nullable=False),
    Column("event_at", Float, nullable=False),
    Column("access_until", Float, nullable=False),
)
passkeys = Table("ps_passkeys", meta,
    Column("id", String(512), primary_key=True),          # base64url credential id
    Column("user_id", String(36), nullable=False, index=True),
    Column("public_key", LargeBinary, nullable=False),
    Column("sign_count", Integer, nullable=False, default=0),
    Column("transports", JSON),
    Column("created_at", Float, nullable=False),
)
credentials = Table("ps_credentials", meta,
    Column("id", String(256), primary_key=True),          # "email:<addr>", "google:<sub>", "apple:<sub>"
    Column("user_id", String(36), ForeignKey("ps_users.id", ondelete="CASCADE"), nullable=False, index=True),
    Column("kind", String(24), nullable=False),           # "password", "google", "apple"
    Column("secret", Text),                               # scrypt hash for password; null for OAuth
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
# One explicit mark per version of a bank row. Unlike the prefs JSON blob,
# independent writes from two devices cannot overwrite each other.
transaction_reviews = Table("ps_transaction_reviews", meta,
    Column("user_id", String(36), primary_key=True),
    Column("key", String(101), primary_key=True),
)
statement_refs = Table("ps_statement_refs", meta,
    Column("user_id", String(36), ForeignKey("ps_users.id", ondelete="CASCADE"), primary_key=True),
    Column("item_id", String(36), ForeignKey("ps_items.id", ondelete="CASCADE"), primary_key=True),
    Column("account_id", String(256), primary_key=True),
    Column("day", String(10), primary_key=True),
    Column("currency", String(3), primary_key=True),
    Column("cents", BigInteger, nullable=False),
)
# Scoped worksheet filings, independent of the bank ledger and its legacy transaction-ID edits.
close_filings = Table("ps_close_filings", meta,
    Column("user_id", String(36), ForeignKey("ps_users.id", ondelete="CASCADE"), primary_key=True),
    Column("item_id", String(36), ForeignKey("ps_items.id", ondelete="CASCADE"), primary_key=True),
    Column("ref", String(64), primary_key=True),
    Column("month", String(7), nullable=False),
    Column("filing", String(40), nullable=False),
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
ask_logs = Table("ps_ask_logs", meta,
    Column("id", String(36), primary_key=True),
    Column("user_id", String(36), index=True),
    Column("source", String(24), nullable=False),
    Column("question", Text, nullable=False),
    Column("intent", String(48)),
    Column("router", String(24)),
    Column("headline", Text),
    Column("answer", Text),
    Column("fallback", Boolean, nullable=False, default=False),
    Column("tools", JSON),
    Column("latency_ms", Integer),
    Column("created_at", Float, nullable=False, index=True),
)
funnel = Table("ps_funnel", meta,
              Column("day", String(10), primary_key=True),
              Column("event", String(40), primary_key=True),
              Column("lang", String(4), primary_key=True),
              Column("count", Integer, nullable=False, default=0))

# Daily unique visitors without cookies. Each day gets a fresh random salt; a visitor is sha256(salt, ip, browser)
# cut to 16 hex. Yesterday's salt is deleted on the first visit of a new day, so a stored hash can't be tied back
# to an address after its day ends, and the same person on two days counts twice (the honest direction to err).
visitor_salts = Table("ps_visitor_salts", meta,
    Column("day", String(10), primary_key=True),
    Column("salt", String(64), nullable=False))
visitors = Table("ps_visitors", meta,
    Column("day", String(10), primary_key=True),
    Column("hash", String(16), primary_key=True))

referral_clicks = Table("ps_referral_clicks", meta,
    Column("token", String(24), primary_key=True),        # short random, rides along as sub-ID
    Column("user_id", String(36), index=True),            # nullable: anonymous clicks matter too
    Column("card_id", String(80), nullable=False),
    Column("surface", String(40), nullable=False),
    Column("day", String(10), nullable=False),
    Column("created_at", Float, nullable=False),
    # The state machine of a conversion: clicked is what we observe ourselves; approved/payable/paid
    # arrive by manual reconciliation against network reports until a program API exists.
    # 'forfeited' marks clicks the network declined or clawed back — the honest cost of the business.
    Column("state", String(16), nullable=False, default="clicked"),
    Column("commission_cents", Integer),                  # what the network says this approval is worth
    Column("rebate_cents", Integer),                      # what the user was promised back, when sharing is live
    Column("notes", Text),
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
    # A competing cold start can win CREATE for the first table while later tables
    # are still missing. Retry the full, idempotent schema check before caching.
    e = create_engine(u, poolclass=NullPool, future=True)
    for attempt in range(4):
        try:
            meta.create_all(e)
            break
        except (IntegrityError, OperationalError) as exc:
            duplicate = "already exists" in str(exc) or getattr(exc.orig, "sqlstate", None) == "23505"
            if not duplicate or attempt == 3:
                raise
            time.sleep(0.05 * (attempt + 1))
    return e


def engine() -> Engine:
    return _engine(url())


def new_id() -> str:
    return str(uuid.uuid4())


def now() -> float:
    return time.time()


# ---- small helpers used by the routes ---------------------------------------------------------------------------

FUNNEL_EVENTS = frozenset({
    "landing_viewed", "demo_opened", "signup_started", "signed_up", "link_intent", "bank_linked",
    "plus_intent", "ask_asked", "page_viewed", "csv_imported", "card_picks_viewed", "whatif_used", "move_opened",
    "sample_open", "sample_download", "member_close_open", "member_close_download",
    "match_run", "match_shared", "match_page", "best_page", "detail_page", "versus_page", "card_apply_clicked",
    "perk_clicked", "yield_offer_clicked", "alipay_imported", "tax_pack_viewed",
})


def funnel_bump(event: str, day: str, lang: str = "") -> None:
    """One anonymous tick. The event names are a closed set, the day is a date string, the language is en/zh —
    nothing about who or what, only that it happened."""
    if event not in FUNNEL_EVENTS:
        return
    lang = lang if lang in ("en", "zh") else ""
    with engine().begin() as c:
        upsert = pg_insert if c.dialect.name == "postgresql" else sqlite_insert
        tick = upsert(funnel).values(day=day, event=event, lang=lang, count=1)
        c.execute(tick.on_conflict_do_update(index_elements=[funnel.c.day, funnel.c.event, funnel.c.lang],
                                             set_={"count": funnel.c.count + 1}))


def funnel_read(days: int = 30) -> list[dict]:
    """The owner-facing shape: rows of day/event/lang/count, newest first."""
    since = (clock.server_today() - timedelta(days=days)).isoformat()
    rows = all_(select(funnel.c.day, funnel.c.event, funnel.c.lang, funnel.c.count)
                .where(funnel.c.day >= since).order_by(funnel.c.day.desc(), funnel.c.event))
    return [dict(r._mapping) for r in rows] if rows and isinstance(rows[0], dict) is False else rows


def visitor_mark(ip: str, agent: str, day: str) -> None:
    """Count this browser once for the day. Nothing but the salted, truncated hash is written."""
    with engine().begin() as c:
        upsert = pg_insert if c.dialect.name == "postgresql" else sqlite_insert
        c.execute(upsert(visitor_salts).values(day=day, salt=secrets.token_hex(32)).on_conflict_do_nothing())
        c.execute(delete(visitor_salts).where(visitor_salts.c.day != day))
        salt = c.execute(select(visitor_salts.c.salt).where(visitor_salts.c.day == day)).scalar_one()
        h = hashlib.sha256(f"{salt}\n{ip}\n{agent[:300]}".encode()).hexdigest()[:16]
        c.execute(upsert(visitors).values(day=day, hash=h).on_conflict_do_nothing())


def traffic_month(month: str) -> dict:
    """The monthly report an affiliate network asks for: visitors and page views per day, the en/zh split,
    and apply clicks by card and by surface. Counts only; no row here names a person."""
    start, end = f"{month}-01", f"{month}-31"
    days: dict[str, dict] = {}
    for r in all_(select(visitors.c.day, func.count().label("n")).where(visitors.c.day.between(start, end)).group_by(visitors.c.day)):
        days.setdefault(r["day"], {})["visitors"] = r["n"]
    lang = {"en": 0, "zh": 0}
    events: dict[str, int] = {}
    for r in all_(select(funnel).where(funnel.c.day.between(start, end))):
        days.setdefault(r["day"], {})[r["event"]] = days.get(r["day"], {}).get(r["event"], 0) + r["count"]
        events[r["event"]] = events.get(r["event"], 0) + r["count"]
        if r["lang"] in lang and r["event"] in ("landing_viewed", "page_viewed"):
            lang[r["lang"]] += r["count"]
    by_card: dict[str, int] = {}
    by_surface: dict[str, int] = {}
    clicks = all_(select(referral_clicks.c.card_id, referral_clicks.c.surface).where(referral_clicks.c.day.between(start, end)))
    for r in clicks:
        by_card[r["card_id"]] = by_card.get(r["card_id"], 0) + 1
        by_surface[r["surface"] or "unknown"] = by_surface.get(r["surface"] or "unknown", 0) + 1
    rows = [{"day": d, "visitors": v.get("visitors", 0), **{k: n for k, n in v.items() if k != "visitors"}} for d, v in sorted(days.items())]
    return {
        "month": month,
        "visitor_days": sum(r["visitors"] for r in rows),
        "page_views": events.get("landing_viewed", 0) + events.get("page_viewed", 0),
        "card_page_views": sum(events.get(e, 0) for e in ("card_picks_viewed", "best_page", "detail_page", "versus_page", "match_page")),
        "apply_clicks": len(clicks),
        "views_by_lang": lang,
        "events": events,
        "apply_clicks_by_card": by_card,
        "apply_clicks_by_surface": by_surface,
        "days": rows,
        "method": "Visitors are counted once per browser per day with a daily-rotated salt and no cookies; a person on two days counts twice. Browsers sending Do Not Track or Global Privacy Control are not counted.",
    }


def referral_record(token: str, user_id: str | None, card_id: str, surface: str, day: str) -> None:
    """One row per click through the gateway. The token is the attribution primitive: networks that
    support sub-IDs get it appended to the destination, and reconciliation later is a lookup, not a guess."""
    with engine().begin() as c:
        # A session resolved just before account deletion must not recreate a member link.
        if user_id and not _lock_member(c, user_id):
            user_id = None
        c.execute(insert(referral_clicks).values(
            token=token, user_id=user_id, card_id=card_id, surface=surface[:40],
            day=day, created_at=now(), state="clicked"))


def referral_lookup(token: str) -> dict | None:
    return one(select(referral_clicks).where(referral_clicks.c.token == token))


def referral_update(token: str, **fields) -> None:
    run(update(referral_clicks).where(referral_clicks.c.token == token).values(**fields))


def referral_rows_since(since_iso: str) -> list[dict]:
    """Every ledger row since a date, oldest first — the reconciliation export's raw material."""
    return all_(select(referral_clicks).where(referral_clicks.c.day >= since_iso)
                .order_by(referral_clicks.c.day, referral_clicks.c.token))


def referral_stats(days: int = 30) -> dict:
    """The pipe's vital signs: clicks by state, and by card, newest first — the conversion evidence."""
    since = (clock.server_today() - timedelta(days=days)).isoformat()
    rows = all_(select(referral_clicks.c.card_id, referral_clicks.c.surface, referral_clicks.c.state)
                .where(referral_clicks.c.day >= since))
    by_state: dict[str, int] = {}
    by_card: dict[str, int] = {}
    for r in rows:
        by_state[r["state"]] = by_state.get(r["state"], 0) + 1
        by_card[r["card_id"]] = by_card.get(r["card_id"], 0) + 1
    return {"clicks": len(rows), "by_state": by_state, "by_card": by_card}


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


def _live_edits(c, user_id: str, edits: dict) -> dict:
    """Legacy edit keys are bank transaction IDs, not item IDs. Preserve only still-linked rows."""
    live = set()
    for txns in c.execute(select(items.c.transactions).where(items.c.user_id == user_id)).scalars():
        live.update(edits.keys() & (txns or {}).keys())
    return {k: v for k, v in edits.items() if k in live}


def _lock_member(c, user_id: str) -> bool:
    return c.execute(select(users.c.id).where(users.c.id == user_id).with_for_update()).first() is not None


def set_prefs(user_id: str, data: dict) -> None:
    with engine().begin() as c:
        if not _lock_member(c, user_id):
            return
        # A prefs request started before unlink must not write a deleted note back afterwards.
        if data.get("edits"):
            data = {**data, "edits": _live_edits(c, user_id, data["edits"])}
        if c.execute(select(prefs.c.user_id).where(prefs.c.user_id == user_id)).first():
            c.execute(update(prefs).where(prefs.c.user_id == user_id).values(data=data))
        else:
            c.execute(insert(prefs).values(user_id=user_id, data=data))


def set_transaction_review(user_id: str, key: str, reviewed: bool) -> None:
    with engine().begin() as c:
        if reviewed:
            if not c.execute(select(items.c.id).where(items.c.id == key.partition(".")[0],
                                                      items.c.user_id == user_id).with_for_update()).first():
                return
            ins = pg_insert if c.dialect.name == "postgresql" else sqlite_insert
            c.execute(ins(transaction_reviews).values(user_id=user_id, key=key).on_conflict_do_nothing())
        else:
            c.execute(delete(transaction_reviews).where(transaction_reviews.c.user_id == user_id, transaction_reviews.c.key == key))


def change_close_filing(user_id, item_id, observed_sync, month, ref, previous, filing):
    """Compare-and-set just one filing; concurrent filings never replace other row edits."""
    t = close_filings
    with engine().begin() as c:
        if not _lock_member(c, user_id):
            return False
        item = c.execute(select(items.c.id).where(items.c.id == item_id, items.c.user_id == user_id,
                                                  items.c.synced_at == observed_sync).with_for_update()).first()
        if not item:
            return False
        where = (t.c.user_id == user_id, t.c.item_id == item_id, t.c.ref == ref, t.c.month == month)
        if previous is None and filing is not None:
            ins = pg_insert if c.dialect.name == "postgresql" else sqlite_insert
            stmt = ins(t).values(user_id=user_id, item_id=item_id, month=month, ref=ref, filing=filing).on_conflict_do_nothing()
        elif previous is not None:
            stmt = (delete(t) if filing is None else update(t).values(filing=filing)).where(*where, t.c.filing == previous)
        else:
            return False
        return c.execute(stmt).rowcount == 1


def delete_item(user_id: str, item_id: str) -> None:
    """Forget the snapshots and their row-specific corrections together; global preferences survive."""
    with engine().begin() as c:
        if not _lock_member(c, user_id):
            return
        c.execute(delete(close_filings).where(close_filings.c.user_id == user_id, close_filings.c.item_id == item_id))
        c.execute(delete(statement_refs).where(statement_refs.c.user_id == user_id, statement_refs.c.item_id == item_id))
        c.execute(delete(items).where(items.c.user_id == user_id, items.c.id == item_id))
        c.execute(delete(transaction_reviews).where(transaction_reviews.c.user_id == user_id,
                                                    transaction_reviews.c.key.startswith(item_id + ".")))
        data = c.execute(select(prefs.c.data).where(prefs.c.user_id == user_id)).scalar_one_or_none()
        if data and data.get("edits"):
            c.execute(update(prefs).where(prefs.c.user_id == user_id).values(
                data={**data, "edits": _live_edits(c, user_id, data["edits"])}))


def delete_user(user_id: str) -> None:
    run(select(users.c.id).where(users.c.id == user_id).with_for_update(),
        update(referral_clicks).where(referral_clicks.c.user_id == user_id).values(user_id=None, notes=None),
        *[delete(t).where(t.c.user_id == user_id) for t in (billing_subscriptions, passkeys, sessions, statement_refs, close_filings, items, prefs, transaction_reviews, notifications, push_subs, usage)],
        delete(users).where(users.c.id == user_id))
