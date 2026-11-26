from datetime import date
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


def test_optimizer_spots_idle_cash_debts_and_highlights():
    h = households.build("maya", date(2026, 11, 25))  # pinned: idle cash depends on where the month's payments fall
    o = money.overview(h["accounts"], h["transactions"], h["institutions"], h["currency"], h["as_of"])
    opt = o["review"]["optimize"]
    idle = opt["idle_cash"]
    assert idle["checking_cents"] > idle["recommended_buffer_cents"]
    assert idle["excess_cents"] == idle["checking_cents"] - idle["recommended_buffer_cents"]
    assert idle["missed_yearly_cents"] > 100_000  # Maya has ~$40k+ idle in checking
    assert len(opt["debts"]) == 2 and opt["debts"][0]["apr"] >= opt["debts"][1]["apr"]

    hi = o["review"]["highlights"]
    assert hi["archetype"] and hi["archetype_zh"]
    assert len(hi["top_spots"]) >= 1 and hi["top_spots"][0]["count"] >= 2
    assert o["review"]["fx_per_usd"]["USD"] == 1.0 and o["review"]["fx_per_usd"]["CNY"] > 5.0


def test_action_plan_ranks_money_moves_without_double_counting():
    h = households.build("maya")
    o = money.overview(h["accounts"], h["transactions"], h["institutions"], h["currency"], h["as_of"])
    actions = o["review"]["actions"]
    items = actions["items"]
    assert items and actions["total_yearly_cents"] == sum(i["yearly_cents"] for i in items)
    assert [i["yearly_cents"] for i in items] == sorted((i["yearly_cents"] for i in items), reverse=True)
    kinds = {i["kind"] for i in items}
    assert "idle_cash" in kinds and "debt" in kinds
    assert all(i["yearly_cents"] > 0 and i["surface"] in ("planner", "recurring", "activity") for i in items)
    assert all(i["title_zh"] and i["detail_zh"] and i["ask"] for i in items)


def test_free_to_spend_is_the_safe_number_and_purchases_respect_its_cushion():
    from plainsight import advisor
    h = households.build("maya", date(2026, 11, 25))
    o = money.overview(h["accounts"], h["transactions"], h["institutions"], h["currency"], h["as_of"])
    c = o["cash"]
    s = c["safe"]
    ess = advisor.profile(o, o["transactions"])["essentials_ex_tax_cents"]
    # Maya's income is irregular: a two-month cushion of essentials (tax left out, it is set aside on its own).
    assert s["irregular"] and s["cushion_months"] == 2.0 and s["cushion_cents"] == 2 * ess
    assert c["cushion_cents"] == s["cushion_cents"] and c["cushion_months"] == s["cushion_months"]
    assert c["free_cents"] == s["cents"] == s["cash_cents"] - s["bills_cents"] - s["tax_cents"] - s["cushion_cents"]
    # A purchase bigger than what's safe, but smaller than cash after bills and tax, dips into the cushion: a stretch, said plainly.
    amount = s["cents"] + 50_000
    a = advisor.purchase(o, o["transactions"], amount)
    assert a["verdict"] == "stretch" and a["data"]["dips"]
    assert "cushion" in a["answer"]
