"""The one place cents and dates become text (ADR-007, ADR-011)."""
from datetime import date

from plainsight import explain


def test_money_places():
    assert explain.money(123456) == "$1,234.56"
    assert explain.money(120000) == "$1,200"                       # auto: no cents when there are none
    assert explain.money(120000, places="cents") == "$1,200.00"
    assert explain.money(123450, places="whole") == "$1,235"        # half up
    assert explain.money(-5000, "CAD") == "−C$50"           # the typographic minus, as on every screen
    assert explain.money(1200, "EUR") == "EUR 12"


def test_day_in_both_languages():
    d = date(2026, 11, 3)
    assert explain.day(d) == "Nov 3"
    assert explain.day("2026-11-03") == "Nov 3"                     # an ISO string is read the same way
    assert explain.day(d, zh=True) == "11月3日"
    assert explain.day(d, year=True) == "Nov 3, 2026"
    assert explain.day(d, zh=True, year=True) == "2026年11月3日"


def test_month_in_both_languages():
    assert explain.month(date(2026, 11, 20)) == "November 2026"
    assert explain.month("2026-11") == "November 2026"              # the cash-flow rows' month key
    assert explain.month("2026-11", short=True) == "Nov 2026"
    assert explain.month(date(2026, 1, 1), zh=True) == "2026年1月"
