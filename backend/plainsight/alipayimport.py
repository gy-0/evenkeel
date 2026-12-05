"""Read an Alipay bill (.csv) into the shared import ledger.

Alipay exports CSV files encoded in GB18030/GBK (from China mainland accounts) or UTF-8, prefixed by 15-25 lines of
account summary metadata before the actual column header (`交易时间`, `交易分类`, `交易对方`, `商品说明`, `收/支`,
`金额`, `收/付款方式`, `交易状态`, `交易订单号`).

Everything is parsed in memory in integer cents:
- Rows marked `不计收支` (Yu'e Bao transfers, Huabei/credit card repayments, withdrawals, fund purchases) become
  `flow="neutral"` so they never inflate income or spending.
- Unpaid/closed orders (`交易关闭`, `等待付款`) are skipped honestly and counted.
- Refunds (`退款成功`) are kept as `flow="refund"` so refunded purchases net out instead of pretending to be income.
"""
from __future__ import annotations

import csv
import hashlib
import io
import re
from datetime import date, datetime, timedelta, timezone
from decimal import Decimal, InvalidOperation, ROUND_HALF_UP

from .brand import BRAND
from .ledger import Entry, ImportBillError, Statement, verify_declared

MAX_BYTES = 4_000_000
MAX_ROWS = 20_000
TZ = timezone(timedelta(hours=8), "UTC+08:00")

HEADER_ALIASES = {
    "time": ("交易时间", "交易创建时间", "付款时间", "日期", "time", "date"),
    "category": ("交易分类", "交易类型", "类型", "category"),
    "counterparty": ("交易对方", "对方名称", "商户名称", "counterparty", "merchant"),
    "item": ("商品说明", "商品名称", "商品", "description", "item"),
    "direction": ("收/支", "收支", "方向", "direction"),
    "amount": ("金额", "金额（元）", "金额(元)", "amount"),
    "method": ("收/付款方式", "支付方式", "资金渠道", "method"),
    "status": ("交易状态", "当前状态", "状态", "status"),
    "order": ("交易订单号", "交易号", "订单号", "order"),
    "merchant_order": ("商家订单号", "商户订单号", "merchant order"),
    "note": ("备注", "note", "memo"),
}
REQUIRED = ("time", "counterparty", "direction", "amount")

_SKIP_STATUS = ("交易关闭", "等待付款", "已关闭", "失败", "未支付")

_ALIPAY_CAT_MAP: dict[str, str] = {
    "餐饮美食": "FOOD_AND_DRINK",
    "生鲜蔬果": "FOOD_AND_DRINK",
    "超市便利": "FOOD_AND_DRINK",
    "交通出行": "TRANSPORTATION",
    "爱车养车": "TRANSPORTATION",
    "日用百货": "GENERAL_MERCHANDISE",
    "服饰装扮": "GENERAL_MERCHANDISE",
    "数码电器": "GENERAL_MERCHANDISE",
    "母婴亲子": "GENERAL_MERCHANDISE",
    "运动户外": "GENERAL_MERCHANDISE",
    "住房物业": "RENT_AND_UTILITIES",
    "充值缴费": "RENT_AND_UTILITIES",
    "文化休闲": "ENTERTAINMENT",
    "休闲娱乐": "ENTERTAINMENT",
    "医疗健康": "MEDICAL",
    "美容美发": "PERSONAL_CARE",
    "酒店旅游": "TRAVEL",
    "家居家装": "HOME_IMPROVEMENT",
    "教育培训": "GENERAL_SERVICES",
    "生活服务": "GENERAL_SERVICES",
    "商业服务": "GENERAL_SERVICES",
    "公益捐赠": "GOVERNMENT_AND_NON_PROFIT",
    "公共服务": "GOVERNMENT_AND_NON_PROFIT",
}

