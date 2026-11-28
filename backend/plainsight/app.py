"""HTTP API and static frontend. Stateless: nothing a user uploads is stored."""
from __future__ import annotations

import base64
import binascii
from collections import OrderedDict
import logging
import os
import re
from datetime import date
from pathlib import Path
from urllib.parse import urlparse

from fastapi import Query, FastAPI, Request

from . import memory as memory_module
from fastapi.responses import FileResponse, JSONResponse, PlainTextResponse, RedirectResponse, Response
import httpx
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel, Field

import time
import uuid

from .config import env
from . import ai, alerts, clock, plan, ask, csvimport, logos, engine, evals, households, money, plaid, service, synthetic, vault

log = logging.getLogger("plainsight")
# The interactive API docs describe every route, so a consumer deployment keeps them off: FastAPI's own docs routes
# are disabled, and /api/docs and /api/openapi.json answer only when PLAINSIGHT_API_DOCS=1 (see api_docs below).
app = FastAPI(title="Plainsight", docs_url=None, redoc_url=None, openapi_url=None)
_HERE = Path(__file__).resolve()
STATIC = Path(env("STATIC") or next(
    (p for p in (_HERE.parents[2] / "frontend" / "dist", _HERE.parents[2] / "public", _HERE.parents[1] / "public") if (p / "index.html").exists()),
    _HERE.parents[2] / "frontend" / "dist",
))

from . import auth as _auth, billing as _billing, jobs as _jobs, me as _me  # noqa: E402
from . import overview
from . import safe
app.include_router(_auth.router)
app.include_router(_me.router)
app.include_router(_jobs.router)
app.include_router(_billing.router)

_WEBHOOK_PATHS = frozenset({"/api/stripe/webhook", "/api/dodo/webhook", "/api/plaid/webhook"})
# Responses that carry one person's money: a browser, proxy or CDN must never keep a copy.
_PRIVATE_PATHS = ("/api/me/", "/api/overview", "/api/ask")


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
            _, expected_origin = _auth._rp(request)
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
    return resp


def _api_docs_on() -> bool:
    return env("API_DOCS") == "1"


@app.get("/api/openapi.json", include_in_schema=False)
def openapi_schema():
    if not _api_docs_on():
        return error(404, "not_found", "Not found.")
    return JSONResponse(app.openapi())


@app.get("/api/docs", include_in_schema=False)
def api_docs():
    if not _api_docs_on():
        return error(404, "not_found", "Not found.")
    from fastapi.openapi.docs import get_swagger_ui_html
    return get_swagger_ui_html(openapi_url="/api/openapi.json", title="Plainsight API")


class AnalyzeRequest(BaseModel):
    source: str = Field(pattern="^(demo|csv|linked)$")
    persona_id: str | None = None
    csv_text: str | None = Field(default=None, max_length=csvimport.MAX_BYTES * 2)
    transactions: list[dict] | None = Field(default=None, max_length=20000)
    currency: str | None = None
    settings: dict | None = None
    overrides: dict[str, str] | None = None


def error(status: int, code: str, message: str, details: list[str] | None = None, zh: dict | None = None) -> JSONResponse:
    """`zh` optionally adds message_zh/details_zh so the app can show the error in Chinese."""
    return JSONResponse(status_code=status, content={"error": {"code": code, "message": message, "details": details or [], **(zh or {})}})


@app.get("/api/health")
def health():
    return {"ok": True, "ai": ai.enabled(), "plaid": plaid.enabled(), "plaid_env": plaid.env()}


_LOGOS: OrderedDict[str, tuple[bytes, str]] = OrderedDict()
_LOGO_MAX_CACHE = 512
_SAFE_IMAGE_TYPES = frozenset({
    "image/png", "image/jpeg", "image/jpg", "image/webp", "image/gif",
    "image/x-icon", "image/vnd.microsoft.icon", "image/bmp", "image/avif",
})
LOGO_SOURCES = (
    "https://t1.gstatic.com/faviconV2?client=SOCIAL&type=FAVICON&fallback_opts=TYPE,SIZE,URL&url=https://{d}&size=128",
    "https://icons.duckduckgo.com/ip3/{d}.ico",
)


