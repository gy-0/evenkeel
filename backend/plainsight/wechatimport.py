"""Read a WeChat Pay bill (.xlsx) into the shared import ledger.

The file is recognised by its contents, never by its name: an xlsx zip with a worksheet whose header row carries
WeChat's Chinese columns (交易时间 / 交易对方 / 收/支 / 金额 / 交易单号). The bytes are parsed in memory; nothing is
written to disk, logged, or sent to a model with amounts, dates or order numbers.

Two WeChat facts drive the rest:

* ``收/支`` has a third value, ``/``. Those rows (wallet withdrawals, top-ups, card payoffs, fund purchases) are
  neutral: they move the person's own money and must never be counted as income or spending.
* Refund rows are not income. They are kept separate so a fully refunded purchase nets to zero instead of
  inflating both sides.

Merchant categories are rule-first; the model only sees a merchant and item name for rows the rules cannot place,
and any model failure leaves the row in Other instead of blocking the import.
"""
from __future__ import annotations

import hashlib
import io
import json
import logging
import re
import zipfile
from collections import OrderedDict
from dataclasses import dataclass, replace
from datetime import date, datetime, timedelta, timezone
from decimal import Decimal, InvalidOperation, ROUND_HALF_UP
from xml.etree import ElementTree as ET

from . import ai, money
from .brand import BRAND
from .ledger import Entry, Statement

log = logging.getLogger(__name__)

MAX_BYTES = 4_000_000
MAX_UNZIPPED = 60_000_000
MAX_ROWS = 20_000
MAX_COLS = 200
TZ = timezone(timedelta(hours=8), "UTC+08:00")
EXCEL_EPOCH = datetime(1899, 12, 30, tzinfo=TZ)
LLM_BATCH = 40
CACHE_MAX = 2048

HEADER_ALIASES = {
    "time": ("交易时间", "交易日期", "time", "date"),
    "type": ("交易类型", "类型", "type"),
    "counterparty": ("交易对方", "商户名称", "对方", "counterparty", "merchant"),
    "item": ("商品", "商品说明", "商品名称", "item", "description"),
    "direction": ("收/支", "收支", "收 支", "方向", "direction"),
    "amount": ("金额(元)", "金额（元）", "金额", "amount"),
    "status": ("当前状态", "交易状态", "状态", "status"),
    "method": ("支付方式", "支付渠道", "method"),
    "order": ("交易单号", "交易订单号", "单号", "order"),
    "merchant_order": ("商户单号", "商户订单号", "merchant order"),
    "note": ("备注", "note", "memo"),
}
REQUIRED = ("time", "counterparty", "direction", "amount", "order")
NEUTRAL_CATEGORY_KEYS = ("TRANSFER_IN", "TRANSFER_OUT", "INCOME")
CATEGORY_KEYS = tuple(k for k in money.CATEGORY_NAMES if k not in NEUTRAL_CATEGORY_KEYS)
# The owner's second WeChat account. Money paid to or from this name is his own money: a wallet transfer or a
# credit-card self-payment, never income or spending. Add a name here when another own account appears.
# WeChat masks counterparty names in the exported bill ("哆啦A豆" arrives as "*豆"), so the masked form has to be
# listed as well; without it the rule never fires on a real export even though the full name is configured.
OWN_ACCOUNT_NAMES = ("哆啦A豆", "*豆")


class WechatImportError(ValueError):
    """A file Plainsight cannot read, with the same explanation in Simplified Chinese."""

    def __init__(self, message: str, details: list[str] | None = None, message_zh: str | None = None,
                 details_zh: list[str] | None = None):
        super().__init__(message)
        self.details = details or []
        self.message_zh = message_zh or message
        self.details_zh = details_zh if details_zh is not None else self.details


