"""Only public earn terms travel over the wire; owned cards and purchase amounts stay local."""
from plainsight.cards import cards_for


def test_wallet_catalogue_is_market_scoped_and_has_no_apply_destination(client):
    for market in ("us", "ca"):
        response = client.get(f"/api/cards/wallet/{market}")
        assert response.status_code == 200
        rows = response.json()
        source = {c["id"]: c for c in cards_for(market)}
        assert {c["id"] for c in rows} == source.keys()
        for row in rows:
            assert row["earn"] == source[row["id"]]["earn"]
            assert row["base_rate_pct"] == source[row["id"]]["base_rate_pct"]
            assert "apply_url" not in row and "referral_url" not in row
    assert client.get("/api/cards/wallet/unknown").status_code == 404