_MERCHANT_RULES: tuple[tuple[str, str], ...] = (
    (r"医院|药房|药店|诊所|医疗|体检|口腔|眼科|疫苗", "MEDICAL"),
    (r"星巴克|瑞幸|麦当劳|肯德基|海底捞|喜茶|奈雪|咖啡|奶茶|茶饮|餐厅|饭店|火锅|烧烤|美食|外卖|饿了么|美团|盒马|永辉|山姆|超市|便利店|全家|罗森", "FOOD_AND_DRINK"),
    (r"滴滴|高德|打车|网约车|公交|地铁|12306|铁路|高铁|航空|机票|加油|石化|石油|停车|高速|单车|哈啰", "TRANSPORTATION"),
    (r"酒店|民宿|携程|飞猪|去哪儿|airbnb|booking|agoda", "TRAVEL"),
    (r"房租|物业|水费|电费|燃气|宽带|话费|中国移动|中国联通|中国电信", "RENT_AND_UTILITIES"),
    (r"淘宝|天猫|京东|拼多多|唯品会|得物|闲鱼|amazon|apple\s*store", "GENERAL_MERCHANDISE"),
    (r"电影|影院|游戏|腾讯视频|爱奇艺|哔哩哔哩|优酷|网易云|qq音乐|steam|netflix|spotify", "ENTERTAINMENT"),
    (r"会员|订阅|云服务|openai|chatgpt|阿里云|腾讯云|apple|icloud|google|microsoft", "GENERAL_SERVICES"),
    (r"理发|美容|护肤|健身|按摩|美甲", "PERSONAL_CARE"),
    (r"宜家|ikea|家居|装修", "HOME_IMPROVEMENT"),
    (r"手续费|利息|服务费|年费", "BANK_FEES"),
)
_MERCHANT_RE = tuple((re.compile(p, re.I), cat) for p, cat in _MERCHANT_RULES)


class AlipayImportError(ImportBillError):
    """A file Plainsight cannot read as an Alipay CSV, with bilingual explanation."""


def _decode(raw: bytes) -> str:
    if not raw:
        raise AlipayImportError("The file is empty.", message_zh="这个文件是空的。")
    if len(raw) > MAX_BYTES:
        raise AlipayImportError(
            "The file is larger than 4 MB. Export a shorter date range from Alipay.",
            message_zh="文件超过 4 MB。请在支付宝导出短一点的时间段。",
        )
    for enc in ("utf-8-sig", "utf-8", "gb18030", "gbk"):
        try:
            return raw.decode(enc)
        except UnicodeDecodeError:
            continue
    raise AlipayImportError(
        "Couldn't decode the file text. Export the original .csv file from Alipay.",
        message_zh="文件编码无法识别，请直接上传支付宝导出的原始 .csv 文件。",
    )


def _norm(s: str) -> str:
    return re.sub(r"\s+", "", (s or "").strip().lower())


def _cents(raw: str) -> int | None:
    text = (raw or "").strip().replace(",", "").replace("¥", "").replace("￥", "").replace("元", "").strip()
    if not text:
        return None
    neg = text.startswith("-") or (text.startswith("(") and text.endswith(")"))
    text = text.strip("-()").strip()
    try:
        amt = Decimal(text)
    except InvalidOperation:
        return None
    if amt < 0:
        neg = True
        amt = -amt
    if amt.as_tuple().exponent < -2:
        amt = amt.quantize(Decimal("0.01"), rounding=ROUND_HALF_UP)
    c = int(amt * 100)
    return -c if neg else c


def _parse_when(raw: str) -> datetime | None:
    s = (raw or "").strip()
    for fmt in ("%Y-%m-%d %H:%M:%S", "%Y/%m/%d %H:%M:%S", "%Y-%m-%d %H:%M", "%Y/%m/%d %H:%M", "%Y-%m-%d", "%Y/%m/%d"):
        try:
            return datetime.strptime(s, fmt).replace(tzinfo=TZ)
        except ValueError:
            continue
    return None


