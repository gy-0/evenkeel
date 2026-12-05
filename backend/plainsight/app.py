"""HTTP API and static frontend. Stateless: nothing a user uploads is stored."""
from __future__ import annotations

from datetime import date, timedelta
import base64
import csv
import io
import json
import logging
import re
import secrets
import time
from pathlib import Path

from fastapi import Query, FastAPI, Request
from fastapi.openapi.docs import get_swagger_ui_html

from . import memory as memory_module
from .brand import BRAND, SITE
from .limits import HourlyLimit
from fastapi.responses import FileResponse, JSONResponse, PlainTextResponse, RedirectResponse, Response
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel, Field

import uuid

from . import ai, alerts, cards, config, clock, digest, enrich, perks, plan, ask, csvimport, logos, evals, households, merchants, money, plaid, service, store, synthetic, vault, yield_offers
from . import alipayimport, ledger, taxpack, wechatimport

log = logging.getLogger("plainsight")
# The interactive API docs describe every route, so a consumer deployment keeps them off: FastAPI's own docs routes
# are disabled, and /api/docs and /api/openapi.json answer only when PLAINSIGHT_API_DOCS=1 (see api_docs below).
app = FastAPI(title=BRAND, docs_url=None, redoc_url=None, openapi_url=None)
_HERE = Path(__file__).resolve()
STATIC = Path(config.get("PLAINSIGHT_STATIC") or next(
    (p for p in (_HERE.parents[2] / "frontend" / "dist", _HERE.parents[2] / "public", _HERE.parents[1] / "public") if (p / "index.html").exists()),
    _HERE.parents[2] / "frontend" / "dist",
))

from . import auth as _auth, billing as _billing, jobs as _jobs, me as _me  # noqa: E402
from . import card_offers, overview
from . import safe
from .errors import error
from .review import build as build_review
from . import close_routes, statement_check
app.include_router(close_routes.router)
app.include_router(statement_check.router)
app.include_router(_auth.router)
app.include_router(_me.router)
app.include_router(_jobs.router)
app.include_router(_billing.router)

_WEBHOOK_PATHS = frozenset({"/api/dodo/webhook", "/api/plaid/webhook"})
# Responses that carry one person's money: a browser, proxy or CDN must never keep a copy.
_PRIVATE_PATHS = ("/api/me/", "/api/overview", "/api/ask", "/api/import/")


def _private(path: str) -> bool:
    return path == "/api/me" or path.startswith(_PRIVATE_PATHS)


@app.middleware("http")
async def security_middleware(request: Request, call_next):
    clock.set_client_date(request.headers.get("x-client-date"))   # "today" is the visitor's calendar day, not the server's
    # Block cross-site state changes carrying a session cookie (protects cookie-auth mutations like logout/prefs/billing).
    if request.method in ("POST", "PUT", "PATCH", "DELETE") and request.url.path not in _WEBHOOK_PATHS:
        if request.cookies.get(_auth.SESSION_COOKIE) or request.url.path == "/api/auth/logout":
            sfs = (request.headers.get("sec-fetch-site") or "").lower()
            origin = request.headers.get("origin") or ""
            _, expected_origin = _auth.relying_party(request)
            bad_sfs = bool(sfs) and sfs not in ("same-origin", "none")
            bad_origin = bool(origin) and origin.rstrip("/").lower() != expected_origin.lower()
            if bad_sfs or bad_origin:
                return error(403, "csrf_blocked", "Cross-site requests aren't allowed.")
    resp = await call_next(request)
    resp.headers.setdefault("X-Content-Type-Options", "nosniff")
    resp.headers.setdefault("X-Frame-Options", "DENY")
    resp.headers.setdefault("Referrer-Policy", "strict-origin-when-cross-origin")
    resp.headers.setdefault("Permissions-Policy", "camera=(), microphone=(), geolocation=()")
    if _private(request.url.path):
        resp.headers["Cache-Control"] = "no-store"
    elif request.url.path.startswith("/assets/"):
        # Vite content-hashes every asset filename: the URL is the version, so the bytes may be cached forever.
        resp.headers["Cache-Control"] = "public, max-age=31536000, immutable"
        resp.headers["CDN-Cache-Control"] = "public, max-age=31536000"
    return resp


def _api_docs_on() -> bool:
    return config.get("PLAINSIGHT_API_DOCS") == "1"


@app.get("/api/openapi.json", include_in_schema=False)
def openapi_schema():
    if not _api_docs_on():
        return error(404, "not_found", "Not found.")
    return JSONResponse(app.openapi())


@app.get("/api/docs", include_in_schema=False)
def api_docs():
    if not _api_docs_on():
        return error(404, "not_found", "Not found.")
    return get_swagger_ui_html(openapi_url="/api/openapi.json", title=f"{BRAND} API")


@app.get("/api/health")
def health():
    return {"ok": True, "ai": ai.enabled(), "plaid": plaid.enabled(), "plaid_env": plaid.env()}


# An image served from here: kept a week by browsers and a month by the CDN, never run as a page.
IMAGE_HEADERS = {"Cache-Control": "public, max-age=604800, s-maxage=2592000, stale-while-revalidate=86400",
                 "Content-Security-Policy": "default-src 'none'; sandbox", "X-Content-Type-Options": "nosniff"}
NO_IMAGE = {"Cache-Control": "public, max-age=3600"}   # a miss is remembered for an hour


@app.get("/api/logo/{domain}")
def logo(domain: str):
    """A merchant's or bank's icon, fetched here so the browser never calls an icon service itself."""
    if not logos.valid_domain(domain):
        return Response(status_code=404)
    hit = logos.icon(domain)
    return Response(hit[0], media_type=hit[1], headers=IMAGE_HEADERS) if hit else Response(status_code=404, headers=NO_IMAGE)


@app.get("/api/bank-logo/{institution_id}")
def bank_logo(institution_id: str):
    """A linked bank's logo: Plaid's own when it has one, else a redirect to the bank site's icon."""
    if not plaid.BANK_ID.fullmatch(institution_id) or not plaid.enabled():
        return Response(status_code=404)
    hit = plaid.logo(institution_id)
    if isinstance(hit, tuple):
        return Response(hit[0], media_type=hit[1], headers=IMAGE_HEADERS)
    if isinstance(hit, str):
        return RedirectResponse(logos.url(hit), status_code=302, headers={"Cache-Control": IMAGE_HEADERS["Cache-Control"]})
    return Response(status_code=404, headers=NO_IMAGE)


@app.get("/api/digest-preview")
def demo_digest_preview(request: Request, demo: str = "maya", lang: str = "en"):
    o = build_overview(OverviewRequest(source="demo", persona_id=demo))
    if isinstance(o, JSONResponse):
        return o
    today = date.fromisoformat(o["as_of"])
    return digest.render_digest(o, today - timedelta(days=7), lang="zh" if lang == "zh" else "en")


