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
            # Facts never mutate on the wire: every English key travels verbatim. The Chinese note_zh is
            # a parallel translation of the same public fine print — present wherever the English note is.
            for wire, fact in zip(row["earn"], source[row["id"]]["earn"]):
                zh_keys = {"note_zh"}
                assert {k: v for k, v in wire.items() if k not in zh_keys} == fact
                if fact.get("note"):
                    assert wire.get("note_zh"), f"{row['id']}/{fact['bucket']}: English note without a Chinese one"
                else:
                    assert "note_zh" not in wire
            assert row["base_rate_pct"] == source[row["id"]]["base_rate_pct"]
            assert "apply_url" not in row and "referral_url" not in row
    assert client.get("/api/cards/wallet/unknown").status_code == 404
