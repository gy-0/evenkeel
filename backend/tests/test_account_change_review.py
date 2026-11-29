from datetime import date

from plainsight import money, overview


def test_replay_coverage_is_per_account_native_currency_and_posted_only():
    def bank_account(aid, currency, current):
        return {"account_id": aid, "name": aid, "type": "depository", "subtype": "checking",
                "balances": {"iso_currency_code": currency, "current": current}}

    def charge(aid, day, pending=False):
        return {"transaction_id": aid + str(day), "account_id": aid, "date": f"2026-11-{day:02}",
                "name": "Coffee", "amount": 1.25, "pending": pending}

    accounts, txns = money.from_plaid({"accounts": [bank_account("us", "USD", 0), bank_account("ca", "CAD", 10),
                                                    bank_account("unknown", "USD", None)]},
                                      [charge("ca", 1, True), charge("ca", 2), charge("ca", 3),
                                       charge("us", 3), charge("unknown", 3)])
    o = overview.build(accounts, txns, [], "USD", date(2026, 11, 4))
    b = o["balances"]
    assert b["days"] == ["2026-11-02", "2026-11-03", "2026-11-04"]
    assert b["review_from"] == {"ca": "2026-11-02", "us": "2026-11-03"}
    assert b["series"]["ca"] == [1125, 1000, 1000]
    assert o["net_worth"]["daily"] == [{"date": d, "net_cents": 0} for d in b["days"][1:]]
