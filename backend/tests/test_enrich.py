"""Tests for LLM merchant enrichment (`plainsight.enrich`)."""
from datetime import date
import json

import pytest

from plainsight import enrich, me, overview
from tests.conftest import use_member_db
from tests.fakes import script_json


@pytest.fixture(autouse=True)
def fresh_enrich_env(tmp_path, monkeypatch):
    use_member_db(tmp_path, monkeypatch)
    enrich.clear_cache()
    enrich.ENRICH_LIMIT.clear()
    yield
    enrich.clear_cache()
    enrich.ENRICH_LIMIT.clear()


def _row(name: str, amount_cents: int = -1250, category: str = "OTHER", merchant: str | None = None,
         logo: str | None = None, subcategory: str | None = None, tid: str = "t1", day: str = "2026-11-10") -> dict:
    return {"id": tid, "account_id": "csv", "date": day, "name": name, "merchant": merchant,
            "amount_cents": amount_cents, "category": category, "subcategory": subcategory, "pending": False, "logo": logo}


def test_enriches_unknown_outflow_without_touching_merchant(monkeypatch):
    seen = script_json(monkeypatch, [{
        "sq *philz coffee #0412 ca": {"name": "Philz Coffee", "domain": "philzcoffee.com"},
        "equinox club": {"name": "Equinox", "domain": "equinox.com"},
    }])
    csv_row = _row("SQ *PHILZ COFFEE #0412 CA")
    plaid_row = _row("EQUINOX CLUB 9012", merchant="Equinox Club", tid="t2")

    enrich.apply([csv_row, plaid_row])

    assert len(seen) == 1
    assert csv_row["merchant"] is None
    assert csv_row["display_name"] == "Philz Coffee"
    assert csv_row["domain"] == "philzcoffee.com"
    assert csv_row["logo"] == "/api/logo/philzcoffee.com"
    assert plaid_row["merchant"] == "Equinox Club"
    assert plaid_row["display_name"] == "Equinox"
    assert plaid_row["logo"] == "/api/logo/equinox.com"


def test_p2p_income_neutral_card_payment_and_known_merchants_never_sent(monkeypatch):
    seen = script_json(monkeypatch, [{}])
    rows = [
        _row("ACME PAYROLL DIRECT DEP", amount_cents=250000, category="INCOME", tid="inc"),
        _row("MYSTERY REFUND", amount_cents=4500, category="OTHER", tid="pos"),
        _row("VENMO PAYMENT ALEX SMITH", amount_cents=-4000, tid="p2p1"),
        _row("ZELLE PAYMENT TO JORDAN LEE", amount_cents=-8000, tid="p2p2"),
        _row("INTERAC E-TRANSFER SAM PATEL", amount_cents=-5500, tid="p2p3"),
        _row("CASH APP *JAMIE", amount_cents=-2000, tid="p2p4"),
        _row("ONLINE TRANSFER TO SAVINGS", amount_cents=-50000, category="TRANSFER_OUT", tid="xfer"),
        _row("AUTOPAY PAYMENT THANK YOU", amount_cents=-30000, category="LOAN_PAYMENTS",
             subcategory="LOAN_PAYMENTS_CREDIT_CARD_PAYMENT", tid="cc"),
        _row("STARBUCKS STORE 00412", amount_cents=-650, tid="known"),
        _row("LOCAL CAFE WITH LOGO", amount_cents=-900, logo="/api/logo/localcafe.com", tid="haslogo"),
    ]

    enrich.apply(rows)

    assert seen == []
    assert all("display_name" not in r for r in rows)


def test_raw_brand_tokens_preserved_and_amounts_dates_never_sent(monkeypatch):
    seen = script_json(monkeypatch, [{
        "t&t supermarket #018 markham on": {"name": "T&T Supermarket", "domain": "tntsupermarket.com"},
        "a&w restaurant #1422 burnaby bc": {"name": "A&W", "domain": "aw.ca"},
        "h mart #014 burlington ma": {"name": "H Mart", "domain": "hmart.com"},
        "99 ranch market #032 cupertino": {"name": "99 Ranch Market", "domain": "99ranch.com"},
    }])
    rows = [
        _row("T&T SUPERMARKET #018 MARKHAM ON", amount_cents=-8460, day="2026-11-02", tid="t1"),
        _row("A&W RESTAURANT #1422 BURNABY BC", amount_cents=-1340, day="2026-11-19", tid="t2"),
        _row("H MART #014 BURLINGTON MA", amount_cents=-7620, day="2026-11-18", tid="t3"),
        _row("99 RANCH MARKET #032 CUPERTINO", amount_cents=-9340, day="2026-11-17", tid="t4"),
        _row("#998812 11/20/2026", amount_cents=-1234, day="2026-11-20", tid="t5"),
    ]

    enrich.apply(rows)

    assert len(seen) == 1
    sent_keys = json.loads(seen[0]["user"])
    assert sent_keys == [
        "t&t supermarket #018 markham on",
        "a&w restaurant #1422 burnaby bc",
        "h mart #014 burlington ma",
        "99 ranch market #032 cupertino",
    ]
    # Transaction amounts and dates are never included in the payload.
    assert "8460" not in seen[0]["user"] and "84.60" not in seen[0]["user"]
    assert "2026-11-02" not in seen[0]["user"]
    assert rows[0]["display_name"] == "T&T Supermarket" and rows[0]["logo"] == "/api/logo/tntsupermarket.com"
    assert rows[1]["display_name"] == "A&W" and rows[1]["logo"] == "/api/logo/aw.ca"
    assert rows[2]["display_name"] == "H Mart" and rows[2]["logo"] == "/api/logo/hmart.com"
    assert rows[3]["display_name"] == "99 Ranch Market" and rows[3]["logo"] == "/api/logo/99ranch.com"
    assert "display_name" not in rows[4]


