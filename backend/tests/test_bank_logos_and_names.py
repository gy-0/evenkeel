"""Live issues the owner found: a merchant shown as five letters while the statement said ANTHROPIC, and bank logos
guessed from websites although Plaid sends the bank's own logo."""
import base64

from fastapi.testclient import TestClient

from plainsight import app as app_module, money, plaid

client = TestClient(app_module.app)


def test_a_cut_off_merchant_name_is_completed_from_the_statement():
    assert money.complete_merchant("Anthr", "ANTHROPIC PTE. LTD. SINGAPORE") == "Anthropic"
    assert money.complete_merchant("anthr", "Anthropic Pte Ltd") == "Anthropic"
    # whole names stay as Plaid gave them
    assert money.complete_merchant("Netflix", "NETFLIX.COM 866-579-7172") == "Netflix"
    assert money.complete_merchant("Trader Joe's", "TRADER JOE'S #123") == "Trader Joe's"
    assert money.complete_merchant("Uber", "UBER *TRIP HELP.UBER.COM") == "Uber"
    # nothing to compare with, or a name that isn't a word piece
    assert money.complete_merchant("Anthr", None) == "Anthr"
    assert money.complete_merchant(None, "ANTHROPIC") is None
    assert money.complete_merchant("7-Eleven", "7-ELEVEN 3321") == "7-Eleven"


def test_plaid_transactions_use_the_completed_name():
    accts, rows = money.from_plaid({"accounts": [{"account_id": "a1", "name": "Card", "type": "credit", "subtype": "credit card", "balances": {"current": 10, "iso_currency_code": "CAD"}}]},
                                   [{"transaction_id": "t1", "account_id": "a1", "date": "2026-11-20", "name": "ANTHROPIC PTE. LTD.", "merchant_name": "Anthr",
                                     "amount": 28.25, "personal_finance_category": {"primary": "GENERAL_SERVICES", "detailed": "GENERAL_SERVICES_OTHER"}}])
    assert rows[0]["merchant"] == "Anthropic"


PNG = b"\x89PNG\r\n\x1a\n" + b"\x00" * 64


def test_bank_logo_comes_from_plaid_when_it_has_one(monkeypatch):
    app_module._BANK_LOGOS.clear()
    monkeypatch.setattr(plaid, "enabled", lambda: True)
    monkeypatch.setattr(plaid, "institution", lambda i: {"name": "Scotiabank", "url": "https://www.scotiabank.com", "logo": base64.b64encode(PNG).decode()})
    r = client.get("/api/bank-logo/ins_48")
    assert r.status_code == 200 and r.headers["content-type"] == "image/png" and r.content == PNG
    assert "max-age" in r.headers["cache-control"]


def test_bank_logo_falls_back_to_the_site_icon(monkeypatch):
    app_module._BANK_LOGOS.clear()
    monkeypatch.setattr(plaid, "enabled", lambda: True)
    monkeypatch.setattr(plaid, "institution", lambda i: {"name": "Scotiabank", "url": "https://www.scotiabank.com", "logo": None})
    r = client.get("/api/bank-logo/ins_48", follow_redirects=False)
    assert r.status_code == 302 and r.headers["location"] == "/api/logo/scotiabank.com"


def test_bank_logo_rejects_anything_but_an_institution_id(monkeypatch):
    monkeypatch.setattr(plaid, "enabled", lambda: True)
    for bad in ("scotiabank", "ins_", "ins_12abc"):
        assert client.get(f"/api/bank-logo/{bad}").status_code == 404
    # a path with a slash never reaches the endpoint at all (it is the app's page, not an image)
    assert not client.get("/api/bank-logo/..%2Fetc").headers.get("content-type", "").startswith("image/")


def test_linked_banks_point_at_the_logo_endpoint():
    conn = {"i": "item-1", "inst": "ins_48", "n": "Scotiabank", "c": None, "w": "https://www.scotiabank.com", "s": False}
    o = app_module.plaid_overview([(conn, ({"accounts": [], "item": {}}, ([], True), []))])
    assert o["institutions"][0]["logo"] == "/api/bank-logo/ins_48"
