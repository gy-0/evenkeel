"""A scripted stand-in for the language model, so Ask's agent can be tested without one."""
import json

from plainsight import ai


def script(monkeypatch, replies):
    """A fake model that plays back replies in order and records a copy of every request it was sent."""
    seen = []

    def chat(messages, tools=None, **kw):
        seen.append(list(messages))
        return replies[len(seen) - 1]

    monkeypatch.setenv("PLAINSIGHT_LLM_API_KEY", "test")
    monkeypatch.setattr(ai, "chat", chat)
    monkeypatch.setattr(ai, "chat_json", lambda *a, **k: None)  # tests never reach a real model
    return seen


def call(name, **args):
    """A model reply that calls one tool."""
    return {"content": "", "tool_calls": [{"id": f"c-{name}", "type": "function", "function": {"name": name, "arguments": json.dumps(args)}}]}