def test_cache_hit_and_negative_cache_make_no_second_call(monkeypatch):
    seen = script_json(monkeypatch, [{
        "sq *philz coffee #12": {"name": "Philz Coffee", "domain": "philzcoffee.com"},
        "unknown corner deli #3": {"name": None, "domain": None},
    }])

    first = [_row("SQ *PHILZ COFFEE #12", tid="a1"), _row("UNKNOWN CORNER DELI #3", tid="a2")]
    enrich.apply(first)
    assert len(seen) == 1
    assert first[0]["display_name"] == "Philz Coffee"
    assert "display_name" not in first[1]

    # Memory cache hit for both the positive entry and the cached miss (case/spacing insensitive).
    second = [_row("  sq *philz   coffee #12 ", tid="b1"), _row("unknown corner deli #3", tid="b2")]
    enrich.apply(second)
    assert len(seen) == 1
    assert second[0]["display_name"] == "Philz Coffee"
    assert second[0]["logo"] == "/api/logo/philzcoffee.com"
    assert "display_name" not in second[1]

    # Clear memory cache; database table `ps_merchant_names` serves both hits and misses without calling the model.
    enrich.clear_cache()
    third = [_row("SQ *PHILZ COFFEE #12", tid="c1"), _row("UNKNOWN CORNER DELI #3", tid="c2")]
    enrich.apply(third)
    assert len(seen) == 1
    assert third[0]["display_name"] == "Philz Coffee"
    assert third[0]["logo"] == "/api/logo/philzcoffee.com"
    assert "display_name" not in third[1]


def test_validation_rejects_hallucinated_name_bad_domain_and_processor_domain(monkeypatch):
    seen = script_json(monkeypatch, [{
        "tst* sweetgreen nyc 01": {"name": "Starbucks", "domain": "starbucks.com"},
        "some local place #21": {"name": "Forever 21", "domain": "forever21.com"},
        "warby parker #18": {"name": "Warby Parker", "domain": "not a valid domain!"},
        "sp * allbirds inc": {"name": "Allbirds", "domain": "https://evil.com/path"},
        "blue apron #22": {"name": "Blue Apron", "domain": "toasttab.com"},
        "cava grill 104": {"name": "CAVA", "domain": "../etc/passwd"},
    }])
    rows = [
        _row("TST* SWEETGREEN NYC 01", tid="r1"),
        _row("SOME LOCAL PLACE #21", tid="r1b"),
        _row("WARBY PARKER #18", tid="r2"),
        _row("SP * ALLBIRDS INC", tid="r3"),
        _row("BLUE APRON #22", tid="r4"),
        _row("CAVA GRILL 104", tid="r5"),
    ]

    enrich.apply(rows)

    assert len(seen) == 1
    assert "display_name" not in rows[0] and rows[0]["logo"] is None
    assert "display_name" not in rows[1] and rows[1]["logo"] is None
    assert rows[2]["display_name"] == "Warby Parker" and rows[2]["logo"] is None
    assert rows[3]["display_name"] == "Allbirds" and rows[3]["logo"] is None
    assert rows[4]["display_name"] == "Blue Apron" and rows[4]["logo"] is None
    assert rows[5]["display_name"] == "CAVA" and rows[5]["logo"] is None


