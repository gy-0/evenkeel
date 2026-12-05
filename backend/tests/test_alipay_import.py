"""Tests for Alipay CSV bill parsing (UTF-8 & GB18030/GBK), neutral separation, and ledger conversion."""
from __future__ import annotations

import base64

from fastapi.testclient import TestClient

from plainsight import alipayimport, app as app_mod

client = TestClient(app_mod.app)

SAMPLE_ALIPAY_CSV = """支付宝支付账单明细
姓名：测试用户
起始时间：[2026-11-01 00:00:00]    终止时间：[2026-11-30 23:59:59]
共5笔记录
收入：1笔 3000.00元
支出：2笔 168.50元
不计收支：2笔 2500.00元
------------------------------------------------------------------------------------
交易时间,交易分类,交易对方,商品说明,收/支,金额,收/付款方式,交易状态,交易订单号,商家订单号,备注
2026-11-28 18:22:10,餐饮美食,瑞幸咖啡,生椰拿铁,支出,18.50,余额宝,交易成功,ALI202611280001,,
2026-11-25 12:05:00,日用百货,淘宝天猫,冬季羽绒服,支出,150.00,招商银行储蓄卡,交易成功,ALI202611250002,,
2026-11-20 09:00:00,收入,某科技公司,兼职设计费,收入,3000.00,余额,交易成功,ALI202611200003,,
2026-11-18 20:10:00,投资理财,余额宝,余额宝-转入,不计收支,2000.00,招商银行储蓄卡,交易成功,ALI202611180004,,
2026-11-15 10:00:00,信用借还,花呗,花呗自动还款,不计收支,500.00,余额宝,交易成功,ALI202611150005,,
2026-11-14 14:00:00,日用百货,某店铺,未付款订单,支出,99.00,余额,交易关闭,ALI202611140006,,
"""


def test_parse_alipay_gb18030_and_verify_totals():
    raw_gbk = SAMPLE_ALIPAY_CSV.encode("gb18030")
    stmt = alipayimport.parse(raw_gbk)
    assert stmt.format == "alipay_csv"
    assert stmt.currency == "CNY"
    assert stmt.skipped == 1  # 交易关闭 skipped
    s = stmt.summary()
    assert s["rows"] == 5
    assert s["income"]["cents"] == 300000
    assert s["expense"]["cents"] == 16850
    assert s["neutral"]["cents"] == 250000
    assert s["neutral"]["kinds"]["investment"]["cents"] == 200000
    assert s["neutral"]["kinds"]["card_payment"]["cents"] == 50000
    assert stmt.checks["income"]["matches"] is True
    assert stmt.checks["expense"]["matches"] is True
    assert stmt.checks["neutral"]["matches"] is True


def test_alipay_api_and_statement_overview_conversion():
    b64 = base64.b64encode(SAMPLE_ALIPAY_CSV.encode("utf-8")).decode("ascii")
    r = client.post("/api/import/alipay", json={"content_base64": b64})
    assert r.status_code == 200
    body = r.json()
    assert body["format"] == "alipay_csv"
    assert body["summary"]["expense"]["cents"] == 16850

    r_ov = client.post("/api/import/statement-overview", json={"provider": "alipay", "content_base64": b64})
    assert r_ov.status_code == 200
    ov = r_ov.json()
    assert ov["currency"] == "CNY"
    assert ov["institutions"][0]["name"] == "Alipay"
    assert len(ov["transactions"]) == 5
