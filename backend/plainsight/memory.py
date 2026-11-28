"""The memory behind "Plainsight remembers you": short facts the user asked to be remembered, visible and editable.

Design rules that keep this honest:
- Facts come only from the user (typed in the memory panel or confirmed after a "remember that…" message).
  Nothing is inferred and stored silently: no covert collection.
- A fact is one short line of text. It is context for the planner's judgement, never input to a calculation:
  every number in an answer still comes from a deterministic tool.
- Facts reach the model as written, beside the user's real financial data, so they can shape its judgement.
"""
from __future__ import annotations

from .brand import BRAND

import re

MAX_FACTS = 50
MAX_LEN = 140
WS = re.compile(r"\s+")

# Obvious secrets have no business in memory (or anywhere near a model). This is a soft guardrail, not a scanner:
# long digit runs, the shapes card and government ID numbers are written in, and the words people use around credentials.
# Numbers are bounded by "not another digit" rather than a word boundary: Chinese has no spaces, so a card number
# usually sits right against the characters around it.
SECRETISH = re.compile(
    r"(?<!\d)\d{9,}"                                       # a bare account, card or ID number
    r"|(?<!\d)\d{3}-\d{2}-\d{4}(?!\d)"                     # SSN, as it is usually written
    r"|(?<!\d)\d{3}[ -]\d{3}[ -]\d{3}(?!\d)"               # SIN
    r"|(?<!\d)(?:\d{4}[ -]){3}\d{1,4}(?!\d)"               # card number in groups of four
    r"|(?<!\d)\d{4}[ -]\d{6}[ -]\d{5}(?!\d)"               # card number, 4-6-5
    r"|\b(ssn|sin|password|passwd|passcode|pin code|secret answer|cvv)\b|信用卡密码|密码|口令|社保|工卡号", re.I)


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


# What the person is told when a fact is turned away, the same words wherever it happens.
SECRET_REFUSAL = f"That looks like a password or an account or ID number. {BRAND} never remembers those. Say it without that part and I'll keep it."
SECRET_REFUSAL_ZH = f"这看起来像密码、账号或证件号码，{BRAND} 不会记住这类信息。去掉这部分再说一遍，我就能记住。"


def storable_fact(text: object) -> str | None:
    """The one gate every path that saves or proposes a memory goes through (the memory panel, a "remember that…"
    message, the model's remember tool): a clean one-line fact, or None when it isn't one or looks like a secret."""
    fact = clean_fact(text)
    return None if fact is None or looks_secret(fact) else fact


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