# Rule-first merchant categories. Keys are the product's own category ids, so the screen names come from money.py.
# Patterns are deliberately about the merchant/item text; an amount never changes a category.
_MERCHANT_RULES: tuple[tuple[str, str], ...] = (
    (r"医院|药房|药店|诊所|医疗|体检|口腔|眼科|卫生院|疾控|疫苗", "MEDICAL"),
    (r"星巴克|瑞幸|麦当劳|肯德基|汉堡王|海底捞|喜茶|奈雪|咖啡|奶茶|茶饮|餐厅|饭店|火锅|烧烤|美食|快餐|小吃|食堂|面包|蛋糕|外卖|饿了么|美团", "FOOD_AND_DRINK"),
    (r"超市|便利店|生鲜|菜市场|水果|盒马|永辉|沃尔玛|家乐福|华润万家|大润发|物美|全家|罗森|7-11|seven eleven", "FOOD_AND_DRINK"),
    (r"滴滴|出行|打车|出租车|网约车|公交|地铁|铁路|12306|高铁|火车|航空|机票|加油|石化|石油|充电桩|停车|高速|单车|哈啰|青桔|高德", "TRANSPORTATION"),
    (r"酒店|民宿|旅行|旅游|携程|去哪儿|飞猪|airbnb|booking|agoda", "TRAVEL"),
    (r"房租|租金|物业|水费|电费|燃气|暖气|宽带|通信|中国移动|中国联通|中国电信|移动|联通|电信", "RENT_AND_UTILITIES"),
    (r"淘宝|天猫|京东|拼多多|商城|百货|购物|唯品会|得物|闲鱼|amazon", "GENERAL_MERCHANDISE"),
    (r"电影|影院|游戏|视频|音乐|ktv|演出|门票|腾讯视频|爱奇艺|哔哩哔哩|网易云|steam|netflix|spotify", "ENTERTAINMENT"),
    (r"会员|订阅|云服务|软件|saas|openai|chatgpt|腾讯云|阿里云|apple|google|微软|microsoft", "GENERAL_SERVICES"),
    (r"理发|美容|美发|护肤|健身|洗浴|按摩|美甲|瑜伽", "PERSONAL_CARE"),
    (r"家具|家居|建材|五金|装修|宜家|ikea", "HOME_IMPROVEMENT"),
    (r"税|社保|公积金|政府|财政|罚款|法院|公证", "GOVERNMENT_AND_NON_PROFIT"),
    (r"手续费|利息|服务费|年费|账户管理费", "BANK_FEES"),
    (r"学校|学费|培训|课程|书店|教育", "GENERAL_SERVICES"),
)
_MERCHANT_RE = tuple((re.compile(p, re.I), cat) for p, cat in _MERCHANT_RULES)

# Merchant category cache. One process's memory only: the import still works on a cold start, it just asks again.
_CACHE: OrderedDict[str, str] = OrderedDict()


def clear_cache() -> None:
    """Reset the in-memory merchant-category cache (used in tests and after a rule change)."""
    _CACHE.clear()


def _local(tag: str) -> str:
    return tag.rsplit("}", 1)[-1]


def _unescape(value: str) -> str:
    return re.sub(r"_x([0-9A-Fa-f]{4})_", lambda m: chr(int(m.group(1), 16)), value or "")


def _join_text(element) -> str:
    """Text of one shared-string or inline-string item, including rich-text runs and excluding phonetic hints."""
    parts = []
    for child in element:
        name = _local(child.tag)
        if name == "t":
            parts.append(child.text or "")
        elif name == "r":
            for run in child:
                if _local(run.tag) == "t":
                    parts.append(run.text or "")
    return "".join(parts)


def _guard_xml(xml: bytes) -> None:
    """Reject DTD/entity declarations: WeChat never writes them, and they turn an upload into an XML bomb."""
    if re.search(rb"<!\s*(?:DOCTYPE|ENTITY)", xml, re.I):
        raise WechatImportError(
            "The file contains unsupported XML declarations.",
            ["Export the bill again from WeChat and upload the new .xlsx file."],
            "文件包含不支持的 XML 声明。",
            ["请从微信重新导出账单，再上传新的 .xlsx 文件。"],
        )


def _shared_strings(z: zipfile.ZipFile) -> list[str]:
    if "xl/sharedStrings.xml" not in z.namelist():
        return []
    try:
        xml = z.read("xl/sharedStrings.xml")
        _guard_xml(xml)
        root = ET.fromstring(xml)
    except (ET.ParseError, KeyError) as exc:
        raise WechatImportError(
            "The file is damaged: its shared text table can't be read.",
            ["Export the bill again from WeChat and upload the new .xlsx file."],
            "文件已损坏：里面的共享文本表读不出来。",
            ["请从微信重新导出账单，再上传新的 .xlsx 文件。"],
        ) from exc
    out = []
    for item in root:
        if _local(item.tag) == "si":
            out.append(_unescape(_join_text(item)))
    return out


