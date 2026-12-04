"""Sign-in with passkeys (Face ID, Touch ID, Windows Hello, a phone or a security key). No passwords, no email
service, nothing to leak: the server keeps only each passkey's public key.

Challenges travel in a short-lived sealed cookie, so no server-side challenge store is needed. Sessions are random
tokens in an HttpOnly cookie; the database keeps only their SHA-256.
"""
from __future__ import annotations

import hashlib
import hmac
import json
import os
import re
import secrets
import time
import urllib.parse
import uuid

import httpx
from fastapi import APIRouter, Request, Response
from fastapi.responses import JSONResponse, RedirectResponse
from pydantic import BaseModel, Field
from sqlalchemy import delete, insert, select, update
from webauthn import (generate_authentication_options, generate_registration_options, options_to_json,
                      verify_authentication_response, verify_registration_response)
from webauthn.helpers import base64url_to_bytes, bytes_to_base64url
from webauthn.helpers.structs import (AuthenticatorSelectionCriteria, PublicKeyCredentialDescriptor, ResidentKeyRequirement,
                                      UserVerificationRequirement)

from . import store, vault
from . import config
from .errors import error
from .brand import BRAND

router = APIRouter()
SESSION_COOKIE = "ps_session"
CHALLENGE_COOKIE = "ps_challenge"
SESSION_DAYS = 60


_HOST_RE = re.compile(r"^[a-z0-9](?:[a-z0-9.-]*[a-z0-9])?(?::\d{1,5})?$", re.I)
_USED_CHALLENGES: dict[str, float] = {}


# Saved as the name of a member who gives none. Stored on accounts, so it never follows a rename; the frontend
# (brand.DEFAULT_MEMBER_NAME) reads it as "no name given". test_architecture checks the two agree.
DEFAULT_NAME = "Plainsight member"

def relying_party(request: Request) -> tuple[str, str]:
    """Relying-party id and expected origin, from the host the browser actually used."""
    raw = (request.headers.get("x-forwarded-host") or request.headers.get("host") or "localhost").split(",")[0].strip()
    host = raw if _HOST_RE.match(raw) else "localhost"
    name = host.split(":")[0]
    scheme = "http" if name in ("localhost", "127.0.0.1") else "https"
    return name, f"{scheme}://{host}"


def _consume_challenge(token: str) -> bool:
    """Single-use guard for WebAuthn challenges within their 5-minute TTL."""
    now = time.time()
    for k in [k for k, exp in _USED_CHALLENGES.items() if exp < now]:
        del _USED_CHALLENGES[k]
    digest = hashlib.sha256(token.encode()).hexdigest()
    if digest in _USED_CHALLENGES:
        return False
    _USED_CHALLENGES[digest] = now + 360
    if len(_USED_CHALLENGES) > 2000:
        del _USED_CHALLENGES[next(iter(_USED_CHALLENGES))]
    return True


def _secure(request: Request) -> bool:
    return relying_party(request)[1].startswith("https://")


def _set_challenge(resp: Response, request: Request, challenge: bytes, kind: str, extra: dict | None = None) -> None:
    sealed = vault.seal({"c": bytes_to_base64url(challenge), "k": kind, "t": time.time(), **(extra or {})})
    resp.set_cookie(CHALLENGE_COOKIE, sealed, max_age=300, httponly=True, secure=_secure(request), samesite="strict", path="/api/auth")


def _get_challenge(request: Request, kind: str) -> dict | None:
    raw = request.cookies.get(CHALLENGE_COOKIE)
    if not raw:
        return None
    try:
        c = vault.unseal(raw)
    except vault.SealError:
        return None
    if c.get("k") != kind or time.time() - c.get("t", 0) > 300:
        return None
    return c


def _start_session(resp: Response, request: Request, user_id: str) -> None:
    token = secrets.token_urlsafe(32)
    store.run(insert(store.sessions).values(token_hash=hashlib.sha256(token.encode()).hexdigest(), user_id=user_id,
                                            expires_at=time.time() + SESSION_DAYS * 86400))
    resp.set_cookie(SESSION_COOKIE, token, max_age=SESSION_DAYS * 86400, httponly=True, secure=_secure(request), samesite="lax", path="/")
    resp.delete_cookie(CHALLENGE_COOKIE, path="/api/auth")


def current_user(request: Request) -> dict | None:
    token = request.cookies.get(SESSION_COOKIE)
    if not token:
        return None
    s = store.one(select(store.sessions).where(store.sessions.c.token_hash == hashlib.sha256(token.encode()).hexdigest()))
    if not s or s["expires_at"] < time.time():
        return None
    return store.one(select(store.users).where(store.users.c.id == s["user_id"]))


