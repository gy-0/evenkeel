def test_card_detail_paths_are_pages_and_junk_is_404(client):
    from plainsight.cards import cards_for
    good = cards_for("us")[0]["id"]
    assert client.get(f"/cards/{good}").status_code == 200
    assert client.get(f"/zh/cards/{good}").status_code == 200
    assert client.get("/cards/definitely-not-a-card").status_code == 404
    assert client.get("/random-junk").status_code == 404
