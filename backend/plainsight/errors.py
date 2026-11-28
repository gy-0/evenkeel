"""The one shape of an error response: {"error": {"code", "message", "details", [message_zh, details_zh]}}.

The frontend reads exactly this (api.ts ApiError). Every route returns errors through `error()`.
"""
from __future__ import annotations

from fastapi.responses import JSONResponse


def error(status: int, code: str, message: str, details: list[str] | None = None, zh: dict | None = None) -> JSONResponse:
    """`zh` optionally adds message_zh/details_zh so the app can show the error in Chinese."""
    return JSONResponse(status_code=status, content={"error": {"code": code, "message": message, "details": details or [], **(zh or {})}})