def test_hidden_bill_keys_unchanged_after_enrichment(client, monkeypatch):
    script_json(monkeypatch, [{
        "ach debit equinox fitness 1101": {"name": "Equinox", "domain": "equinox.com"},
    }])
    csv_text = "\n".join([
        "Date,Description,Amount,Balance",
        "2026-09-01,ACH DEBIT EQUINOX FITNESS 1101,-220.00,4000.00",
        "2026-10-01,ACH DEBIT EQUINOX FITNESS 1101,-220.00,3780.00",
        "2026-11-01,ACH DEBIT EQUINOX FITNESS 1101,-220.00,3560.00",
    ])
    res = client.post("/api/overview", json={"source": "csv", "csv_text": csv_text, "hidden": []})
    assert res.status_code == 200
    body = res.json()
    tx = body["transactions"][0]
    assert tx["merchant"] is None
    assert tx["display_name"] == "Equinox"
    assert tx["logo"] == "/api/logo/equinox.com"
    assert body["merchant_sites"]["ACH DEBIT EQUINOX FITNESS 1101"]["domain"] == "equinox.com"
    assert len(body["recurring"]) == 1
    rec = body["recurring"][0]
    assert rec["merchant"] == "ACH DEBIT EQUINOX FITNESS 1101"
    assert rec["display_name"] == "Equinox"
    assert rec["logo"] == "/api/logo/equinox.com"

    # Hiding using the pre-enrichment bill key still excludes the bill from safe-to-spend.
    hidden_key = f"{rec['account_id']}|{rec['merchant']}"
    res_hidden = client.post("/api/overview", json={"source": "csv", "csv_text": csv_text, "hidden": [hidden_key]})
    assert res_hidden.status_code == 200
    assert res_hidden.json()["cash"]["safe"]["bills_cents"] == 0


def test_plaid_overview_enriches_and_member_rename_wins(monkeypatch):
    script_json(monkeypatch, [{
        "sq *philz coffee sf #12": {"name": "Philz Coffee", "domain": "philzcoffee.com"},
        "sq *philz coffee sf #13": {"name": "Philz Coffee", "domain": "philzcoffee.com"},
    }])
    acct = {"accounts": [{"account_id": "a1", "name": "Checking", "mask": "1111", "type": "depository", "subtype": "checking",
                          "balances": {"current": 1000.0, "available": 1000.0, "iso_currency_code": "USD"}}]}
    raw = [
        {"transaction_id": "p1", "account_id": "a1", "date": "2026-11-10", "name": "SQ *PHILZ COFFEE SF #12",
         "merchant_name": None, "amount": 7.25, "personal_finance_category": {"primary": "FOOD_AND_DRINK"}},
        {"transaction_id": "p2", "account_id": "a1", "date": "2026-11-11", "name": "SQ *PHILZ COFFEE SF #13",
         "merchant_name": None, "amount": 6.50, "personal_finance_category": {"primary": "FOOD_AND_DRINK"}},
    ]
    conn = {"i": "bank1", "inst": "ins_1", "n": "Test Bank", "c": None, "w": None, "s": False}
    prefs = {"edits": {"p2": {"merchant": "Morning Coffee"}}}

    o = me.plaid_overview([(conn, (acct, (raw, True), []))], as_of=date(2026, 11, 15),
                          edit=lambda rows: me.apply_edits(rows, prefs))
    by_id = {t["id"]: t for t in o["transactions"]}
    assert by_id["p1"]["display_name"] == "Philz Coffee"
    assert by_id["p1"]["logo"] == "/api/logo/philzcoffee.com"
    assert by_id["p1"]["merchant"] is None
    # Member's own rename wins over AI display_name.
    assert by_id["p2"]["merchant"] == "Morning Coffee"
    assert "display_name" not in by_id["p2"]


def test_batch_cap_and_hourly_limit(monkeypatch):
    seen = script_json(monkeypatch, [{}])
    rows = [_row(f"ALPHA{chr(65 + i // 26)}{chr(65 + i % 26)} SHOP", tid=f"m{i}") for i in range(50)]
    enrich.apply(rows, limit_key="visitor-1")
    assert len(seen) == 1
    assert len(json.loads(seen[0]["user"])) == enrich.MAX_KEYS

    # Exhausting the per-key hourly cap stops further model calls without crashing.
    enrich.clear_cache()
    monkeypatch.setattr(enrich, "ENRICH_LIMIT", enrich.limits.HourlyLimit(per_key=1, total=10))
    seen2 = script_json(monkeypatch, [{}, {}])
    enrich.apply([_row("FIRST UNKNOWN SHOP", tid="x1")], limit_key="k1")
    enrich.apply([_row("SECOND UNKNOWN SHOP", tid="x2")], limit_key="k1")
    assert len(seen2) == 1


def test_overview_build_keeps_enriched_logo_and_domain():
    acct = {"id": "csv", "name": "Imported", "mask": None, "type": "depository", "subtype": "checking",
            "balance_cents": 100000, "available_cents": 100000, "limit_cents": None, "currency": "USD"}
    tx = _row("SQ *PHILZ COFFEE #412")
    tx.update({"display_name": "Philz Coffee", "domain": "philzcoffee.com", "logo": "/api/logo/philzcoffee.com"})
    o = overview.build([acct], [tx], [{"id": "csv", "name": "CSV import"}], "USD", date(2026, 11, 15))
    assert o["transactions"][0]["display_name"] == "Philz Coffee"
    assert o["transactions"][0]["logo"] == "/api/logo/philzcoffee.com"
    assert o["merchant_sites"]["SQ *PHILZ COFFEE #412"]["domain"] == "philzcoffee.com"
