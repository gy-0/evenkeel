"""WeChat Pay import: synthetic .xlsx fixtures only. No real bill, merchant or order number ever enters this file."""
from __future__ import annotations

import base64
import io
import json
import re
import zipfile
from datetime import datetime, timedelta
from xml.sax.saxutils import escape

import pytest

from plainsight import ai, wechatimport as wi


@pytest.fixture(autouse=True)
def clear_category_cache():
    wi.clear_cache()
    yield
    wi.clear_cache()


HEADER = ["交易时间", "交易类型", "交易对方", "商品", "收/支", "金额(元)", "支付方式", "当前状态", "交易单号", "商户单号", "备注"]
META = [
    "微信支付账单明细",
    "微信昵称：[测试昵称]",
    "起始时间：[2025-11-30 00:00:00] 终止时间：[2026-11-30 12:39:03]",
    "导出类型：[全部账单]",
    "导出时间：[2026-11-30 12:39:03]",
    "共6笔记录",
    "收入：2笔 120.00元",
    "支出：2笔 50.00元",
    "中性交易：2笔 150.00元",
    "1. 充值/提现/理财通购买/零钱通存取/信用卡还款",
]


def _col(n: int) -> str:
    out = ""
    while n:
        n, rem = divmod(n - 1, 26)
        out = chr(65 + rem) + out
    return out


def _serial(when: datetime) -> float:
    return (when - datetime(1899, 12, 30)).total_seconds() / 86400


def build_xlsx(rows, meta=META, header=HEADER, inline=False) -> bytes:
    strings: list[str] = []
    index: dict[str, int] = {}

    def share(text: str) -> int:
        if text not in index:
            index[text] = len(strings)
            strings.append(text)
        return index[text]

    def cell(ref: str, value, numeric: bool = False) -> str:
        if value is None or value == "":
            return f'<c r="{ref}"/>'
        if numeric:
            return f'<c r="{ref}"><v>{value}</v></c>'
        if inline:
            return f'<c r="{ref}" t="inlineStr"><is><t xml:space="preserve">{escape(str(value))}</t></is></c>'
        return f'<c r="{ref}" t="s"><v>{share(str(value))}</v></c>'

    body = []
    number = 1
    for line in meta:
        body.append(f'<row r="{number}">{cell(f"A{number}", line)}</row>')
        number += 1
    body.append(f'<row r="{number}">' + "".join(cell(f"{_col(i)}{number}", name) for i, name in enumerate(header, 1)) + "</row>")
    number += 1
    for row in rows:
        cells = []
        for i, name in enumerate(header, 1):
            value = row.get(name, "")
            numeric = (name == "交易时间" and isinstance(value, datetime)) or \
                      (name.startswith("金额") and isinstance(value, (int, float))) or \
                      (name == "交易时间" and isinstance(value, str) and re.fullmatch(r"\d+(?:\.\d+)?", value) is not None)
            if isinstance(value, datetime):
                value = _serial(value)
            cells.append(cell(f"{_col(i)}{number}", value, numeric))
        body.append(f'<row r="{number}">{"".join(cells)}</row>')
        number += 1
    sheet = ('<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
             '<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetData>'
             + "".join(body) + "</sheetData></worksheet>")
    sst = ('<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
           f'<sst xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" count="{len(strings)}" uniqueCount="{len(strings)}">'
           + "".join(f'<si><t xml:space="preserve">{escape(s)}</t></si>' for s in strings) + "</sst>")
    workbook = ('<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
                '<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" '
                'xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">'
                '<sheets><sheet name="Sheet1" sheetId="1" r:id="rId1"/></sheets></workbook>')
    rels = ('<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
            '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">'
            '<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/>'
            '</Relationships>')
    content_types = ('<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
                     '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">'
                     '<Default Extension="xml" ContentType="application/xml"/>'
                     '<Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>'
                     '<Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>'
                     '<Override PartName="/xl/sharedStrings.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sharedStrings+xml"/>'
                     '</Types>')
    buf = io.BytesIO()
    with zipfile.ZipFile(buf, "w", zipfile.ZIP_DEFLATED) as z:
        z.writestr("[Content_Types].xml", content_types)
        z.writestr("_rels/.rels", '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"/>')
        z.writestr("xl/workbook.xml", workbook)
        z.writestr("xl/_rels/workbook.xml.rels", rels)
        z.writestr("xl/worksheets/sheet1.xml", sheet)
        z.writestr("xl/sharedStrings.xml", sst)
    return buf.getvalue()


