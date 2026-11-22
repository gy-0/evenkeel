from __future__ import annotations

from dataclasses import dataclass
from datetime import date

LABELS = (
    "self_employment_income",
    "salary",
    "transfer",
    "refund",
    "reimbursement",
    "tax_payment",
    "expense",
)
INCOME_LABELS = frozenset({"self_employment_income", "salary"})
TAXABLE_LABELS = frozenset({"self_employment_income"})

LABEL_NAMES = {
    "self_employment_income": "Self-employment income",
    "salary": "Salary (tax already withheld)",
    "transfer": "Transfer between your accounts",
    "refund": "Refund",
    "reimbursement": "Reimbursement / split",
    "tax_payment": "Tax payment",
    "expense": "Spending",
}


@dataclass(frozen=True)
class Txn:
    id: str
    date: date
    description: str
    amount_cents: int
    balance_cents: int | None = None
    true_label: str | None = None


@dataclass(frozen=True)
class Classified:
    txn: Txn
    label: str
    confidence: float
    payer: str
    source: str
    reason: str

    @property
    def needs_review(self) -> bool:
        return self.txn.amount_cents > 0 and self.source not in ("user", "user_rule") and self.confidence < 0.8