@app.get("/api/logo/{domain}")
def logo(domain: str):
    """A merchant's or bank's icon, fetched here so the browser never calls an icon service itself.

    Only the two fixed icon services are ever contacted, so any well-formed domain is safe to accept.
    """
    if not logos.valid_domain(domain):
        return Response(status_code=404)
    hit = _LOGOS.get(domain)
    if hit:
        _LOGOS.move_to_end(domain)
    else:
        for src in LOGO_SOURCES:
            try:
                r = httpx.get(src.format(d=domain), timeout=5, follow_redirects=True)
            except httpx.HTTPError:
                continue
            kind = r.headers.get("content-type", "").split(";", 1)[0].strip().lower()
            if r.status_code == 200 and kind in _SAFE_IMAGE_TYPES and 0 < len(r.content) < 200_000:
                hit = (r.content, kind)
                break
        if not hit:
            return Response(status_code=404, headers={"Cache-Control": "public, max-age=3600"})
        _LOGOS[domain] = hit
        if len(_LOGOS) > _LOGO_MAX_CACHE:
            _LOGOS.popitem(last=False)
    return Response(hit[0], media_type=hit[1], headers={
        "Cache-Control": "public, max-age=604800, s-maxage=2592000, stale-while-revalidate=86400",
        "Content-Security-Policy": "default-src 'none'; sandbox",
        "X-Content-Type-Options": "nosniff",
    })


BANK_ID = re.compile(r"ins_\d{1,12}")
_BANK_LOGOS: OrderedDict[str, tuple[bytes, str] | str | None] = OrderedDict()


@app.get("/api/bank-logo/{institution_id}")
def bank_logo(institution_id: str):
    """A linked bank's logo, from Plaid's institution record (a 152px PNG) when Plaid has one, else the bank's site icon.

    Works for banks linked before Plaid's logo was kept, because it only needs the institution id."""
    if not BANK_ID.fullmatch(institution_id) or not plaid.enabled():
        return Response(status_code=404)
    if institution_id not in _BANK_LOGOS:
        inst = plaid.institution(institution_id)
        hit: tuple[bytes, str] | str | None = None
        if inst.get("logo"):
            try:
                png = base64.b64decode(inst["logo"], validate=True)
                if png.startswith(b"\x89PNG") and len(png) < 200_000:
                    hit = (png, "image/png")
            except (ValueError, binascii.Error):
                hit = None
        if hit is None:
            domain = logos.domain_from_url(inst.get("url")) or logos.bank_domain(inst.get("name") or "")
            hit = f"/api/logo/{domain}" if domain else None
        _BANK_LOGOS[institution_id] = hit
        if len(_BANK_LOGOS) > 500:
            _BANK_LOGOS.popitem(last=False)
    hit = _BANK_LOGOS[institution_id]
    cache = {"Cache-Control": "public, max-age=604800, s-maxage=2592000, stale-while-revalidate=86400"}
    if isinstance(hit, tuple):
        return Response(hit[0], media_type=hit[1], headers={**cache, "Content-Security-Policy": "default-src 'none'; sandbox", "X-Content-Type-Options": "nosniff"})
    if isinstance(hit, str):
        return RedirectResponse(hit, status_code=302, headers=cache)
    return Response(status_code=404, headers={"Cache-Control": "public, max-age=3600"})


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


@app.post("/api/analyze")
def analyze(req: AnalyzeRequest, request: Request):
    # The model (inflow labels, reworded explanations) is metered here exactly as in Ask; past the budget, or with
    # no key, the same request runs on rules and templates and never fails.
    use_llm = ai.enabled() and llm_allowed(client_ip(request))
    try:
        return service.run(req.source, req.persona_id, req.csv_text, req.settings, req.overrides, linked=req.transactions, linked_currency=req.currency,
                           use_llm=use_llm)
    except csvimport.CsvError as exc:
        return error(422, "csv_invalid", str(exc), exc.details, zh={"message_zh": exc.message_zh, "details_zh": exc.details_zh})
    except engine.InsufficientHistory as exc:
        return error(422, "insufficient_history", str(exc))
    except (ValueError, TypeError) as exc:
        return error(400, "bad_request", str(exc))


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

    def safe_settings(self) -> dict:
        return {"hidden": list(self.hidden), "tax": safe.clean_tax(self.tax), "cushion_months": safe.clean_cushion_months(self.cushion_months)}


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
    ip = client_ip(request)
    if not connect_allowed(ip):
        return error(429, "rate_limited", "Too many bank link attempts from here in the last hour. Try again later.")
    _connects.setdefault(ip, []).append(time.time())   # every Link session opened counts toward the hourly cap
    try:
        return {"link_token": plaid.link_token(f"plainsight-{uuid.uuid4().hex[:12]}")}
    except plaid.PlaidError as exc:
        return plaid_error(exc)


