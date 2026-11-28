"""The weekly digest renderer: every number it writes must come straight out of the overview."""
from datetime import date, timedelta

from plainsight import digest, households, money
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