@app.get("/api/personas")
def personas():
    return {"personas": [p.__dict__ for p in synthetic.PERSONAS.values()], "ai_enabled": ai.enabled()}


_DEMO_SNAPSHOTS: dict[tuple[str, str], dict] = {}


@app.get("/api/demo_snapshot/{persona_id}")
def demo_snapshot(persona_id: str, response: Response):
    """The small, live snapshot behind the landing-page hero: enough to be truthful without shipping a whole overview."""
    if persona_id not in synthetic.PERSONAS:
        return error(404, "not_found", "Unknown demo household.")
    key = (persona_id, clock.today().isoformat())
    hit = _DEMO_SNAPSHOTS.get(key)
    if hit is None:
        h = households.build(persona_id)
        o = overview.build(h["accounts"], h["transactions"], h["institutions"], h["currency"], h["as_of"])
        insts = {i["id"]: i for i in o["institutions"]}
        rows = []
        for a in o["accounts"]:
            inst = insts.get(a.get("institution_id"), {})
            balance = a["balance_cents"]
            rows.append({
                "bank": inst.get("name") or "Bank", "domain": inst.get("website"), "name": a["name"], "mask": a.get("mask") or "",
                "cents": -abs(balance) if a.get("group") in ("credit", "loans") else balance,
            })
        subs = sorted((r for r in o["recurring"] if r.get("kind") == "subscription"), key=lambda r: r["next_date"])
        smoothing = service.run("demo", persona_id, None, None, None)
        hit = {
            "as_of": o["as_of"], "currency": o["currency"], "net_cents": o["net_worth"]["net_cents"],
            "safe_cents": max(0, o["cash"]["safe"]["cents"]),  # the one safe-to-spend number, as on Home and in Ask
            "due_30_cents": o["cash"]["due_30_cents"],
            "subscriptions_monthly_cents": sum(r["monthly_cents"] for r in o["recurring"] if r.get("kind") == "subscription"),
            "accounts": rows,
            "forecast_low_cents": o["forecast"]["low"]["cents"], "forecast_low_date": o["forecast"]["low"]["date"],
            "paycheck_cents": smoothing["paycheck"]["amount_cents"], "paycheck_schedule": smoothing["paycheck"]["schedule"],
            "subscriptions": [{**{k: r.get(k) for k in ("logo", "next_date", "amount_cents", "price_change")}, "merchant": (r.get("merchant_info") or {}).get("name") or r["merchant"]} for r in subs[:3]],
        }
        for old in list(_DEMO_SNAPSHOTS):
            if old[1] != key[1]:
                del _DEMO_SNAPSHOTS[old]
        _DEMO_SNAPSHOTS[key] = hit
    response.headers["Cache-Control"] = "public, max-age=3600, stale-while-revalidate=86400"
    return hit


_DEMO_EXAMPLES: dict[tuple[str, str, str], dict] = {}
EXAMPLE_QUESTIONS = {
    "en": [
        "Should I spend $200 on dinner this week?",
        "Can I afford a $1,199 iPhone right now?",
        "Remember that I'm expecting a baby in March",
        "How am I doing financially?",
    ],
    "zh": [
        "这周花 200 刀吃顿晚饭，你建议吗？",
        "我看上了 1,199 刀的 iPhone，现在适合买吗？",
        "记住我三月份要生宝宝",
        "我现在的财务状况怎么样？",
    ],
}
EXAMPLE_STEPS = {
    "en": [
        ["Reading {accounts} accounts at {banks} banks", "Comparing with your meals out", "Checking bills due this week"],
        ["Reading {accounts} accounts at {banks} banks", "Averaging your last six months", "Checking debts and bills"],
        ["Hearing what you asked it to keep", "Nothing is stored before you confirm"],
        ["Reading {accounts} accounts at {banks} banks", "Averaging your last six months", "Looking for expensive debt"],
    ],
    "zh": [
        ["读取 {banks} 家银行的 {accounts} 个账户", "对比你平时外出吃饭的花费", "检查这周要付的账单"],
        ["读取 {banks} 家银行的 {accounts} 个账户", "计算你近 6 个月的平均收支", "检查负债和账单"],
        ["听到你想让它记住的事", "你确认之前，什么都不会存"],
        ["读取 {banks} 家银行的 {accounts} 个账户", "计算你近 6 个月的平均收支", "查找高息负债"],
    ],
}


COMPACT_FACT_LABELS = {
    "Your typical meal out": "Typical meal out",
    "Eating out this month → with it": "Eating out, this month",
    "Share of a month's leftover": "Share of leftover",
    "Months of essentials covered": "Cushion",
    "Shopping this month → with it": "Shopping, this month",
    "Cash covers essentials for": "Cash cushion",
    "平时一次（同类）": "平时一次",
    "本月外出吃饭和咖啡 → 加上这笔": "本月外食",
    "占每月结余": "占月结余",
    "现金可覆盖必需开支": "现金缓冲",
    "本月购物 → 加上这笔": "本月购物",
}


def _compact_fact(label: str, value: str) -> list[str]:
    """Landing cards have room for a label and a number, not a whole sentence; the number itself is unchanged."""
    if " balance at " in label:
        label = label.split(" balance at ", 1)[0]
    label = re.sub(r"欠款（利率.*", "", label)
    value = re.sub(r"\s*\((?:usual|通常)[^)]*\)", "", value)
    return [COMPACT_FACT_LABELS.get(label, label), value]


def _example_tone(res: dict) -> str:
    verdict = res.get("verdict")
    if verdict in {"no", "tight", "stretch"}:
        return "warn"
    if res.get("intent") == "health" or verdict == "comfortable":
        return "good"
    return "note"