def row(when=datetime(2026, 11, 1, 12, 0), kind="商户消费", party="测试商户", item="", direction="支出",
        amount="10.00", method="零钱", status="支付成功", order="WX1", merchant_order="", note=""):
    return {"交易时间": when, "交易类型": kind, "交易对方": party, "商品": item, "收/支": direction,
            "金额(元)": amount, "支付方式": method, "当前状态": status, "交易单号": order,
            "商户单号": merchant_order, "备注": note}


def sample_rows():
    return [
        row(datetime(2026, 11, 1, 12, 0), party="星巴克", item="咖啡", amount="30.00", order="WX001"),
        row(datetime(2026, 11, 2, 9, 0), party="测试超市", item="食品", amount="20.00", status="已全额退款", order="WX002"),
        row(datetime(2026, 11, 3, 10, 0), kind="测试超市-退款", party="测试超市", item="食品", direction="收入",
            amount="20.00", status="已退款", order="WX003"),
        row(datetime(2026, 11, 4, 11, 0), kind="转账", party="张三", direction="收入", amount="100.00", order="WX004"),
        row(datetime(2026, 11, 5, 12, 0), kind="信用卡还款", party="中国银行信用卡", direction="/", amount="100.00",
            method="中国银行储蓄卡(1720)", order="WX005"),
        row(datetime(2026, 11, 6, 13, 0), kind="零钱提现", party="招商银行", direction="/", amount="50.00",
            status="提现已到账", order="WX006"),
    ]


def test_parses_by_content_and_keeps_cny_with_timezone():
    st = wi.parse(build_xlsx(sample_rows()), use_llm=False)
    assert st.format == "wechat_pay" and st.currency == "CNY"
    assert st.raw_rows == 6 and len(st.entries) == 6 and st.skipped == 0
    first = next(e for e in st.entries if e.order_id == "WX001")
    assert first.occurred_at.utcoffset() == timedelta(hours=8)
    assert first.date.isoformat() == "2026-11-01"
    assert first.amount_cents == 3000 and first.signed_cents == -3000
    assert first.currency == "CNY"


def test_neutral_rows_never_enter_income_or_spending():
    st = wi.parse(build_xlsx(sample_rows()), use_llm=False)
    summary = st.summary()
    assert summary["income"]["cents"] == 10000
    assert summary["expense"]["cents"] == 5000
    assert summary["neutral"]["cents"] == 15000
    assert summary["neutral"]["kinds"]["card_payment"]["cents"] == 10000
    assert summary["neutral"]["kinds"]["transfer"]["cents"] == 5000
    assert summary["neutral"]["internal"] == {"count": 2, "cents": 15000}
    assert summary["neutral"]["own_account"] == {"count": 0, "cents": 0}
    assert summary["neutral"]["reversals"] == {"count": 0, "cents": 0}
    neutral = [e for e in st.entries if e.flow == "neutral"]
    assert {e.category for e in neutral} == {"TRANSFER_OUT"}
    assert all(e.signed_cents == 0 for e in neutral)


def test_refunds_are_not_income_and_net_against_spending():
    st = wi.parse(build_xlsx(sample_rows()), use_llm=False)
    summary = st.summary()
    refund = next(e for e in st.entries if e.order_id == "WX003")
    assert refund.flow == "refund" and refund.direction == "in"
    original = next(e for e in st.entries if e.order_id == "WX002")
    assert original.flow == "expense"
    assert summary["refund_in"]["cents"] == 2000
    assert summary["net_spending_cents"] == 3000
    assert summary["net_income_cents"] == 10000


def test_own_account_in_counterparty_is_an_internal_transfer():
    rows = [row(datetime(2026, 11, 1, 12, 0), kind="转账", party="哆啦A豆", direction="收入", amount="100.00", order="WX501")]
    st = wi.parse(build_xlsx(rows, meta=[]), use_llm=False)
    entry = st.entries[0]
    assert entry.own_account is True
    assert entry.flow == "neutral" and entry.direction == "internal"
    assert entry.neutral_kind == "transfer" and entry.category_source == "own_account"
    assert entry.book_direction == "in" and entry.signed_cents == 0
    assert st.summary()["income"]["cents"] == 0
    assert st.summary()["neutral"]["own_account"] == {"count": 1, "cents": 10000}


