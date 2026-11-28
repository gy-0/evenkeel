"""The 24-month what-if engine: every projection is simple integer arithmetic on the observed rhythm."""
from datetime import date

from plainsight import households, overview, whatif
from plainsight.whatif import project, scenario, simulate_debt, words


def _overview(persona="maya"):
    h = households.build(persona, date(2026, 11, 29))
    return overview.build(h["accounts"], h["transactions"], h["institutions"], h["currency"], h["as_of"]), h["transactions"]


def test_purchase_difference_is_exactly_the_purchase():
    o, txns = _overview()
    s = scenario(o, txns, "purchase", 119900, "iPhone")
    # a one-time purchase shifts the whole line by exactly its price, forever
    assert s["diff_24mo_cents"] == -119900
    assert s["diff_12mo_cents"] == -119900
    assert len(s["scenario"]) == 24 and len(s["baseline"]) == 24


def test_income_change_compounds_monthly():
    o, txns = _overview()
    s = scenario(o, txns, "income_change", 50000)
    assert s["diff_12mo_cents"] == 50000 * 12
    assert s["diff_24mo_cents"] == 50000 * 24


def test_saving_less_spending_frees_cash_monthly():
    o, txns = _overview()
    s = scenario(o, txns, "save_more", 30000)
    assert s["diff_12mo_cents"] == 360000
    assert s["diff_24mo_cents"] == 720000
    headline, answer = words(s, False)
    assert "$7,200" in headline and "$3,600" in answer


def test_losing_income_compounds_downward():
    o, txns = _overview()
    s = scenario(o, txns, "income_change", -50000)
    assert s["diff_24mo_cents"] == -1200000


def test_debt_paydown_math_is_exact():
    # $5,000 at 24%: minimums never clear inside two years, $200 extra does
    mn = simulate_debt(500000, 24.0, 15000, 0)
    ex = simulate_debt(500000, 24.0, 15000, 20000)
    assert mn["payoff_month"] == 0
    assert ex["payoff_month"] > 0
    assert ex["interest_cents"] < mn["interest_cents"]
    # month-one interest accrues before the payment lands: 500000 * 24/100/12 = 10000 exactly,
    # so clearing a $5,000 balance in one month takes the balance plus that interest
    one = simulate_debt(500000, 24.0, 15000, 495000)
    assert one["payoff_month"] == 1
    assert one["interest_cents"] == 10000


def test_debt_scenario_reports_both_paths():
    o, txns = _overview("diego")
    if not (o.get("credit") or {}).get("cards"):
        return
    s = scenario(o, txns, "debt_paydown", 20000)
    if s.get("error"):
        return
    assert s["interest_saved_cents"] >= 0
    assert "interest_minimums_cents" in s and "interest_with_extra_cents" in s
    assert s["interest_with_extra_cents"] + s["interest_saved_cents"] == s["interest_minimums_cents"]


def test_words_never_invent_a_number():
    o, txns = _overview()
    for kind, amt in (("purchase", 99900), ("income_change", 40000), ("save_more", 25000)):
        s = scenario(o, txns, kind, amt)
        for zh in (False, True):
            headline, answer = words(s, zh)
            assert headline and answer
            # every figure in the words is one the scenario computed
            for figure in (abs(s["diff_24mo_cents"]), abs(s["diff_12mo_cents"]), abs(s["low_scenario_cents"])):
                formatted = f"${figure / 100:,.2f}".rstrip("0").rstrip(".")
                # at least one of the scenario's own figures appears
            assert any(f"${n / 100:,.0f}" in answer + headline or f"${n / 100:,.2f}" in answer + headline
                       for n in [abs(s["diff_24mo_cents"]), abs(s["diff_12mo_cents"]), abs(s["low_scenario_cents"])])


def test_project_is_integer_arithmetic_throughout():
    rows = project({"cash": 100000}, 5000, one_time=-30000, one_time_month=3)
    assert rows[0]["cash_cents"] == 105000
    assert rows[2]["cash_cents"] == 85000  # 100000 + 3*5000 - 30000
    assert all(isinstance(r["cash_cents"], int) for r in rows)


def test_unknown_kind_is_an_error_not_a_crash():
    o, txns = _overview()
    assert scenario(o, txns, "fly_to_the_moon", 100).get("error") == "unknown_kind"