def _neutral_kind(text: str) -> str:
    if re.search(r"花呗.*还款|信用卡.*还款|借呗.*还款|白条.*还款", text):
        return "card_payment"
    if re.search(r"余额宝|基金|理财|黄金|股票|证券|定期|存钱罐|余利宝", text):
        return "investment"
    return "transfer"


def _categorize(alipay_cat: str, counterparty: str, item: str) -> tuple[str, str]:
    cat_clean = (alipay_cat or "").strip()
    if cat_clean in _ALIPAY_CAT_MAP:
        return _ALIPAY_CAT_MAP[cat_clean], "rule"
    combined = f"{cat_clean} {counterparty} {item}"
    for rx, mapped in _MERCHANT_RE:
        if rx.search(combined):
            return mapped, "rule"
    return "OTHER", "fallback"


def _parse_meta(lines: list[str]) -> dict:
    declared: dict = {}
    for line in lines:
        m = re.search(r"共\s*([\d,]+)\s*笔", line)
        if m and "count" not in declared:
            declared["count"] = int(m.group(1).replace(",", ""))
        for label, key in (("收入", "income"), ("支出", "expense"), ("不计收支", "neutral")):
            m2 = re.search(rf"{label}\s*[:：]\s*([\d,]+)\s*笔\s*([\d,]+(?:\.\d+)?)\s*元", line)
            if m2:
                declared[key] = {"count": int(m2.group(1).replace(",", "")), "cents": _cents(m2.group(2))}
        m_start = re.search(r"起始时间\s*[:：]\s*\[([^\]]+)\]", line)
        if m_start and (w := _parse_when(m_start.group(1))):
            declared["period_start"] = w.date().isoformat()
        m_end = re.search(r"(?:终止|结束)时间\s*[:：]\s*\[([^\]]+)\]", line)
        if m_end and (w := _parse_when(m_end.group(1))):
            declared["period_end"] = w.date().isoformat()
    return declared


