"""Merchant enrichment: clean display names and site icons for statement lines without one.

Mostly CSV imports, plus Plaid rows that arrive without a merchant name or logo. Only a cleaned, letters-only
descriptor key is ever sent to the model — never amounts, dates, card or reference numbers, never income, and never
person-to-person transfers. Each unique key is looked up at most once (misses are cached too) in `ps_merchant_names`
and in a bounded in-memory map.

Applying enrichment never modifies `t["merchant"]`: recurring-bill keys (`money._series_key`), hidden bills and
member edits key on `merchant or name`, so changing `merchant` would un-hide bills. The clean name is written to the
display-only field `display_name`.
"""
from __future__ import annotations

from collections import OrderedDict
import json
import logging
import re

from sqlalchemy import insert, select, update

from . import ai, classify, limits, logos, money, store

log = logging.getLogger("plainsight")

MAX_KEYS = 40
TIMEOUT_S = 6.0
_CACHE_MAX = 2048
_CACHE: OrderedDict[str, tuple[str | None, str | None]] = OrderedDict()
ENRICH_LIMIT = limits.HourlyLimit(per_key=20, total=200)

_RAIL_NOISE = re.compile(
    r"\b(inc|llc|ltd|pte|corp|co|pmt|pymt|payment|autopay|subscription|purchase|pos|debit|credit|"
    r"pre|auth|online|mobile|web|ach|eft|ppd|ccd|sq|tst|sp|pp|chk|crd|card|visa|mastercard|amex|"
    r"transfer|to|from)\b"
)
_SKIP_KEYS = frozenset({
    "check", "cheque", "atm", "withdrawal", "cash", "deposit", "fee", "interest", "misc", "other",
    "store", "shop", "payment", "purchase",
})
_STOP_WORDS = frozenset({"the", "and", "of", "for", "inc", "llc", "ltd", "co", "com", "net", "org", "app"})
_PROCESSOR_DOMAINS = frozenset({"stripe.com", "square.com", "squareup.com", "toasttab.com", "paypal.com", "venmo.com", "clover.com"})

_SYSTEM = (
    "You identify merchants from cleaned bank-statement descriptors. "
    'Return one JSON object mapping each input key verbatim to {"name": string|null, "domain": string|null}. '
    "Only name clearly identifiable businesses; use null when unsure or when it looks like a person or generic text. "
    'The name must keep at least one word from the key. Domain must be the merchant\'s own main website hostname '
    'without https:// or www. (for example "sweetgreen.com"), never a payment processor. Reply with JSON only.'
)


def clean_key(text: str) -> str:
    """Letters-only, payment-noise-stripped lookup key: never contains digits, amounts, dates or reference numbers."""
    s = (text or "").lower().replace("'", "").replace("\u2019", "")
    s = re.sub(r"[^a-z]+", " ", s)
    s = _RAIL_NOISE.sub(" ", s)
    words = [w for w in s.split() if len(w) >= 2]
    key = " ".join(words[:4])[:60].strip()
    return "" if len(key) < 3 or key in _SKIP_KEYS else key


def _is_candidate(t: dict) -> bool:
    if t.get("amount_cents", 0) >= 0:
        return False
    if t.get("logo"):
        return False
    if t.get("category") in money.NEUTRAL or t.get("category") == "INCOME":
        return False
    if money.is_card_payment(t):
        return False
    merchant = t.get("merchant") or ""
    raw_name = t.get("name") or ""
    low = f" {merchant} {raw_name} ".lower()
    if any(w in low for w in classify.P2P_WORDS):
        return False
    if logos.merchant_domain(merchant or raw_name) or logos.merchant_domain(raw_name):
        return False
    return True


def _shares_word(key: str, name: str) -> bool:
    kw = set(re.findall(r"[a-z]{2,}", key)) - _STOP_WORDS
    nw = set(re.findall(r"[a-z]{2,}", name.lower().replace("'", "").replace("\u2019", ""))) - _STOP_WORDS
    return bool(kw & nw)