CONNECT_LIMIT_PER_IP = 20
CONNECT_LIMIT_TOTAL = 300
_connects: dict[str, list[float]] = {}


def connect_allowed(ip: str) -> bool:
    """Best-effort hourly cap on Plaid Link sessions per client and per server instance."""
    now = time.time()
    for k in list(_connects):
        _connects[k] = [t for t in _connects[k] if now - t < 3600]
        if not _connects[k]:
            del _connects[k]
    return len(_connects.get(ip, [])) < CONNECT_LIMIT_PER_IP and sum(map(len, _connects.values())) < CONNECT_LIMIT_TOTAL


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
def overview_route(req: OverviewRequest):
    return build_overview(req)


class AskRequest(OverviewRequest):
    question: str = Field(min_length=1, max_length=300)
    hidden: list[str] = Field(default_factory=list, max_length=200)
    history: list[dict] = Field(default_factory=list, max_length=12)
    memory: list[dict] = Field(default_factory=list, max_length=50)   # visitors keep their memory on this device


# The language model costs money per call, so it is metered: per visitor and per server instance, per hour.
# Past either limit, Ask keeps working on rules alone; the API key itself never leaves the server.
LLM_PER_IP_HOUR = 30
LLM_PER_INSTANCE_HOUR = 600
_llm_calls: dict[str, list[float]] = {}


def llm_allowed(ip: str) -> bool:
    now = time.time()
    for k in list(_llm_calls):
        _llm_calls[k] = [t for t in _llm_calls[k] if now - t < 3600]
        if not _llm_calls[k]:
            del _llm_calls[k]
    if len(_llm_calls.get(ip, [])) >= LLM_PER_IP_HOUR or sum(map(len, _llm_calls.values())) >= LLM_PER_INSTANCE_HOUR:
        return False
    _llm_calls.setdefault(ip, []).append(now)
    return True


@app.post("/api/ask")
def ask_question(req: AskRequest, request: Request):
    o = build_overview(req)
    if isinstance(o, JSONResponse):
        return o
    use_llm = ai.enabled() and llm_allowed(client_ip(request))
    return ask.answer(req.question.strip(), o, req.hidden, req.history, use_llm=use_llm, memory=memory_module.clean_list(req.memory))


def build_overview(req: OverviewRequest) -> dict | JSONResponse:
    try:
        if req.source == "demo":
            h = households.build(req.persona_id or "")  if req.persona_id in synthetic.PERSONAS else None
            if not h:
                return error(400, "bad_request", "Unknown demo household")
            # PLAINSIGHT_DEMO_HISTORY_DAYS truncates the demo history to what a first bank link returns, so the
            # thin-data states can be exercised end to end. Demo households are synthetic, so this leaks nothing.
            try:
                demo_days = int(os.environ.get("PLAINSIGHT_DEMO_HISTORY_DAYS") or 0)
            except ValueError:
                demo_days = 0
            if 7 <= demo_days <= 400:
                from datetime import timedelta
                cut = (h["as_of"] - timedelta(days=demo_days)).isoformat()
                h["transactions"] = [t for t in h["transactions"] if t["date"] >= cut]
            o = overview.build(h["accounts"], h["transactions"], h["institutions"], h["currency"], h["as_of"], settings=req.safe_settings())
            o["source"] = {"kind": "demo", "persona": synthetic.PERSONAS[req.persona_id].__dict__}
        elif req.source == "csv":
            txns, notes, meta = csvimport.parse(req.csv_text or "")
            currency = "CAD" if meta.get("currency") == "CAD" else "USD"
            bal = next((t.balance_cents for t in reversed(txns) if t.balance_cents is not None), None)
            acct = {"id": "csv", "name": "Imported account", "mask": None, "type": "depository", "subtype": "checking",
                    "balance_cents": bal if bal is not None else 0, "available_cents": None, "limit_cents": None, "currency": currency}
            rows = []
            for t in txns:
                cat, sub = money.categorize(t.description, t.amount_cents)
                rows.append({"id": t.id, "account_id": "csv", "date": t.date.isoformat(), "name": t.description, "merchant": None,
                             "amount_cents": t.amount_cents, "category": cat, "subcategory": sub, "pending": False})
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
            from .review import build as build_review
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