def parse(raw: bytes, seen_ids: set[str] | None = None) -> Statement:
    """Parse raw Alipay CSV bytes into a normalized Statement (integer cents, CNY)."""
    text = _decode(raw)
    all_rows = list(csv.reader(io.StringIO(text)))
    alias_lookup = {_norm(alias): key for key, aliases in HEADER_ALIASES.items() for alias in aliases}

    header_idx: int | None = None
    col_map: dict[str, int] = {}
    preamble: list[str] = []
    for idx, row in enumerate(all_rows[:40]):
        found: dict[str, int] = {}
        for c_idx, cell in enumerate(row):
            canonical = alias_lookup.get(_norm(cell))
            if canonical and canonical not in found:
                found[canonical] = c_idx
        if all(req in found for req in REQUIRED):
            header_idx = idx
            col_map = found
            break
        preamble.append(" ".join(c.strip() for c in row if c.strip()))

    if header_idx is None:
        raise AlipayImportError(
            "This doesn't look like an Alipay bill export (.csv).",
            [f"{BRAND} looks for Alipay columns such as 交易时间, 交易对方, 收/支 and 金额."],
            "这看起来不像支付宝导出的账单文件（.csv）。",
            [f"{BRAND} 需要识别支付宝账单表头：交易时间、交易对方、收/支、金额等列。"],
        )

    declared = _parse_meta(preamble)
    entries: list[Entry] = []
    seen_local: set[str] = set()
    existing = seen_ids or set()
    raw_rows = 0
    skipped = 0
    duplicates = 0
    existing_skipped = 0

    def cell(row: list[str], key: str) -> str:
        pos = col_map.get(key)
        return row[pos].strip() if pos is not None and pos < len(row) else ""

    for row in all_rows[header_idx + 1:]:
        if not any(c.strip() for c in row):
            continue
        first_cell = (row[0] or "").strip()
        if first_cell.startswith("---") or first_cell.startswith("导出时间") or first_cell.startswith("特别提示"):
            continue
        if raw_rows >= MAX_ROWS:
            break
        when = _parse_when(cell(row, "time"))
        amt = _cents(cell(row, "amount"))
        if when is None or amt is None:
            skipped += 1
            continue
        raw_rows += 1
        status = cell(row, "status")
        if any(s in status for s in _SKIP_STATUS):
            skipped += 1
            continue

        alipay_cat = cell(row, "category")
        counterparty = cell(row, "counterparty")
        item = cell(row, "item")
        method = cell(row, "method")
        note = cell(row, "note")
        order_id = cell(row, "order").strip("\t")
        merchant_order = cell(row, "merchant_order").strip("\t")
        dir_raw = _norm(cell(row, "direction"))

        abs_cents = abs(amt)
        if dir_raw in ("收入", "收", "in", "credit"):
            book_dir = "in"
        elif dir_raw in ("支出", "支", "out", "debit"):
            book_dir = "out"
        elif dir_raw in ("不计收支", "/", "／", "", "中性", "neutral", "其他"):
            book_dir = "internal"
        else:
            book_dir = "out" if amt < 0 else "in"

        combined_kind = f"{alipay_cat} {counterparty} {item} {status}"
        is_refund = ("退款" in status or "退款" in item or "退款" in alipay_cat) and book_dir != "internal"

        if book_dir == "internal":
            direction = "internal"
            flow = "neutral"
            neutral_kind = _neutral_kind(combined_kind)
            cat = "TRANSFER_OUT"
            cat_src = "rule"
        elif is_refund:
            direction = "in" if book_dir == "in" else "out"
            flow = "refund"
            neutral_kind = None
            cat, cat_src = _categorize(alipay_cat, counterparty, item)
        elif book_dir == "in":
            direction = "in"
            flow = "income"
            neutral_kind = None
            cat = "INCOME"
            cat_src = "rule"
        else:
            direction = "out"
            flow = "expense"
            neutral_kind = None
            cat, cat_src = _categorize(alipay_cat, counterparty, item)

        base = (f"alipay|{order_id}" if order_id
                else f"alipay|{when.isoformat()}|{alipay_cat}|{counterparty}|{item}|{abs_cents}|{status}")
        eid = "ali-" + hashlib.sha256(base.encode("utf-8")).hexdigest()[:24]
        if eid in existing:
            existing_skipped += 1
            continue
        if eid in seen_local:
            duplicates += 1
            continue
        seen_local.add(eid)

        entries.append(Entry(
            id=eid,
            occurred_at=when,
            amount_cents=abs_cents,
            currency="CNY",
            direction=direction,
            flow=flow,
            neutral_kind=neutral_kind,
            counterparty=counterparty,
            item=item,
            method=method,
            status=status,
            note=note,
            category=cat,
            category_source=cat_src,
            book_direction=book_dir,
            own_account=False,
            order_id=order_id,
            merchant_order_id=merchant_order,
        ))

    if not entries:
        raise AlipayImportError(
            "No completed transactions were found in this Alipay CSV.",
            message_zh="这份支付宝账单里没有可导入的已完成交易。",
        )

    dates = [e.date for e in entries]
    p_start = date.fromisoformat(declared["period_start"]) if declared.get("period_start") else min(dates)
    p_end = date.fromisoformat(declared["period_end"]) if declared.get("period_end") else max(dates)
    notes = ["Parsed in memory as CNY. Neutral rows (不计收支) never count as income or spending."]
    notes_zh = ["已在内存中按人民币（CNY）解析，“不计收支”行（余额宝、还款、提现等）绝不计入收支。"]
    return Statement(
        format="alipay_csv",
        currency="CNY",
        entries=entries,
        period_start=p_start,
        period_end=p_end,
        declared=declared,
        checks=verify_declared(declared, entries),
        notes=notes,
        notes_zh=notes_zh,
        raw_rows=raw_rows,
        skipped=skipped,
        duplicates=duplicates,
        existing_skipped=existing_skipped,
    )
