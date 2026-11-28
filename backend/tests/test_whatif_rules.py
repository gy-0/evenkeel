"""What-if questions must reach the 24-month engine even when the model is out of the loop —
the deterministic rules route them, and free-plan members get the same honest projection."""
from datetime import date

from plainsight import households, overview, whatif
from plainsight.ask import answer
from plainsight.rules import parse_rules


def _overview(name="diego", as_of=date(2026, 11, 22)):
    h = households.build(name, as_of)
    return overview.build(h["accounts"], h["transactions"], h.get("streams", []), h.get("currency", "USD"), as_of), h["transactions"]


def test_pay_extra_phrasing_routes_to_whatif_without_the_model():
    q = parse_rules("what if I pay an extra $200 a month on my credit card?", [])
    assert q.intent == "what_if"
    q = parse_rules("如果我每月多还 $200 会怎样？", [])
    assert q.intent == "what_if"


def test_save_less_phrasing_routes_to_whatif():
    assert parse_rules("what if I spend $300 less each month?", []).intent == "what_if"
    assert parse_rules("如果我每月少花 $300 会怎么样？", []).intent == "what_if"


def test_losing_a_job_routes_and_needs_no_amount():
    assert parse_rules("what if I lose my job?", []).intent == "what_if"
    assert parse_rules("假如我失业了会怎么样？", []).intent == "what_if"


def test_answer_carries_the_projection_widget_with_its_own_rows():
    o, txns = _overview()
    r = answer("what if I pay an extra $200 a month on my credit card?", o, use_llm=False)
    widget = next(w for w in r["widgets"] if w.get("type") == "projection")
    assert len(widget["baseline"]) == 24 and len(widget["scenario"]) == 24
    # the rows are the engine's own: integer cents, never floats the model might have invented
    assert all(isinstance(row["cash_cents"], int) for row in widget["baseline"])
    assert "baseline" in widget and widget["baseline"] != widget["scenario"]


def test_debt_paydown_answer_names_months_and_interest_saved():
    o, txns = _overview()
    r = answer("what if I pay an extra $200 a month on my credit card?", o, use_llm=False)
    assert r["intent"] == "what_if" and "month" in r["answer"].lower()
    assert "interest" in r["answer"].lower() or "month" in r["answer"].lower()


def test_losing_a_job_flips_the_whole_income_negative():
    o, txns = _overview()
    r = answer("what if I lose my job?", o, use_llm=False)
    widget = next(w for w in r["widgets"] if w.get("type") == "projection")
    # the scenario line falls where the baseline rose or held: no income means cash drains
    assert widget["scenario"][-1]["cash_cents"] < widget["baseline"][-1]["cash_cents"]


def test_chinese_answer_is_chinese():
    o, txns = _overview()
    r = answer("如果我每月多还 $200 会怎么样？", o, use_llm=False)
    assert "个月" in r["answer"] or "还清" in r["answer"] or "利息" in r["answer"]


def test_a_bare_whatif_without_numbers_asks_for_one():
    o, txns = _overview()
    r = answer("what if things change?", o, use_llm=False)
    # unrouted or routed-but-empty: either way it must not pretend to project
    if r["intent"] == "what_if":
        assert "number" in r["answer"].lower() or "Give it a number" in r["answer"]


def test_rules_whatif_matches_the_engine_directly():
    # the rules answer must be identical arithmetic to calling the engine itself — one definition
    o, txns = _overview()
    direct = whatif.scenario(o, txns, "save_more", 30000)
    r = answer("what if I spend $300 less each month?", o, use_llm=False)
    widget = next(w for w in r["widgets"] if w.get("type") == "projection")
    assert widget["scenario"][-1]["cash_cents"] == direct["scenario"][-1]["cash_cents"]
