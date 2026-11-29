from datetime import date

from fastapi.testclient import TestClient

from plainsight.app import app

client = TestClient(app)


def test_demo_and_errors():
    assert client.get("/api/health").json()["ok"]
    r = client.post("/api/overview", json={"source": "demo", "persona_id": "maya"})
    assert r.status_code == 200 and r.json()["cash"]["safe"]["cents"] is not None
    r = client.post("/api/overview", json={"source": "csv", "csv_text": "hello"})
    assert r.status_code == 422 and r.json()["error"]["code"] == "csv_invalid"

def test_csv_account_links_to_its_institution():
    # The sidebar sums accounts per institution: an account without institution_id falls out of every
    # group and the "CSV import" chip reads $0 even when the import carries a balance.
    from plainsight import csvimport, synthetic

    txns = synthetic.generate("diego", date(2026, 11, 15))
    r = client.post("/api/overview", json={"source": "csv", "csv_text": csvimport.sample_csv(txns)})
    assert r.status_code == 200
    body = r.json()
    acct = body["accounts"][0]
    assert acct["institution_id"] == "csv"
    assert acct["institution_id"] in {i["id"] for i in body["institutions"]}
    assert acct["balance_cents"] > 0
    r = client.post("/api/overview", json={"source": "demo", "persona_id": "nobody"})
    assert r.status_code == 400
    assert client.post("/api/analyze", json={"source": "demo", "persona_id": "maya"}).status_code in (404, 405)   # retired (owner, 2026-11-28)


def test_evals():
    e = client.get("/api/evals").json()
    assert e["explanations"]["rate"] == 1.0


def test_settings_come_from_one_list(monkeypatch):
    """ADR-006: config.get reads only names in config.SETTINGS; a typo fails loudly; the former EVENKEEL_* names
    (unused in production since the rename) are not read."""
    import pytest
    from plainsight import config
    monkeypatch.delenv("PLAINSIGHT_SEAL_KEY", raising=False)
    monkeypatch.setenv("EVENKEEL_SEAL_KEY", "old")
    assert config.get("PLAINSIGHT_SEAL_KEY") is None
    monkeypatch.setenv("PLAINSIGHT_SEAL_KEY", "new")
    assert config.get("PLAINSIGHT_SEAL_KEY") == "new"
    with pytest.raises(KeyError):
        config.get("PLAINSIGHT_SEAL_KYE")


def test_demo_ask_examples_are_live_deterministic_outputs():
    for lang, first_question in [("en", "Should I spend $200 on dinner this week?"), ("zh", "这周花 200 刀吃顿晚饭，你建议吗？")]:
        r = client.get(f"/api/demo_ask_examples/maya?lang={lang}")
        assert r.status_code == 200
        d = r.json()
        assert set(d) == {"as_of", "currency", "examples"}
        assert len(d["examples"]) == 4
        assert d["examples"][0]["q"] == first_question
        assert all(e["answer"] for e in d["examples"])
        # Memory turns have no numbers to show; the calculational ones always carry their facts.
        calcs = [e for e in d["examples"] if e["q"].lower()[:8] not in ("remember",) and not e["q"].startswith("记住")]
        assert all(e["headline"] and len(e["facts"]) >= 3 for e in calcs)
        assert all("usual" not in value and "通常" not in value for e in calcs for _, value in e["facts"])
        # The memory example proposes, never silently saves.
        memo = next((e for e in d["examples"] if "confirm" in e["answer"] or "确认" in e["answer"]), None)
        assert memo, "a remember example must ask for confirmation"
        assert "transactions" not in d
    assert client.get("/api/demo_ask_examples/nobody").status_code == 404


def test_demo_hero_snapshot_is_small_truthful_and_signed():
    r = client.get("/api/demo_snapshot/maya")
    assert r.status_code == 200
    d = r.json()
    assert set(d) == {"as_of", "currency", "net_cents", "safe_cents", "due_30_cents", "subscriptions_monthly_cents", "accounts",
                      "forecast_low_cents", "forecast_low_date", "paycheck_cents", "paycheck_schedule", "subscriptions"}
    assert len(d["accounts"]) == 6 and "transactions" not in d
    assert sum(a["cents"] for a in d["accounts"]) == d["net_cents"]
    assert next(a for a in d["accounts"] if a["name"] == "Blue Cash Preferred")["cents"] < 0
    assert d["subscriptions_monthly_cents"] == 12796
    assert d["forecast_low_cents"] > 0 and d["paycheck_cents"] > 0
    assert len(d["subscriptions"]) == 3 and all(s["amount_cents"] > 0 for s in d["subscriptions"])
    assert d["safe_cents"] >= 0
    assert client.get("/api/demo_snapshot/nobody").status_code == 404


def test_csv_errors_come_in_chinese_too():
    r = client.post("/api/overview", json={"source": "csv", "csv_text": "hello"})
    err = r.json()["error"]
    assert r.status_code == 422 and err["code"] == "csv_invalid"
    assert err["message"].startswith("This doesn't look like")
    assert err["message_zh"] == "这看起来不像银行的交易记录导出文件。"
    assert len(err["details_zh"]) == len(err["details"])
    assert all(any("一" <= c <= "鿿" for c in d) for d in err["details_zh"])


def test_csv_row_problems_are_translated():
    from plainsight import csvimport
    rows = "Date,Description,Amount\n" + "\n".join(f"2026-01-{d:02d},Coffee {d},-4.50" for d in range(1, 21)) + "\nnot-a-date,Bad,-1\n"
    _, notes, meta = csvimport.parse(rows)
    assert notes and notes[0].startswith("Skipped 1 row")
    assert meta["notes_zh"][0].startswith("跳过了 1 行") and "第 22 行" in meta["notes_zh"][0]