@app.get("/api/demo_ask_examples/{persona_id}")
def demo_ask_examples(persona_id: str, response: Response, lang: str = "en"):
    """Live landing-page Ask examples, generated by the same deterministic calculations as the demo itself.

    The demo household moves forward with the calendar, so copying these numbers into marketing copy would
    slowly make them wrong. The examples are small and public, but they are real outputs of the same engine.
    """
    if persona_id not in synthetic.PERSONAS:
        return error(404, "not_found", "Unknown demo household.")
    lang = "zh" if lang.startswith("zh") else "en"
    key = (persona_id, lang, clock.today().isoformat())
    hit = _DEMO_EXAMPLES.get(key)
    if hit is None:
        h = households.build(persona_id)
        o = overview.build(h["accounts"], h["transactions"], h["institutions"], h["currency"], h["as_of"])
        # The afford examples ride on the fictional household's own memory: turn 3 in this same rotation is the
        # user asking it to remember the baby, so the note here is the feature working inside one honest fiction.
        baby = "我三月份要生宝宝" if lang == "zh" else "I'm expecting a baby in March"
        example_memory = [{"id": "demo-m1", "text": baby}]
        examples = []
        for i, question in enumerate(EXAMPLE_QUESTIONS[lang]):
            # The remember turn itself starts from nothing remembered — it is the moment that creates the memory
            # the other turns then honestly show at work.
            is_remember = question.lower().startswith(("remember", "note", "keep in mind")) or question.startswith(("记住", "请帮我记住"))
            res = ask.answer(question, o, use_llm=False, memory=[] if is_remember else example_memory)
            examples.append({
                "q": question,
                "steps": [s.format(accounts=len(o["accounts"]), banks=len(o["institutions"])) for s in EXAMPLE_STEPS[lang][i]],
                "headline": res["headline"], "tone": _example_tone(res), "answer": res["answer"],
                "facts": [_compact_fact(f["label"], f["value"]) for f in res["facts"]],
                **({"memory_note": res["memory_note"]} if res.get("memory_note") else {}),
            })
        hit = {"as_of": o["as_of"], "currency": o["currency"], "examples": examples}
        for old in list(_DEMO_EXAMPLES):
            if old[2] != key[2]:
                del _DEMO_EXAMPLES[old]
        _DEMO_EXAMPLES[key] = hit
    response.headers["Cache-Control"] = "public, max-age=3600, stale-while-revalidate=86400"
    return hit


class OverviewRequest(BaseModel):
    source: str = Field(pattern="^(demo|plaid|csv)$")
    goals: list[dict] = Field(default_factory=list, max_length=20)
    hidden: list[str] = Field(default_factory=list, max_length=200)
    persona_id: str | None = None
    connections: list[str] = Field(default_factory=list, max_length=10)
    csv_text: str | None = Field(default=None, max_length=csvimport.MAX_BYTES * 2)
    # Safe-to-spend settings: {"self_employed": true | false | null (detect), "rate_pct": 0-60} and a cushion of 0-6 months.
    tax: dict | None = None
    cushion_months: float | None = Field(default=None, ge=0, le=6)
    # The visitor's own answers about their credit standing, for card recommendations.
    card_profile: dict | None = None

    def safe_settings(self) -> dict:
        return {"hidden": list(self.hidden), "tax": safe.clean_tax(self.tax), "cushion_months": safe.clean_cushion_months(self.cushion_months),
                "card_profile": cards.clean_profile(self.card_profile)}


class WechatImportRequest(BaseModel):
    """One WeChat Pay .xlsx as base64. The parser is stateless; nothing is written to disk or a log."""
    content_base64: str = Field(min_length=1, max_length=wechatimport.MAX_BYTES * 2)
    existing_ids: list[str] = Field(default_factory=list, max_length=20_000)


class TokenRequest(BaseModel):
    public_token: str | None = None
    institution_id: str | None = None
    existing: list[str] = Field(default_factory=list, max_length=10)


class RemoveRequest(BaseModel):
    connection: str


def plaid_error(exc: plaid.PlaidError) -> JSONResponse:
    return error(exc.status, exc.code.lower(), str(exc))


@app.get("/api/plaid/status")
def plaid_status():
    return {"enabled": plaid.enabled(), "env": plaid.env(), "sandbox_banks": list(plaid.SANDBOX_BANKS)}


# A real bank is linked to an account and nowhere else (owner decision, 2026-11-28). The browser used to be handed a
# sealed connection it could present again later, which made that blob a bearer token for someone's transactions:
# anything able to read the page's storage could replay it. Now no route gives a visitor a connection, and no route
# reads bank data from one. Banks linked the old way are moved into an account by POST /api/me/connect {sealed}, or
# disconnected with /api/plaid/remove.
ACCOUNT_REQUIRED = ("Create an account first. Your bank link is kept sealed with your account, never in the browser.",
                    {"message_zh": "先创建账户。银行连接会加密保存在你的账户里，不留在浏览器。"})


def account_required() -> JSONResponse:
    return error(401, "account_required", ACCOUNT_REQUIRED[0], zh=ACCOUNT_REQUIRED[1])


@app.post("/api/plaid/link_token")
def plaid_link_token(request: Request):
    if not _auth.current_user(request):
        return account_required()
    if not CONNECT_LIMIT.allow(client_ip(request)):   # every Link session opened counts toward the hourly cap
        return error(429, "rate_limited", "Too many bank link attempts from here in the last hour. Try again later.")
    try:
        return {"link_token": plaid.link_token(f"plainsight-{uuid.uuid4().hex[:12]}")}
    except plaid.PlaidError as exc:
        return plaid_error(exc)


CONNECT_LIMIT = HourlyLimit(per_key=20, total=300)   # Plaid Link sessions per client and per server instance


def client_ip(request: Request) -> str:
    # Vercel sets x-vercel-forwarded-for itself and overwrites any client-supplied value; never trust x-forwarded-for.
    return (request.headers.get("x-vercel-forwarded-for") or (request.client.host if request.client else "") or "?").split(",")[0].strip()


@app.post("/api/plaid/connect")
def plaid_connect(req: TokenRequest, request: Request):
    """Retired: this used to hand the browser a sealed bank connection. Members link through /api/me/connect."""
    return account_required()


@app.post("/api/plaid/remove")
def plaid_remove(req: RemoveRequest):
    try:
        conn = vault.unseal(req.connection)
        plaid.remove(conn["a"])
        return {"removed": True}
    except vault.SealError:
        return {"removed": True}
    except plaid.PlaidError as exc:
        if exc.code in ("ITEM_NOT_FOUND", "INVALID_ACCESS_TOKEN"):
            return {"removed": True}
        return plaid_error(exc)


@app.post("/api/overview")
def overview_route(req: OverviewRequest, request: Request):
    return build_overview(req, limit_key=client_ip(request))


class AskRequest(OverviewRequest):
    question: str = Field(min_length=1, max_length=300)
    hidden: list[str] = Field(default_factory=list, max_length=200)
    history: list[dict] = Field(default_factory=list, max_length=12)
    memory: list[dict] = Field(default_factory=list, max_length=50)   # visitors keep their memory on this device


# The language model costs money per call, so it is metered: per visitor and per server instance, per hour.
# Past either limit, Ask keeps working on rules alone; the API key itself never leaves the server.
# The public card matcher: a visitor types in their spending, the catalogue answers. Rate-limited like Ask —
# no model involved, but each call is real arithmetic over the full catalogue.
CARD_MATCH_LIMIT = HourlyLimit(per_key=60, total=1200)
FUNNEL_LIMIT = HourlyLimit(per_key=120, total=20000)


