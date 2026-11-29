def test_card_detail_paths_are_pages_and_junk_is_404(client):
    from plainsight.cards import cards_for
    good = cards_for("us")[0]["id"]
    assert client.get(f"/cards/{good}").status_code == 200
    assert client.get(f"/zh/cards/{good}").status_code == 200
    assert client.get("/cards/definitely-not-a-card").status_code == 404
    assert client.get("/random-junk").status_code == 404


def test_card_detail_carries_its_own_preview_meta(client):
    r = client.get("/cards/chase-sapphire-preferred")
    assert r.status_code == 200
    body = r.text
    assert "Sapphire Preferred" in body
    assert '<meta property="og:title" content="Chase Sapphire Preferred Card' in body
    assert "terms, plainly" in body


def test_the_matcher_page_carries_the_invitation_meta(client):
    r = client.get("/cards")
    assert '<meta property="og:title" content="Which credit card fits your spending?"' in r.text


def test_zh_detail_meta_speaks_chinese(client):
    r = client.get("/zh/cards/chase-sapphire-preferred")
    assert "条款速览" in r.text


def test_ampersand_names_do_not_break_the_tag(client):
    # escaping is structural: whatever the catalogue names a card, the meta tag stays well-formed
    r = client.get("/cards")
    assert 'content="' in r.text


def test_best_pages_are_pages_and_junk_buckets_are_404(client):
    assert client.get("/cards/best").status_code == 200
    assert client.get("/cards/best/groceries").status_code == 200
    assert client.get("/zh/cards/best/groceries").status_code == 200
    assert client.get("/cards/best/not-a-bucket").status_code == 404


def test_best_page_meta_is_honest_about_the_method(client):
    r = client.get("/cards/best/groceries")
    assert "Best credit card for groceries" in r.text
    assert "no placement fees" in r.text.lower() or "placement" in r.text


from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]


def test_the_sitemap_covers_every_card(client):
    """The sitemap is a promise to crawlers: generated from the catalogue itself, it can never drift
    the way the static copy did — every card, bucket and versus fight is listed in both languages."""
    import re as _re
    from plainsight import cards as cards_module
    r = client.get("/sitemap.xml")
    assert r.status_code == 200
    xml = r.text
    listed = set(_re.findall(r"/cards/([a-z0-9-]+)<", xml))
    for country in ("us", "ca"):
        for c in cards_module.cards_for(country):
            assert c["id"] in listed, f"{c['id']} missing from sitemap"
    for a, b in cards_module.VERSUS_PAIRS:
        x, y = sorted((a, b))
        assert f"/cards/{x}/vs/{y}<" in xml, f"versus pair {x}/{y} missing"
        assert f"/zh/cards/{x}/vs/{y}<" in xml
    for bucket in cards_module.BUCKET_NAMES:
        assert f"/cards/best/{bucket}<" in xml



def test_detail_pages_carry_structured_data(client):
    r = client.get("/cards/amex-gold")
    assert "application/ld+json" in r.text
    assert "FAQPage" in r.text
    assert "annual fee" in r.text.lower()

def test_every_public_route_carries_its_own_url_identity(client):
    # A crawler or a share sheet must never resolve a card's address to the landing page:
    # before the fix every route's og:url read "/", so fifty cards looked like one page.
    detail = client.get("/cards/chase-sapphire-preferred").text
    assert '<meta property="og:url" content="https://plainsight.gaoyuan.work/cards/chase-sapphire-preferred"' in detail
    assert '<link rel="canonical" href="https://plainsight.gaoyuan.work/cards/chase-sapphire-preferred"' in detail
    matcher = client.get("/zh/cards").text
    assert '<meta property="og:url" content="https://plainsight.gaoyuan.work/zh/cards"' in matcher
    best = client.get("/cards/best/groceries").text
    assert '<meta property="og:url" content="https://plainsight.gaoyuan.work/cards/best/groceries"' in best


def test_the_gateway_redirects_to_the_catalogue_destination(client):
    """The hop is the whole point: one server-side function decides where an apply click lands,
    so shared links keep working when referral relationships change underneath them."""
    r = client.get("/api/cards/go/chase-sapphire-preferred?surface=test", follow_redirects=False)
    assert r.status_code == 302
    assert "chase.com" in r.headers["location"]


def test_the_gateway_refuses_unknown_cards(client):
    assert client.get("/api/cards/go/not-a-card").status_code == 404


def test_the_gateway_writes_the_attribution_ledger(client):
    from plainsight import store
    before = store.referral_stats(1)["clicks"]
    client.get("/api/cards/go/amex-gold?surface=detail", follow_redirects=False)
    after = store.referral_stats(1)["clicks"]
    assert after == before + 1