def plaid_overview(fetched: list, as_of: date | None = None, edit=None, settings: dict | None = None) -> dict:
    """One overview from several banks' data. Each entry is (connection meta, (accounts response, (transactions, ready),
    recurring streams)) or (meta, exception) for a bank that failed; a broken bank never hides the others."""
    accounts, rows, insts, syncing, streams = [], [], [], False, []
    seen_inst: set[str] = set()
    for idx, (conn, res) in enumerate(fetched):
        if conn and conn.get("inst") and conn["inst"] in seen_inst:
            insts.append({"id": conn["i"], "name": conn["n"], "color": conn.get("c"), "synthetic": bool(conn.get("s")), "connection_index": idx,
                          "accounts": 0, "duplicate": True})
            continue
        if conn and conn.get("inst") and not isinstance(res, Exception):
            seen_inst.add(conn["inst"])
        base = {"id": conn["i"] if conn else f"invalid-{idx}", "name": conn["n"] if conn else "Unknown bank", "color": conn.get("c") if conn else None, "website": conn.get("w") if conn else None,
                "synthetic": bool(conn and conn.get("s")), "connection_index": idx,
                **({"logo": f"/api/bank-logo/{conn['inst']}"} if conn and BANK_ID.fullmatch(str(conn.get("inst") or "")) else {})}
        if isinstance(res, Exception):
            code = getattr(res, "code", "connection_invalid")
            insts.append({**base, "accounts": 0, "error": {"code": code, "message": str(res)}})
            continue
        acct_resp, (raw, ready), outflows = res
        streams += outflows
        syncing = syncing or not ready
        a, t = money.from_plaid(acct_resp, raw)
        for x in a:
            x["institution_id"] = conn["i"]
        accounts += a
        rows += t
        insts.append({**base, "accounts": len(a)})
    if edit:
        edit(rows)
    o = overview.build(accounts, rows, insts, money.primary_currency(accounts), as_of or clock.today(), streams, settings=settings)
    o["source"] = {"kind": "plaid", "env": plaid.env(), "syncing": syncing, "missing": [i["name"] for i in insts if i.get("error")]}
    return o


@app.get("/api/merchant")
def merchant(name: str = Query(min_length=1, max_length=120), logo: str | None = Query(default=None, max_length=200)):
    """Website, subscription-management link, phone and tip for a merchant name."""
    from . import merchants
    return merchants.info(name, logo)


@app.get("/api/evals")
def get_evals():
    return evals.run()


@app.get("/api/sample.csv")
def sample():
    text = csvimport.sample_csv(synthetic.generate("maya", clock.today()))
    return PlainTextResponse(text, media_type="text/csv", headers={"Content-Disposition": "attachment; filename=plainsight-sample.csv"})


@app.exception_handler(Exception)
async def unhandled(request: Request, exc: Exception):
    log.exception("unhandled error on %s", request.url.path)
    return error(500, "internal", "Something went wrong on our side. Nothing you uploaded was stored.")


if STATIC.exists():
    app.mount("/assets", StaticFiles(directory=STATIC / "assets"), name="assets")

    # The pages the web app itself knows. Any other address gets the app shell too (it draws the "no page here"
    # screen), but with a 404, so a mistyped link, a crawler or an uptime check is told the truth.
    PAGES = frozenset({"", "zh", "privacy", "terms", "zh/privacy", "zh/terms"})

    @app.get("/{path:path}")
    def spa(path: str):
        target = STATIC / path
        if path and target.is_file() and STATIC in target.resolve().parents:
            return FileResponse(target)
        if path.startswith("api/"):
            return error(404, "not_found", "Not found.")
        return FileResponse(STATIC / "index.html", status_code=200 if path.strip("/") in PAGES else 404)