def _col_index(ref: str) -> int | None:
    m = re.match(r"([A-Za-z]+)", ref or "")
    if not m:
        return None
    n = 0
    for ch in m.group(1).upper():
        n = n * 26 + (ord(ch) - 64)
    return n - 1


def _cell_text(cell, strings: list[str]) -> str:
    kind = cell.attrib.get("t", "")
    value = ""
    for child in cell:
        if _local(child.tag) == "v":
            value = child.text or ""
            break
    if kind == "s":
        try:
            return strings[int(value)]
        except (ValueError, IndexError):
            return ""
    if kind == "inlineStr":
        for child in cell:
            if _local(child.tag) == "is":
                return _unescape(_join_text(child))
        return ""
    if kind == "b":
        return "true" if value == "1" else "false"
    return _unescape(value)


def _worksheet_rows(xml: bytes, strings: list[str]) -> list[tuple[int, dict[int, str]]]:
    try:
        _guard_xml(xml)
        root = ET.fromstring(xml)
    except ET.ParseError as exc:
        raise WechatImportError(
            "The file is damaged: its worksheet can't be read.",
            ["Export the bill again from WeChat and upload the new .xlsx file."],
            "文件已损坏：里面的工作表读不出来。",
            ["请从微信重新导出账单，再上传新的 .xlsx 文件。"],
        ) from exc
    out = []
    for row in root.iter():
        if _local(row.tag) != "row":
            continue
        values: dict[int, str] = {}
        for cell in row:
            if _local(cell.tag) != "c":
                continue
            col = _col_index(cell.attrib.get("r", ""))
            if col is None or col >= MAX_COLS:
                continue
            values[col] = _cell_text(cell, strings)
        if values:
            try:
                number = int(row.attrib.get("r", ""))
            except ValueError:
                number = len(out) + 1
            out.append((number, values))
    return out


def _normal(value: str) -> str:
    return re.sub(r"\s+", "", (value or "").replace("\ufeff", "")).lower()


def _header_columns(row: dict[int, str]) -> dict[str, int] | None:
    found: dict[str, int] = {}
    for col, raw in row.items():
        label = _normal(raw)
        if not label:
            continue
        for key, aliases in HEADER_ALIASES.items():
            if key not in found and label in {_normal(a) for a in aliases}:
                found[key] = col
    return found if all(k in found for k in REQUIRED) else None


def _sheet_paths(z: zipfile.ZipFile) -> list[str]:
    names = [n for n in z.namelist() if re.fullmatch(r"xl/worksheets/[^/]+\.xml", n)]

    def order(name: str):
        m = re.search(r"(\d+)\.xml$", name)
        return (int(m.group(1)) if m else 0, name)

    return sorted(names, key=order)