class CardMatchRequest(BaseModel):
    country: str = Field(pattern="^(us|ca)$")
    # Monthly spending in whole dollars per bucket, as the visitor typed it. Capped so a junk payload stays cheap.
    buckets: dict[str, float] = Field(default_factory=dict, max_length=12)
    credit_tier: str | None = Field(default=None, pattern="^(excellent|good|fair|limited)$")
    newcomer: bool = False
    annual_income_dollars: float | None = Field(default=None, ge=0, le=10_000_000)
    # The balance carried month to month, in whole dollars, when the visitor says they revolve one.
    # A balance means the most valuable card is the one that stops the interest — the bt answer.
    balance_dollars: float | None = Field(default=None, ge=0, le=1_000_000)


class CardClick(BaseModel):
    card_id: str = Field(min_length=1, max_length=80)
    surface: str = Field(default="", max_length=40)


def _count_funnel(request: Request, event: str, lang: str = "") -> None:
    if request.headers.get("dnt") != "1" and request.headers.get("sec-gpc") != "1":
        day = clock.server_today().isoformat()
        store.funnel_bump(event, day, lang)
        if event in store.FUNNEL_EVENTS:
            store.visitor_mark(client_ip(request), request.headers.get("user-agent", ""), day)


@app.post("/api/cards/click")
def card_click(req: CardClick, request: Request):
    """The moment a visitor leaves for the issuer: anonymous, but counted, because this click is the
    business. Today the destination is always the issuer's own public page; the day an affiliate or
    refer-a-friend relationship exists, the card's referral_url carries it — and this same count becomes
    the conversion rate every program negotiation starts from."""
    if not FUNNEL_LIMIT.allow(client_ip(request)):
        return error(429, "rate_limited", "Too many for now.")
    known = any(c["id"] == req.card_id for country in ("us", "ca") for c in cards.cards_for(country))
    if not known:
        return error(404, "not_found", "Unknown card.")
    _count_funnel(request, "card_apply_clicked")
    return {"ok": True}


@app.get("/api/cards/go/{card_id}")
def card_go(card_id: str, request: Request, surface: str = ""):
    """Record the click and select its reviewed card-specific offer or catalogue fallback."""
    known = None
    for country in ("us", "ca"):
        for c in cards.cards_for(country):
            if c["id"] == card_id:
                known = c
                break
        if known:
            break
    if not known:
        return error(404, "not_found", "Unknown card.")
    offer = card_offers.active().get(card_id)
    if offer is None and (dest := cards.apply_url_for(known)):
        offer = card_offers.Offer(dest, "sid")
    if not offer:
        return error(404, "not_found", "This card has no public application page on record.")
    token = secrets.token_urlsafe(9)[:12]
    sess = _auth.current_user(request)
    store.referral_record(token, sess["id"] if sess else None, card_id, surface, clock.server_today().isoformat())
    _count_funnel(request, "card_apply_clicked")
    return RedirectResponse(card_offers.tracked_url(offer, token), status_code=302,
                            headers={"Cache-Control": "no-store", "Referrer-Policy": "no-referrer"})


@app.get("/api/perks/go/{perk_id}")
def perk_go(perk_id: str, request: Request, surface: str = ""):
    """Record a merchant perk click and redirect to the curated partner destination."""
    perk = perks.perk_by_id(perk_id)
    if not perk:
        return error(404, "not_found", "Unknown perk.")
    token = secrets.token_urlsafe(9)[:12]
    sess = _auth.current_user(request)
    store.referral_record(token, sess["id"] if sess else None, f"perk:{perk_id}", surface, clock.server_today().isoformat())
    _count_funnel(request, "perk_clicked")
    return RedirectResponse(perk["url"], status_code=302,
                            headers={"Cache-Control": "no-store", "Referrer-Policy": "no-referrer"})


@app.get("/api/offers/go/{offer_id}")
def yield_offer_go(offer_id: str, request: Request, surface: str = ""):
    """Record a high-yield cash or FX partner click and redirect to the curated destination."""
    offer = yield_offers.offer_by_id(offer_id)
    if not offer:
        return error(404, "not_found", "Unknown offer.")
    token = secrets.token_urlsafe(9)[:12]
    sess = _auth.current_user(request)
    store.referral_record(token, sess["id"] if sess else None, f"yield:{offer_id}", surface, clock.server_today().isoformat())
    _count_funnel(request, "yield_offer_clicked")
    return RedirectResponse(offer["url"], status_code=302,
                            headers={"Cache-Control": "no-store", "Referrer-Policy": "no-referrer"})


@app.get("/api/cards/versus/{a}/{b}")
def versus_validate(a: str, b: str):
    """Whether two cards are a curated fight. The detail terms stay unconditional — they're public facts —
    but the comparison itself only exists where the pairing means something, so a machine-generated
    /x/vs/y for every combination can't borrow the catalogue's authority."""
    pair = cards.versus_pair(a, b)
    if not pair:
        return error(404, "not_found", "Not a comparison the catalogue stands behind.")
    first, second = pair
    return {"pair": [first["id"], second["id"]]}


# ---- Owner operations: the referral ledger's reading and writing surfaces ----
# Gated by PLAINSIGHT_OWNER_KEY as a bearer token; without the env var the surface doesn't exist.
# This is the owner-only operations layer the attribution playbook (docs/plans/monetization-attribution.md §7)
# calls the missing third leg: network conversion reports reconcile here, states get录入 here,
# and the monthly CSV for the accountant comes from here.


def _owner_ok(request: Request) -> bool:
    key = config.get("PLAINSIGHT_OWNER_KEY") or ""
    if not key:
        return False
    return secrets.compare_digest(request.headers.get("authorization", "").removeprefix("Bearer ").strip(), key)


@app.get("/api/owner/referrals")
def owner_referrals(request: Request, days: int = 30):
    """The pipe's vital signs: clicks by state and by card over a window — the conversion evidence
    a network application will ask for."""
    if not _owner_ok(request):
        return error(404, "not_found", "Not found.")
    return store.referral_stats(days)


@app.post("/api/owner/referrals/{token}")
def owner_referral_update(token: str, request: Request, body: dict):
    """Write what the network report said: state (approved/payable/paid/forfeited), commission_cents,
    rebate_cents, notes. The state machine the schema designed finally has a hand to move it."""
    if not _owner_ok(request):
        return error(404, "not_found", "Not found.")
    row = store.referral_lookup(token)
    if not row:
        return error(404, "not_found", "No click carries that token.")
    fields = {k: v for k, v in body.items() if k in ("state", "commission_cents", "rebate_cents", "notes")}
    if not fields:
        return error(400, "bad_request", "Nothing updatable in the body.")
    store.referral_update(token, **fields)
    return store.referral_lookup(token)