def _plus_override(u: dict) -> bool:
    """PLAINSIGHT_PLUS_USERS='id1,id2' (or '*' during beta) grants Plus without a billing subscription.

    Only user ids match. A display name is whatever someone typed at sign-up, so it can never grant anything."""
    raw = (config.get("PLAINSIGHT_PLUS_USERS") or "").strip()
    if not raw:
        return False
    tokens = {t.strip().lower() for t in raw.split(",") if t.strip()}
    return "*" in tokens or (u.get("id") or "").lower() in tokens


def public_user(u: dict) -> dict:
    plus = _plus_override(u) or (u["plan"] == "plus" and (u.get("plan_until") or 0) > time.time())
    return {"id": u["id"], "name": u["name"], "plan": "plus" if plus else "free", "plan_until": u.get("plan_until"),
            "can_manage_billing": bool(u.get("stripe_customer")), "created_at": u["created_at"]}


class RegisterStart(BaseModel):
    name: str = Field(default="", max_length=60)


@router.post("/api/auth/register/options")
def register_options(req: RegisterStart, request: Request):
    if not store.configured():
        return error(503, "accounts_unavailable", "Accounts aren't switched on for this deployment yet.")
    rp_id, _ = relying_party(request)
    user_id = store.new_id()
    name = req.name.strip() or DEFAULT_NAME
    opts = generate_registration_options(
        rp_id=rp_id, rp_name=BRAND, user_id=user_id.encode(), user_name=name, user_display_name=name,
        authenticator_selection=AuthenticatorSelectionCriteria(resident_key=ResidentKeyRequirement.REQUIRED, user_verification=UserVerificationRequirement.PREFERRED))
    resp = JSONResponse(json.loads(options_to_json(opts)))
    _set_challenge(resp, request, opts.challenge, "register", {"u": user_id, "n": name})
    return resp


async def _verify_input(request: Request, kind: str) -> tuple[dict, str, str, dict] | JSONResponse:
    """What both passkey checks start from: the challenge this browser was given, the relying party and the
    browser's payload; or the answer to send instead when any of them is missing or malformed."""
    c = _get_challenge(request, kind)
    if not c:
        return error(400, "challenge_expired", "That took too long. Try again.")
    rp_id, origin = relying_party(request)
    try:
        body = await request.json()
    except Exception:  # noqa: BLE001
        return error(400, "bad_request", "Invalid passkey payload.")
    if not isinstance(body, dict):
        return error(400, "bad_request", "Invalid passkey payload.")
    return c, rp_id, origin, body


def _passkey_rejected() -> JSONResponse:
    """Any verification failure gets the same answer, and the challenge cookie goes with it."""
    resp = error(400, "passkey_invalid", "That passkey couldn't be verified. Try again.")
    resp.delete_cookie(CHALLENGE_COOKIE, path="/api/auth")
    return resp


@router.post("/api/auth/register/verify")
async def register_verify(request: Request):
    got = await _verify_input(request, "register")
    if isinstance(got, JSONResponse):
        return got
    c, rp_id, origin, body = got
    try:
        v = verify_registration_response(credential=body, expected_challenge=base64url_to_bytes(c["c"]), expected_rp_id=rp_id, expected_origin=origin)
    except Exception:  # noqa: BLE001 - any verification failure is the same answer to the browser
        return _passkey_rejected()
    if not _consume_challenge(c["c"]):
        return error(400, "challenge_expired", "That passkey challenge was already used. Try again.")
    t = time.time()
    store.run(insert(store.users).values(id=c["u"], name=c["n"], created_at=t, plan="free"),
              insert(store.passkeys).values(id=bytes_to_base64url(v.credential_id), user_id=c["u"], public_key=v.credential_public_key,
                                            sign_count=v.sign_count, transports=body.get("response", {}).get("transports"), created_at=t))
    resp = JSONResponse({"user": public_user(store.one(select(store.users).where(store.users.c.id == c["u"])))})
    _start_session(resp, request, c["u"])
    return resp


@router.post("/api/auth/login/options")
def login_options(request: Request):
    if not store.configured():
        return error(503, "accounts_unavailable", "Accounts aren't switched on for this deployment yet.")
    rp_id, _ = relying_party(request)
    opts = generate_authentication_options(rp_id=rp_id, user_verification=UserVerificationRequirement.PREFERRED)
    resp = JSONResponse(json.loads(options_to_json(opts)))
    _set_challenge(resp, request, opts.challenge, "login")
    return resp