def _table(data: bytes) -> tuple[dict[str, int], list[tuple[int, dict[int, str]]], list[str]]:
    if not data:
        raise WechatImportError(
            "The file is empty.",
            ["Export the bill again from WeChat and upload the .xlsx file."],
            "文件是空的。",
            ["请从微信重新导出账单，再上传 .xlsx 文件。"],
        )
    if len(data) > MAX_BYTES:
        raise WechatImportError(
            f"The file is larger than {MAX_BYTES // 1_000_000} MB.",
            ["Export a shorter date range from WeChat."],
            f"文件超过 {MAX_BYTES // 1_000_000} MB。",
            ["请从微信导出短一点的时间段。"],
        )
    if not data.startswith(b"PK\x03\x04") or not zipfile.is_zipfile(io.BytesIO(data)):
        raise WechatImportError(
            "This doesn't look like a WeChat Pay bill.",
            ["Upload the .xlsx file WeChat sends, not a screenshot, a PDF or an old .xls file.",
             "If this is a CSV export, use the CSV import instead."],
            "这看起来不像微信支付账单。",
            ["请上传微信导出的 .xlsx 文件，不要上传截图、PDF 或旧版 .xls。",
             "如果这是 CSV 导出，请改用 CSV 导入。"],
        )
    try:
        with zipfile.ZipFile(io.BytesIO(data)) as z:
            if sum(item.file_size for item in z.infolist()) > MAX_UNZIPPED:
                raise WechatImportError(
                    "The file expands to too much data.",
                    ["Export a shorter date range from WeChat."],
                    "文件解压后数据量过大。",
                    ["请从微信导出短一点的时间段。"],
                )
            strings = _shared_strings(z)
            for path in _sheet_paths(z):
                rows = _worksheet_rows(z.read(path), strings)
                for index, (_, row) in enumerate(rows[:40]):
                    cols = _header_columns(row)
                    if cols:
                        meta = []
                        for _, before in rows[:index]:
                            line = " ".join(v.strip() for _, v in sorted(before.items()) if v.strip())
                            if line:
                                meta.append(line)
                        return cols, rows[index + 1:], meta
    except WechatImportError:
        raise
    except (zipfile.BadZipFile, RuntimeError, KeyError, OSError, NotImplementedError) as exc:
        raise WechatImportError(
            "The file is damaged or password-protected.",
            ["Export the bill again from WeChat and upload the new .xlsx file."],
            "文件已损坏或带密码。",
            ["请从微信重新导出账单，再上传新的 .xlsx 文件。"],
        ) from exc
    raise WechatImportError(
        "This .xlsx file doesn't have a WeChat Pay header row.",
        [f"{BRAND} looks for 交易时间, 交易对方, 收/支, 金额(元) and 交易单号 on one row."],
        "这个 .xlsx 文件里没有微信支付的表头。",
        [f"{BRAND} 需要同一行里有：交易时间、交易对方、收/支、金额(元)、交易单号。"],
    )


def _parse_when(raw: str) -> datetime | None:
    text = (raw or "").strip()
    if not text:
        return None
    if re.fullmatch(r"\d+(?:\.\d+)?", text):
        serial = float(text)
        if 20_000 <= serial <= 80_000:  # modern Excel dates only; older serials use the 1900 leap bug
            days = int(serial)
            seconds = round((serial - days) * 86_400)
            return EXCEL_EPOCH + timedelta(days=days, seconds=seconds)
        return None
    text = re.sub(r"\s*(?:UTC|GMT)?\s*\+?0?8:?00\s*$", "", text, flags=re.I)
    text = text.replace("年", "-").replace("月", "-").replace("日", " ").replace("/", "-")
    text = re.sub(r"\s+", " ", text).strip()
    try:
        when = datetime.fromisoformat(text)
    except ValueError:
        when = None
        for fmt in ("%Y-%m-%d %H:%M:%S", "%Y-%m-%d %H:%M", "%Y-%m-%d"):
            try:
                when = datetime.strptime(text, fmt)
                break
            except ValueError:
                continue
        if when is None:
            return None
    return when.replace(tzinfo=TZ) if when.tzinfo is None else when.astimezone(TZ)


def _cents(raw: str) -> int | None:
    text = (raw or "").strip().replace(",", "").replace("¥", "").replace("￥", "").replace("元", "").strip()
    if not text:
        return None
    negative = text.startswith("-") or (text.startswith("(") and text.endswith(")"))
    text = text.strip("-()").strip()
    try:
        amount = Decimal(text)
    except InvalidOperation:
        return None
    if amount < 0:
        negative = True
        amount = -amount
    if amount.as_tuple().exponent < -2:
        amount = amount.quantize(Decimal("0.01"), rounding=ROUND_HALF_UP)
    cents = int(amount * 100)
    return -cents if negative else cents


def _direction(raw: str, cents: int | None, kind: str) -> str:
    text = _normal(raw)
    if text in ("收入", "收", "in", "credit"):
        return "in"
    if text in ("支出", "支", "out", "debit"):
        return "out"
    if text in ("/", "／", "", "中性", "neutral"):
        return "internal"
    if cents is not None and cents < 0:
        return "out"
    if "还款" in kind or "提现" in kind or "充值" in kind or "理财" in kind:
        return "internal"
    return "in" if cents is not None and cents > 0 else "internal"


def _neutral_kind(kind: str) -> str:
    if "信用卡" in kind and "还款" in kind:
        return "card_payment"
    if re.search(r"理财|基金|零钱通|日利加|证券|股票|黄金", kind):
        return "investment"
    return "transfer"


