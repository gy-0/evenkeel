"""Plain-language explanations built only from engine facts.

The template is always computed. If an LLM is configured it may reword it, but the reworded
text is used only when every number in it appears in the facts; otherwise the template wins.
"""
from __future__ import annotations

import re
from datetime import date

from . import ai

NUM = re.compile(r"\d[\d,]*(?:\.\d+)?")


def money(cents: int, currency: str = "USD", places: str = "auto") -> str:
    """The one money formatter. places: "auto" shows cents only when there are some ($1,234.50, $12), "cents" always
    shows them ($12.00), "whole" rounds to dollars ($1,235). Ask's number guard reads these forms (agent.NUM)."""
    sign = "−" if cents < 0 else ""   # the typographic minus, as every screen shows it
    cents = abs(cents)
    prefix = "C$" if currency == "CAD" else "$" if currency in ("USD", "") else f"{currency} "
    if places == "whole":
        return f"{sign}{prefix}{(cents + 50) // 100:,}"
    whole, frac = divmod(cents, 100)
    return f"{sign}{prefix}{whole:,}" + (f".{frac:02d}" if frac or places == "cents" else "")


def day(d: date | str, zh: bool = False, year: bool = False) -> str:
    """A calendar day as people read it: "Nov 3" / "11月3日", or with the year "Nov 3, 2026" / "2026年11月3日"."""
    d = date.fromisoformat(d) if isinstance(d, str) else d
    if zh:
        return (f"{d.year}年" if year else "") + f"{d.month}月{d.day}日"
    return f"{d:%b} {d.day}" + (f", {d.year}" if year else "")


def month(d: date | str, zh: bool = False, short: bool = False) -> str:
    """A calendar month: "November 2026" (short: "Nov 2026") / "2026年11月". A str is "2026-11" or an ISO date."""
    d = date.fromisoformat(d[:7] + "-01") if isinstance(d, str) else d
    if zh:
        return f"{d.year}年{d.month}月"
    return f"{d:%b %Y}" if short else f"{d:%B %Y}"


def allowed_numbers(facts: dict) -> set[str]:
    allowed = {"1", "15", "12"}
    for v in facts.values():
        if isinstance(v, str):
            allowed.update(n.replace(",", "") for n in NUM.findall(v))
        elif isinstance(v, (int, float)):
            allowed.add(str(v))
    return allowed


def numbers_in(text: str) -> list[str]:
    return [n.replace(",", "").rstrip(".") for n in NUM.findall(text)]


def is_consistent(text: str, facts: dict) -> bool:
    allowed = allowed_numbers(facts)
    return all(n in allowed for n in numbers_in(text))


def _finish(template: str, facts: dict, use_ai: bool = True) -> dict:
    assert is_consistent(template, facts), template
    rewritten = ai.rewrite_explanation(template, facts) if use_ai else None
    if rewritten and is_consistent(rewritten, facts):
        return {"text": rewritten.strip(), "source": "ai", "facts": facts}
    return {"text": template, "source": "template", "facts": facts, "ai_rejected": bool(rewritten)}


def paycheck(result: dict, currency: str, use_ai: bool = True) -> dict:
    p = result["paycheck"]
    bt = result["backtest"]
    when = "the 1st and 15th" if p["schedule"] == "semimonthly" else "the 1st"
    facts = {
        "paycheck": money(p["amount_cents"], currency),
        "monthly": money(p["monthly_cents"], currency),
        "window_days": str(result["window"]["days"]),
        "after_tax_income": money(p["total_net_cents"], currency),
        "paydays": str(bt["paydays"]),
    }
    if p["amount_cents"] == 0:
        text = f"Over the last {facts['window_days']} days your after-tax income was {facts['after_tax_income']}, which arrived too late or too thin to fund a fixed paycheck from the start. Add a starting buffer in Settings to see what you could pay yourself."
        return _finish(text, facts, use_ai)
    text = f"Pay yourself {facts['paycheck']} on {when}, {facts['monthly']} a month. "
    if p["binding"]["kind"] == "lean_stretch":
        facts["binding_date"] = day(p["binding"]["date"], year=True)
        text += f"That is the most you could have paid yourself on all {facts['paydays']} paydays of the last {facts['window_days']} days without your buffer running dry; the tightest point was the payday on {facts['binding_date']}."
    else:
        text += f"It is capped by your average: {facts['paydays']} paydays sharing {facts['after_tax_income']} of after-tax income, so the buffer does not shrink over time."
    return _finish(text, facts, use_ai)


def runway(result: dict, currency: str, use_ai: bool = True) -> dict:
    rw = result["runway"]
    bal = result["balance"]
    facts = {"buffer": money(bal["buffer_cents"], currency), "reserve": money(bal["tax_reserve_cents"], currency)}
    if not rw.get("no_income"):
        return _finish("There is no fixed paycheck yet, so there is no runway to forecast.", facts, use_ai)
    ni, co = rw["no_income"], rw["conservative"]
    if bal["buffer_cents"] <= 0:
        facts["short_by"] = money(-bal["buffer_cents"], currency)
        facts["balance"] = money(bal["current_cents"], currency)
        return _finish(f"Your balance ({facts['balance']}) is less than the {facts['reserve']} you should be holding for taxes, so you are {facts['short_by']} short before paying yourself anything. Rebuild the tax reserve first.", facts, use_ai)
    facts["covered"] = str(ni["paychecks_covered"])
    text = f"After keeping {facts['reserve']} for taxes, your buffer is {facts['buffer']}. With no new income it covers {facts['covered']} more {'paycheck' if ni['paychecks_covered'] == 1 else 'paychecks'}"
    if ni["covered_through"]:
        facts["through"] = day(ni["covered_through"], year=True)
        text += f", through {facts['through']}."
    else:
        text += "."
    facts["p25"] = money(co["monthly_income_cents"], currency)
    if co["first_short"]:
        facts["short"] = day(co["first_short"], year=True)
        facts["weeks"] = str(co["weeks_warning"])
        text += f" If income only matches a slow month ({facts['p25']}), the first short paycheck is {facts['short']}, {facts['weeks']} {'week' if co['weeks_warning'] == 1 else 'weeks'} from now."
    else:
        text += f" If income only matches a slow month ({facts['p25']}), every paycheck in the next 12 months is covered."
    return _finish(text, facts, use_ai)


def backtest(result: dict, currency: str, use_ai: bool = True) -> dict:
    bt = result["backtest"]
    facts = {
        "lean": str(len(bt["lean_months_without"])),
        "full_months": str(bt["full_months"]),
        "missed": str(bt["missed_paychecks"]),
        "best": money(bt["best_month_net_cents"], currency),
        "worst": money(bt["worst_month_net_cents"], currency),
        "monthly": money(result["paycheck"]["monthly_cents"], currency),
    }
    text = (
        f"Your after-tax income swung from {facts['worst']} to {facts['best']} a month. Living on what came in, "
        f"{facts['lean']} of {facts['full_months']} months fell short of {facts['monthly']}. "
        f"With a fixed paycheck from the buffer, {facts['missed']} paychecks would have been missed."
    )
    return _finish(text, facts, use_ai)