@router.post("/api/auth/login/verify")
async def login_verify(request: Request):
    got = await _verify_input(request, "login")
    if isinstance(got, JSONResponse):
        return got
    c, rp_id, origin, body = got
    pk = store.one(select(store.passkeys).where(store.passkeys.c.id == str(body.get("id", ""))[:512]))
    if not pk:
        return error(404, "unknown_passkey", f"This passkey isn't registered with {BRAND}. Create an account instead.")
    try:
        v = verify_authentication_response(credential=body, expected_challenge=base64url_to_bytes(c["c"]), expected_rp_id=rp_id, expected_origin=origin,
                                           credential_public_key=pk["public_key"], credential_current_sign_count=pk["sign_count"])
    except Exception:  # noqa: BLE001
        return _passkey_rejected()
    if not _consume_challenge(c["c"]):
        return error(400, "challenge_expired", "That passkey challenge was already used. Try again.")
    store.run(update(store.passkeys).where(store.passkeys.c.id == pk["id"]).values(sign_count=v.new_sign_count))
    u = store.one(select(store.users).where(store.users.c.id == pk["user_id"]))
    resp = JSONResponse({"user": public_user(u)})
    _start_session(resp, request, u["id"])
    return resp


@router.post("/api/auth/logout")
def logout(request: Request):
    token = request.cookies.get(SESSION_COOKIE)
    if token:
        store.run(delete(store.sessions).where(store.sessions.c.token_hash == hashlib.sha256(token.encode()).hexdigest()))
    resp = JSONResponse({"ok": True})
    resp.delete_cookie(SESSION_COOKIE, path="/")
    return resp


# ── Email + Password & Social OAuth (Google / Apple) ─────────────────────────
EMAIL_RE = re.compile(r"^[^@\s]+@[^@\s]+\.[^@\s]+$")


def _hash_password(password: str) -> str:
    salt = secrets.token_bytes(16)
    dk = hashlib.scrypt(password.encode("utf-8"), salt=salt, n=16384, r=8, p=1, dklen=32)
    return f"scrypt:{salt.hex()}:{dk.hex()}"


def _verify_password(password: str, stored: str | None) -> bool:
    if not stored or not stored.startswith("scrypt:"):
        return False
    try:
        _, salt_hex, hash_hex = stored.split(":", 2)
        dk = hashlib.scrypt(password.encode("utf-8"), salt=bytes.fromhex(salt_hex), n=16384, r=8, p=1, dklen=32)
        return hmac.compare_digest(dk.hex(), hash_hex)
    except Exception:  # noqa: BLE001
        return False


class PasswordRegister(BaseModel):
    email: str = Field(max_length=200)
    password: str = Field(min_length=8, max_length=128)
    name: str = Field(default="", max_length=80)


class PasswordLogin(BaseModel):
    email: str = Field(max_length=200)
    password: str = Field(min_length=1, max_length=128)


@router.get("/api/auth/providers")
def auth_providers():
    return {
        "passkey": True,
        "password": True,
        "google": bool(os.environ.get("GOOGLE_CLIENT_ID") and os.environ.get("GOOGLE_CLIENT_SECRET")),
        "apple": bool(os.environ.get("APPLE_CLIENT_ID") and os.environ.get("APPLE_CLIENT_SECRET")),
    }


@router.post("/api/auth/password/register")
def password_register(req: PasswordRegister, request: Request):
    if not store.configured():
        return error(503, "accounts_unavailable", "Accounts aren't switched on for this deployment yet.")
    email = req.email.strip().lower()
    if not EMAIL_RE.match(email):
        return error(400, "invalid_email", "Enter a valid email address.")
    cred_id = f"email:{email}"
    if store.one(select(store.credentials).where(store.credentials.c.id == cred_id)):
        return error(409, "email_taken", "An account with this email already exists. Sign in instead.")
    uid = str(uuid.uuid4())
    display = req.name.strip() or email.split("@")[0][:60] or DEFAULT_NAME
    now = time.time()
    store.run(
        insert(store.users).values(id=uid, name=display, email=email, created_at=now, plan="free"),
        insert(store.credentials).values(id=cred_id, user_id=uid, kind="password", secret=_hash_password(req.password), created_at=now),
    )
    u = store.one(select(store.users).where(store.users.c.id == uid))
    resp = JSONResponse({"user": public_user(u)})
    _start_session(resp, request, uid)
    return resp


@router.post("/api/auth/password/login")
def password_login(req: PasswordLogin, request: Request):
    if not store.configured():
        return error(503, "accounts_unavailable", "Accounts aren't switched on for this deployment yet.")
    email = req.email.strip().lower()
    cred = store.one(select(store.credentials).where(store.credentials.c.id == f"email:{email}"))
    if not cred or not _verify_password(req.password, cred.get("secret")):
        return error(401, "invalid_credentials", "Email or password is incorrect.")
    u = store.one(select(store.users).where(store.users.c.id == cred["user_id"]))
    if not u:
        return error(401, "invalid_credentials", "Email or password is incorrect.")
    resp = JSONResponse({"user": public_user(u)})
    _start_session(resp, request, u["id"])
    return resp


