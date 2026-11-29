import csv
import io
from zipfile import ZipFile

from sqlalchemy import select, update

from plainsight import statement_check, store
from tests.fakes import fake_plaid, sign_in

URL = "/api/me/statement-check"


def test_explicit_scoped_reference_lifecycle(client, monkeypatch):
    fake_plaid(monkeypatch)
    assert client.get(URL, params={"month": "2025-11"}).status_code == 401
    owner = sign_in(client)
    client.post(
        "/api/me/connect", json={"institution_id": "ins_109508"}
    ).raise_for_status()
    read = lambda: client.get(URL, params={"month": "2025-11"}).json()  # noqa: E731
    b = read()["accounts"][0]
    key = {k: b[k] for k in ("item_id", "account_id", "currency")} | {
        "day": "2025-11-30"
    }
    put = lambda **kw: client.put(URL, json={**key, "cents": -3200000001, **kw})  # noqa: E731
    assert put().status_code == 200
    assert [{k: v for k, v in r.items() if k != "result"} for r in read()["refs"]] == [
        {**key, "cents": -3200000001}
    ]
    assert put(cents=0).status_code == 200 and read()["refs"][0]["cents"] == 0
    assert client.get(URL, params={"month": "2025-10"}).json()["refs"] == []
    for args in (
        {"day": "2025-02-30"},
        {"day": "2099-01-01"},
        {"currency": "CAD"},
        {"account_id": "other"},
        {"cents": 1.5},
        {"cents": True},
    ):
        assert put(**args).status_code in (400, 404, 422)
    assert (
        client.request("DELETE", URL, json=key).status_code == 200
        and read()["refs"] == []
    )
    assert put().status_code == 200
    other = sign_in(client)
    assert read() == {"accounts": [], "refs": []} and put().status_code == 404
    assert client.request("DELETE", URL, json=key).status_code == 200
    assert len(store.all_(select(store.statement_refs))) == 1
    store.delete_user(other)
    store.delete_user(owner)
    assert not store.all_(select(store.statement_refs))


def test_paid_download_contains_only_owners_explicit_statement_checks(client, monkeypatch):
    fake_plaid(monkeypatch)
    sign_in(client, plan="plus")
    client.post("/api/me/connect", json={"institution_id":"ins_109508"}).raise_for_status()
    checking = client.get(URL, params={"month":"2025-11"}).json()["accounts"][0]
    key = {k: checking[k] for k in ("item_id", "account_id", "currency")}
    client.put(URL, json={**key, "day":"2025-11-11", "cents":-12345}).raise_for_status()
    def records():
        response = client.get("/api/me/month-close/export?month=2025-11")
        response.raise_for_status()
        with ZipFile(io.BytesIO(response.content)) as z:
            if "statement-checks.csv" not in z.namelist():
                return []
            return list(csv.DictReader(io.StringIO(z.read("statement-checks.csv").decode("utf-8-sig"))))
    rows = records()
    assert len(rows) == 1 and rows[0]["statement_cents"] == "-12345" and checking["item_id"] not in str(rows)
    sign_in(client, plan="plus")
    assert records() == []


def test_projection_for_member_export_and_screen(client, monkeypatch):
    fake_plaid(monkeypatch)
    uid = sign_in(client)
    client.post(
        "/api/me/connect", json={"institution_id": "ins_109508"}
    ).raise_for_status()
    b = client.get(URL, params={"month": "2025-11"}).json()["accounts"][0]
    i = store.items
    raw = store.one(select(i).where(i.c.id == b["item_id"]))["accounts"]
    raw["accounts"][0]["name"] = "Checking " + b["account_id"] + " 0001"
    store.run(update(i).where(i.c.id == b["item_id"]).values(accounts=raw))
    key = {k: b[k] for k in ("item_id", "account_id", "currency")}
    aid = b["account_id"]
    day = "2025-11-10"
    o = {
        "member": {"id": uid},
        "source": {"kind": "account"},
        "as_of": day,
        "institutions": [{"id": b["institution_id"]}],
        "accounts": [
            {
                "id": aid,
                "institution_id": b["institution_id"],
                "currency": "USD",
                "group": "cash",
            }
        ],
        "balances": {"days": [day], "series": {aid: [100]}, "review_from": {aid: day}},
    }
    monkeypatch.setattr(statement_check.me, "build", lambda u: o)
    result = client.put(URL, json={**key, "day": day, "cents": 99}).json()["refs"][0][
        "result"
    ]
    export = lambda: statement_check.export_rows(uid, "2025-11", o)  # noqa: E731
    assert export() == [result]
    assert (
        result["comparison"] == "difference"
        and result["variance_cents"] == -1
        and result["estimate_cents"] == 100
    )
    assert (
        "Checking" in result["account_name"]
        and "0001" not in result["account_name"]
        and aid not in str(result)
    )
    assert statement_check.export_rows("another", "2025-11", o) == []
    o["balances"]["series"][aid] = [99]
    assert export()[0]["comparison"] == "matches_estimate"
    o["institutions"][0]["possible_overlap"] = True
    assert (
        export()[0]["comparison"] == "possible_overlap"
        and export()[0]["estimate_cents"] is None
    )
    o["institutions"][0].pop("possible_overlap")
    store.run(
        update(i).where(i.c.id == b["item_id"]).values(synced_at=store.now() - 86401)
    )
    assert (
        export()[0]["comparison"] == "unavailable"
        and export()[0]["variance_cents"] is None
    )


def test_unlink_removes_statement_references(client, monkeypatch):
    fake_plaid(monkeypatch)
    sign_in(client)
    client.post(
        "/api/me/connect", json={"institution_id": "ins_109508"}
    ).raise_for_status()
    r = client.get(URL, params={"month": "2025-11"})
    assert "no-store" in r.headers["cache-control"]
    b = r.json()["accounts"][0]
    client.put(URL, json={**b, "day": "2025-11-10", "cents": 1201}).raise_for_status()
    client.delete("/api/me/items/" + b["item_id"]).raise_for_status()
    assert not store.all_(select(store.statement_refs))
