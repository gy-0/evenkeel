"""Card moments: timing must be honest — real deadlines, real gaps, and never more urgent than the truth."""
from datetime import date

from plainsight import cardmoments


def _overview(welcome=None, foregone=0, interest=0):
    best = {"id": "some-card", "name": "Some Card", "welcome": welcome, "welcome_bonus_cents": (welcome or {}).get("bonus_cents", 0)}
    return {
        "currency": "USD",
        "card_picks": {"cards": [best], "foregone_annual_cents": foregone},
        "credit": {"interest_ytd_cents": interest},
    }


def test_an_expiring_offer_becomes_a_moment():
    o = _overview(welcome={"bonus_cents": 60000, "expires": "2026-12-20"})
    ms = cardmoments.moments(o, as_of=date(2026, 11, 29))
    exp = [m for m in ms if m["kind"] == "expiring_bonus"]
    assert exp and exp[0]["days_left"] == 21
    assert "$600" in exp[0]["title_en"]


def test_no_deadline_no_urgency():
    """Urgency is only honest when the issuer printed a deadline; an offer without one never becomes one."""
    o = _overview(welcome={"bonus_cents": 60000})
    ms = cardmoments.moments(o, as_of=date(2026, 11, 29))
    assert not [m for m in ms if m["kind"] == "expiring_bonus"]


def test_a_passed_deadline_never_comes_back():
    o = _overview(welcome={"bonus_cents": 60000, "expires": "2026-11-01"})
    ms = cardmoments.moments(o, as_of=date(2026, 11, 29))
    assert not [m for m in ms if m["kind"] == "expiring_bonus"]


def test_the_foregone_gap_is_a_moment_but_not_over_interest():
    """A household paying card interest hears about interest first — rewards timing stays silent."""
    ms = cardmoments.moments(_overview(foregone=40000, interest=30000), as_of=date(2026, 11, 29))
    assert not [m for m in ms if m["kind"] == "foregone"]
    ms2 = cardmoments.moments(_overview(foregone=40000, interest=0), as_of=date(2026, 11, 29))
    assert [m for m in ms2 if m["kind"] == "foregone"]


def test_small_gaps_are_not_moments():
    ms = cardmoments.moments(_overview(foregone=5000), as_of=date(2026, 11, 29))
    assert not [m for m in ms if m["kind"] == "foregone"]


def test_every_moment_is_bilingual():
    ms = cardmoments.moments(_overview(welcome={"bonus_cents": 60000, "expires": "2026-12-20"}, foregone=40000), as_of=date(2026, 11, 29))
    for m in ms:
        assert m["title_en"] and m["title_zh"]
    assert len(ms) <= 2


def test_the_interest_truth_speaks_first_and_replaces_reward_moments():
    """M3: a household paying interest hears the truth about it — the moment we don't sell."""
    o = _overview(foregone=40000, interest=30000)
    ms = cardmoments.moments(o, as_of=date(2026, 11, 29))
    assert ms and ms[0]["kind"] == "interest_first"
    assert "$300" in ms[0]["title_en"]
    assert "利息" in ms[0]["title_zh"]
    # and it remembers the future reward value
    assert "$400" in ms[0]["detail_en"]


def test_trivial_interest_does_not_trigger_the_truth():
    ms = cardmoments.moments(_overview(foregone=40000, interest=1000), as_of=date(2026, 11, 29))
    assert not [m for m in ms if m["kind"] == "interest_first"]


def test_the_foregone_moment_names_the_card_whose_gap_it_is():
    """The gap is the best ongoing card over a flat 1% card; a first-year winner (big welcome bonus) must not
    borrow that number. Seen on Maya's demo: the banner named one card with another card's $1,246.61."""
    year1 = {"id": "bonus-card", "name": "Bonus Card", "welcome": {}, "welcome_bonus_cents": 105000}
    steady = {"id": "steady-card", "name": "Steady Card", "welcome": {}, "welcome_bonus_cents": 0}
    o = {"currency": "USD", "credit": {"interest_ytd_cents": 0},
         "card_picks": {"cards": [year1, steady], "foregone_annual_cents": 124661, "best_year1": "bonus-card", "best_ongoing": "steady-card"}}
    m = next(m for m in cardmoments.moments(o, as_of=date(2026, 12, 3)) if m["kind"] == "foregone")
    assert m["card_id"] == "steady-card"
    assert "Steady Card" in m["detail_en"] and "Steady Card" in m["detail_zh"]
    assert "Bonus Card" not in m["detail_en"]
