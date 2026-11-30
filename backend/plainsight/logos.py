"""Merchant and bank logos for well-known names.

A transaction gets a logo only when its name matches this table. The icon is served by our own
`/api/logo/<domain>`, which fetches the site's icon server-side and lets the CDN cache it, so the
browser never contacts a third-party icon service and only domains listed here can be fetched.
Plaid's own `logo_url` always wins when a bank connection provides one.
"""
from __future__ import annotations

import re
import time
from collections import OrderedDict

import httpx

# (pattern on the lowercased transaction/merchant name, website domain)
MERCHANTS: tuple[tuple[str, str], ...] = (
    # streaming, software, subscriptions
    (r"netflix", "netflix.com"),
    (r"spotify", "spotify.com"),
    (r"audible", "audible.com"),
    (r"disney ?\+|disney plus|disneyplus", "disneyplus.com"),
    (r"\bhulu\b", "hulu.com"),
    (r"\bhbo\b|\bmax\.com", "max.com"),
    (r"youtube", "youtube.com"),
    (r"\bcrave\b", "crave.ca"),
    (r"icloud|apple\.com|\bapple\b", "apple.com"),
    (r"google one|google \*|google storage|\bgoogle\b", "google.com"),
    (r"chatgpt|openai", "openai.com"),
    (r"adobe", "adobe.com"),
    (r"figma", "figma.com"),
    (r"notion", "notion.so"),
    (r"github", "github.com"),
    (r"dropbox", "dropbox.com"),
    (r"microsoft|msft|xbox", "microsoft.com"),
    (r"steam(powered|games)?\b", "steampowered.com"),
    (r"planet fitness", "planetfitness.com"),
    (r"goodlife fitness", "goodlifefitness.com"),
    (r"duolingo", "duolingo.com"),
    (r"linkedin", "linkedin.com"),
    (r"peloton", "onepeloton.com"),
    (r"paramount ?\+|paramount plus", "paramountplus.com"),
    (r"peacock", "peacocktv.com"),
    (r"providence health", "providencehealthplan.com"),
    # shopping
    (r"amazon|amzn", "amazon.com"),
    (r"target", "target.com"),
    (r"walmart", "walmart.com"),
    (r"costco", "costco.com"),
    (r"best buy|bestbuy", "bestbuy.com"),
    (r"\bikea\b", "ikea.com"),
    (r"home depot", "homedepot.com"),
    (r"\blowe'?s\b", "lowes.com"),
    (r"\brei\b", "rei.com"),
    (r"canadian tire", "canadiantire.ca"),
    (r"sport chek", "sportchek.ca"),
    (r"\bwinners\b", "winners.ca"),
    (r"indigo", "indigo.ca"),
    (r"powell'?s books", "powells.com"),
    # groceries
    (r"whole foods", "wholefoodsmarket.com"),
    (r"trader joe", "traderjoes.com"),
    (r"safeway", "safeway.com"),
    (r"kroger", "kroger.com"),
    (r"\bh-?e-?b\b|h e b", "heb.com"),
    (r"new seasons", "newseasonsmarket.com"),
    (r"loblaws", "loblaws.ca"),
    (r"no frills", "nofrills.ca"),
    (r"farm boy", "farmboy.ca"),
    # food and coffee
    (r"starbucks", "starbucks.com"),
    (r"tim hortons", "timhortons.ca"),
    (r"blue bottle", "bluebottlecoffee.com"),
    (r"stumptown", "stumptowncoffee.com"),
    (r"mcdonald", "mcdonalds.com"),
    (r"chipotle", "chipotle.com"),
    (r"taco bell", "tacobell.com"),
    (r"doordash", "doordash.com"),
    (r"skipthedishes", "skipthedishes.com"),
    (r"uber eats|ubereats", "ubereats.com"),
    # transport and travel
    (r"\buber\b", "uber.com"),
    (r"\blyft\b", "lyft.com"),
    (r"chevron", "chevron.com"),
    (r"\bshell\b", "shell.com"),
    (r"exxon|mobil\b", "exxon.com"),
    (r"autozone", "autozone.com"),
    (r"trimet", "trimet.org"),
    (r"presto", "prestocard.ca"),
    (r"airbnb", "airbnb.com"),
    (r"air canada", "aircanada.com"),
    (r"alaska air", "alaskaair.com"),
    (r"delta air|\bdelta\b", "delta.com"),
    (r"united air", "united.com"),
    (r"expedia", "expedia.com"),
    # health
    (r"\bcvs\b", "cvs.com"),
    (r"walgreens", "walgreens.com"),
    (r"shoppers drug", "shoppersdrugmart.ca"),
    # bills, insurance, telecom, utilities, loans
    (r"geico", "geico.com"),
    (r"progressive", "progressive.com"),
    (r"state farm", "statefarm.com"),
    (r"intact insurance", "intact.ca"),
    (r"t-?mobile|t mobile", "t-mobile.com"),
    (r"verizon", "verizon.com"),
    (r"\bat&t\b|\batt\b", "att.com"),
    (r"comcast|xfinity", "xfinity.com"),
    (r"rogers", "rogers.com"),
    (r"\bbell (canada|mobility)\b", "bell.ca"),
    (r"telus", "telus.com"),
    (r"toronto hydro", "torontohydro.com"),
    (r"portland general", "portlandgeneral.com"),
    (r"austin energy", "austinenergy.com"),
    (r"austin community college", "austincc.edu"),
    (r"navient", "navient.com"),
    (r"capital one", "capitalone.com"),
    (r"td auto|td canada|\btd bank\b", "td.com"),
    # money movement and income
    (r"stripe", "stripe.com"),
    (r"paypal", "paypal.com"),
    (r"venmo", "venmo.com"),
    (r"cash app", "cash.app"),
    (r"\bwise\b", "wise.com"),
    (r"upwork", "upwork.com"),
    (r"\birs\b|usataxpymt|eftps", "irs.gov"),
    (r"\bcra\b|receiver general", "canada.ca"),
)
BANKS: tuple[tuple[str, str], ...] = (
    (r"chase", "chase.com"),
    (r"capital one", "capitalone.com"),
    (r"td canada|\btd\b", "td.com"),
    (r"bank of america", "bankofamerica.com"),
    (r"wells fargo", "wellsfargo.com"),
    (r"citi", "citi.com"),
    (r"american express|amex", "americanexpress.com"),
    (r"ally", "ally.com"),
    (r"schwab", "schwab.com"),
    (r"fidelity", "fidelity.com"),
    (r"vanguard", "vanguard.com"),
    (r"rbc|royal bank", "rbc.com"),
    (r"scotiabank", "scotiabank.com"),
    (r"bmo", "bmo.com"),
    (r"wealthsimple", "wealthsimple.com"),
)
_M = [(re.compile(p), d) for p, d in MERCHANTS]
_B = [(re.compile(p), d) for p, d in BANKS]


