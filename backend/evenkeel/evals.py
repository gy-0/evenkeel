"""Offline evaluation on labeled synthetic histories. Reproducible: fixed as_of date."""
from __future__ import annotations

from collections import Counter
from datetime import date
from functools import lru_cache

from . import classify, engine, explain, service, synthetic

EVAL_AS_OF = date(2026, 11, 22)


@lru_cache(maxsize=1)
def run() -> dict:
    cls_total = cls_ok = 0
    inflow_total = inflow_ok = 0
    errors = []
    confusion: Counter = Counter()
    personas = []
    expl_total = expl_ok = 0

    for pid, p in synthetic.PERSONAS.items():
        txns = synthetic.generate(pid, EVAL_AS_OF)
        rows = classify.classify_all(txns, use_ai=False)
        for c in rows:
            cls_total += 1
            ok = c.label == c.txn.true_label
            cls_ok += ok
            if c.txn.amount_cents > 0:
                inflow_total += 1
                inflow_ok += ok
                if not ok:
                    confusion[(c.txn.true_label, c.label)] += 1
                    if len(errors) < 12:
                        errors.append({"persona": pid, "description": c.txn.description, "amount_cents": c.txn.amount_cents, "expected": c.txn.true_label, "got": c.label, "confidence": c.confidence})
        result = service.run("demo", pid, None, None, None, today=EVAL_AS_OF)
        for e in result["explanations"].values():
            expl_total += 1
            expl_ok += explain.is_consistent(e["text"], e["facts"])
        bt = result["backtest"]
        personas.append({
            "id": pid,
            "name": p.name,
            "paycheck_cents": result["paycheck"]["amount_cents"],
            "lean_months_without": len(bt["lean_months_without"]),
            "full_months": bt["full_months"],
            "missed_paychecks": bt["missed_paychecks"],
            "currency": p.currency,
        })

    # Guard test: the validator must reject explanations with numbers that aren't in the facts.
    facts = {"paycheck": "$2,310", "monthly": "$4,620"}
    mutated = ["Pay yourself $2,410 on the 1st and 15th.", "That is $4,700 a month.", "You can spend $85 a day."]
    caught = sum(not explain.is_consistent(t, facts) for t in mutated)

    lean = sum(p["lean_months_without"] for p in personas)
    missed = sum(p["missed_paychecks"] for p in personas)
    return {
        "as_of": EVAL_AS_OF.isoformat(),
        "classification": {
            "all_accuracy": cls_ok / cls_total,
            "all_n": cls_total,
            "inflow_accuracy": inflow_ok / inflow_total,
            "inflow_n": inflow_total,
            "target": 0.95,
            "confusion": [{"expected": a, "got": b, "count": n} for (a, b), n in confusion.most_common()],
            "errors": errors,
            "mode": "rules",
        },
        "explanations": {"consistent": expl_ok, "total": expl_total, "rate": expl_ok / expl_total, "target": 1.0, "mutations_caught": caught, "mutations_total": len(mutated)},
        "backtest": {"personas": personas, "lean_months_without": lean, "missed_paychecks_with": missed},
        "engine": {"rounding": "integer cents, tax rounded half up per deposit, paychecks rounded down to $10", "min_history_days": engine.MIN_HISTORY_DAYS},
    }
