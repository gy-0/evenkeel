"""The weekly digest renderer: every number it writes must come straight out of the overview."""
from datetime import date, timedelta

from plainsight import digest, households
from plainsight import overview


def _overview():
    h = households.build("maya", date(2026, 11, 22))
    return overview.build(h["accounts"], h["transactions"], h["institutions"], h["currency"], h["as_of"])


def test_digest_numbers_are_the_overviews_numbers():
    o = _overview()
    week_start = date(2026, 11, 26) - timedelta(days=7)
    d = digest.render_digest(o, week_start)
    safe = o["cash"]["safe"]
    # the safe-to-spend figure in the subject is exactly the overview's, formatted
    assert f"${safe['cents'] / 100:,.2f}" in d["subject"]
    # no figure appears that cannot be traced: spot-check the bills total
    bills = [u for u in o["upcoming"] if o["as_of"] <= u["next_date"] <= (date.fromisoformat(o["as_of"]) + timedelta(days=7)).isoformat()]
    total = sum(b["amount_cents"] for b in bills)
    if total:
        assert f"${total / 100:,.2f}" in d["text"] or f"${total / 100:,.2f}" in d["html"]


def test_digest_speaks_chinese():
    o = _overview()
    d = digest.render_digest(o, date(2026, 11, 19), lang="zh")
    assert "能放心花" in d["subject"] and "你的一周" in d["html"]
    assert "Safe to spend" not in d["html"]


def test_digest_never_invents_a_bill():
    o = _overview()
    d = digest.render_digest(o, date(2026, 11, 19))
    names = {u["merchant"][:30] for u in o["upcoming"]}
    # every merchant row in the html is a real upcoming bill
    import re
    rows = re.findall(r"<td style='padding:8px 0;color:#425466'>([^<]+)</td>", d["html"])
    for r in rows:
        assert r in names, r


def test_digest_names_the_card_opportunity_when_it_is_real_money():
    o = _overview()
    o["card_picks"] = {
        "country": "us", "foregone_annual_cents": 42000, "months_observed": 6,
        "best_ongoing": "citi-double-cash",
        "cards": [{"id": "citi-double-cash", "name": "Citi Double Cash® Card", "value_annual_cents": 50000}],
    }
    d = digest.render_digest(o, date(2026, 11, 19))
    assert "$420.00" in d["text"] and "Citi Double Cash" in d["text"]
    d_zh = digest.render_digest(o, date(2026, 11, 19), lang="zh")
    assert "多拿回约" in d_zh["text"]


def test_digest_interest_household_hears_the_transfer_fix_never_a_rebuff():
    """Owner law: card applications are the revenue engine — nobody is ever told to wait for a card.
    Interest is named honestly, but the answer is always a card: the 0% balance transfer that stops it."""
    o = _overview()
    o["credit"] = {"interest_ytd_cents": 15000, "cards": []}
    o["card_picks"] = {
        "country": "us", "foregone_annual_cents": 42000, "months_observed": 6,
        "best_ongoing": "citi-double-cash",
        "cards": [{"id": "citi-double-cash", "name": "Citi Double Cash® Card", "value_annual_cents": 50000}],
    }
    d = digest.render_digest(o, date(2026, 11, 19))
    assert "balance-transfer" in d["text"] or "balance transfer" in d["text"]
    assert "more a year" not in d["text"]
    # nothing in the product may push a reader away from applying
    assert "come back" not in d["text"].lower()
    assert "wait" not in d["text"].lower()


def test_digest_small_gaps_are_not_nagged_about():
    o = _overview()
    o["card_picks"] = {
        "country": "us", "foregone_annual_cents": 1800, "months_observed": 6,
        "best_ongoing": "citi-double-cash",
        "cards": [{"id": "citi-double-cash", "name": "Citi Double Cash® Card", "value_annual_cents": 5000}],
    }
    d = digest.render_digest(o, date(2026, 11, 19))
    assert "1% card" not in d["text"]


def test_rescue_alerts_catch_duplicate_and_card_interest():
    from plainsight import alerts
    o = _overview()
    o["transactions"] = [
        {"id": "dup1", "date": "2026-11-25", "name": "Coffee Roasters", "merchant": "Coffee Roasters", "amount_cents": -1450, "category": "FOOD_AND_DRINK", "currency": "USD", "pending": False},
        {"id": "dup2", "date": "2026-11-26", "name": "Coffee Roasters", "merchant": "Coffee Roasters", "amount_cents": -1450, "category": "FOOD_AND_DRINK", "currency": "USD", "pending": False},
        {"id": "int1", "date": "2026-11-20", "name": "Purchase Interest Charge", "merchant": "Card Issuer", "amount_cents": -2840, "category": "BANK_FEES", "subcategory": "BANK_FEES_INTEREST_CHARGE", "currency": "USD", "pending": False},
    ]
    found = {a["kind"]: a for a in alerts.compute(o, today=date(2026, 11, 26))}
    assert "duplicate_charge" in found
    assert "$14.50" in found["duplicate_charge"]["body"]
    assert "card_interest" in found
    assert "$28.40" in found["card_interest"]["title"]
    d = digest.render_digest(o, date(2026, 11, 19), lang="zh")
    assert "疑似重复扣款" in d["html"]
    assert "信用卡利息" in d["html"]


def test_digest_preview_endpoint_works():
    from fastapi.testclient import TestClient
    from plainsight.app import app
    r = TestClient(app).get("/api/digest-preview?demo=maya&lang=zh")
    assert r.status_code == 200
    body = r.json()
    assert "能放心花" in body["subject"]
    assert "你的一周财务简报" in body["html"]


