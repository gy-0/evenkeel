"""Seals small secrets: a member's Plaid access token before it is stored, and a sign-in challenge in transit.

The sealed blob is encrypted and authenticated with a key derived from server-side secrets (PLAINSIGHT_SEAL_KEY or
PLAID_SECRET; changing either breaks every saved bank connection, see AGENTS.md). Nothing outside the server can read
or forge it. Banks a browser still holds from before accounts existed can only be unsealed to be removed.
"""
from __future__ import annotations

import base64
import hashlib
import json

from cryptography.fernet import Fernet, InvalidToken
from . import config



class SealError(Exception):
    pass


def _fernet() -> Fernet:
    material = config.get("PLAINSIGHT_SEAL_KEY") or config.get("PLAID_SECRET") or ""
    if not material:
        raise SealError("Bank linking is not configured on this server.")
    # The salt keeps the app's former name on purpose: changing it would invalidate every saved bank connection.
    key = hashlib.sha256(b"evenkeel-seal-v1:" + material.encode()).digest()
    return Fernet(base64.urlsafe_b64encode(key))


def seal(data: dict) -> str:
    return _fernet().encrypt(json.dumps(data).encode()).decode()


def unseal(token: str) -> dict:
    try:
        return json.loads(_fernet().decrypt(token.encode()))
    except (InvalidToken, ValueError) as exc:
        raise SealError("This bank connection is no longer valid. Connect it again.") from exc
