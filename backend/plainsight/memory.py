"""The memory behind "Plainsight remembers you": short facts the user asked to be remembered, visible and editable.

Design rules that keep this honest:
- Facts come only from the user (typed in the memory panel or confirmed after a "remember that…" message).
  Nothing is inferred and stored silently: no covert collection.
- A fact is one short line of text. It is context for the planner's judgement, never input to a calculation:
  every number in an answer still comes from a deterministic tool.
- In private mode the same aliasing that covers merchant and account names covers memory text before it
  reaches the model.
"""
from __future__ import annotations

import re

MAX_FACTS = 50
MAX_LEN = 140
WS = re.compile(r"\s+")

# Obvious secrets have no business in memory (or anywhere near a model). This is a soft guardrail, not a scanner:
# long digit runs and the words people use around credentials.
SECRETISH = re.compile(r"\b\d{9,}\b|\b(ssn|sin|password|passwd|passcode|pin code|secret answer|cvv)\b|信用卡密码|密码|口令|社保|工卡号", re.I)


def clean_fact(text: object) -> str | None:
    """One memory line, validated. None when it isn't a usable fact."""
    if not isinstance(text, str):
        return None
    t = WS.sub(" ", text).strip().strip("。.")
    if not t or len(t) < 4 or len(t) > MAX_LEN:
        return None
    return t


def clean_list(items: object) -> list[dict]:
    """The stored list: [{"id", "text"}], newest last, validated and capped."""
    if not isinstance(items, list):
        return []
    out, seen = [], set()
    for it in items:
        if not isinstance(it, dict):
            continue
        text = clean_fact(it.get("text"))
        mid = str(it.get("id") or "")[:40]
        if not text or not mid or text.lower() in seen:
            continue
        seen.add(text.lower())
        out.append({"id": mid, "text": text})
    return out[-MAX_FACTS:]


def looks_secret(text: str) -> bool:
    return bool(SECRETISH.search(text))


REMEMBER_EN = re.compile(
    r"(?:please\s+)?(?:remember|note|keep in mind|don't forget)(?:\s+for me)?(?:\s+that)?\s*[:\-–—]?\s*(?P<fact>.+?)\s*$", re.I)
REMEMBER_ZH = re.compile(r"^(?:请)?(?:帮我)?(?:记住|记一下|记下|别忘了|不要忘记|记得)[：:，,]?\s*(?P<fact>.+?)\s*$")


# A memory is one fact. When the message is compound — "remember X, and how much can I spend?" —
# only the first clause is the fact; the money question stays a money question.
CLAUSE = re.compile(r"\s+(?:—|--|–|;)\s+|,\s+and\s+|\s+and also\s+|[，；]|还有[，,]?|另外[，,]?")


def remember_fact(question: str) -> str | None:
    """The fact a 'remember that…' message asks to store, or None when the message isn't one."""
    q = question.strip()
    for pattern in (REMEMBER_EN, REMEMBER_ZH):
        m = pattern.match(q)
        if m:
            fact = CLAUSE.split(m.group("fact"))[0]
            return clean_fact(fact)
    return None