def _oauth_login_or_create(request: Request, provider: str, sub: str, email: str | None, name: str | None) -> RedirectResponse:
    cred_id = f"{provider}:{sub}"
    cred = store.one(select(store.credentials).where(store.credentials.c.id == cred_id))
    if cred:
        uid = cred["user_id"]
    else:
        existing_email = store.one(select(store.credentials).where(store.credentials.c.id == f"email:{email.lower()}")) if email else None
        now = time.time()
        if existing_email:
            uid = existing_email["user_id"]
            store.run(insert(store.credentials).values(id=cred_id, user_id=uid, kind=provider, secret=None, created_at=now))
        else:
            uid = str(uuid.uuid4())
            display = (name or (email.split("@")[0] if email else "") or DEFAULT_NAME)[:60]
            store.run(
                insert(store.users).values(id=uid, name=display, email=email.lower() if email else None, created_at=now, plan="free"),
                insert(store.credentials).values(id=cred_id, user_id=uid, kind=provider, secret=None, created_at=now),
            )
    resp = RedirectResponse(url="/", status_code=302)
    _start_session(resp, request, uid)
    return resp


@router.get("/api/auth/oauth/google")
def oauth_google_start(request: Request):
    client_id = os.environ.get("GOOGLE_CLIENT_ID")
    if not client_id or not os.environ.get("GOOGLE_CLIENT_SECRET"):
        return error(503, "oauth_unconfigured", "Google sign-in isn't configured on this server yet.")
    _, origin = relying_party(request)
    state = secrets.token_urlsafe(24)
    params = urllib.parse.urlencode({
        "client_id": client_id,
        "redirect_uri": f"{origin}/api/auth/oauth/google/callback",
        "response_type": "code",
        "scope": "openid email profile",
        "state": state,
        "prompt": "select_account",
    })
    resp = RedirectResponse(f"https://accounts.google.com/o/oauth2/v2/auth?{params}", status_code=302)
    _set_challenge(resp, request, state.encode(), "oauth_google")
    return resp


@router.get("/api/auth/oauth/google/callback")
async def oauth_google_callback(request: Request, code: str = "", state: str = ""):
    c = _get_challenge(request, "oauth_google")
    if not c or not code or base64url_to_bytes(c["c"]).decode("utf-8", "ignore") != state:
        return RedirectResponse("/?auth_error=google", status_code=302)
    _, origin = relying_party(request)
    async with httpx.AsyncClient(timeout=10) as client:
        tok = await client.post("https://oauth2.googleapis.com/token", data={
            "code": code,
            "client_id": os.environ.get("GOOGLE_CLIENT_ID", ""),
            "client_secret": os.environ.get("GOOGLE_CLIENT_SECRET", ""),
            "redirect_uri": f"{origin}/api/auth/oauth/google/callback",
            "grant_type": "authorization_code",
        })
        if tok.status_code != 200:
            return RedirectResponse("/?auth_error=google", status_code=302)
        access_token = tok.json().get("access_token")
        info = await client.get("https://www.googleapis.com/oauth2/v3/userinfo", headers={"Authorization": f"Bearer {access_token}"})
        if info.status_code != 200:
            return RedirectResponse("/?auth_error=google", status_code=302)
        data = info.json()
    return _oauth_login_or_create(request, "google", str(data["sub"]), data.get("email"), data.get("given_name") or data.get("name"))


@router.get("/api/auth/oauth/apple")
def oauth_apple_start(request: Request):
    client_id = os.environ.get("APPLE_CLIENT_ID")
    if not client_id or not os.environ.get("APPLE_CLIENT_SECRET"):
        return error(503, "oauth_unconfigured", "Sign in with Apple isn't configured on this server yet.")
    _, origin = relying_party(request)
    state = secrets.token_urlsafe(24)
    params = urllib.parse.urlencode({
        "client_id": client_id,
        "redirect_uri": f"{origin}/api/auth/oauth/apple/callback",
        "response_type": "code",
        "response_mode": "form_post",
        "scope": "name email",
        "state": state,
    })
    resp = RedirectResponse(f"https://appleid.apple.com/auth/authorize?{params}", status_code=302)
    _set_challenge(resp, request, state.encode(), "oauth_apple")
    return resp


__all__ = ["router", "current_user", "public_user", "PublicKeyCredentialDescriptor"]