def _own_account(party: str, item: str) -> bool:
    """True when the counterparty or item names one of the person's own accounts."""
    text = re.sub(r"\s+", "", f"{party}{item}")
    return any(re.sub(r"\s+", "", name) in text for name in OWN_ACCOUNT_NAMES)


def _flow(direction: str, kind: str) -> str:
    if direction == "internal":
        return "neutral"
    if ("转账" in kind or "红包" in kind) and ("退款" in kind or "退还" in kind):
        return "neutral"  # a P2P transfer coming back is a reversal of a move, not spending or income
    if "退款" in kind or "退还" in kind:
        return "refund"
    return "income" if direction == "in" else "expense"


def _entry_id(order_id: str, when: datetime, kind: str, counterparty: str, item: str, cents: int, status: str) -> str:
    base = (f"wechat|{order_id}" if order_id else
            f"wechat|{when.isoformat()}|{kind}|{counterparty}|{item}|{cents}|{status}")
    return "wx-" + hashlib.sha256(base.encode("utf-8")).hexdigest()[:24]


def _parse_meta(lines: list[str]) -> dict:
    declared: dict = {}
    for line in lines:
        text = line.strip()
        m = re.search(r"共\s*([\d,]+)\s*笔", text)
        if m:
            declared["count"] = int(m.group(1).replace(",", ""))
        m = re.search(r"(收入|支出|中性交易)\s*[:：]\s*([\d,]+)\s*笔\s*([\d,]+(?:\.\d+)?)\s*元", text)
        if m:
            key = {"收入": "income", "支出": "expense", "中性交易": "neutral"}[m.group(1)]
            declared[key] = {"count": int(m.group(2).replace(",", "")), "cents": _cents(m.group(3))}
        m = re.search(r"起始时间\s*[:：]\s*\[([^\]]+)\]", text)
        if m:
            when = _parse_when(m.group(1))
            if when:
                declared["period_start"] = when.date().isoformat()
        m = re.search(r"(?:终止|结束)时间\s*[:：]\s*\[([^\]]+)\]", text)
        if m:
            when = _parse_when(m.group(1))
            if when:
                declared["period_end"] = when.date().isoformat()
    return declared


def _checks(declared: dict, rows: list[Entry]) -> dict:
    def book(entry: Entry) -> str:
        return entry.book_direction or entry.direction

    out: dict = {}
    if declared.get("count") is not None:
        out["count"] = {"declared": declared["count"], "parsed": len(rows), "matches": declared["count"] == len(rows)}
    totals = {
        "income": sum(e.amount_cents for e in rows if book(e) == "in"),
        "expense": sum(e.amount_cents for e in rows if book(e) == "out"),
        "neutral": sum(e.amount_cents for e in rows if book(e) == "internal"),
    }
    for key in ("income", "expense", "neutral"):
        item = declared.get(key)
        if item and item.get("cents") is not None:
            out[key] = {"declared_cents": item["cents"], "computed_cents": totals[key],
                        "matches": item["cents"] == totals[key]}
            if item.get("count") is not None:
                count = sum(1 for e in rows if (book(e) == "in" if key == "income" else
                                               book(e) == "out" if key == "expense" else book(e) == "internal"))
                out[key]["declared_count"] = item["count"]
                out[key]["computed_count"] = count
                out[key]["count_matches"] = item["count"] == count
    return out


def _merchant_key(entry: Entry) -> str:
    text = entry.counterparty or entry.item
    return re.sub(r"\s+", " ", (text or "").strip().lower())[:160]


def _rule_category(entry: Entry) -> str | None:
    text = f"{entry.counterparty} {entry.item}"
    for pattern, category in _MERCHANT_RE:
        if pattern.search(text):
            return category
    return None


