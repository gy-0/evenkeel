"""Glue between sources (demo, CSV), classification, the engine and explanations."""
from __future__ import annotations

from datetime import date

from . import clock
from . import classify, csvimport, engine, explain, synthetic
from .explain import day
from .models import LABEL_NAMES, LABELS, Txn


def settings_from(raw: dict | None, persona: synthetic.Persona | None, inferred_country: str | None = None) -> engine.Settings:
    raw = raw or {}
    country = raw.get("country") or (persona.country if persona else inferred_country or "US")
    if country not in ("US", "CA"):
        country = "US"
    rate = raw.get("tax_rate_pct")
    if rate is None or rate == "":
        rate = persona.tax_rate_pct if persona and persona.country == country else (25.0 if country == "CA" else 28.0)
    rate = min(60.0, max(0.0, float(rate)))

    def cents(key: str, default: int | None) -> int | None:
        v = raw.get(key)
        if v is None or v == "":
            return default
        return int(round(float(v) * 100))

    return engine.Settings(
        country=country,
        tax_rate_bp=int(round(rate * 100)),
        schedule=raw.get("schedule") if raw.get("schedule") in ("semimonthly", "monthly") else "semimonthly",
        starting_buffer_cents=max(0, cents("starting_buffer", None) or 0),
        starting_buffer_set=raw.get("starting_buffer") not in (None, ""),
        floor_cents=max(0, cents("floor", 0)),
        current_balance_cents=cents("current_balance", None),
        prior_year_tax_cents=(cents("prior_year_tax", None) if "prior_year_tax" in raw else (persona.prior_year_tax_cents if persona else None)) or None,
        high_income=bool(raw.get("high_income", False)),
    )


def run(source: str, persona_id: str | None, csv_text: str | None, settings: dict | None, overrides: dict | None, today: date | None = None,
        linked: list[dict] | None = None, linked_currency: str | None = None, use_llm: bool = True) -> dict:
    """`use_llm=False` keeps the whole run on rules and templates: no model labels an inflow or rewords an explanation."""
    persona = None
    notes: list[str] = []
    meta: dict = {}
    if source == "demo":
        persona = synthetic.PERSONAS.get(persona_id or "")
        if not persona:
            raise ValueError("Unknown demo persona")
        as_of = today or clock.today()
        txns = synthetic.generate(persona.id, as_of)
    elif source == "csv":
        txns, notes, meta = csvimport.parse(csv_text or "")
        as_of = None
    elif source == "linked":
        txns = [Txn(str(r["id"]), date.fromisoformat(r["date"]), str(r.get("description") or "")[:200], int(r["amount_cents"]),
                    None if r.get("balance_cents") is None else int(r["balance_cents"])) for r in (linked or [])]
        if not txns:
            raise ValueError("No checking-account transactions to analyze yet.")
        as_of = today or clock.today()
        meta = {"currency": linked_currency or "USD"}
    else:
        raise ValueError("source must be 'demo', 'csv' or 'linked'")

    s = settings_from(settings, persona, "CA" if meta.get("currency") == "CAD" else None)
    rows = classify.classify_all(txns, overrides, use_ai=use_llm)
    result = engine.analyze(rows, s, as_of)
    if source in ("csv", "linked") and txns:
        last = max(t.date for t in txns)
        age = ((today or clock.today()) - last).days
        if age > 21:
            result["warnings"].insert(0, {"code": "stale", "message": f"This file ends on {day(last, year=True)}, {age} days ago, so every date and number here is as of then. Export through today for a current paycheck."})
    currency = persona.currency if persona else ("CAD" if s.country == "CA" else "USD")
    result["explanations"] = {
        "paycheck": explain.paycheck(result, currency, use_ai=use_llm),
        "runway": explain.runway(result, currency, use_ai=use_llm),
        "backtest": explain.backtest(result, currency, use_ai=use_llm),
    }
    result["source"] = {"kind": source, "persona": persona.__dict__ if persona else None, "currency": currency, "parse_notes": notes[:5], "import": meta or None}
    result["warnings"] = [{"code": "import_note", "message": n} for n in notes[:5]] + result["warnings"]
    result["settings"] = {
        "country": s.country,
        "tax_rate_pct": s.tax_rate_bp / 100,
        "schedule": s.schedule,
        "starting_buffer": s.starting_buffer_cents / 100 if s.starting_buffer_set else None,
        "floor": s.floor_cents / 100,
        "current_balance": None if s.current_balance_cents is None else s.current_balance_cents / 100,
        "prior_year_tax": None if s.prior_year_tax_cents is None else s.prior_year_tax_cents / 100,
        "high_income": s.high_income,
    }
    result["labels"] = [{"id": k, "name": LABEL_NAMES[k]} for k in LABELS]
    result["transactions"] = [
        {"id": c.txn.id, "date": c.txn.date.isoformat(), "description": c.txn.description, "amount_cents": c.txn.amount_cents, "label": c.label, "payer": c.payer, "source": c.source}
        for c in sorted(rows, key=lambda c: (c.txn.date, c.txn.id), reverse=True)
    ]
    return result
