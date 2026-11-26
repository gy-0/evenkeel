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
        for a in o.get("accounts", []):
            add(a.get("name"), "Account", c)
        for t in txns:
            add(t.get("merchant"), "Merchant", c)
        for t in txns:  # raw statement text last, so a merchant name inside it is aliased consistently
            if not t.get("merchant"):
                add(t.get("name"), "Merchant", c)
        self.forward = names
        self.back = {v: k for k, v in names.items()}
        ordered = sorted(names, key=len, reverse=True)
        self._fwd = re.compile("|".join(re.escape(n) for n in ordered)) if ordered else None
        self._rev = re.compile("|".join(re.escape(a) for a in sorted(self.back, key=len, reverse=True)) + r"(?![A-Z])") if self.back else None

    def hide(self, text: str) -> str:
        if not text:
            return text
        text = re.sub(r"\s*··\d{2,4}", "", text)  # account masks never leave the server
        return self._fwd.sub(lambda m: self.forward[m.group(0)], text) if self._fwd else text

    def reveal(self, text: str) -> str:
        if not text or not self._rev:
            return text
        return self._rev.sub(lambda m: self.back.get(m.group(0), m.group(0)), text)
