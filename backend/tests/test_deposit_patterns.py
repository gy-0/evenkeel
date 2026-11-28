from copy import deepcopy
from datetime import date

import pytest

from plainsight import ask, households, money, plan
from plainsight import overview

AS_OF = date(2026, 11, 22)


def txn(tid, iso, name, cents, account_id="priya-checking", category="INCOME", account_name="Chequing •• 0042"):
    return {
        "id": tid,
        "account_id": account_id,
        "account_name": account_name,
        "date": iso,
        "name": name,
        "merchant": None,
        "amount_cents": cents,
        "category": category,
        "subcategory": None,
        "pending": False,
    }


def government_deposits():
    return [
        txn("g1", "2026-08-05", "CANADA FED GST/HST CREDIT", 25000, category="GOVERNMENT_AND_NON_PROFIT"),
        txn("g2", "2026-09-05", "CANADA FED GST/HST CREDIT", 25000, category="GOVERNMENT_AND_NON_PROFIT"),
        txn("g3", "2026-10-05", "CANADA FED GST/HST CREDIT", 25000, category="GOVERNMENT_AND_NON_PROFIT"),
        txn("g4", "2026-11-05", "CANADA FED GST/HST CREDIT", 25000, category="GOVERNMENT_AND_NON_PROFIT"),
    ]


def test_deposit_patterns_predict_a_steady_government_deposit():
    rows = plan.deposit_patterns(government_deposits(), AS_OF, text="government", account="TD", accounts=[{"id": "priya-checking", "name": "Chequing", "institution_id": "demo-td"}], institutions=[{"id": "demo-td", "name": "TD Canada Trust"}])
    assert len(rows) == 1
    r = rows[0]
    assert r["kind"] == "government"
    assert r["cadence"] == "monthly"
    assert r["expected_cents"] == 25000
    assert r["next_date"] == "2026-12-05"
    assert r["confidence"] in ("medium", "high")
    assert r["count"] == 4


def test_deposit_patterns_do_not_count_own_transfers_or_card_payments():
    rows = government_deposits() + [
        txn("t1", "2026-09-10", "INTERNAL TRANSFER FROM TFSA SAVINGS", 150000, category="TRANSFER_IN"),
        txn("t2", "2026-10-10", "INTERNAL TRANSFER FROM TFSA SAVINGS", 150000, category="TRANSFER_IN"),
        txn("t3", "2026-11-10", "INTERNAL TRANSFER FROM TFSA SAVINGS", 150000, category="TRANSFER_IN"),
        txn("c1", "2026-09-20", "AUTOPAY PAYMENT - THANK YOU", 90000, category="LOAN_PAYMENTS"),
        txn("c2", "2026-10-20", "AUTOPAY PAYMENT - THANK YOU", 90000, category="LOAN_PAYMENTS"),
        txn("c3", "2026-11-20", "AUTOPAY PAYMENT - THANK YOU", 90000, category="LOAN_PAYMENTS"),
    ]
    patterns = plan.deposit_patterns(rows, AS_OF)
    assert len(patterns) == 1
    assert patterns[0]["kind"] == "government"


def test_irregular_deposits_are_not_given_a_false_next_date():
    rows = [
        txn("r1", "2026-01-10", "CANADA FED GST/HST CREDIT", 25000, category="GOVERNMENT_AND_NON_PROFIT"),
        txn("r2", "2026-03-28", "CANADA FED GST/HST CREDIT", 25000, category="GOVERNMENT_AND_NON_PROFIT"),
        txn("r3", "2026-08-19", "CANADA FED GST/HST CREDIT", 25000, category="GOVERNMENT_AND_NON_PROFIT"),
    ]
    patterns = plan.deposit_patterns(rows, AS_OF, text="government")
    assert len(patterns) == 1
    assert patterns[0]["next_date"] is None
    assert patterns[0]["confidence"] == "low"


@pytest.fixture(scope="module")
def priya_with_government():
    h = households.build("priya", AS_OF)
    o = overview.build(h["accounts"], h["transactions"], h["institutions"], h["currency"], h["as_of"])
    o = deepcopy(o)
    o["transactions"].extend(government_deposits())
    return o


def test_rules_route_government_reimbursement_predictions(priya_with_government):
    r = ask.answer("When will I receive the next government reimbursement?", priya_with_government, use_llm=False)
    assert r["intent"] == "deposit_pattern"
    assert "C$250" in str(r["facts"]) or "C$250" in r["answer"]
    assert "Dec 5" in str(r["facts"]) or "Dec 5" in r["answer"]
    assert "not a guarantee" in r["answer"] or "estimate" in r["answer"].lower()
    assert r["method"]


def test_chinese_government_reimbursement_answer_is_chinese(priya_with_government):
    r = ask.answer("下一笔政府退税什么时候到账？", priya_with_government, use_llm=False)
    assert r["intent"] == "deposit_pattern"
    assert "12月5日" in str(r["answer"] + str(r["facts"]))
    assert "估算" in r["answer"] or "不保证" in r["answer"]
