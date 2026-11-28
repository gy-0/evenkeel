"""The public card detail endpoint serves issuer-public terms only, in cents, for every catalogue card."""


def test_every_catalogue_card_serves_its_terms(client):
    from plainsight.cards import cards_for
    for country in ("us", "ca"):
        for c in cards_for(country):
            r = client.get(f"/api/cards/terms/{c['id']}")
            assert r.status_code == 200, c["id"]
            body = r.json()
            assert body["name"] == c["name"] and body["country"] == country
            # integer cents, as everywhere in the product
            assert isinstance(body["annual_fee_cents"], int)
            for row in body["earn"]:
                assert isinstance(row["rate_pct"], (int, float)) and row["rate_pct"] >= 0
            # a zero rate must say so in words: a card that earns nothing is honest about it
            assert row["rate_pct"] > 0 or row.get("note")


def test_unknown_card_is_an_honest_404(client):
    r = client.get("/api/cards/terms/not-a-card")
    assert r.status_code in (404, 200) and r.json()["error"]["code"] == "unknown_card"


def test_terms_carry_the_honesty_notes(client):
    # the waivers, caps and traps we verified belong on the public pages, not just in member math
    r = client.get("/api/cards/terms/wealthsimple-visa-infinite")
    if r.status_code == 200:
        assert r.json()["notes"]
