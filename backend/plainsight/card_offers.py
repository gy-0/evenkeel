"""Reviewed outbound card destinations. No request data participates in offer selection."""
from __future__ import annotations

import argparse
import json
import logging
import re
import sys
from functools import lru_cache
from pathlib import Path
from typing import NamedTuple
from urllib.parse import parse_qsl, quote, urlsplit

from . import cards

MANIFEST = Path(__file__).with_suffix(".json")
# Add an exact lower-case DNS hostname only after partner acceptance and independent review.
APPROVED_HOSTS: frozenset[str] = frozenset()
SUB_IDS = frozenset({"sid", "subId1", "fobs", "clickref", "u1", "cid"})


class ManifestError(ValueError):
    """Validator message safe to show without printing submitted URLs."""


class Offer(NamedTuple):
    url: str
    sub_id: str | None
    # What the network pays per approved application, in integer cents, from the signed partner terms.
    # 0 means no commission is agreed. Server-side only: it orders the picks and never reaches the browser.
    commission_cents: int = 0


def _unique(pairs):
    result = {}
    for key, value in pairs:
        if key in result:
            raise ManifestError("duplicate JSON key")
        result[key] = value
    return result


def load(path: Path) -> dict[str, Offer]:
    raw = json.loads(path.read_text(encoding="utf-8"), object_pairs_hook=_unique)
    known = {c["id"] for c in cards.CARDS}
    if not isinstance(raw, dict) or raw.keys() - known:
        raise ManifestError("expected an object keyed by exact catalogue card IDs")
    offers = {}
    urls = set()
    for card_id, row in raw.items():
        if not isinstance(row, dict) or not {"url", "sub_id"} <= row.keys() <= {"url", "sub_id", "commission_cents"}:
            raise ManifestError(f"{card_id}: expected url, sub_id and optional commission_cents")
        url, param = row["url"], row["sub_id"]
        commission = row.get("commission_cents", 0)
        # bool is an int in Python; a true/false here is a typo, not a payout
        if isinstance(commission, bool) or not isinstance(commission, int) or not 0 <= commission <= 10_000_000:
            raise ManifestError(f"{card_id}: commission_cents must be whole cents, 0 or more")
        # Accept only already-encoded URLs that RedirectResponse will transmit unchanged.
        if (not isinstance(url, str) or not 0 < len(url) <= 4096 or
                not url.isascii() or quote(url, safe=":/%#?=@[]!$&'()*+,;") != url or re.search(r"%(?![0-9a-fA-F]{2})", url)):
            raise ManifestError(f"{card_id}: invalid URL characters or percent encoding")
        p = urlsplit(url)
        if (p.scheme != "https" or p.netloc not in APPROVED_HOSTS or
                not re.fullmatch(r"(?:[a-z0-9-]+\.)+[a-z]{2,}", p.netloc) or
                (p.path in ("", "/") and not p.query)):
            raise ManifestError(f"{card_id}: expected an offer on an approved exact HTTPS host")
        if url in urls:
            raise ManifestError(f"{card_id}: destination already assigned to another card")
        if param is not None and (not isinstance(param, str) or param not in SUB_IDS):
            raise ManifestError(f"{card_id}: unsupported sub_id")
        if param and any(k.lower() == param.lower() for k, _ in parse_qsl(p.query, keep_blank_values=True)):
            raise ManifestError(f"{card_id}: URL already has the requested sub_id")
        urls.add(url)
        offers[card_id] = Offer(url, param, commission)
    return offers


@lru_cache(maxsize=1)
def active() -> dict[str, Offer]:
    try:
        return load(MANIFEST)
    except (OSError, ValueError, RecursionError):
        logging.getLogger(__name__).error("Card offer manifest unavailable or invalid; using catalogue destinations")
        return {}


def commission_cents(card_id: str) -> int:
    """The agreed payout per approval for this card, 0 when no reviewed offer carries one."""
    offer = active().get(card_id)
    return offer.commission_cents if offer else 0


def tracked_url(offer: Offer, token: str) -> str:
    if not offer.sub_id:
        return offer.url
    # Preserve signed/encoded bytes, repeated query keys and the fragment. Token is server-generated URL-safe ASCII.
    base, hash_sign, fragment = offer.url.partition("#")
    sep = "?" if "?" not in base else "" if base.endswith(("?", "&")) else "&"
    return f"{base}{sep}{offer.sub_id}={token}{hash_sign}{fragment}"


def main(argv=None) -> int:
    parser = argparse.ArgumentParser(description="Audit exact offer coverage offline (no URLs or click data printed).")
    parser.add_argument("manifest", nargs="?", type=Path, default=MANIFEST)
    args = parser.parse_args(argv)
    try:
        offers = load(args.manifest)
    except (OSError, ValueError, RecursionError) as exc:
        # Parser exceptions can contain fragments of untrusted URL input.
        print(str(exc) if isinstance(exc, ManifestError) else "invalid or unreadable manifest", file=sys.stderr)
        return 1
    for c in sorted(cards.CARDS, key=lambda c: c["id"]):
        kind = "configured offer" if c['id'] in offers else "catalogue referral" if c.get('referral_url') else "issuer fallback"
        print(f"{c['id']}\t{kind}")
    print(f"{len(offers)} configured offers; {sum(c['id'] not in offers and not c.get('referral_url') for c in cards.CARDS)} issuer fallbacks")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