def _llm_categories(pairs: dict[str, tuple[str, str]]) -> dict[str, str]:
    rows = [{"key": key, "merchant": merchant[:80], "item": item[:80]}
            for key, (merchant, item) in list(pairs.items())[:LLM_BATCH]]
    system = (
        "You categorize merchant names for a personal finance ledger. "
        "Allowed categories: " + ", ".join(CATEGORY_KEYS) + ". "
        "Use only the merchant and item text. Never add a category for a person-to-person transfer. "
        'Reply with JSON only: {"items": [{"key": string, "category": one allowed category}]}. '
        "Use OTHER when the merchant is not clear."
    )
    try:
        data = ai.chat_json(system, json.dumps(rows, ensure_ascii=False), max_tokens=1600)
    except Exception as exc:  # noqa: BLE001 - a model failure must never block an import
        log.warning("merchant category model failed: %s", type(exc).__name__)
        return {}
    items = data.get("items") if isinstance(data, dict) else None
    if not isinstance(items, list):
        return {}
    out: dict[str, str] = {}
    for item in items:
        if not isinstance(item, dict):
            continue
        key, category = item.get("key"), item.get("category")
        if isinstance(key, str) and key in pairs and category in CATEGORY_KEYS:
            out[key] = category
    return out


def categorize(entries: list[Entry], use_llm: bool = True) -> tuple[list[Entry], list[str], list[str]]:
    """Rule-first merchant categories, then one cached model batch for the rest. Never raises for a model failure."""
    out: list[Entry] = []
    pending: dict[str, list[int]] = {}
    unknown: dict[str, tuple[str, str]] = {}
    for entry in entries:
        if entry.flow == "neutral":
            out.append(replace(entry, category="TRANSFER_OUT",
                               category_source="own_account" if entry.own_account else "neutral"))
            continue
        if entry.flow == "income":
            out.append(replace(entry, category="INCOME", category_source="income"))
            continue
        category = _rule_category(entry)
        if category:
            out.append(replace(entry, category=category, category_source="rule"))
            continue
        if entry.flow == "refund":
            out.append(replace(entry, category="OTHER", category_source="refund"))
            continue
        key = _merchant_key(entry)
        if key and key in _CACHE:
            _CACHE.move_to_end(key)
            out.append(replace(entry, category=_CACHE[key], category_source="cache"))
            continue
        if use_llm and key and ai.enabled():
            pending.setdefault(key, []).append(len(out))
            unknown.setdefault(key, (entry.counterparty, entry.item))
            out.append(entry)
        else:
            out.append(replace(entry, category="OTHER", category_source="unclassified"))

    notes, notes_zh = [], []
    if pending:
        got = _llm_categories(unknown)
        for key, positions in pending.items():
            category = got.get(key)
            for position in positions:
                out[position] = replace(out[position], category=category or "OTHER",
                                        category_source="llm" if category else "unclassified")
            if category:
                _CACHE[key] = category
                _CACHE.move_to_end(key)
        while len(_CACHE) > CACHE_MAX:
            _CACHE.popitem(last=False)
        if not got:
            notes.append("The model couldn't label the remaining merchants; those transactions stay in Other.")
            notes_zh.append("模型没能给剩下的商户归类；这些交易先放在“其他”。")
    missing = sum(1 for entry in out if entry.category_source == "unclassified")
    if missing:
        notes.append(f"{missing} transaction{'s' if missing != 1 else ''} stayed in Other because no merchant rule matched.")
        notes_zh.append(f"有 {missing} 笔交易没有匹配到商户规则，先放在“其他”。")
    return out, notes, notes_zh


