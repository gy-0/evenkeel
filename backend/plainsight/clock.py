"""What day it is for the person asking.

The server runs on UTC. For someone in North America that is already tomorrow from late afternoon on, so a "today"
taken from the server puts bills on the wrong day, closes the month early and starts the two-week calendar a day
ahead. The browser sends its own calendar date with every request (the X-Client-Date header); it is believed only
when it is within a day of the server's date, which every real time zone is, so a made-up date changes nothing.
Work with no browser behind it (the daily job, webhooks) keeps the server's date.
"""
from __future__ import annotations

from contextvars import ContextVar
from datetime import date, timedelta

_client_date: ContextVar[date | None] = ContextVar("client_date", default=None)


def set_client_date(header: str | None) -> None:
    """Remember the browser's calendar date for this request, when it is a real date within a day of the server's."""
    chosen = None
    if header:
        try:
            d = date.fromisoformat(header.strip()[:10])
            if abs((d - date.today()).days) <= 1:
                chosen = d
        except ValueError:
            pass
    _client_date.set(chosen)


def today() -> date:
    """The visitor's calendar day: use this for anything a person sees."""
    return _client_date.get() or date.today()


def server_today() -> date:
    """The server's (UTC) day, whoever is asking: for accounting that a visitor's date must not move, such as the
    month an Ask counts against. Nothing a person reads as "today" uses it."""
    return date.today()


__all__ = ["server_today", "set_client_date", "today", "timedelta"]