def _clean_entry(key: str, entry: object) -> tuple[str | None, str | None]:
    if not isinstance(entry, dict):
        return None, None
    raw_name = entry.get("name")
    name: str | None = None
    if isinstance(raw_name, str):
        cand = re.sub(r"\s+", " ", raw_name).strip()
        if cand:
            if not (2 <= len(cand) <= 60) or not _shares_word(key, cand):
                return None, None
            name = cand
    raw_dom = entry.get("domain")
    domain: str | None = None
    if isinstance(raw_dom, str):
        cand_dom = raw_dom.strip().lower().removeprefix("www.")
        if logos.valid_domain(cand_dom):
            base = cand_dom.split(".", 1)[0]
            if cand_dom not in _PROCESSOR_DOMAINS or base in key.split():
                domain = cand_dom
    return name, domain


def _mem_get(key: str) -> tuple[str | None, str | None] | None:
    if key not in _CACHE:
        return None
    _CACHE.move_to_end(key)
    return _CACHE[key]


def _mem_put(key: str, val: tuple[str | None, str | None]) -> None:
    _CACHE[key] = val
    _CACHE.move_to_end(key)
    while len(_CACHE) > _CACHE_MAX:
        _CACHE.popitem(last=False)


def _db_get(keys: list[str]) -> dict[str, tuple[str | None, str | None]]:
    if not keys or not store.configured():
        return {}
    try:
        rows = store.all_(select(store.merchant_names).where(store.merchant_names.c.key.in_(keys)))
        return {r["key"]: (r["name"], r["domain"]) for r in rows}
    except Exception as exc:  # noqa: BLE001
        log.warning("merchant cache read failed: %s", exc)
        return {}


def _db_put(entries: dict[str, tuple[str | None, str | None]]) -> None:
    if not entries or not store.configured():
        return
    now = store.now()
    t = store.merchant_names
    try:
        with store.engine().begin() as c:
            for key, (name, domain) in entries.items():
                if c.execute(select(t.c.key).where(t.c.key == key)).first():
                    c.execute(update(t).where(t.c.key == key).values(name=name, domain=domain, checked_at=now))
                else:
                    c.execute(insert(t).values(key=key, name=name, domain=domain, checked_at=now))
    except Exception as exc:  # noqa: BLE001
        log.warning("merchant cache write failed: %s", exc)


def clear_cache() -> None:
    """Reset the in-memory merchant cache (used in tests)."""
    _CACHE.clear()


def apply(txns: list[dict], limit_key: str = "global") -> None:
    """Attach `display_name`, `domain` and `logo` to unrecognised outflow rows without touching `merchant`."""
    pairs: list[tuple[dict, str]] = []
    for t in txns:
        if not _is_candidate(t):
            continue
        key = clean_key(t.get("merchant") or t.get("name") or "")
        if key:
            pairs.append((t, key))
    if not pairs:
        return

    unique = list(dict.fromkeys(k for _, k in pairs))
    resolved: dict[str, tuple[str | None, str | None]] = {}
    need_db: list[str] = []
    for k in unique:
        hit = _mem_get(k)
        if hit is not None:
            resolved[k] = hit
        else:
            need_db.append(k)

    if need_db:
        from_db = _db_get(need_db)
        for k, val in from_db.items():
            resolved[k] = val
            _mem_put(k, val)

    missing = [k for k in unique if k not in resolved][:MAX_KEYS]
    if missing and ai.enabled() and ENRICH_LIMIT.allow(limit_key):
        reply = ai.chat_json(_SYSTEM, json.dumps(missing), max_tokens=1200, timeout=TIMEOUT_S)
        if isinstance(reply, dict):
            fresh = {k: _clean_entry(k, reply.get(k)) for k in missing}
            for k, val in fresh.items():
                resolved[k] = val
                _mem_put(k, val)
            _db_put(fresh)

    for t, key in pairs:
        hit = resolved.get(key)
        if not hit:
            continue
        name, domain = hit
        if name:
            t["display_name"] = name
        if domain and not t.get("logo"):
            t["domain"] = domain
            t["logo"] = logos.url(domain)
