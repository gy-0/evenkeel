"""Transaction classification.

Rules run first and always. When an LLM key (PLAINSIGHT_LLM_API_KEY or DEEPSEEK_API_KEY) is set, inflows the rules are unsure
about are sent to the language model (description, amount and date only). User corrections win over
both, and a correction is applied to every other transaction from the same payer.
"""
from __future__ import annotations

import re

from . import ai
from .models import LABELS, Classified, Txn

PLATFORMS = {
    "stripe": "Stripe",
    "upwork": "Upwork",
    "fiverr": "Fiverr",
    "paypal": "PayPal",
    "doordash": "DoorDash",
    "uber": "Uber",
    "lyft": "Lyft",
    "instacart": "Instacart",
    "etsy": "Etsy",
    "shopify": "Shopify",
    "toptal": "Toptal",
    "deel": "Deel",
    "wise": "Wise",
    "square": "Square",
    "gumroad": "Gumroad",
    "substack": "Substack",
    "patreon": "Patreon",
    "youtube": "YouTube",
}
TAX_WORDS = ("irs ", "usataxpymt", "eftps", "canada revenue", "receiver general", "cra tax", "cra installment", "franchise tax", "estimated tax")
TRANSFER_WORDS = ("transfer from", "transfer to", "xfer", "from savings", "to savings", "internal transfer", "from chk", "to chk", "own account")
# Card payoff descriptions a bank writes on the checking side. Aligned with money.CARD_PAYMENT, whose
# regex decides neutrality in the close; the two must agree or one pipeline calls a row spending and
# the other calls it movement of funds.
CARD_PAYOFF_WORDS = ("payment - thank", "payment thank you", "autopay payment", "card payment", "automatic payment", "auto pmt")
REFUND_WORDS = ("refund", "reversal", "chargeback", "credit adj", "return credit", "price adjustment")
SALARY_WORDS = ("payroll", "salary", "dir dep", "direct dep", "adp ", "paychex", "gusto pay")
INCOME_WORDS = ("invoice", "inv ", "inv#", "client", "payout", "consulting", "retainer", "royalt")
P2P_WORDS = ("venmo", "zelle", "e-transfer", "interac", "cash app", "cashapp", "apple cash")
NOISE = re.compile(r"\b(ach|credit|debit|deposit|payment|from|to|ppd|web|id|ref|des|indn|co|online|mobile|pos|purchase)\b|[#*:0-9]+", re.I)


def _payer(description: str) -> str:
    low = description.lower()
    for key, name in PLATFORMS.items():
        if key in low:
            rest = re.split(r"[-—–]", description, maxsplit=1)
            if len(rest) == 2 and rest[1].strip():
                return f"{name} · {rest[1].strip().title()}"
            return name
    cleaned = NOISE.sub(" ", description)
    words = [w for w in re.split(r"\s+", cleaned) if w]
    return " ".join(words[:4]).title() or description.strip()[:40]


def classify_rules(txn: Txn) -> Classified:
    low = f" {txn.description.lower()} "
    payer = _payer(txn.description)

    def out(label: str, conf: float, reason: str) -> Classified:
        return Classified(txn, label, conf, payer, "rules", reason)

    if txn.amount_cents < 0:
        if any(w in low for w in TAX_WORDS):
            return out("tax_payment", 0.97, "Matches a tax agency payment")
        if any(w in low for w in TRANSFER_WORDS):
            return out("transfer", 0.9, "Looks like a move to your own account")
        # A card payment moves the household's own money onto its card: it is a transfer, never
        # spending. The card's charges were the spending; counting the payoff again would double it.
        if any(w in low for w in CARD_PAYOFF_WORDS):
            return out("transfer", 0.9, "A card payment is a move to your own card, not spending")
        return out("expense", 0.95, "Money leaving the account")

    if any(w in low for w in REFUND_WORDS):
        return out("refund", 0.92, "Description says refund or reversal")
    p2p = any(w in low for w in P2P_WORDS)
    if not p2p and any(w in low for w in TRANSFER_WORDS):
        return out("transfer", 0.92, "Looks like a move from your own account")
    if any(w in low for w in SALARY_WORDS):
        return out("salary", 0.9, "Payroll deposit, taxes usually withheld")
    if any(k in low for k in PLATFORMS) or any(w in low for w in INCOME_WORDS):
        return out("self_employment_income", 0.9, "Client or platform payout")
    if p2p:
        if txn.amount_cents >= 30000:
            return out("self_employment_income", 0.6, "Large peer-to-peer payment; could be a client")
        return out("reimbursement", 0.65, "Small peer-to-peer payment; could be a friend paying you back")
    if "deposit" in low or "check" in low:
        return out("self_employment_income", 0.65, "Check or mobile deposit")
    return out("self_employment_income", 0.5, "Unrecognized inflow")


def classify_all(txns: list[Txn], overrides: dict[str, str] | None = None, use_ai: bool = True) -> list[Classified]:
    overrides = {k: v for k, v in (overrides or {}).items() if v in LABELS}
    results = [classify_rules(t) for t in txns]

    if use_ai and ai.enabled():
        unsure = [c for c in results if c.needs_review and c.txn.id not in overrides]
        labels = ai.classify_inflows([c.txn for c in unsure])
        by_id = {c.txn.id: c for c in unsure}
        for tid, (label, conf, reason) in labels.items():
            c = by_id[tid]
            by_id[tid] = Classified(c.txn, label, conf, c.payer, "ai", reason)
        results = [by_id.get(c.txn.id, c) for c in results]

    payer_rules: dict[str, str] = {}
    for c in results:
        if c.txn.id in overrides:
            payer_rules[c.payer] = overrides[c.txn.id]

    final = []
    for c in results:
        if c.txn.id in overrides:
            final.append(Classified(c.txn, overrides[c.txn.id], 1.0, c.payer, "user", "You set this"))
        elif c.payer in payer_rules and (c.txn.amount_cents > 0) == (_sign_of(payer_rules[c.payer]) > 0):
            final.append(Classified(c.txn, payer_rules[c.payer], 0.99, c.payer, "user_rule", f"You labeled {c.payer} before"))
        else:
            final.append(c)
    return final


def _sign_of(label: str) -> int:
    return -1 if label in ("expense", "tax_payment") else 1