@app.get("/api/owner/referrals.csv")
def owner_referrals_csv(request: Request, days: int = 90):
    """The raw ledger as CSV — for reconciliation against a network's conversion report, and for the
    accountant when the first 1099-MISC or T4A arrives."""
    if not _owner_ok(request):
        return error(404, "not_found", "Not found.")
    since = (clock.server_today() - timedelta(days=days)).isoformat()
    rows = store.referral_rows_since(since)
    buf = io.StringIO()
    w = csv.writer(buf)
    w.writerow(["token", "day", "card_id", "surface", "state", "commission_cents", "rebate_cents", "notes"])
    for r in rows:
        w.writerow([r.get("token"), r.get("day"), r.get("card_id"), r.get("surface"), r.get("state"),
                    r.get("commission_cents") or "", r.get("rebate_cents") or "", (r.get("notes") or "").replace("\n", " ")])
    return PlainTextResponse(buf.getvalue(), media_type="text/csv",
                             headers={"content-disposition": "attachment; filename=referrals.csv"})


def _month_or_current(month: str) -> str:
    return month if re.fullmatch(r"\d{4}-(0[1-9]|1[0-2])", month or "") else clock.server_today().isoformat()[:7]


@app.get("/api/owner/traffic")
def owner_traffic(request: Request, month: str = ""):
    """The monthly traffic report for affiliate applications: visitors, page views, card-page views and
    apply clicks, by day. Counts only — see store.traffic_month for how a visitor is counted."""
    if not _owner_ok(request):
        return error(404, "not_found", "Not found.")
    return store.traffic_month(_month_or_current(month))


@app.get("/api/owner/traffic.csv")
def owner_traffic_csv(request: Request, month: str = ""):
    if not _owner_ok(request):
        return error(404, "not_found", "Not found.")
    m = _month_or_current(month)
    report = store.traffic_month(m)
    cols = ["visitors", "landing_viewed", "page_viewed", "demo_opened", "card_picks_viewed", "best_page", "detail_page",
            "versus_page", "match_page", "card_apply_clicked", "signed_up", "bank_linked"]
    buf = io.StringIO()
    w = csv.writer(buf)
    w.writerow(["day", *cols])
    for r in report["days"]:
        w.writerow([r["day"], *[r.get(c, 0) for c in cols]])
    w.writerow(["total", *[sum(r.get(c, 0) for r in report["days"]) for c in cols]])
    return PlainTextResponse(buf.getvalue(), media_type="text/csv",
                             headers={"content-disposition": f"attachment; filename=traffic-{m}.csv", "cache-control": "no-store"})


@app.get("/api/cards/wallet/{country}")
def wallet_catalogue(country: str):
    """Send public earn terms in bulk so a visitor's wallet and purchase never leave the page."""
    if country not in ("us", "ca"):
        return error(404, "unknown_market", "No catalogue for that market.")
    fields = ("id", "name", "base_rate_pct", "reward_kind", "point_value_cents")
    return [{**{key: card.get(key) for key in fields},
             "earn": cards.earn_terms_zh(card),
             "notes": card.get("notes") or "", "notes_zh": cards.NOTES_ZH.get(card["id"], "")}
            for card in cards.cards_for(country)]


@app.get("/api/cards/terms/{card_id}")
def card_terms(card_id: str):
    """One card's published terms for the public detail pages: everything here is issuer-public information
    plus our own written notes — never anything computed on a member's data."""
    for country in ("us", "ca"):
        for c in cards.cards_for(country):
            if c["id"] == card_id:
                return {
                    "id": c["id"], "country": country, "name": c["name"], "issuer": c["issuer"], "network": c["network"],
                    "annual_fee_cents": c["annual_fee_cents"], "fx_fee_pct": c["fx_fee_pct"],
                    "reward_kind": c["reward_kind"], "credit_tier": c["credit_tier"], "base_rate_pct": c["base_rate_pct"],
                    "point_value_cents": c.get("point_value_cents"),
                    "min_income_cents": c.get("min_income_cents"),
                    "earn": cards.earn_terms_zh(c),
                    "welcome": cards.welcome_terms_zh(c),
                    "notes": c.get("notes") or "", "notes_zh": cards.NOTES_ZH.get(c["id"], ""),
                    "exclusions": c.get("exclusions") or "", "exclusions_zh": cards.EXCLUSIONS_ZH.get(c["id"], ""),
                    "newcomer_notes": c.get("newcomer_notes") or "",
                    "newcomer_notes_zh": cards.NEWCOMER_NOTES_ZH.get(c["id"], ""),
                    "logo": f"/api/logo/{c['domain']}" if c.get("domain") else None,
                    "website": f"https://{c['domain']}" if c.get("domain") else None,
                    # Where the apply button sends people. A referral or affiliate link when one exists
                    # in the catalogue (refer-a-friend links are legitimate today; network affiliate
                    # links land here the day a program accepts us); the issuer's plain site otherwise.
                    # Either way the click is counted through /api/cards/click — the pipe is the business.
                    "apply_url": cards.apply_url_for(c),
                    # whether a reviewed offer pays a referral commission; the amount never leaves the server
                    "partner": card_offers.commission_cents(c["id"]) > 0,
                    "confidence": c.get("confidence", "medium"),
                    # The curated fights this card is in — the detail page links them, and the crawler
                    # following those links is how the versus pages earn their place in the index.
                    "versus": [
                        {"pair": list(pair),
                         "other": next((x["name"] for x in cards.cards_for(country) if x["id"] == (pair[1] if pair[0] == c["id"] else pair[0])), pair[0])}
                        for pair in cards.versus_pairs_for(c["id"])
                    ],
                }
    return error(404, "unknown_card", "No card by that name in the catalogue.", zh={"message_zh": "卡片目录里没有这张卡。"})


@app.post("/api/cards/match")
def cards_match(req: CardMatchRequest, request: Request):
    if not CARD_MATCH_LIMIT.allow(client_ip(request)):
        return error(429, "rate_limited", "Too many lookups for now — try again in a little while.")
    monthly: dict[str, int] = {}
    for name, dollars in req.buckets.items():
        if name in cards.BUCKET_NAMES and isinstance(dollars, (int, float)) and 0 < dollars <= 100_000:
            monthly[name] = int(round(float(dollars) * 100))
    if not monthly or not sum(monthly.values()):
        return error(422, "no_spending", "Tell the matcher at least one month's real spending.", zh={"message_zh": "至少填一项每月的真实消费。"})
    profile = cards.clean_profile({"credit_tier": req.credit_tier, "newcomer": req.newcomer or None})
    income_cents = int(round(req.annual_income_dollars / 12 * 100)) if req.annual_income_dollars else 0
    # A declared revolving balance implies the interest it costs at the typical APR — the same constant
    # the engine uses in reverse — so the balance-transfer answer can speak to public traffic too.
    balance_cents = int(round(req.balance_dollars * 100)) if req.balance_dollars else 0
    interest_annual = int(round(balance_cents * cards.TYPICAL_APR_PCT / 100.0)) if balance_cents else 0
    out = cards.recommend_for_buckets(req.country, monthly, 0, clock.today(), profile,
                                      monthly_income_cents=income_cents, has_card=True,
                                      interest_annual_cents=interest_annual, revolved_balance_cents=balance_cents,
                                      commission=card_offers.commission_cents)
    if out is None:
        return error(422, "no_catalogue", "No card catalogue for that market yet.")
    # What the visitor declared is an estimate: months_observed is 0 and the rows say so.
    out["declared"] = True
    return out


