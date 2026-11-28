"""Web Push without a third-party service: VAPID signing (RFC 8292) and aes128gcm payload encryption (RFC 8291),
built on `cryptography`. Works with Chrome, Firefox, Edge, Safari and installed iPhone web apps.

PLAINSIGHT_VAPID_PRIVATE holds the server's P-256 private key as base64url of the 32-byte scalar.
"""
from __future__ import annotations

import base64
import json
import os
import struct
import time
from urllib.parse import urlparse

import httpx
from cryptography.hazmat.primitives import hashes, serialization
from cryptography.hazmat.primitives.asymmetric import ec
from cryptography.hazmat.primitives.asymmetric.utils import decode_dss_signature
from cryptography.hazmat.primitives.ciphers.aead import AESGCM
from cryptography.hazmat.primitives.hmac import HMAC
from . import config



def b64d(s: str) -> bytes:
    return base64.urlsafe_b64decode(s + "=" * (-len(s) % 4))


def b64e(b: bytes) -> str:
    return base64.urlsafe_b64encode(b).decode().rstrip("=")


def _private() -> ec.EllipticCurvePrivateKey | None:
    raw = config.get("PLAINSIGHT_VAPID_PRIVATE")
    if not raw:
        return None
    return ec.derive_private_key(int.from_bytes(b64d(raw), "big"), ec.SECP256R1())


def enabled() -> bool:
    return _private() is not None


def public_key() -> str | None:
    k = _private()
    return b64e(k.public_key().public_bytes(serialization.Encoding.X962, serialization.PublicFormat.UncompressedPoint)) if k else None


def new_private_key() -> str:
    k = ec.generate_private_key(ec.SECP256R1())
    return b64e(k.private_numbers().private_value.to_bytes(32, "big"))


def _hkdf(salt: bytes, ikm: bytes, info: bytes, length: int) -> bytes:
    h = HMAC(salt, hashes.SHA256()); h.update(ikm); prk = h.finalize()
    h = HMAC(prk, hashes.SHA256()); h.update(info + b"\x01")
    return h.finalize()[:length]


def encrypt(payload: bytes, p256dh: str, auth: str) -> bytes:
    ua_pub_bytes, auth_secret = b64d(p256dh), b64d(auth)
    ua_pub = ec.EllipticCurvePublicKey.from_encoded_point(ec.SECP256R1(), ua_pub_bytes)
    as_priv = ec.generate_private_key(ec.SECP256R1())
    as_pub = as_priv.public_key().public_bytes(serialization.Encoding.X962, serialization.PublicFormat.UncompressedPoint)
    shared = as_priv.exchange(ec.ECDH(), ua_pub)
    ikm = _hkdf(auth_secret, shared, b"WebPush: info\x00" + ua_pub_bytes + as_pub, 32)
    salt = os.urandom(16)
    cek = _hkdf(salt, ikm, b"Content-Encoding: aes128gcm\x00", 16)
    nonce = _hkdf(salt, ikm, b"Content-Encoding: nonce\x00", 12)
    body = AESGCM(cek).encrypt(nonce, payload + b"\x02", None)
    return salt + struct.pack("!IB", 4096, len(as_pub)) + as_pub + body


def _vapid(endpoint: str) -> str:
    k = _private()
    u = urlparse(endpoint)
    header = b64e(json.dumps({"typ": "JWT", "alg": "ES256"}).encode())
    claims = b64e(json.dumps({"aud": f"{u.scheme}://{u.netloc}", "exp": int(time.time()) + 12 * 3600,
                              "sub": config.get("PLAINSIGHT_VAPID_SUBJECT", "https://plainsight.gaoyuan.work")}).encode())
    r, s = decode_dss_signature(k.sign(f"{header}.{claims}".encode(), ec.ECDSA(hashes.SHA256())))
    return f"vapid t={header}.{claims}.{b64e(r.to_bytes(32, 'big') + s.to_bytes(32, 'big'))}, k={public_key()}"


def send(sub: dict, message: dict) -> int:
    """POST one notification. Returns the push service's status (201 sent; 404/410 means the subscription is gone)."""
    body = encrypt(json.dumps(message).encode(), sub["p256dh"], sub["auth"])
    r = httpx.post(sub["endpoint"], content=body, timeout=10, headers={
        "Content-Encoding": "aes128gcm", "Content-Type": "application/octet-stream", "TTL": "86400", "Urgency": "normal",
        "Authorization": _vapid(sub["endpoint"])})
    return r.status_code
