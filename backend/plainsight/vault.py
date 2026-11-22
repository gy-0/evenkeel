"""Seals Plaid access tokens so the browser can hold them without the server keeping a database.

The sealed blob is encrypted and authenticated with a key derived from server-side secrets; the browser
cannot read or forge it. A production build would keep tokens server-side instead.
"""
from __future__ import annotations

import base64
import hashlib
import json
import os

from cryptography.fernet import Fernet, InvalidToken

from .config import env


class SealError(Exception):
    pass


def _fernet() -> Fernet:
    material = env("SEAL_KEY") or os.environ.get("PLAID_SECRET") or ""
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