def test_own_account_in_item_beats_card_payment_classification():
    rows = [
        row(datetime(2026, 11, 1, 12, 0), kind="信用卡还款", party="中国银行信用卡", item="哆啦A豆 还款",
            direction="/", amount="200.00", order="WX502"),
        row(datetime(2026, 11, 2, 12, 0), kind="信用卡还款", party="哆啦A豆", direction="/", amount="300.00", order="WX503"),
    ]
    st = wi.parse(build_xlsx(rows, meta=[]), use_llm=False)
    assert all(e.own_account for e in st.entries)
    assert all(e.flow == "neutral" and e.neutral_kind == "transfer" for e in st.entries)
    assert st.summary()["neutral"]["kinds"]["card_payment"]["count"] == 0
    assert st.summary()["neutral"]["internal"]["count"] == 2
    assert st.summary()["neutral"]["own_account"]["count"] == 0


def test_own_account_refund_stays_neutral_and_does_not_reduce_income():
    rows = [
        row(datetime(2026, 11, 1, 12, 0), kind="哆啦A豆-退款", party="哆啦A豆", direction="收入", amount="50.00",
            order="WX504"),
    ]
    st = wi.parse(build_xlsx(rows, meta=[]), use_llm=False)
    entry = st.entries[0]
    assert entry.own_account is True
    assert entry.flow == "neutral" and entry.neutral_kind == "transfer"
    assert st.summary()["refund_in"]["cents"] == 0
    assert st.summary()["neutral"]["own_account"] == {"count": 1, "cents": 5000}


def test_masked_own_account_name_in_a_real_export_is_an_internal_transfer():
    # WeChat masks counterparties in the exported bill: the second account arrives as "*豆", not its full name.
    rows = [row(datetime(2026, 11, 1, 12, 0), kind="转账", party="*豆", direction="收入", amount="100.00", order="WX507")]
    st = wi.parse(build_xlsx(rows, meta=[]), use_llm=False)
    entry = st.entries[0]
    assert entry.own_account is True
    assert entry.flow == "neutral" and entry.neutral_kind == "transfer"
    assert st.summary()["income"]["cents"] == 0
    assert st.summary()["neutral"]["own_account"] == {"count": 1, "cents": 10000}


def test_normal_merchant_is_not_misjudged_as_an_own_account():
    rows = [row(datetime(2026, 11, 1, 12, 0), party="测试超市", item="食品", amount="20.00", order="WX505")]
    st = wi.parse(build_xlsx(rows, meta=[]), use_llm=False)
    entry = st.entries[0]
    assert entry.own_account is False
    assert entry.flow == "expense" and st.summary()["expense"]["cents"] == 2000


def test_own_account_still_reconciles_with_the_files_own_totals():
    meta = [
        "共2笔记录",
        "收入：1笔 100.00元",
        "支出：1笔 20.00元",
        "中性交易：0笔 0.00元",
    ]
    rows = [
        row(datetime(2026, 11, 1, 12, 0), kind="转账", party="哆啦A豆", direction="收入", amount="100.00", order="WX506"),
        row(datetime(2026, 11, 2, 12, 0), party="测试超市", item="食品", amount="20.00", order="WX507"),
    ]
    st = wi.parse(build_xlsx(rows, meta=meta), use_llm=False)
    assert st.checks["income"]["matches"] is True
    assert st.checks["expense"]["matches"] is True
    assert st.checks["neutral"]["matches"] is True
    assert st.summary()["income"]["cents"] == 0 and st.summary()["neutral"]["own_account"]["cents"] == 10000


def test_file_own_counts_and_totals_are_checked():
    st = wi.parse(build_xlsx(sample_rows()), use_llm=False)
    assert st.checks["count"] == {"declared": 6, "parsed": 6, "matches": True}
    assert st.checks["income"]["matches"] and st.checks["expense"]["matches"] and st.checks["neutral"]["matches"]
    assert st.period_start.isoformat() == "2025-11-30"
    assert st.period_end.isoformat() == "2026-11-30"


def test_mismatched_metadata_is_reported_not_fatal():
    meta = [line.replace("共6笔记录", "共7笔记录") for line in META]
    st = wi.parse(build_xlsx(sample_rows(), meta=meta), use_llm=False)
    assert st.checks["count"]["matches"] is False
    assert any("row count differs" in note for note in st.notes)


def test_header_can_move_and_columns_can_be_reordered():
    header = list(reversed(HEADER))
    st = wi.parse(build_xlsx(sample_rows(), header=header), use_llm=False)
    assert len(st.entries) == 6
    assert next(e for e in st.entries if e.order_id == "WX001").amount_cents == 3000


def test_inline_strings_and_string_dates_are_supported():
    rows = sample_rows()
    rows[0]["交易时间"] = "2026-11-01 12:00:00"
    st = wi.parse(build_xlsx(rows, inline=True), use_llm=False)
    assert next(e for e in st.entries if e.order_id == "WX001").date.isoformat() == "2026-11-01"


