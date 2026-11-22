"""Optional Claude calls. The LLM never produces a money amount used by the engine.

Without ANTHROPIC_API_KEY every function here is a no-op and callers fall back to rules
and templates. Only the description, amount and date of a transaction are ever sent.
"""
from __future__ import annotations

import json
import logging
import os

from .models import LABELS

log = logging.getLogger(__name__)
MODEL = os.environ.get("EVENKEEL_CLAUDE_MODEL", "claude-sonnet-4-5")
TIMEOUT_S = 12


def enabled() -> bool:
    return bool(os.environ.get("ANTHROPIC_API_KEY"))


def _client():
    import anthropic

    return anthropic.Anthropic(timeout=TIMEOUT_S, max_retries=1)


def _ask(system: str, user: str, max_tokens: int = 800) -> str | None:
    try:
        msg = _client().messages.create(
            model=MODEL,
            max_tokens=max_tokens,
            system=system,
            messages=[{"role": "user", "content": user}],
        )
        return "".join(b.text for b in msg.content if getattr(b, "type", "") == "text")
    except Exception as exc:  # network, auth, rate limit: fall back silently
        log.warning("claude call failed: %s", exc)
        return None


def classify_inflows(txns) -> dict[str, tuple[str, float, str]]:
    if not txns or not enabled():
        return {}
    rows = [{"id": t.id, "date": t.date.isoformat(), "description": t.description, "amount": t.amount_cents / 100} for t in txns[:60]]
    system = (
        "You label bank inflows for a freelancer. Allowed labels: "
        + ", ".join(LABELS)
        + ". Reply with only a JSON array of objects {id, label, confidence (0-1), reason (max 12 words)}."
    )
    text = _ask(system, json.dumps(rows))
    if not text:
        return {}
    try:
        start, end = text.index("["), text.rindex("]") + 1
        items = json.loads(text[start:end])
    except ValueError:
        return {}
    ids = {t.id for t in txns}
    out = {}
    for it in items:
        if it.get("id") in ids and it.get("label") in LABELS:
            conf = max(0.0, min(0.95, float(it.get("confidence", 0.7))))
            out[it["id"]] = (it["label"], conf, str(it.get("reason", "Labeled by Claude"))[:120])
    return out


def rewrite_explanation(template: str, facts: dict) -> str | None:
    if not enabled():
        return None
    system = (
        "Rewrite the explanation for a freelancer in plain, warm English, at most 3 sentences. "
        "Use only numbers that appear in the facts, written exactly as given. Do not add advice."
    )
    return _ask(system, json.dumps({"facts": facts, "explanation": template}), max_tokens=300)
