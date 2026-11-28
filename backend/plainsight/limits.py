"""Best-effort hourly caps, held in this server instance's memory.

Each serverless instance counts on its own, so a cap is a brake on abuse, not an exact quota (exact, durable counts,
such as a member's monthly Asks, live in the database).
"""
from __future__ import annotations

import time

HOUR_S = 3600


class HourlyLimit:
    """At most `per_key` uses per key and `total` uses overall in any sliding hour."""

    def __init__(self, per_key: int, total: int):
        self.per_key, self.total = per_key, total
        self._uses: dict[str, list[float]] = {}

    def allow(self, key: str) -> bool:
        """True, and the use is counted, when both caps have room; False, and nothing is counted, when either is full."""
        now = time.time()
        for k in list(self._uses):
            self._uses[k] = [t for t in self._uses[k] if now - t < HOUR_S]
            if not self._uses[k]:
                del self._uses[k]
        if len(self._uses.get(key, [])) >= self.per_key or self.count() >= self.total:
            return False
        self._uses.setdefault(key, []).append(now)
        return True

    def count(self) -> int:
        """Uses counted in the last hour, across every key."""
        return sum(map(len, self._uses.values()))

    def clear(self) -> None:
        self._uses.clear()