LLM_LIMIT = HourlyLimit(per_key=30, total=600)
WECHAT_IMPORT_LIMIT = HourlyLimit(per_key=10, total=200)


@app.post("/api/ask")
def ask_question(req: AskRequest, request: Request):
    t0 = time.monotonic()
    o = build_overview(req, limit_key=client_ip(request))
    if isinstance(o, JSONResponse):
        return o
    use_llm = ai.enabled() and LLM_LIMIT.allow(client_ip(request))
    q_text = req.question.strip()
    res = ask.answer(q_text, o, req.hidden, req.history, use_llm=use_llm, memory=memory_module.clean_list(req.memory))
    _me.record_ask_log(user_id=None, source=req.source or "demo", question=q_text, res=res, latency_ms=int((time.monotonic() - t0) * 1000))
    return res


def build_overview(req: OverviewRequest, limit_key: str = "anon") -> dict | JSONResponse:
    try:
        if req.source == "demo":
            h = households.build(req.persona_id or "")  if req.persona_id in synthetic.PERSONAS else None
            if not h:
                return error(400, "bad_request", "Unknown demo household")
            # PLAINSIGHT_DEMO_HISTORY_DAYS truncates the demo history to what a first bank link returns, so the
            # thin-data states can be exercised end to end. Demo households are synthetic, so this leaks nothing.
            try:
                demo_days = int(config.get("PLAINSIGHT_DEMO_HISTORY_DAYS") or 0)
            except ValueError:
                demo_days = 0
            if 7 <= demo_days <= 400:
                cut = (h["as_of"] - timedelta(days=demo_days)).isoformat()
                h["transactions"] = [t for t in h["transactions"] if t["date"] >= cut]
            o = overview.build(h["accounts"], h["transactions"], h["institutions"], h["currency"], h["as_of"], settings=req.safe_settings())
            o["source"] = {"kind": "demo", "persona": synthetic.PERSONAS[req.persona_id].__dict__}
        elif req.source == "csv":
            txns, notes, meta = csvimport.parse(req.csv_text or "")
            currency = "CAD" if meta.get("currency") == "CAD" else "USD"
            bal = next((t.balance_cents for t in reversed(txns) if t.balance_cents is not None), None)
            # institution_id links the account to the "CSV import" institution: without it the sidebar's
            # per-institution totals filter it out and the chip reads $0 even though the import has a balance.
            acct = {"id": "csv", "institution_id": "csv", "name": "Imported account", "mask": None, "type": "depository", "subtype": "checking",
                    "balance_cents": bal if bal is not None else 0, "available_cents": None, "limit_cents": None, "currency": currency}
            rows = []
            for t in txns:
                cat, sub = money.categorize(t.description, t.amount_cents)
                rows.append({"id": t.id, "account_id": "csv", "date": t.date.isoformat(), "name": t.description, "merchant": None,
                             "amount_cents": t.amount_cents, "category": cat, "subcategory": sub, "pending": False})
            enrich.apply(rows, limit_key=limit_key)
            o = overview.build([acct], rows, [{"id": "csv", "name": "CSV import", "color": None, "accounts": 1}], currency, clock.today(),
                               settings=req.safe_settings())
            o["source"] = {"kind": "csv", "balance_known": bal is not None, "notes": notes[:5]}
        else:
            # Bank data is read for a signed-in member only (/api/me/overview): a connection presented by a browser
            # is never accepted here, however validly it is sealed.
            return account_required()
        if req.source == "demo":
            o["smoothing_rows"] = None
        if req.hidden:
            home_ids = {a["id"] for a in o["accounts"] if a["currency"] == o["currency"]}
            home_txns = [t for t in o["transactions"] if t["account_id"] in home_ids]
            hidden_set = set(req.hidden)
            o["forecast"] = plan.forecast(o, home_txns, hidden=hidden_set)
            o["review"] = build_review(o, home_txns, hidden=hidden_set)
        o["goals"] = plan.goals(o, o["transactions"], req.goals)
        o["attention"] = [a for a in alerts.compute({**o, "prefs": {"hidden": req.hidden}}) if a["kind"] != "weekly"]
        return o
    except vault.SealError as exc:
        return error(401, "connection_invalid", str(exc))
    except plaid.PlaidError as exc:
        return plaid_error(exc)
    except csvimport.CsvError as exc:
        return error(422, "csv_invalid", str(exc), exc.details, zh={"message_zh": exc.message_zh, "details_zh": exc.details_zh})


def _decode_bill_upload(content_base64: str, request: Request, code: str, msg_en: str, msg_zh: str) -> bytes | JSONResponse:
    if not WECHAT_IMPORT_LIMIT.allow(client_ip(request)):
        return error(429, "rate_limited", "Too many imports for now. Try again in an hour.",
                     zh={"message_zh": "导入太频繁了，请一小时后再试。"})
    text = re.sub(r"\s+", "", content_base64 or "")
    if text.startswith("data:"):
        text = text.split(",", 1)[1] if "," in text else ""
    try:
        return base64.b64decode(text, validate=True)
    except (ValueError, TypeError):
        return error(422, code, msg_en, zh={"message_zh": msg_zh})


@app.post("/api/import/wechat")
def import_wechat(req: WechatImportRequest, request: Request):
    """Parse one WeChat Pay bill in memory. The response carries normalized rows and the file's own checks only."""
    data = _decode_bill_upload(
        req.content_base64, request, "wechat_invalid",
        "That file couldn't be read. Upload the .xlsx file WeChat sent you.",
        "这个文件读不出来。请上传微信导出的 .xlsx 文件。",
    )
    if isinstance(data, JSONResponse):
        return data
    try:
        statement = wechatimport.parse(data, seen_ids={i[:64] for i in req.existing_ids if i})
    except wechatimport.WechatImportError as exc:
        return error(422, "wechat_invalid", str(exc), exc.details,
                     zh={"message_zh": exc.message_zh, "details_zh": exc.details_zh})
    return statement.to_dict()


@app.post("/api/import/alipay")
def import_alipay(req: WechatImportRequest, request: Request):
    """Parse one Alipay CSV bill in memory (UTF-8 or GB18030/GBK). Never stored on disk."""
    data = _decode_bill_upload(
        req.content_base64, request, "alipay_invalid",
        "That file couldn't be read. Upload the .csv file Alipay exported.",
        "这个文件读不出来。请上传支付宝导出的 .csv 文件。",
    )
    if isinstance(data, JSONResponse):
        return data
    try:
        statement = alipayimport.parse(data, seen_ids={i[:64] for i in req.existing_ids if i})
    except alipayimport.AlipayImportError as exc:
        return error(422, "alipay_invalid", str(exc), exc.details,
                     zh={"message_zh": exc.message_zh, "details_zh": exc.details_zh})
    _count_funnel(request, "alipay_imported")
    return statement.to_dict()


