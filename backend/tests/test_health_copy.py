"""The health answer never contradicts itself: irregular income is month-to-month variability, so it only cites
months with no income when there were some (Maya's demo read "0 of the last 6 months had none")."""
from plainsight import advisor


def _profile(zero: int) -> dict:
    return {"months": 6, "income_cents": 936600, "spending_cents": 572400, "essentials_cents": 467500, "flexible_cents": 104900,
            "savings_rate": 39, "surplus_cents": 364200, "tax_paid_cents": 0, "essentials_ex_tax_cents": 467500, "cash_cents": 9739855, "currency": "USD", "cushion_months": 20.8, "high_apr_debt": [], "irregular": True, "months_without_income": zero}


def _answer(monkeypatch, zero: int) -> str:
    monkeypatch.setattr(advisor, "profile", lambda o, txns, months=6: _profile(zero))
    return advisor.health({"currency": "USD", "as_of": "2026-12-03"}, [])["answer"]


def test_irregular_without_empty_months_says_it_swings(monkeypatch):
    a = _answer(monkeypatch, 0)
    assert "0 of the last" not in a
    assert "swings a lot from month to month" in a


def test_irregular_with_empty_months_counts_them(monkeypatch):
    assert "2 of the last 6 months had none" in _answer(monkeypatch, 2)
