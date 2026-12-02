"""The demo's subscription price rise must be visible on every day of the month. The alert needs two charges at the
new price; the demo used to raise the price for "this calendar month and last", so before the billing day (the 6th
for Maya's Netflix) only one new charge existed and the leak, the Months drain row and the Chinese brief vanished."""

from datetime import date, timedelta

from plainsight import households, money


def _netflix(as_of: date) -> dict:
    b = households.build("maya", as_of)
    found = [r for r in money.recurring(b["transactions"], as_of) if "netflix" in r["merchant"].lower()]
    assert found, f"no Netflix series on {as_of}"
    return found[0]


def test_netflix_price_rise_is_seen_on_every_day_of_a_month():
    start = date(2026, 12, 1)
    for i in range(31):
        day = start + timedelta(days=i)
        pc = _netflix(day)["price_change"]
        assert pc, f"price rise missing on {day}"
        assert (pc["from_cents"], pc["to_cents"]) == (1549, 1799)


def test_the_rise_also_holds_across_a_year_boundary():
    for day in (date(2027, 1, 1), date(2027, 1, 5), date(2027, 1, 6), date(2027, 1, 31)):
        assert _netflix(day)["price_change"], f"price rise missing on {day}"
