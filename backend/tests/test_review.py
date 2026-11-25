from plainsight import households, money, review


def test_monthly_review_is_deterministic_and_balanced():
    for pid in ("maya", "diego", "priya"):
        h = households.build(pid)
        o = money.overview(h["accounts"], h["transactions"], h["institutions"], h["currency"], h["as_of"])
        rev = o["review"]
        assert 1 <= len(rev["months"]) <= 6
        assert rev["profile"]["essentials_cents"] > 0
        for m in rev["months"]:
            assert m["essentials_cents"] + m["flexible_cents"] + m["tax_fees_cents"] == m["spending_cents"]
            assert m["income_cents"] - m["spending_cents"] == m["net_cents"]
            assert len(m["top_charges"]) <= 5
            assert m["summary"]


def test_silent_leaks_finds_high_apr_and_price_rises_and_respects_hidden():
    h = households.build("maya")
    o = money.overview(h["accounts"], h["transactions"], h["institutions"], h["currency"], h["as_of"])
    leaks = o["review"]["leaks"]
    kinds = {it["kind"] for it in leaks["items"]}
    assert "interest" in kinds and "price_up" in kinds
    assert leaks["total_yearly_cents"] == sum(it["yearly_cents"] for it in leaks["items"])
    assert leaks["yield_yearly_cents"] > 0

    netflix = next(r for r in o["recurring"] if "netflix" in r["merchant"].lower())
    rk = f"{netflix['account_id']}|{netflix['merchant']}"
    filtered = review.build(o, o["transactions"], hidden={rk})["leaks"]
    assert not any(it["target"] == rk for it in filtered["items"])
    assert filtered["total_yearly_cents"] < leaks["total_yearly_cents"]