def _find(table, name: str) -> str | None:
    s = (name or "").lower()
    return next((d for rx, d in table if rx.search(s)), None)


def merchant_domain(name: str) -> str | None:
    return _find(_M, name)


def bank_domain(name: str) -> str | None:
    return _find(_B, name)


_DOMAIN = re.compile(r"^(?=.{4,100}$)[a-z0-9](?:[a-z0-9-]*[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]*[a-z0-9])?)+$")


def valid_domain(domain: str) -> bool:
    return bool(_DOMAIN.match(domain or ""))


def domain_from_url(website: str | None) -> str | None:
    """'https://www.starbucks.com/store' or 'starbucks.com' -> 'starbucks.com'."""
    if not website:
        return None
    d = re.sub(r"^[a-z]+://", "", website.strip().lower()).split("/")[0].split(":")[0]
    d = d[4:] if d.startswith("www.") else d
    return d if valid_domain(d) else None


def url(domain: str | None) -> str | None:
    return f"/api/logo/{domain}" if domain else None


# Only these two icon services are ever contacted, so any well-formed domain is safe to look up.
ICON_SOURCES = (
    "https://t1.gstatic.com/faviconV2?client=SOCIAL&type=FAVICON&fallback_opts=TYPE,SIZE,URL&url=https://{d}&size=128",
    "https://icons.duckduckgo.com/ip3/{d}.ico",
)
# Raster types only: an SVG can carry script.
SAFE_IMAGE_TYPES = frozenset({
    "image/png", "image/jpeg", "image/jpg", "image/webp", "image/gif",
    "image/x-icon", "image/vnd.microsoft.icon", "image/bmp", "image/avif",
})
MAX_IMAGE_BYTES = 200_000
ICON_TIMEOUT_SECONDS = 1.0
ICON_MISS_TTL_SECONDS = 3600
_ICONS: OrderedDict[str, tuple[bytes, str]] = OrderedDict()   # the most recent icons this instance fetched
_ICON_MISSES: OrderedDict[str, float] = OrderedDict()   # domain -> monotonic miss time, so one dead host cannot stall every page
_ICONS_MAX = 512


def icon(domain: str) -> tuple[bytes, str] | None:
    """A site's icon as (bytes, content type), fetched once per instance and kept; None when no service has a safe one."""
    if not valid_domain(domain):
        return None
    hit = _ICONS.get(domain)
    if hit:
        _ICONS.move_to_end(domain)
        return hit
    missed_at = _ICON_MISSES.get(domain)
    if missed_at is not None:
        if time.monotonic() - missed_at < ICON_MISS_TTL_SECONDS:
            _ICON_MISSES.move_to_end(domain)
            return None
        _ICON_MISSES.pop(domain, None)
    for src in ICON_SOURCES:
        try:
            r = httpx.get(src.format(d=domain), timeout=ICON_TIMEOUT_SECONDS, follow_redirects=True)
        except httpx.HTTPError:
            continue
        kind = r.headers.get("content-type", "").split(";", 1)[0].strip().lower()
        if r.status_code == 200 and kind in SAFE_IMAGE_TYPES and 0 < len(r.content) < MAX_IMAGE_BYTES:
            _ICONS[domain] = hit = (r.content, kind)
            if len(_ICONS) > _ICONS_MAX:
                _ICONS.popitem(last=False)
            return hit
    _ICON_MISSES[domain] = time.monotonic()
    if len(_ICON_MISSES) > _ICONS_MAX:
        _ICON_MISSES.popitem(last=False)
    return None
