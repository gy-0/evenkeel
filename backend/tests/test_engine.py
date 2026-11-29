from datetime import date, timedelta

import pytest

from plainsight import classify, csvimport, engine, explain, service, synthetic
from plainsight.models import Classified, Txn

AS_OF = date(2026, 11, 22)


def inc(d, dollars, label="self_employment_income"):
    t = Txn(f"t{d}{dollars}", d, "STRIPE TRANSFER - CLIENT", int(dollars * 100))
    return Classified(t, label, 1.0, "Stripe", "user", "")


def test_tax_rounds_half_up():
    assert engine.tax_on(10000, 2800) == 2800
    assert engine.tax_on(1, 5000) == 1  # 0.5 cent -> 1
    assert engine.tax_on(3, 1000) == 0


def test_paydates_semimonthly_and_monthly():
    assert engine.paydates(date(2026, 1, 1), date(2026, 2, 15), "semimonthly") == [date(2026, 1, 15), date(2026, 2, 1), date(2026, 2, 15)]
    assert engine.paydates(date(2025, 12, 31), date(2026, 3, 1), "monthly") == [date(2026, 1, 1), date(2026, 2, 1), date(2026, 3, 1)]


def test_steady_income_pays_average():
    rows = [inc(date(2025, 11, 20) + timedelta(days=30 * i), 4000) for i in range(13)]
    s = engine.Settings(tax_rate_bp=2500, starting_buffer_cents=300000)
    r = engine.analyze(rows, s, AS_OF)
    assert r["paycheck"]["amount_cents"] % 1000 == 0
    assert r["backtest"]["missed_paychecks"] == 0
    # never more than the window's after-tax income spread over its paydays
    assert r["paycheck"]["amount_cents"] * r["backtest"]["paydays"] <= r["paycheck"]["total_net_cents"]


def test_lumpy_income_never_misses_a_paycheck():
    rows = [inc(date(2025, 12, 5), 15000), inc(date(2026, 5, 2), 9000), inc(date(2026, 10, 1), 12000)]
    r = engine.analyze(rows, engine.Settings(tax_rate_bp=3000), AS_OF)
    assert r["paycheck"]["binding"]["kind"] == "lean_stretch"
    assert r["backtest"]["missed_paychecks"] == 0
    assert r["backtest"]["lowest_buffer_cents"] >= 0


def test_salary_is_not_taxed_again():
    rows = [inc(date(2025, 12, 1) + timedelta(days=30 * i), 3000, "salary") for i in range(12)]
    r = engine.analyze(rows, engine.Settings(tax_rate_bp=3000), AS_OF)
    assert r["taxes"]["set_aside_ytd_cents"] == 0


def test_deterministic():
    a = service.run("demo", "maya", None, None, None, today=AS_OF)
    b = service.run("demo", "maya", None, None, None, today=AS_OF)
    assert a == b


@pytest.mark.parametrize("pid", list(synthetic.PERSONAS))
def test_personas_backtest_and_explanations(pid):
    r = service.run("demo", pid, None, None, None, today=AS_OF)
    assert r["paycheck"]["amount_cents"] > 0
    assert r["backtest"]["missed_paychecks"] == 0
    for e in r["explanations"].values():
        assert explain.is_consistent(e["text"], e["facts"])


def test_short_history_is_rejected():
    rows = [inc(AS_OF - timedelta(days=10), 1000)]
    with pytest.raises(engine.InsufficientHistory):
        engine.analyze(rows, engine.Settings(), AS_OF)


def test_override_propagates_to_same_payer():
    txns = [Txn("a", date(2026, 1, 5), "VENMO FROM ALEX design work", 25000), Txn("b", date(2026, 2, 5), "VENMO FROM ALEX design work", 26000)]
    rows = classify.classify_all(txns, {"a": "self_employment_income"}, use_ai=False)
    assert [c.label for c in rows] == ["self_employment_income", "self_employment_income"]
    assert rows[1].source == "user_rule"


def test_validator_rejects_invented_numbers():
    facts = {"paycheck": "$1,210"}
    assert explain.is_consistent("Pay yourself $1,210 on the 1st and 15th.", facts)
    assert not explain.is_consistent("Pay yourself $1,250 on the 1st.", facts)


