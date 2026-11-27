"""Private Ask: the language model sees aliases, never the names in someone's financial life.

Before anything leaves the server, every merchant, account and bank name is replaced by a neutral alias
("Merchant C", "Account B", "Bank A") and account masks are dropped. The model reasons over the aliases and the
computed figures; its reply is turned back into real names here, on our server, before the person reads it.
Aliases contain no digits, so they never interfere with the number check.
"""
from __future__ import annotations

import re

# Words that are names on some statements but ordinary words in sentences; aliasing them would garble the text.
COMMON = {"interest", "payment", "payments", "transfer", "deposit", "rent", "fee", "fees", "refund", "credit", "debit", "cash",
          "check", "withdrawal", "income", "savings", "checking", "loan", "bill", "bills", "other", "amazon"}


def _letters(n: int) -> str:
    s = ""
    n += 1
    while n:
        n, r = divmod(n - 1, 26)
        s = chr(65 + r) + s
    return s


class Redactor:
    def __init__(self, o: dict, txns: list[dict]):
        names: dict[str, str] = {}

        def add(name: str | None, kind: str, counter: dict) -> None:
            name = (name or "").strip()
            if len(name) < 3 or name.lower() in COMMON or name in names:
                return
            counter[kind] = counter.get(kind, -1) + 1
            names[name] = f"{kind} {_letters(counter[kind])}"
        c: dict = {}
        for i in o.get("institutions", []):
            add(i.get("name"), "Bank", c)
            # the short form people actually type — 'Ally' for Ally Bank — must not leak either;
            # only distinctive tokens (never generic finance words) join the same alias
            full = (i.get("name") or "").strip()
            alias = names.get(full)
            if alias:
                for token in full.split():
                    t = token.strip(".,&")
                    if len(t) >= 4 and t.lower() not in COMMON and t.lower() not in {"bank", "credit", "union", "financial", "national", "trust", "first", "savings"} and t not in names:
                        names[t] = alias
        for a in o.get("accounts", []):
            add(a.get("name"), "Account", c)
        for t in txns:
            add(t.get("merchant"), "Merchant", c)
        for t in txns:  # raw statement text last, so a merchant name inside it is aliased consistently
            if not t.get("merchant"):
                add(t.get("name"), "Merchant", c)
        self.forward = names
        self.forward_ci = {k.lower(): v for k, v in names.items()}
        # an alias restores to the full name it was first given, never to a short token that shares it
        # ('Bank D' → 'American Express', not 'Express')
        self.back = {}
        for k, v in names.items():
            self.back.setdefault(v, k)
        ordered = sorted(names, key=len, reverse=True)
        # full names match case-insensitively (people type 'chase' lowercase); the short token aliases they
        # generate stay case-sensitive, or everyday words like 'express' would garble sentences
        parts = []
        full_inst = {i.get("name") for i in o.get("institutions", [])}
        own_names = {i.get("name") for i in o.get("institutions", [])} | {a.get("name") for a in o.get("accounts", [])} | {t.get("merchant") for t in txns}
        for n in ordered:
            pat = re.escape(n)
            # multi-word names, full proper names, and one-word names in their own right ('Netflix')
            # match case-insensitively; tokens derived from longer names ('express') stay strict —
            # they are ordinary words first, names second
            if " " in n or n in own_names:
                parts.append(f"(?i:{pat})")
            else:
                parts.append(pat)
        self._fwd = re.compile("|".join(parts)) if parts else None
        self._rev = re.compile("|".join(re.escape(a) for a in sorted(self.back, key=len, reverse=True)) + r"(?![A-Z])") if self.back else None

    def hide(self, text: str) -> str:
        if not text:
            return text
        text = re.sub(r"\s*··\d{2,4}", "", text)  # account masks never leave the server
        return self._fwd.sub(lambda m: self.forward.get(m.group(0)) or self.forward_ci.get(m.group(0).lower(), m.group(0)), text) if self._fwd else text

    def reveal(self, text: str) -> str:
        if not text or not self._rev:
            return text
        return self._rev.sub(lambda m: self.back.get(m.group(0), m.group(0)), text)