class StatementOverviewRequest(BaseModel):
    provider: str = Field(pattern="^(wechat|alipay)$")
    content_base64: str = Field(min_length=1, max_length=6_000_000)


@app.post("/api/import/statement-overview")
def import_statement_overview(req: StatementOverviewRequest, request: Request):
    """Parse a WeChat (.xlsx) or Alipay (.csv) bill directly into a full interactive CNY Overview."""
    data = _decode_bill_upload(
        req.content_base64, request, "import_invalid",
        "That file couldn't be read.",
        "这个文件读不出来。",
    )
    if isinstance(data, JSONResponse):
        return data
    try:
        stmt = alipayimport.parse(data) if req.provider == "alipay" else wechatimport.parse(data)
    except (alipayimport.AlipayImportError, wechatimport.WechatImportError) as exc:
        return error(422, "import_invalid", str(exc), exc.details,
                     zh={"message_zh": exc.message_zh, "details_zh": exc.details_zh})
    accts, txns, insts = ledger.statement_to_overview_inputs(stmt)
    as_of = stmt.period_end or clock.today()
    o = overview.build(accts, txns, insts, stmt.currency, as_of)
    o["source"] = {
        "kind": "csv",
        "label": "Alipay bill" if req.provider == "alipay" else "WeChat Pay bill",
        "balance_known": False,
        "notes": stmt.notes,
        "notes_zh": stmt.notes_zh,
    }
    o["goals"] = []
    o["attention"] = []
    return o


class TaxPackRequest(BaseModel):
    source: str = "demo"
    persona_id: str | None = "maya"
    csv_text: str | None = None
    year: int | None = None


@app.post("/api/tax-pack")
def demo_tax_pack(req: TaxPackRequest, request: Request):
    """Build the deterministic Year-End Tax & Deduction Pack for a demo or CSV ledger."""
    o = build_overview(OverviewRequest(source=req.source, persona_id=req.persona_id or "maya", csv_text=req.csv_text))
    if isinstance(o, JSONResponse):
        return o
    _count_funnel(request, "tax_pack_viewed")
    return taxpack.build(o, year=req.year)


@app.post("/api/tax-pack/csv")
def demo_tax_pack_csv(req: TaxPackRequest):
    """Download the CPA-ready Year-End Tax & Deduction CSV for a demo or CSV ledger."""
    o = build_overview(OverviewRequest(source=req.source, persona_id=req.persona_id or "maya", csv_text=req.csv_text))
    if isinstance(o, JSONResponse):
        return o
    pack = taxpack.build(o, year=req.year)
    return PlainTextResponse(
        taxpack.to_csv(pack),
        media_type="text/csv; charset=utf-8",
        headers={"Content-Disposition": f"attachment; filename=tax-pack-{pack['year']}.csv", "Cache-Control": "no-store"},
    )


@app.get("/api/merchant")
def merchant(name: str = Query(min_length=1, max_length=120), logo: str | None = Query(default=None, max_length=200)):
    """Website, subscription-management link, phone and tip for a merchant name."""
    return merchants.info(name, logo)


@app.get("/api/evals")
def get_evals():
    return evals.run()


class FunnelTick(BaseModel):
    event: str = Field(min_length=1, max_length=40)
    lang: str | None = None


@app.post("/api/funnel")
def funnel_tick(req: FunnelTick, request: Request):
    """The product's own first-party analytics: an anonymous count that something happened. Nothing about who,
    nothing about money — the event names are a closed set and anything outside it is silently dropped."""
    if not FUNNEL_LIMIT.allow(client_ip(request)):
        return error(429, "rate_limited", "Too many for now.")
    _count_funnel(request, req.event, req.lang or "")
    return {"ok": True}


@app.get("/api/sample.csv")
def sample():
    text = csvimport.sample_csv(synthetic.generate("maya", clock.today()))
    return PlainTextResponse(text, media_type="text/csv", headers={"Content-Disposition": "attachment; filename=plainsight-sample.csv"})


@app.exception_handler(Exception)
async def unhandled(request: Request, exc: Exception):
    log.exception("unhandled error on %s", request.url.path)
    return error(500, "internal", "Something went wrong on our side. Nothing you uploaded was stored.")


@app.get("/sitemap.xml", include_in_schema=False)
def sitemap() -> Response:
    """The catalogue as the crawlers' map, generated rather than static: every card the catalogue knows,
    every best-bucket, every curated versus fight — in both languages. A static copy rotted within a week
    of the first card addition; this one can never disagree with what the catalogue actually serves."""
    locs = ["", "zh", "cards", "zh/cards", "cards/best", "zh/cards/best", "privacy", "terms", "zh/privacy", "zh/terms"]
    for bucket in cards.BUCKET_NAMES:
        locs += [f"cards/best/{bucket}", f"zh/cards/best/{bucket}"]
    seen = set()
    for country in ("us", "ca"):
        for c in cards.cards_for(country):
            if c["id"] not in seen:
                seen.add(c["id"])
                locs += [f"cards/{c['id']}", f"zh/cards/{c['id']}"]
    for a, b in cards.VERSUS_PAIRS:
        x, y = sorted((a, b))
        locs += [f"cards/{x}/vs/{y}", f"zh/cards/{x}/vs/{y}"]
    body = "".join(f"  <url><loc>{SITE}/{p}</loc></url>\n" for p in locs)
    xml = f'<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n{body}</urlset>\n'
    return Response(xml, media_type="application/xml")