def test_duplicate_order_numbers_are_kept_once():
    rows = sample_rows() + [row(datetime(2026, 11, 7, 9, 0), party="星巴克", amount="30.00", order="WX001")]
    st = wi.parse(build_xlsx(rows), use_llm=False)
    assert st.duplicates == 1
    assert len([e for e in st.entries if e.order_id == "WX001"]) == 1
    assert any("repeated a transaction number" in note for note in st.notes)


def test_existing_ids_make_a_reimport_idempotent():
    data = build_xlsx(sample_rows())
    first = wi.parse(data, use_llm=False)
    ids = {e.id for e in first.entries}
    again = wi.parse(data, seen_ids=ids, use_llm=False)
    assert again.existing_skipped == 6
    assert again.entries == []
    assert again.summary()["rows"] == 0
    assert any("already imported" in note for note in again.notes)


def test_rule_categories_need_no_model(monkeypatch):
    monkeypatch.setenv("PLAINSIGHT_LLM_API_KEY", "test")

    def boom(*args, **kwargs):
        raise AssertionError("the model must not be called for a rule hit")

    monkeypatch.setattr(ai, "chat_json", boom)
    st = wi.parse(build_xlsx(sample_rows()), use_llm=True)
    coffee = next(e for e in st.entries if e.order_id == "WX001")
    assert coffee.category == "FOOD_AND_DRINK" and coffee.category_source == "rule"


def test_model_sees_only_merchant_item_and_can_label_unknowns(monkeypatch):
    rows = [
        row(datetime(2026, 11, 1, 12, 0), party="蓝海工作室", item="项目款", amount="40.00", order="WX101"),
        row(datetime(2026, 11, 2, 12, 0), party="云朵工作室", item="月结", amount="60.00", order="WX102"),
    ]
    seen = []

    def fake(system, user, **kwargs):
        seen.append({"system": system, "user": user, **kwargs})
        payload = json.loads(user)
        return {"items": [{"key": item["key"], "category": "GENERAL_SERVICES"} for item in payload]}

    monkeypatch.setenv("PLAINSIGHT_LLM_API_KEY", "test")
    monkeypatch.setattr(ai, "chat_json", fake)
    wi.clear_cache()
    st = wi.parse(build_xlsx(rows), use_llm=True)
    assert len(seen) == 1
    payload = json.loads(seen[0]["user"])
    assert payload and all(set(item) == {"key", "merchant", "item"} for item in payload)
    assert "40.00" not in seen[0]["user"] and "WX101" not in seen[0]["user"]
    assert all(e.category == "GENERAL_SERVICES" and e.category_source == "llm" for e in st.entries)


def test_model_categories_are_cached_and_failures_fall_back(monkeypatch):
    rows = [row(datetime(2026, 11, 1, 12, 0), party="蓝海工作室", item="项目款", amount="40.00", order="WX101")]
    wi.clear_cache()

    def fake(system, user, **kwargs):
        payload = json.loads(user)
        return {"items": [{"key": item["key"], "category": "GENERAL_SERVICES"} for item in payload]}

    monkeypatch.setenv("PLAINSIGHT_LLM_API_KEY", "test")
    monkeypatch.setattr(ai, "chat_json", fake)
    first = wi.parse(build_xlsx(rows), use_llm=True)
    assert first.entries[0].category_source == "llm"

    def boom(*args, **kwargs):
        raise AssertionError("the cached category must be reused")

    monkeypatch.setattr(ai, "chat_json", boom)
    second = wi.parse(build_xlsx(rows), use_llm=True)
    assert second.entries[0].category == "GENERAL_SERVICES" and second.entries[0].category_source == "cache"

    wi.clear_cache()

    def none(*args, **kwargs):
        return None

    monkeypatch.setattr(ai, "chat_json", none)
    third = wi.parse(build_xlsx(rows), use_llm=True)
    assert third.entries[0].category == "OTHER" and third.entries[0].category_source == "unclassified"
    assert any("couldn't label" in note for note in third.notes)


def test_invalid_model_categories_are_ignored(monkeypatch):
    rows = [row(datetime(2026, 11, 1, 12, 0), party="蓝海工作室", item="项目款", amount="40.00", order="WX101")]
    wi.clear_cache()

    def fake(system, user, **kwargs):
        payload = json.loads(user)
        return {"items": [{"key": payload[0]["key"], "category": "INCOME"}]}

    monkeypatch.setenv("PLAINSIGHT_LLM_API_KEY", "test")
    monkeypatch.setattr(ai, "chat_json", fake)
    st = wi.parse(build_xlsx(rows), use_llm=True)
    assert st.entries[0].category == "OTHER" and st.entries[0].category_source == "unclassified"


