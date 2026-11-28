"""Optional LLM calls through any OpenAI-compatible chat API (DeepSeek by default).

The LLM never produces a money amount used by the engine. Without an API key every
function here is a no-op and callers fall back to rules and templates, so the app costs
nothing to run by default.

Configuration:
  PLAINSIGHT_LLM_API_KEY (or DEEPSEEK_API_KEY)  turns the LLM on
  PLAINSIGHT_LLM_BASE_URL  default https://api.deepseek.com (any OpenAI-compatible endpoint, e.g. OpenCode)
  PLAINSIGHT_LLM_MODEL     default deepseek-chat
"""
from __future__ import annotations

import json
import logging

import httpx

from .models import LABELS
from . import config

log = logging.getLogger(__name__)
TIMEOUT_S = 12


def _key() -> str | None:
    return config.get("PLAINSIGHT_LLM_API_KEY") or config.get("DEEPSEEK_API_KEY")


def enabled() -> bool:
    return bool(_key())


def model() -> str:
    return config.get("PLAINSIGHT_LLM_MODEL", "deepseek-chat")


def _chat(system: str, user: str, max_tokens: int = 800, as_json: bool = False) -> str | None:
    base = config.get("PLAINSIGHT_LLM_BASE_URL", "https://api.deepseek.com").rstrip("/")
    body: dict = {
        "model": model(),
        "max_tokens": max_tokens,
        "temperature": 0,
        "messages": [{"role": "system", "content": system}, {"role": "user", "content": user}],
    }
    if as_json:
        body["response_format"] = {"type": "json_object"}
    try:
        r = httpx.post(f"{base}/chat/completions", json=body, headers={"Authorization": f"Bearer {_key()}"}, timeout=TIMEOUT_S)
        r.raise_for_status()
        return r.json()["choices"][0]["message"]["content"]
    except Exception as exc:  # network, auth, rate limit, odd payload: fall back silently
        log.warning("llm call failed: %s", exc)
        return None


def chat(messages: list[dict], tools: list[dict] | None = None, max_tokens: int = 700, timeout: float = 25) -> dict | None:
    """One assistant message (content and/or tool_calls) from an OpenAI-compatible chat API, or None on any failure."""
    if not enabled():
        return None
    base = config.get("PLAINSIGHT_LLM_BASE_URL", "https://api.deepseek.com").rstrip("/")
    body: dict = {"model": model(), "max_tokens": max_tokens, "temperature": 0.2, "messages": messages}
    if tools:
        body["tools"] = tools
        body["tool_choice"] = "auto"
    try:
        r = httpx.post(f"{base}/chat/completions", json=body, headers={"Authorization": f"Bearer {_key()}"}, timeout=timeout)
        r.raise_for_status()
        return r.json()["choices"][0]["message"]
    except Exception as exc:  # network, auth, rate limit, odd payload: the caller falls back to rules
        log.warning("llm chat failed: %s", exc)
        return None


def chat_json(system: str, user: str, max_tokens: int = 400) -> dict | None:
    """One JSON object from the model, or None. The system prompt must mention JSON (DeepSeek's JSON mode requires it)."""
    if not enabled():
        return None
    text = _chat(system, user, max_tokens, as_json=True)
    if not text:
        return None
    try:
        start, end = text.index("{"), text.rindex("}") + 1
        out = json.loads(text[start:end])
    except ValueError:
        return None
    return out if isinstance(out, dict) else None


def classify_inflows(txns) -> dict[str, tuple[str, float, str]]:
    if not txns or not enabled():
        return {}
    rows = [{"id": t.id, "date": t.date.isoformat(), "description": t.description, "amount": t.amount_cents / 100} for t in txns[:60]]
    system = (
        "You label bank inflows for a freelancer. Allowed labels: "
        + ", ".join(LABELS)
        + '. Reply with only a JSON object {"items": [{id, label, confidence (0-1), reason (max 12 words)}]}.'
    )
    data = chat_json(system, json.dumps(rows), max_tokens=3000)
    items = data.get("items") if data else None
    if not isinstance(items, list):
        return {}
    ids = {t.id for t in txns}
    out = {}
    for it in items:
        if not isinstance(it, dict):
            continue
        if it.get("id") in ids and it.get("label") in LABELS:
            try:
                conf = max(0.0, min(0.95, float(it.get("confidence", 0.7))))
            except (TypeError, ValueError):
                conf = 0.7
            out[it["id"]] = (it["label"], conf, str(it.get("reason", "Labeled by the language model"))[:120])
    return out


def rewrite_explanation(template: str, facts: dict) -> str | None:
    if not enabled():
        return None
    system = (
        "Rewrite the explanation for a freelancer in plain, warm English, at most 3 sentences. "
        "Use only numbers that appear in the facts, written exactly as given. Do not add advice. Reply with the text only."
    )
    return _chat(system, json.dumps({"facts": facts, "explanation": template}), max_tokens=300)