def test_csv_variants():
    text = "Posting Date,Payee,Debit,Credit\n01/05/2026,STRIPE TRANSFER,,1200.50\n01/06/2026,RENT,1500.00,\n"
    txns, notes, _ = csvimport.parse(text)
    assert [t.amount_cents for t in txns] == [120050, -150000]
    assert csvimport.parse_amount("(12.30)") == -1230
    assert csvimport.parse_amount("$1,234.5") == 123450


def test_csv_errors():
    with pytest.raises(csvimport.CsvError):
        csvimport.parse("")
    with pytest.raises(csvimport.CsvError) as e:
        csvimport.parse("Date,Foo\n2026-01-01,1\n")
    assert "description" in " ".join(e.value.details)


def test_csv_roundtrip_matches_demo_numbers():
    txns = synthetic.generate("diego", AS_OF)
    r = service.run("csv", None, csvimport.sample_csv(txns), {"tax_rate_pct": 18, "prior_year_tax": 3100}, None)
    d = service.run("demo", "diego", None, None, None, today=AS_OF)
    assert r["paycheck"]["amount_cents"] == d["paycheck"]["amount_cents"]




def test_amounts_decimal_comma_and_unicode_minus():
    assert csvimport.parse_amount("500,00", ",") == 50000
    assert csvimport.parse_amount("1 234,56", ",") == 123456
    assert csvimport.parse_amount("\u221254.00") == -5400
    assert csvimport.parse_amount("$-49.50") == -4950
    assert csvimport.parse_amount("(65.00)") == -6500


def test_date_format_is_chosen_for_whole_file_not_first_row():
    rows = ["2026-01-02,CLIENT PAYMENT,500.00", "03/04/2026,FUEL,-20.00", "25/03/2026,FUEL,-10.00"]
    for order in (rows, [rows[0], rows[2], rows[1]]):
        txns, _, _ = csvimport.parse("Date,Description,Amount\n" + "\n".join(order) + "\n")
        assert sorted(t.date for t in txns)[1] == date(2026, 3, 25) and date(2026, 4, 3) in {t.date for t in txns}


def test_cad_header_infers_canada():
    txns = synthetic.generate("priya", AS_OF)
    text = csvimport.sample_csv(txns).replace("Amount", "Amount (CAD)", 1)
    r = service.run("csv", None, text, None, None)
    assert r["settings"]["country"] == "CA" and r["settings"]["tax_rate_pct"] == 25.0


def test_tax_hold_covers_next_instalment():
    r = service.run("demo", "priya", None, None, None, today=AS_OF)
    assert r["taxes"]["reserve_cents"] >= r["taxes"]["due_by_next_cents"] == 275000
    m = service.run("demo", "maya", None, None, None, today=AS_OF)
    # The reserve is whichever is larger: what's accrued since the year's first payment, or what the next
    # instalment still needs. Her retainer accrues faster than quarterly instalments drain it.
    t = m["taxes"]
    assert t["reserve_cents"] == max(t["accrued_cents"], t["due_by_next_cents"]) > 0
    assert t["accrued_cents"] == t["set_aside_ytd_cents"] - t["paid_ytd_cents"]


def test_buffer_seeded_from_statement_and_runway_never_rises_when_short():
    r = service.run("demo", "priya", None, None, None, today=AS_OF)
    assert r["starting_buffer"]["source"] == "statement"
    assert r["paycheck"]["amount_cents"] == 347000
    for sc in (r["runway"]["no_income"], r["runway"]["conservative"]):
        if sc["first_short"] and sc["monthly_income_cents"] < r["paycheck"]["amount_cents"]:
            after = [p["buffer_cents"] for p in sc["series"] if p["date"] >= sc["first_short"]]
            assert max(after) <= r["paycheck"]["amount_cents"]


def test_slow_month_runway_never_rebounds_when_income_below_paycheck():
    r = service.run("demo", "priya", None, None, None, today=AS_OF)
    sc = r["runway"]["conservative"]
    if sc["monthly_income_cents"] // 2 < r["paycheck"]["amount_cents"]:
        vals = [p["buffer_cents"] for p in sc["series"]]
        assert vals == sorted(vals, reverse=True)
