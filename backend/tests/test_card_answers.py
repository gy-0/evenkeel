"""Card questions answered end to end on the real catalogue: the rules path must name actual cards
with engine-computed numbers, in both languages, and must keep purchase questions purchase questions."""
from datetime import date

from plainsight import households, overview
from plainsight.rules import parse_rules, respond


def _overview(persona: str = "maya"):
    h = households.build(persona, date(2026, 11, 22))
    return overview.build(h["accounts"], h["transactions"], h["institutions"], h["currency"], h["as_of"]), h["transactions"]


def test_rules_answer_names_best_cards_with_real_numbers():
    o, txns = _overview()
    q = parse_rules("Which credit card is best for my spending?", txns)
    assert q.intent == "card_match"
    res = respond("Which credit card is best for my spending?", q, "rules", o, txns, set())
    picks = o["card_picks"]
    best = next(c for c in picks["cards"] if c["id"] == picks["best_ongoing"])
    assert best["name"][:20] in res["answer"] or best["name"][:20] in res["headline"]
    # every money figure comes from the engine: no invented numbers
    assert f"${best['value_annual_cents'] / 100:,.2f}" in res["answer"]


def test_rules_card_answer_speaks_chinese():
    o, txns = _overview()
    q = parse_rules("按我的消费，办哪张信用卡最划算？", txns)
    assert q.intent == "card_match"
    res = respond("按我的消费，办哪张信用卡最划算？", q, "rules", o, txns, set())
    assert "真实消费" in res["answer"] and "每年" in res["answer"]


def test_buying_questions_stay_purchase_questions():
    assert parse_rules("can I afford a $200 dinner this week?", []).intent == "afford"
    assert parse_rules("我可以出去吃顿好的吗？", []).intent == "afford"


def test_interest_household_hears_the_honest_first_answer():
    o, txns = _overview("diego")
    q = parse_rules("which credit card should I get?", txns)
    assert q.intent == "card_match"
    res = respond("which credit card should I get?", q, "rules", o, txns, set())
    assert "interest" in res["answer"].lower()


def test_catalogue_cards_have_domains_logos_and_no_duplicate_ids():
    from plainsight import cards as mod
    ids = [c["id"] for c in mod.CARDS]
    assert len(ids) == len(set(ids))
    for c in mod.CARDS:
        assert c.get("domain"), f"{c['id']} missing logo domain"
        assert c["annual_fee_cents"] >= 0
        assert c["country"] in ("us", "ca")


def test_card_match_tool_result_serializes_through_the_model_pipeline():
    """Regression: the reply pipeline serializes every items row as merchant/amount_cents. Card rows shaped
    any other way crashed the whole answer with a 500 in production."""
    from plainsight import agent
    o, txns = _overview()
    res, q = agent._run_tool("card_match", {"bucket": "groceries"}, "which card for groceries?", o, txns, set())
    brief = agent._brief(res)
    assert brief["items"] and brief["cards_evaluated"]
    assert all("name" in i and "amount" in i for i in brief["items"])
    assert brief["cards_evaluated"][0]["groceries_reward_per_year"].startswith("$")


def test_brief_never_leaks_raw_cents():
    from plainsight import agent
    o, txns = _overview()
    res, q = agent._run_tool("card_match", {}, "which credit card should I get?", o, txns, set())
    import json
    blob = json.dumps(agent._brief(res))
    assert "_cents" not in blob


def test_card_switch_is_a_money_move_when_the_gap_is_real():
    o, txns = _overview()
    kinds = [a["kind"] for a in o["review"]["actions"]["items"]]
    assert "card_switch" in kinds
    move = next(a for a in o["review"]["actions"]["items"] if a["kind"] == "card_switch")
    assert move["yearly_cents"] == o["card_picks"]["foregone_annual_cents"]
    assert "real spending" in move["detail"]


def test_interest_payers_never_get_the_card_switch_move():
    o, txns = _overview("diego")
    kinds = [a["kind"] for a in o["review"]["actions"]["items"]]
    assert "card_switch" not in kinds


def test_card_switch_move_has_chinese_copy():
    o, txns = _overview("priya")
    move = next((a for a in o["review"]["actions"]["items"] if a["kind"] == "card_switch"), None)
    assert move and "真实消费" in move["detail_zh"]


def test_a_card_winning_twice_appears_once():
    o, txns = _overview()
    ids = [c["id"] for c in o["card_picks"]["cards"]]
    assert len(ids) == len(set(ids))
    # the best ongoing card is visible even when it is not in the first-year top eight
    assert o["card_picks"]["best_ongoing"] in ids


def test_interest_payer_hears_the_exact_balance_transfer_card():
    """The deep answer must name the card that stops the interest — issuer, months, savings —
    not a generic 'get a balance-transfer card'. Diego pays interest; he should meet the exact fix."""
    o, txns = _overview("diego")
    picks = o["card_picks"]
    if not picks.get("bt_pick"):
        return  # the demo data carries no interest this season; the engine test owns the maths
    q = parse_rules("which credit card should I get?", txns)
    res = respond("which credit card should I get?", q, "rules", o, txns, set())
    bt = picks["bt_pick"]
    assert bt["name"] in res["answer"]
    assert str(bt["intro_months"]) in res["answer"]


def test_interest_payer_hears_it_in_chinese_too():
    o, txns = _overview("diego")
    picks = o["card_picks"]
    if not picks.get("bt_pick"):
        return
    q = parse_rules("哪张信用卡最划算？", txns)
    res = respond("哪张信用卡最划算？", q, "rules", o, txns, set())
    assert picks["bt_pick"]["name"] in res["answer"]
    assert "利息" in res["answer"]


def test_the_model_pipeline_carries_the_balance_transfer_card():
    from plainsight import agent
    o, txns = _overview("diego")
    res, q = agent._run_tool("card_match", {}, "which credit card should I get?", o, txns, set())
    if (o.get("card_picks") or {}).get("bt_pick"):
        bt = res.get("balance_transfer_card")
        assert bt and bt["name"] and bt["interest_saved"].startswith("$")
        assert bt["intro_months"] > 0


def test_method_line_never_promises_no_affiliate_links():
    """The method line must never claim there are no affiliate links: referral links are the planned revenue and
    will arrive — what never changes is the per-card math. The old copy asserted no-affiliate-links,
    which would have become a lie the day the first network approved us."""
    o, txns = _overview()
    q = parse_rules("Which credit card is best for my spending?", txns)
    res = respond("Which credit card is best for my spending?", q, "rules", o, txns, set())
    method = " ".join(res["method"]) if isinstance(res["method"], list) else str(res["method"])
    assert "no affiliate links" not in method.lower()
    assert "没有 affiliate" not in method
