"""Income confirmation and correction: the member's word wins over the bank's filing, everywhere money-in matters."""
from datetime import date, timedelta

from plainsight import alerts, households, money
from plainsight.money import is_income
from plainsight import overview


def build(persona="maya"):
    h = households.build(persona, date(2026, 11, 26))
    return overview.build(h["accounts"], h["transactions"], h["institutions"], h["currency"], h["as_of"]), h


def test_is_income_defaults_to_bank_filing():
    assert is_income({"amount_cents": 1000, "category": "INCOME", "name": "STRIPE PAYOUT"})
    assert not is_income({"amount_cents": 1000, "category": "TRANSFER_IN", "name": "XFER"})
    assert not is_income({"amount_cents": -1000, "category": "INCOME", "name": "X"})  # money out is never income


def test_is_income_never_counts_money_back():
    for memo in ("AMAZON REFUND", "IRS TAX REFUND", "REBATE VISA", "退货退款"):
        assert not is_income({"amount_cents": 5000, "category": "INCOME", "name": memo, "merchant": ""}), memo


def test_member_override_wins_both_ways():
    assert not is_income({"amount_cents": 1000, "category": "INCOME", "name": "PAYOUT", "_income": False})
    assert is_income({"amount_cents": 1000, "category": "TRANSFER_IN", "name": "VENMO", "_income": True})


def test_corrected_income_leaves_monthly_income_and_tax_base():
    o, h = build()
    inc_txn = next(t for t in o["transactions"] if t["amount_cents"] > 0 and t["category"] == "INCOME")
    before = sum(f["income_cents"] for f in o["cash_flow"])
    # Mark every income transaction as not-income: monthly income must fall to zero.
    for t in h["transactions"]:
        if t["amount_cents"] > 0 and t["category"] == "INCOME":
            t["_income"] = False
    o2 = overview.build(h["accounts"], h["transactions"], h["institutions"], h["currency"], h["as_of"])
    assert sum(f["income_cents"] for f in o2["cash_flow"]) == 0
    assert before > 0


def test_unreviewed_money_in_becomes_a_needs_you_item_only_with_corrections():
    o, _ = build()
    kinds = [a["kind"] for a in alerts.compute(o)]
    assert "income_review" not in kinds          # visitors can't correct, so they're never nagged
    o["corrections"] = True
    items = [a for a in alerts.compute(o) if a["kind"] == "income_review"]
    assert items, "unreviewed deposits should surface when corrections are possible"
    assert items[0]["cta"] == "review_income"
    # Confirming every deposit clears the item.
    for t in o["transactions"]:
        if t["amount_cents"] > 0 and t["category"] == "INCOME":
            t["_income"] = True
    assert not [a for a in alerts.compute(o) if a["kind"] == "income_review"]


def test_self_employment_subcategories_never_in_tax_base():
    o, _ = build()
    # Fabricate a dividend and a tax refund filed as income; neither funds quarterly estimated tax.
    as_of = date(2026, 11, 26)
    fake = [
        {"id": "fx1", "account_id": o["accounts"][0]["id"], "date": (as_of - timedelta(days=5)).isoformat(), "name": "BROKERAGE DIV",
         "merchant": "", "amount_cents": 50000, "category": "INCOME", "subcategory": "INCOME_DIVIDENDS", "pending": False},
        {"id": "fx2", "account_id": o["accounts"][0]["id"], "date": (as_of - timedelta(days=6)).isoformat(), "name": "IRS TREAS REFUND",
         "merchant": "", "amount_cents": 30000, "category": "INCOME", "subcategory": "INCOME_TAX_REFUND", "pending": False},
    ]
    from plainsight.safe import _self_employment_income
    assert not _self_employment_income(fake[0]) and not _self_employment_income(fake[1])
    assert not is_income(fake[1])   # refunds never count as income at all


def test_member_income_correction_roundtrip(tmp_path, monkeypatch):
    """A member marks a deposit not-income; the next overview counts it out of income and shows the override."""
    import hashlib
    import time
    monkeypatch.setenv("PLAINSIGHT_DATABASE_URL", f"sqlite:///{tmp_path}/inc.db")
    monkeypatch.setenv("PLAINSIGHT_SEAL_KEY", "test-seal")
    monkeypatch.setenv("PLAID_ENV", "sandbox")
    monkeypatch.setenv("PLAID_CLIENT_ID", "x")
    monkeypatch.setenv("PLAID_SECRET", "y")
    from fastapi.testclient import TestClient
    from sqlalchemy import insert
    from plainsight import plaid, store
    from plainsight import app as app_module
    from tests.test_me import fake_plaid, sign_in

    client = TestClient(app_module.app, base_url="https://testserver")
    fake_plaid(monkeypatch)
    sign_in(client)
    # the sandbox fixture has no positive income rows; inject one through the plaid mock instead
    import plainsight.me as me_mod
    monkeypatch.setattr(plaid, "sync_changes", lambda a, c: ([
        {"transaction_id": "t-dep-1", "account_id": "acc-" + a[-1], "date": "2026-11-10", "name": "STRIPE PAYOUT", "merchant_name": "Stripe",
         "amount": -1200.0, "personal_finance_category": {"primary": "INCOME", "detailed": "INCOME_OTHER_INCOME"}},  # plaid: negative = money in
        {"transaction_id": "t-cof-1", "account_id": "acc-" + a[-1], "date": "2026-11-11", "name": "BLUE BOTTLE COFFEE", "merchant_name": "Blue Bottle",
         "amount": 6.5, "personal_finance_category": {"primary": "FOOD_AND_DRINK"}}], [], [], "cur-1", "HISTORICAL_UPDATE_COMPLETE"))
    o = client.post("/api/me/connect", json={"institution_id": "ins_109508"}).json()
    dep = next((t for t in o["transactions"] if t["id"] == "t-dep-1"), None)
    assert dep is not None and dep["income"] is True and "income_override" not in dep

    # Unreviewed money-in surfaces as a needs-you attention item for members…
    attn = client.get("/api/me/overview").json().get("attention", [])
    review_items = [a for a in attn if a["kind"] == "income_review"]
    assert review_items and review_items[0]["cta"] == "review_income", attn

    out = client.post("/api/me/prefs", json={"edit": {"id": "t-dep-1", "income": False}}).json()
    dep = next(t for t in out["transactions"] if t["id"] == "t-dep-1")
    assert dep["income"] is False and dep["income_override"] is False

    # …and out of monthly income entirely
    assert sum(f["income_cents"] for f in out["cash_flow"]) == 0

    # back to the bank's filing restores the default
    out = client.post("/api/me/prefs", json={"edit": {"id": "t-dep-1", "income": None}}).json()
    dep = next((t for t in out["transactions"] if t["id"] == "t-dep-1"), None)
    assert dep["income"] is True and "income_override" not in dep

    # confirming as income marks it reviewed, clearing it from unreviewed money-in
    out = client.post("/api/me/prefs", json={"edit": {"id": "t-dep-1", "income": True}}).json()
    dep = next(t for t in out["transactions"] if t["id"] == "t-dep-1")
    assert dep["income"] is True and dep["income_override"] is True
    # …and once every deposit is reviewed, the needs-you item is gone
    attn = client.get("/api/me/overview").json().get("attention", [])
    assert not [a for a in attn if a["kind"] == "income_review"]