def parse(data: bytes, *, seen_ids: set[str] | None = None, use_llm: bool = True) -> Statement:
    """Parse one WeChat Pay .xlsx into normalized entries, deduped by transaction number.

    `seen_ids` makes a re-import idempotent: those entries are counted and omitted. The same file parsed twice
    yields the same ids, so a caller may persist them and pass them back on the next import.
    """
    header, body, meta_lines = _table(data)
    if len(body) > MAX_ROWS:
        raise WechatImportError(
            f"More than {MAX_ROWS:,} rows.",
            ["Export a shorter date range from WeChat."],
            f"超过 {MAX_ROWS:,} 行。",
            ["请从微信导出短一点的时间段。"],
        )
    declared = _parse_meta(meta_lines)
    raw: list[Entry] = []
    problems: list[int] = []
    for number, row in body:
        def get(key: str) -> str:
            col = header.get(key)
            return (row.get(col, "") if col is not None else "").strip()

        when_raw, kind, party, item = get("time"), get("type"), get("counterparty"), get("item")
        amount_raw, direction_raw, status, note = get("amount"), get("direction"), get("status"), get("note")
        if not when_raw and not amount_raw:
            continue  # blank line or the dashed WeChat separator
        when = _parse_when(when_raw)
        cents = _cents(amount_raw)
        if when is None or cents is None:
            problems.append(number)
            continue
        book_direction = _direction(direction_raw, cents, kind)
        own = _own_account(party, item)
        if own:
            direction, flow, neutral_kind = "internal", "neutral", "transfer"
        else:
            direction = book_direction
            flow = _flow(direction, kind)
            neutral_kind = _neutral_kind(kind) if flow == "neutral" else None
        order_id = get("order")
        raw.append(Entry(
            id=_entry_id(order_id, when, kind, party, item, abs(cents), status),
            occurred_at=when,
            amount_cents=abs(cents),
            currency="CNY",
            direction=direction,
            flow=flow,
            neutral_kind=neutral_kind,
            counterparty=party,
            item=item,
            method=get("method"),
            status=status,
            note=note,
            book_direction=book_direction,
            own_account=own,
            order_id=order_id,
            merchant_order_id=get("merchant_order"),
        ))

    if not raw:
        raise WechatImportError(
            "No transaction rows could be read.",
            ["Check that the file is the .xlsx bill WeChat exported, not a summary or a screenshot."],
            "一行交易都读不出来。",
            ["请确认这是微信导出的 .xlsx 账单，不是汇总表或截图。"],
        )
    if len(problems) > max(5, len(raw) // 10):
        raise WechatImportError(
            f"{len(problems)} rows couldn't be read, which is too many to trust the result.",
            [f"First unreadable rows: {', '.join(map(str, problems[:5]))}."],
            f"有 {len(problems)} 行读不出来，太多了，结果不可靠。",
            [f"最先读不出来的行：{'、'.join(map(str, problems[:5]))}。"],
        )

    seen: set[str] = set()
    entries: list[Entry] = []
    duplicates = existing = 0
    for entry in raw:
        if entry.id in seen:
            duplicates += 1
            continue
        seen.add(entry.id)
        if seen_ids and entry.id in seen_ids:
            existing += 1
            continue
        entries.append(entry)

    entries, cat_notes, cat_notes_zh = categorize(entries, use_llm=use_llm)
    notes, notes_zh = [], []
    if problems:
        notes.append(f"Skipped {len(problems)} row{'s' if len(problems) != 1 else ''} that couldn't be read (first: row {problems[0]}).")
        notes_zh.append(f"跳过了 {len(problems)} 行读不出来的记录（第一行是第 {problems[0]} 行）。")
    if duplicates:
        notes.append(f"{duplicates} row{'s' if duplicates != 1 else ''} repeated a transaction number; the first copy is kept.")
        notes_zh.append(f"有 {duplicates} 行用了同一个交易单号；只保留第一笔。")
    if existing:
        notes.append(f"{existing} transaction{'s' if existing != 1 else ''} were already imported and are not added again.")
        notes_zh.append(f"有 {existing} 笔交易之前已经导入过，这次没有重复加入。")
    checks = _checks(declared, raw)
    if checks.get("count") and not checks["count"]["matches"]:
        notes.append(f"The file's own row count differs from the rows {BRAND} could read; the rows are treated as the record.")
        notes_zh.append(f"文件自带的笔数和 {BRAND} 读出的行数不一致；以实际读出的行为准。")
    for key, label, label_zh in (("income", "income", "收入"), ("expense", "expense", "支出"), ("neutral", "neutral", "中性交易")):
        check = checks.get(key)
        if check and not check["matches"]:
            notes.append(f"The file's own {label} total differs from the sum of its rows.")
            notes_zh.append(f"文件自带的{label_zh}总额和逐行加总不一致。")

    start = end = None
    if declared.get("period_start"):
        start = date.fromisoformat(declared["period_start"])
    if declared.get("period_end"):
        end = date.fromisoformat(declared["period_end"])
    if entries:
        start = start or min(e.date for e in entries)
        end = end or max(e.date for e in entries)
    return Statement(
        format="wechat_pay",
        currency="CNY",
        entries=entries,
        period_start=start,
        period_end=end,
        declared=declared,
        checks=checks,
        notes=notes + cat_notes,
        notes_zh=notes_zh + cat_notes_zh,
        raw_rows=len(raw),
        skipped=len(problems),
        duplicates=duplicates,
        existing_skipped=existing,
    )