if STATIC.exists():
    app.mount("/assets", StaticFiles(directory=STATIC / "assets"), name="assets")

    # The pages the web app itself knows. Any other address gets the app shell too (it draws the "no page here"
    # screen), but with a 404, so a mistyped link, a crawler or an uptime check is told the truth.
    import html as _html_escape

    def _meta(page: str, title: str, desc: str, path: str = "") -> str:
        """Rewrite the shell's title, description and canonical identity for one public route. Attribute-escaped;
        the texts are ours, but a card name with an ampersand must never break the tag. Without a per-route
        og:url every shared link resolves to the landing page's identity, and a crawler sees fifty cards as
        one page with fifty faces."""
        t = _html_escape.escape(title, quote=True)
        d = _html_escape.escape(desc, quote=True)
        base = f"{SITE}/{path}".rstrip("/") or SITE + "/"
        u = _html_escape.escape(base, quote=True)
        page = re.sub(r"<title>[^<]*</title>", f"<title>{t} · {BRAND}</title>", page, count=1)
        page = re.sub(r'<meta name="description" content="[^"]*"', f'<meta name="description" content="{d}"', page, count=1)
        page = re.sub(r'<meta property="og:title" content="[^"]*"', f'<meta property="og:title" content="{t}"', page, count=1)
        page = re.sub(r'<meta property="og:description" content="[^"]*"', f'<meta property="og:description" content="{d}"', page, count=1)
        page = re.sub(r'<meta property="og:url" content="[^"]*"', f'<meta property="og:url" content="{u}"', page, count=1)
        if '<link rel="canonical"' not in page:
            page = page.replace("</head>", f'<link rel="canonical" href="{u}" /></head>', 1)
        else:
            page = re.sub(r'<link rel="canonical" href="[^"]*"', f'<link rel="canonical" href="{u}"', page, count=1)
        return page

    PAGES = frozenset({"", "zh", "privacy", "terms", "zh/privacy", "zh/terms", "cards", "zh/cards", "pulse", "zh/pulse"})

    @app.get("/{path:path}")
    def spa(path: str):
        target = STATIC / path
        if path and target.is_file() and STATIC in target.resolve().parents:
            return FileResponse(target)
        if path.startswith("api/"):
            return error(404, "not_found", "Not found.")
        p = path.strip("/")
        is_page = p in PAGES
        # A card detail address is a page only when the catalogue actually has the card —
        # a made-up slug is an honest 404 for people and crawlers alike.
        m = re.fullmatch(r"(zh/)?cards/([a-z0-9-]+)", p)
        detail = None
        versus = None
        vm = re.fullmatch(r"(zh/)?cards/([a-z0-9-]+)/vs/([a-z0-9-]+)", p)
        if vm:
            # A versus page exists only for a curated pair — the same fight in either order, since the
            # canonical ordering inside versus_pair makes /a/vs/b and /b/vs/a one page with one identity.
            versus = cards.versus_pair(vm.group(2), vm.group(3))
            is_page = versus is not None
        best_bucket = None
        bm = None if vm else re.fullmatch(r"(zh/)?cards/best(?:/([a-z]+))?", p)
        if bm:
            # /cards/best is the index of comparisons; /cards/best/groceries is one — both real pages,
            # and a bucket the catalogue doesn't know is an honest 404 like an unknown card.
            best_bucket = bm.group(2)
            is_page = best_bucket is None or best_bucket in cards.BUCKET_NAMES
            m = None
        elif m:
            slug = m.group(2)
            detail = next((c for country in ("us", "ca") for c in cards.cards_for(country) if c["id"] == slug), None)
            is_page = detail is not None
        if not is_page:
            return FileResponse(STATIC / "index.html", status_code=404)
        html = (STATIC / "index.html").read_text()
        # Social previews are written here, not by the SPA: the crawler never runs JavaScript, so the card's
        # own name and honest one-liner travel with the link. The matcher pages get the tool's invitation.
        if detail:
            zh_page = bool(m.group(1))
            fee = detail["annual_fee_cents"]
            zh_title = f"{detail['name']} · 条款速览"
            en_title = f"{detail['name']} · terms, plainly"
            zh_desc = f"年费 {'无' if not fee else '$' + str(fee // 100)}。返现比例、上限和细则，诚实地摆开。"
            en_desc = (f"{'No annual fee' if not fee else '$' + str(fee // 100) + ' annual fee'}. "
                       f"The rates, caps and fine print, laid out honestly — and whether it fits your spending.")
            title, desc = (zh_title, zh_desc) if zh_page else (en_title, en_desc)
            html = _meta(html, title, desc, p)
            faq = {
                "@context": "https://schema.org", "@type": "FAQPage",
                "mainEntity": [
                    {"@type": "Question", "name": f"What is the annual fee of the {detail['name']}?",
                     "acceptedAnswer": {"@type": "Answer", "text": f"{'No annual fee' if not fee else '$' + format(fee / 100, '.2f') + ' per year'}."}},
                    {"@type": "Question", "name": f"What does the {detail['name']} earn on everyday spending?",
                     "acceptedAnswer": {"@type": "Answer", "text": f"A base rate of {detail['base_rate_pct']}% in {detail['reward_kind']} rewards, with higher rates in bonus categories. {detail['notes'][:220]}"}},
                ],
            }
            html = html.replace("</head>", f'<script type="application/ld+json">{json.dumps(faq, ensure_ascii=False)}</script></head>', 1)
        elif vm and versus:
            zh_page = bool(vm.group(1))
            first, second = versus
            # The title carries both names the way people type the search; the canonical identity comes
            # from _meta's path argument, which is this exact address — the twin order shares it by redirect-free identity.
            title, desc = (f"{first['name']} 对比 {second['name']}",
                           f"{first['name']} 和 {second['name']} 逐行对比：年费、返现比例、上限、开卡奖励和细则。哪张更划算取决于你的消费——匹配器按真实规则算。") if zh_page else                           (f"{first['name']} vs {second['name']}",
                           f"{first['name']} vs {second['name']}, line by line: fees, earn rates, caps, welcome offers and fine print. Which one pays more depends on your spending — the matcher runs the real rules.")
            html = _meta(html, title, desc, p)
        elif bm:
            zh_page = bool(bm.group(1))
            if best_bucket:
                en_name = cards.BUCKET_NAMES[best_bucket]
                zh_name = cards.BUCKET_NAMES_ZH[best_bucket]
                title, desc = ((f"{zh_name}最划算的信用卡", f"按你的{zh_name}消费，哪张卡每年带回最多？用真实卡片的完整规则算，每张卡的年度净值一目了然。") if zh_page else
                               (f"Best credit card for {en_name}", f"Which card pays you most on {en_name}? Computed with every card's full rules, each card's yearly net value side by side."))
            else:
                title, desc = (("各类消费最划算的信用卡", "买菜、吃饭、加油、旅行……每一类消费，哪张卡最划算？用真实规则算出来。") if zh_page else
                               ("Best credit cards by spending category", "Groceries, dining, gas, travel — which card pays most for each, computed with the cards' full rules."))
            html = _meta(html, title, desc, p)
        elif p in ("cards", "zh/cards"):
            zh_page = p.startswith("zh")
            title, desc = (("你的消费，配哪张信用卡？", "填上你每月的消费，用真实卡片的全部规则算出每张卡每年能为你带回多少钱。免费，不用注册。") if zh_page else
                           ("Which credit card fits your spending?", "Type in your monthly spending; the full rules of every real card answer what each one pays you back in a year. Free, no account."))
            html = _meta(html, title, desc, p)
        else:
            # Every other page — the landing included — keeps its shell title and copy; only the url
            # identity still needs canonicalizing so a crawler never mistakes it for the home page.
            url = f"{SITE}/{p}".rstrip("/") or SITE + "/"
            html = re.sub(r'<meta property="og:url" content="[^"]*"', f'<meta property="og:url" content="{url}"', html, count=1)
        return Response(html, media_type="text/html")
