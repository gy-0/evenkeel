"""One normalized ledger row shared by statement importers.

`amount_cents` is always the absolute amount and `direction` says which way the money went. A neutral row is not
income or spending: it is a move between the person's own pockets (a wallet withdrawal, a card payoff, a fund
purchase). `signed_cents` is the view a cash-flow engine wants; neutral rows return 0 there so an importer can
never inflate income or spending by passing a top-up through.

Everything is integer cents and the original `currency` is kept beside the amount. No conversion happens here.
"""
from __future__ import annotations

from dataclasses import dataclass, field
from datetime import date, datetime

DIRECTIONS = frozenset({"in", "out", "internal"})
FLOWS = frozenset({"income", "expense", "refund", "neutral"})
NEUTRAL_KINDS = frozenset({"transfer", "investment", "card_payment"})


@dataclass(frozen=True)
class Entry:
    id: str
    occurred_at: datetime
    amount_cents: int
    currency: str
    direction: str
    flow: str
    neutral_kind: str | None = None
    counterparty: str = ""
    item: str = ""
    method: str = ""
    status: str = ""
    note: str = ""
    category: str | None = None
    category_source: str | None = None
    # What the file's own 收/支 column said, before an own-account rule moved the row to neutral.
    book_direction: str = ""
    own_account: bool = False
    # Kept for idempotent dedup only; never sent back in the API response.
    order_id: str = ""
    merchant_order_id: str = ""

    def __post_init__(self):
        if self.direction not in DIRECTIONS:
            raise ValueError(f"unknown direction {self.direction!r}")
        if self.book_direction and self.book_direction not in DIRECTIONS:
            raise ValueError(f"unknown book direction {self.book_direction!r}")
        if self.flow not in FLOWS:
            raise ValueError(f"unknown flow {self.flow!r}")
        if self.amount_cents < 0:
            raise ValueError("amount_cents is absolute; use direction for the sign")
        if self.flow == "neutral" and self.neutral_kind not in NEUTRAL_KINDS:
            raise ValueError(f"neutral rows need a neutral_kind, got {self.neutral_kind!r}")

    @property
    def date(self) -> date:
        return self.occurred_at.date()

    @property
    def signed_cents(self) -> int:
        if self.flow == "neutral":
            return 0
        if self.direction == "in":
            return self.amount_cents
        if self.direction == "out":
            return -self.amount_cents
        return 0

    def to_dict(self) -> dict:
        return {
            "id": self.id,
            "at": self.occurred_at.isoformat(),
            "date": self.date.isoformat(),
            "amount_cents": self.amount_cents,
            "signed_cents": self.signed_cents,
            "currency": self.currency,
            "direction": self.direction,
            "flow": self.flow,
            "neutral_kind": self.neutral_kind,
            "counterparty": self.counterparty,
            "item": self.item,
            "method": self.method,
            "status": self.status,
            "note": self.note,
            "category": self.category,
            "category_source": self.category_source,
            "book_direction": self.book_direction or self.direction,
            "own_account": self.own_account,
        }


@dataclass
class Statement:
    format: str
    currency: str
    entries: list[Entry]
    period_start: date | None = None
    period_end: date | None = None
    declared: dict = field(default_factory=dict)
    checks: dict = field(default_factory=dict)
    notes: list[str] = field(default_factory=list)
    notes_zh: list[str] = field(default_factory=list)
    raw_rows: int = 0
    skipped: int = 0
    duplicates: int = 0
    existing_skipped: int = 0

    def summary(self) -> dict:
        return summarize(self.entries)

    def to_dict(self) -> dict:
        return {
            "format": self.format,
            "currency": self.currency,
            "period": {
                "start": self.period_start.isoformat() if self.period_start else None,
                "end": self.period_end.isoformat() if self.period_end else None,
            },
            "summary": self.summary(),
            "declared": self.declared,
            "checks": self.checks,
            "raw_rows": self.raw_rows,
            "skipped": self.skipped,
            "duplicates": self.duplicates,
            "existing_skipped": self.existing_skipped,
            "notes": self.notes,
            "notes_zh": self.notes_zh,
            "entries": [e.to_dict() for e in self.entries],
        }


def _bucket() -> dict:
    return {"count": 0, "cents": 0}


def summarize(entries: list[Entry]) -> dict:
    """Counts and cents by flow. Refunds stay separate so a fully refunded purchase nets out honestly."""
    income, expense = _bucket(), _bucket()
    refund_in, refund_out = _bucket(), _bucket()
    neutral = {"count": 0, "cents": 0, "kinds": {k: _bucket() for k in sorted(NEUTRAL_KINDS)},
               "internal": _bucket(), "own_account": _bucket(), "reversals": _bucket()}
    for e in entries:
        if e.flow == "income":
            income["count"] += 1
            income["cents"] += e.amount_cents
        elif e.flow == "expense":
            expense["count"] += 1
            expense["cents"] += e.amount_cents
        elif e.flow == "refund":
            target = refund_in if e.direction == "in" else refund_out
            target["count"] += 1
            target["cents"] += e.amount_cents
        elif e.flow == "neutral":
            neutral["count"] += 1
            neutral["cents"] += e.amount_cents
            book = e.book_direction or e.direction
            target = neutral["internal"] if book == "internal" else neutral["own_account"] if e.own_account else neutral["reversals"]
            target["count"] += 1
            target["cents"] += e.amount_cents
            if e.neutral_kind in neutral["kinds"]:
                neutral["kinds"][e.neutral_kind]["count"] += 1
                neutral["kinds"][e.neutral_kind]["cents"] += e.amount_cents
    return {
        "rows": len(entries),
        "income": income,
        "expense": expense,
        "refund_in": refund_in,
        "refund_out": refund_out,
        "neutral": neutral,
        # A refund reduces the spending it came from; a business refund reduces income, never adds spending.
        "net_spending_cents": expense["cents"] - refund_in["cents"],
        "net_income_cents": income["cents"] - refund_out["cents"],
    }