def test_no_model_when_disabled(monkeypatch):
    monkeypatch.delenv("PLAINSIGHT_LLM_API_KEY", raising=False)
    monkeypatch.delenv("DEEPSEEK_API_KEY", raising=False)
    monkeypatch.setattr(ai, "chat_json", lambda *a, **k: (_ for _ in ()).throw(AssertionError("no model")))
    st = wi.parse(build_xlsx(sample_rows()), use_llm=True)
    assert all(e.category_source != "llm" for e in st.entries)


def test_numeric_cells_and_investment_neutral_are_read():
    rows = [
        row(datetime(2026, 11, 1, 12, 0), kind="购买理财通", party="理财通", direction="/", amount=200.0, order="WX201"),
        row(datetime(2026, 11, 2, 12, 0), party="星巴克", amount=-30.0, order="WX202"),
    ]
    st = wi.parse(build_xlsx(rows, meta=[]), use_llm=False)
    assert next(e for e in st.entries if e.order_id == "WX202").amount_cents == 3000
    investment = next(e for e in st.entries if e.order_id == "WX201")
    assert investment.flow == "neutral" and investment.neutral_kind == "investment"
    assert st.summary()["neutral"]["kinds"]["investment"]["cents"] == 20000


def test_business_refund_reduces_income_without_counting_as_spending():
    rows = [
        row(datetime(2026, 11, 1, 12, 0), kind="经营收款", party="客户", direction="收入", amount=100.00, order="WX301"),
        row(datetime(2026, 11, 2, 12, 0), kind="经营收款-退还", party="客户", direction="支出", amount=40.00, order="WX302"),
    ]
    st = wi.parse(build_xlsx(rows, meta=[]), use_llm=False)
    summary = st.summary()
    assert summary["refund_out"]["cents"] == 4000
    assert summary["net_income_cents"] == 6000
    assert summary["expense"]["cents"] == 0


def test_internal_transfer_reversal_stays_neutral():
    rows = [
        row(datetime(2026, 11, 1, 12, 0), kind="转账-退款", party="张三", direction="收入", amount=25.00, order="WX401"),
    ]
    st = wi.parse(build_xlsx(rows, meta=[]), use_llm=False)
    entry = st.entries[0]
    assert entry.flow == "neutral" and entry.neutral_kind == "transfer"
    assert entry.signed_cents == 0
    assert st.summary()["income"]["cents"] == 0 and st.summary()["refund_in"]["cents"] == 0
    assert st.summary()["neutral"]["reversals"] == {"count": 1, "cents": 2500}


def test_bad_files_raise_bilingual_errors():
    with pytest.raises(wi.WechatImportError) as exc:
        wi.parse(b"not a zip")
    assert exc.value.message_zh and exc.value.details_zh
    with pytest.raises(wi.WechatImportError):
        wi.parse(build_xlsx(sample_rows(), header=[h for h in HEADER if h != "交易单号"]))
    with pytest.raises(wi.WechatImportError):
        wi.parse(b"PK\x03\x04" + b"0" * (wi.MAX_BYTES + 1))


def test_api_returns_normalized_rows_and_nothing_sensitive():
    from fastapi.testclient import TestClient
    from plainsight.app import app

    client = TestClient(app)
    data = build_xlsx(sample_rows())
    r = client.post("/api/import/wechat", json={"content_base64": base64.b64encode(data).decode()})
    assert r.status_code == 200
    assert r.headers["cache-control"] == "no-store"
    body = r.json()
    assert body["format"] == "wechat_pay" and body["currency"] == "CNY"
    assert body["summary"]["neutral"]["cents"] == 15000
    assert body["checks"]["count"]["matches"] is True
    text = json.dumps(body, ensure_ascii=False)
    assert "测试昵称" not in text and "WX001" not in text and "商户单号" not in text

    ids = [e["id"] for e in body["entries"]]
    r2 = client.post("/api/import/wechat", json={"content_base64": "data:application/octet-stream;base64," + base64.b64encode(data).decode(),
                                                  "existing_ids": ids})
    assert r2.status_code == 200
    assert r2.json()["entries"] == [] and r2.json()["existing_skipped"] == 6


def test_api_rejects_bad_base64():
    from fastapi.testclient import TestClient
    from plainsight.app import app

    client = TestClient(app)
    r = client.post("/api/import/wechat", json={"content_base64": "!!!not-base64!!!"})
    assert r.status_code == 422
    assert r.json()["error"]["code"] == "wechat_invalid"
    assert r.json()["error"]["message_zh"]
