"""Ask's rules: plain-language questions answered from the deterministic overview (the route `ask.answer` takes
when no model is configured, and the engine the agent's tools call).

Two steps, kept apart on purpose:
1. Understand the question -> a small typed query (intent, category, merchant, period, amount).
   Rules do this by default. If an LLM is configured it may do it instead, but it only ever
   sees the question text plus category and merchant names, never balances or amounts.
2. Answer the query with integer-cent arithmetic over the overview. The LLM is not involved,
   so every number in an answer comes from the same calculation as the rest of the app.
"""
from __future__ import annotations

import calendar
import re
from dataclasses import dataclass, field
from datetime import date, timedelta

from . import advisor, ai, plan, whatif, widgets
from . import explain
from .brand import BRAND
from .explain import day, money as fmt
from .money import CATEGORY_NAMES, CATEGORY_NAMES_ZH, SUB_NAMES, SUB_NAMES_ZH, counts_as_flow, is_income, merchant_key, pretty_merchant
from .safe import safe_for

INTENTS = ("spending", "afford", "health", "credit", "card_match", "debt", "net_worth", "cash", "bills", "subscriptions", "top_categories", "income", "cash_flow", "interest", "cancel", "payday", "deposit_pattern", "help")
PERIODS = ("this_month", "last_month", "last_30", "last_90", "this_year")
PERIOD_NAMES = {"this_month": "this month", "last_month": "last month", "last_30": "in the last 30 days", "last_90": "in the last 90 days", "this_year": "this year"}

# Words people use -> (Plaid primary category, optional detailed-category prefix)
CATEGORY_WORDS: tuple[tuple[str, str, str | None], ...] = (
    (r"grocer|买菜|杂货|超市", "FOOD_AND_DRINK", "FOOD_AND_DRINK_GROCERIES"),
    (r"restaurant|dining|dinner|lunch|brunch|\bmeal|eating out|eat out|takeout|take-out|coffee|cafe|吃饭|晚饭|晚餐|午饭|餐厅|外卖|咖啡", "FOOD_AND_DRINK", "FOOD_AND_DRINK_RESTAURANT"),
    (r"\bfood\b|\bdrinks?\b", "FOOD_AND_DRINK", None),
    (r"\brent\b|utilit|electric|hydro|phone bill|internet|房租|租金|水电|电费|网费", "RENT_AND_UTILITIES", None),
    (r"shopping|amazon|clothes|merchandise|phone|iphone|laptop|macbook|ipad|electronics|\btv\b|camera|手机|电脑|衣服|购物|相机", "GENERAL_MERCHANDISE", None),
    (r"\bgas\b|fuel|transport|uber|lyft|transit|parking|commut|交通|打车|油费|停车|通勤", "TRANSPORTATION", None),
    (r"travel|flight|hotel|airbnb|vacation|trip|旅行|旅游|机票|酒店", "TRAVEL", None),
    (r"entertainment|streaming|movies|music|games|娱乐|电影|游戏", "ENTERTAINMENT", None),
    (r"health|medical|doctor|pharmacy|dental|医疗|看病|买药|医保|医药|药费", "MEDICAL", None),
    (r"insurance|software|services|daycare|tuition|education", "GENERAL_SERVICES", None),
    (r"loan|car payment|mortgage", "LOAN_PAYMENTS", None),
    (r"\bfees?\b|overdraft", "BANK_FEES", None),
    (r"personal care|haircut|salon|beauty", "PERSONAL_CARE", None),
    (r"\bhome\b|furniture|hardware|家居|家具", "HOME_IMPROVEMENT", None),
)
ZH_PERIODS = {"this_month": "本月", "last_month": "上个月", "last_30": "过去30天", "last_90": "过去90天", "this_year": "今年"}
ZH_SUGGESTIONS = ["这个月外出吃饭花了多少？", "未来两周有什么账单？", "我每个月订阅多少钱？", "我的净资产是多少？", "上个月收入怎么样？"]

def chinese(text: str) -> bool:
    return bool(re.search(r"[\u4e00-\u9fff]", text))

STOP = set("the and for from with this that what how much many did does have has your you are was were can could would will "
           "spend spent spending pay paid paying cost costs month months year week weeks last next days day money my on at in to of "
           "afford buy bill bills total about over under left big biggest large largest purchase purchases expense expenses transaction transactions average weekly monthly overall daily yearly annual recurring typical".split())

SUGGESTIONS = [
    "How much did I spend on groceries this month?",
    "Should I spend $200 on dinner this week?",
    "How am I doing financially?",
    "What bills are due in the next 2 weeks?",
    "What am I paying for subscriptions?",
    "Where is my money going this month?",
    "How much did I make last month?",
]


@dataclass
class Query:
    intent: str = "help"
    category: str | None = None
    subcategory: str | None = None
    merchant: str | None = None
    period: str = "this_month"
    days: int = 30
    amount_cents: int | None = None
    biggest: bool = False
    merchant_missing: str | None = None
    notes: list[str] = field(default_factory=list)
    month: int | None = None  # a named calendar month (1-12); the year resolves against as_of in window()
    deposit_text: str | None = None
    account: str | None = None
    deposit_kind: str = "all"


AMOUNT = re.compile(r"(?:\$|c\$|usd|cad)\s*(\d[\d,]*(?:\.\d{1,2})?)|(\d[\d,]*(?:\.\d{1,2})?)\s*(?:dollars|bucks|usd|cad)\b|(\d[\d,]*(?:\.\d{1,2})?)\s*(?:美元|美金|加元|澳元|元|块|刀)|(?<![\d.,])(\d[\d,]*(?:\.\d{1,2})?)(?![\d.,])", re.I)


ZH_NUM = {"零": 0, "一": 1, "两": 2, "二": 2, "三": 3, "四": 4, "五": 5, "六": 6, "七": 7, "八": 8, "九": 9}
ZH_UNIT = {"十": 10, "百": 100, "千": 1000, "万": 10000}


def zh_amount(q: str) -> int | None:
    """Chinese numerals before a money word: 两千块 → 2000, 三百刀 → 300. Small amounts only — nobody types 一万二千五 casually."""
    m = re.search(r"([零一二两三四五六七八九])([十百千])(?:[零一二两三四五六七八九])?\s*(?:美元|美金|加元|澳元|元|块|刀)", q)
    if not m:
        m2 = re.search(r"([零一二两三四五六七八九])(万)\s*(?:美元|美金|加元|澳元|元|块|刀)?", q)
        if m2 and re.search(r"(?:美元|美金|加元|澳元|元|块|刀|afford|买|花)", q):
            return ZH_NUM[m2.group(1)] * 10000 * 100
        return None
    total = ZH_NUM[m.group(1)] * ZH_UNIT[m.group(2)]
    tail = re.match(r"[十百千]?([零一二两三四五六七八九])", q[m.end(2):])
    if tail and m.group(2) in ("十", "百"):
        total += ZH_NUM[tail.group(1)]
    return total * 100


def parse_amount(q: str) -> int | None:
    km = re.search(r"\b(\d+(?:\.\d+)?)k\b", q.lower())
    if km and re.search(r"afford|spend|cost|buy|worth|买|花", q):
        return round(float(km.group(1)) * 1000 * 100)
    za = zh_amount(q)
    if za:
        return za
    for m in AMOUNT.finditer(q):
        raw = m.group(1) or m.group(2) or m.group(3) or m.group(4)
        tail = q[m.end():m.end() + 6].lower()
        if m.group(4) and re.match(r"\s*(days?|weeks?|months?|years?|%|天|周|个?月|年|％)", tail):
            continue  # "next 14 days" is a period, not an amount
        try:
            cents = round(float(raw.replace(",", "")) * 100)
        except ValueError:
            continue
        if cents > 0:
            return cents
    return None


def parse_period(q: str) -> tuple[str, int]:
    s = q.lower()
    m = re.search(r"(?:next|in|within|coming)\s+(\d{1,3})\s*(day|week|month)", s)
    days = 30
    if m:
        days = int(m.group(1)) * {"day": 1, "week": 7, "month": 30}[m.group(2)]
    elif re.search(r"this week|next week|7 days|a week", s):
        days = 7
    elif re.search(r"two weeks|2 weeks|fortnight|payday", s):
        days = 14
    else:
        zh = re.search(r"(?:未来|接下来|今后)\s*([0-9]{1,3}|两)?\s*(天|周|个?月)", s)
        if zh:
            n = 2 if zh.group(1) == "两" else int(zh.group(1) or 1)
            days = n * {"天": 1, "周": 7, "月": 30, "个月": 30}[zh.group(2)]
        elif re.search(r"这周|本周|下周|下个周", s):
            days = 7
    if "last month" in s or "previous month" in s or "上个月" in s or "上月" in s:
        return "last_month", days
    m = re.search(r"(?:last|past)\s+(\d{1,3})\s*(day|week|month)", s)
    if m:
        n = int(m.group(1)) * {"day": 1, "week": 7, "month": 30}[m.group(2)]
        return ("last_30" if n <= 45 else "last_90"), days
    m = re.search(r"(?:过去|最近)\s*(\d{1,3})\s*(天|周|个?月)", s)
    if not m:
        zm = re.search(r"(?:过去|最近)\s*([一两二三四五六七八九十])\s*(天|周|个?月)", s)
        if zm:
            zn = {"一": 1, "两": 2, "二": 2, "三": 3, "四": 4, "五": 5, "六": 6, "七": 7, "八": 8, "九": 9, "十": 10}[zm.group(1)]
            n = zn * {"天": 1, "周": 7, "月": 30, "个月": 30}[zm.group(2)]
            return ("last_30" if n <= 45 else "last_90"), days
    if m:
        n = int(m.group(1)) * {"天": 1, "周": 7, "月": 30, "个月": 30}[m.group(2)]
        return ("last_30" if n <= 45 else "last_90"), days
    if re.search(r"(?:last|past) (?:few|three|3) months|quarter", s):
        return "last_90", days
    if re.search(r"this year|year to date|ytd|so far this year|今年|年初至今", s):
        return "this_year", days
    return "this_month", days


def match_category(q: str) -> tuple[str | None, str | None]:
    s = q.lower()
    for pattern, cat, sub in CATEGORY_WORDS:
        if re.search(pattern, s):
            return cat, sub
    return None, None


def match_merchant(q: str, txns: list[dict]) -> str | None:
    """A distinctive word from the question that names one of the user's merchants, e.g. "netflix"."""
    words = {w for w in re.findall(r"[a-z]{4,}", q.lower()) if w not in STOP}
    if not words:
        return None
    hits: dict[str, int] = {}
    for t in txns:
        for w in merchant_key(t.get("merchant") or t["name"]).split():
            if w in words:
                hits[w] = hits.get(w, 0) + 1
    return max(hits, key=lambda w: (hits[w], len(w))) if hits else None


BANK_ALIASES = (
    "td", "td canada trust", "chase", "amex", "american express", "scotiabank", "bmo", "rbc", "cibc", "tangerine",
    "ally", "capital one", "bank of america", "wells fargo", "citi", "wealthsimple", "eq bank", "fidelity",
)


def match_account(q: str, txns: list[dict]) -> str | None:
    """A bank/account the user named, matched loosely enough for abbreviations like TD."""
    s = q.lower()
    names = sorted({(t.get("account_name") or "").split("••")[0].strip() for t in txns if t.get("account_name")})
    for name in names:
        low = name.lower()
        if low and len(low) >= 3 and low in s:
            return low
        words = [w for w in re.findall(r"[a-z]{4,}", low) if w not in STOP]
        if any(w in s for w in words):
            return low
    for alias in BANK_ALIASES:
        if re.search(rf"(?<![a-z]){re.escape(alias)}(?![a-z])", s):
            return alias
    return None


# "What's left after tax / what can I spend": answered by the one safe-to-spend number, never by cash minus bills.
SAFE_QUESTION = re.compile(r"after (the )?tax|tax(es)?\b.{0,30}\b(left|remain)|(left|remain\w*)\b.{0,30}\btax|free to spend|spendable|"
                           r"how much (can|could) i (safely )?spend|how much.{0,16}(left|remaining)|what('s| is) left|税后|交完税|扣完税|交税.{0,8}剩|扣税.{0,8}剩|还剩多少|剩多少钱|放心花|能花多少|可以花多少", re.I)


MONTH_WORDS = {"january": 1, "february": 2, "march": 3, "april": 4, "may": 5, "june": 6, "july": 7, "august": 8,
               "september": 9, "october": 10, "november": 11, "december": 12}


ZH_MONTH_NUM = {"一": 1, "二": 2, "两": 2, "三": 3, "四": 4, "五": 5, "六": 6, "七": 7, "八": 8, "九": 9, "十": 10, "十一": 11, "十二": 12}


def named_month(q: str) -> int | None:
    """The calendar month a question names — 'in october', '十月份' — as 1-12; the year resolves against as_of later."""
    s = q.lower()
    for word, num in MONTH_WORDS.items():
        if re.search(rf"\b{word}\b", s):
            return num
    m = re.search(r"(\d{1,2})\s*月", q)
    if m and 1 <= int(m.group(1)) <= 12:
        return int(m.group(1))
    z = re.search(r"(十一|十二|十|[一二两三四五六七八九])月", q)
    if z:
        return ZH_MONTH_NUM[z.group(1)]
    return None


def parse_rules(q: str, txns: list[dict]) -> Query:
    s = q.lower()
    period, days = parse_period(q)
    cat, sub = match_category(q)
    merchant = match_merchant(q, txns)
    amount = parse_amount(q)
    if re.search(r"\b(transfer|send|wire|move|pay) (money|\$)|转账|转钱|汇款|打钱|付款给", s):
        intent = "readonly"
    elif re.search(r"what (if|would happen if)|what happens if|假如|如果.*(会怎么样|会怎样)", s) \
            and re.search(r"\$?[\d,]|lose my (job|income)|lost my job|quit|laid off|失业|裁员|辞职|spend less|save more|少花|多存|pay.{0,20}(extra|more|faster|off)|多还|raise|涨薪|加薪", s):
        # a hypothetical about the future with a number or a named shock: the 24-month engine answers it
        # deterministically, whether or not the model is in the loop
        intent = "what_if"
    elif re.search(r"(which|what|best).{0,20}(credit )?card|credit card.{0,20}(recommend|best|worth|should i (get|apply))|apply for.{0,12}card|rewards card|cash ?back card|travel card|信用卡.{0,10}(推荐|哪张|哪个|划算|值得|申请|办理)|推荐.{0,6}信用卡|办卡|返现卡|买菜.{0,4}卡|加油.{0,4}卡", s) \
            and not re.search(r"(pay (off|down|my|the|it)|paying (off|down|my|the)|minimum payment|my (balance|debt)|carry a balance|\bapr\b|\bapy\b|cost me|costs? (of|on)|what.{0,8}cost|还款|还清|欠款|利息|利率)", s):
        intent = "card_match"
    elif re.search(r"afford|can i (buy|spend|pay|get)|should i (buy|spend|get|go)|is it ok(ay)? (to|if i) (buy|spend)|worth (it|buying|upgrading|getting|replacing)|safe to spend|买得起|能不能买|能买|该不该买|可以买|能花|能不能花|能换|值得买|付得起|付不起|splurge|treat myself|guilt-free|放纵|犒劳|奖励自己|想买|想换个|想换台|合适吗|适合买吗|thinking of (getting|buying)|eyeing|tempted to (buy|get|book)|建议吗|适合买|要不要买|值不值得买|负担得起|能承受|能出去吃|出去吃顿|能去.{0,4}(吃|玩)|可以出去吃", s) \
            or re.search(r"(do i have|is there) enough( money)? (for|to)|is \$?[0-9,]+ too much (for|to)|too much (for|to spend on)|will i make (?!it to|it$)", s) \
            or SAFE_QUESTION.search(s):
        intent = "afford"
    elif re.search(r"run out of money|going broke|go broke|money.{0,10}run out|钱会?花光|花光钱|破产|钱不够花|钱够不够用|够不够用|还能撑多久|撑多久|撑得过|gonna be okay|going to be okay|make it to (payday|next paycheck)|paycheck away from|one paycheck|overdraft|透支", s):
        intent = "health"
    elif re.search(r"how am i doing|financial health|my finances|am i (saving|on track|ok)|saving enough|emergency fund|savings rate|what should i do|what do i do|what.{0,8}next step|give me.{0,12}advice|any advice|action plan|how (can|do|should) i (improve|fix|manage|save more|get out of debt|handle|plan)|help me (with )?(my )?(money|finances|budget|debt)?|财务|财务健康|应急|理财状况|存的?钱?够(不够|吗|么)|存够|储蓄够|我该怎么办|该怎么办|怎么办|给我.{0,6}建议|有什么建议|理财建议|省钱建议|下一步(做什么|怎么办)|怎么(改善|省钱|理财|规划|还债)|帮我规划", s) \
            and not re.search(r"credit (score|rating|report|history|health|utili[sz]ation)|信用分|信用评分|征信|信用记录|信用(健康|状况)", s):
        intent = "health"
    elif re.search(r"cancel|退订|取消|stop paying (for|to)|stop (my )?subscription", s) and merchant:
        intent = "cancel"
    elif re.search(r"subscri|订阅|续费|会员|price (rise|increase|hike)|more expensive|raised? the price|涨价|加价", s) \
            or (re.search(r"(go|went|gone|going) up", s) and not re.search(r"spen[dt]|spending|花|支出|消费", s)):
        intent = "subscriptions"
    elif merchant and re.search(r"when (does|do|is|will).*(charge|charge me|come out|renew|hit|bill)|when is the .{0,24}(payment|due)|charge date|renewal date|什么时候(扣|续|扣费)|何时(扣|续)", s):
        intent = "bills"
    elif re.search(r"\b(bills?|due|upcoming|coming up|recurring)\b|账单|待付|接下来.*(付|扣)|(要|该|得|需要)(付|交)|到期|没付|未付|还要交|什么时候(扣|扣款|扣费)", s) and not re.search(r"spen[dt]", s):
        intent = "bills"
    elif re.search(r"owe.*(before|by|until|this month|next)", s):
        intent = "bills"
    elif re.search(r"credit (score|rating|report|history|health|utili[sz]ation)|\butili[sz]ation\b|(build|improve|raise|boost|fix|hurt|hurting|affect(ing)?)\b.{0,12}\bcredit\b|信用分|信用评分|征信|信用记录|信用(健康|状况)|(额度|信用卡).{0,6}(使用率|用了多少)|使用率|建立信用|养信用|提高信用", s):
        intent = "credit"
    elif re.search(r"\binterest\b|\bapr\b|\bapy\b|利息|利率|(credit card|卡).{0,24}(cost|costing|charge|charging)|cost.{0,16}(interest|卡息)", s) \
            and not re.search(r"compound interest|复利|what is (interest|apr|apy)|什么是(利息|利率)|explain interest", s):
        intent = "interest"
    elif re.search(r"\b(debt|debts|liabilities|liability|loans?)\b|what do i owe|how much do i owe|total owed|负债|欠款|欠了多少|欠多少|外债|贷款", s) \
            and not re.search(r"net worth|净资产", s):
        intent = "debt"
    elif re.search(r"net worth|worth|assets|owe|净资产|资产|欠|richer or poorer|越来越(有钱|穷)", s):
        intent = "net_worth"
    elif re.search(r"(which|what) month.{0,20}(most|best|highest)|哪个月.{0,6}(最多|最高)", s) and re.search(r"earn|income|make|挣|赚|收入", s):
        intent = "income"
    elif re.search(r"(biggest|largest|big) (paycheck|paycheque|deposit|income|payment received)|最大(一笔)?(收入|进账)|最大笔收入", s):
        intent = "income"
    elif re.search(r"(biggest|largest|big) (purchase|expense|transaction|spending)|大额(支出|消费)|最大笔|最大的一?笔", s):
        intent = "spending"
    elif re.search(r"where.*(money|it|paycheck) go|biggest|top (categor|spend)|most on|breakdown|what (have|am) i (been )?(buying|spending)|钱都去哪|钱都花在哪|花在哪里|花在哪儿|花在.*最多|最大.*开支|主要花|哪里能省钱|哪里可以省|该削减|削减什么", s):
        intent = "top_categories"
    elif re.search(r"(government|tax|gst|hst|cra|irs).*(reimburse|refund|benefit|payment|deposit)|when (does|do|will) the (cra|irs).{0,20}(pay|send)|reimburse|deposit pattern|next payment from the government|when.*(receive|get).*(reimbursement|refund|benefit)|政府.*(退税|报销|补贴|到账)|下一笔.*(退税|报销|补贴)", s):
        intent = "deposit_pattern"
    elif merchant and re.search(r"when (does|do|will).*(pay|pay me|land|arrive|come in|deposit)|when.*(money|income).*(arrive|land|come)|什么时候到账|啥时候到账|多久到账", s):
        intent = "deposit_pattern"
    elif re.search(r"when (do|does|is|will).*(paid|paycheck|payday|salary)|next (paycheck|payday)|什么时候.{0,6}(发工资|发薪|到账|到)|工资什么时候|下次(发工资|发薪)|发工资|钱什么时候到", s):
        intent = "payday"
    elif re.search(r"spend(ing)? (more|less) than (i )?(earn|make)|花的比(挣|赚)|入不敷出|月光|(monthly |each month )?deficit|lose .* (each|a|per) month|losing money|(how much (do|am) i )?los(e|ing)( money)? (each|a|per|every) month|每月(亏|亏多少|赤字)|(一个|每)月亏", s) \
            or (re.search(r"spen[dt]|spending|支出|花", s) and re.search(r"income|earn|make|made|收入|挣|赚", s) and re.search(r"\band\b|compar|vs\.?\b|和|与|对比", s)):
        intent = "cash_flow"
    elif re.search(r"\b(income|earn|earned|earnings|make|made|paid me|got paid|get paid|salary|revenue|paychecks?|pay ?days?|came in|comes in|coming in|brought in|deposits?)\b|(money|cash|anything).{0,12}(came|come|coming) in|收入|工资|赚|到账|进账", s):
        intent = "income"
    elif re.search(r"(in|inside) (my )?(savings?|checking|bank account)|savings? account|储蓄账户|存款账户|存款有", s):
        intent = "cash"
    elif re.search(r"save[d]?|saving|cash ?flow|net\b|left over|surplus|结余|存下|能存|存多少|存钱|现金流|剩下", s):
        intent = "cash_flow"
    elif re.search(r"balance|how much (cash|money) (do i have|is there)|in (my )?(checking|bank)|cash|余额|现金|可用|还有多少钱|有多少钱", s):
        intent = "cash"
    elif re.search(r"spen[dt]|cost|pay(ing)? for|paid for|how much (on|for|at)|what did i buy|花|消费|支出|买了什么", s) or cat or merchant:
        intent = "spending"
    else:
        intent = "help"
    query = Query(intent, cat, sub, merchant, period, days, amount)
    if intent in ("spending", "income", "cash_flow", "top_categories") and period == "this_month":
        # a named month is a stronger window than the default — but "this month" itself stays this month
        nm = named_month(q)
        if nm and not re.search(r"this month|这个月|本月", s):
            query.month = nm
        elif re.search(r"(last\s+)?christmas|holiday season|圣诞", s):
            query.month = 12
        elif re.search(r"thanksgiving|感恩", s):
            query.month = 11
    if intent == "deposit_pattern":
        if re.search(r"government|benefit|gst|hst|cra|irs|政府|补贴|退税", s):
            query.deposit_text = "government"
        elif re.search(r"reimburse|报销", s):
            query.deposit_text = "reimbursement"
        elif re.search(r"refund", s):
            query.deposit_text = "refund"
        else:
            query.deposit_text = merchant
        query.account = match_account(q, txns)
    if intent == "spending":
        query.biggest = bool(re.search(r"(biggest|largest|big) (purchase|expense|transaction|spending)|大额(支出|消费)|最大笔|最大的一?笔", s))
        if not merchant:
            miss = re.search(r"(?:\bat|\bfrom|在)\s*([A-Z][A-Za-z0-9&']{2,})", q) or re.search(r"在\s*([A-Za-z][A-Za-z0-9&']{2,})", q) \
                or re.search(r"(?:\bat|\bfrom)\s+([a-z][a-z0-9&']{3,})", q) \
                or re.search(r"^([a-z][a-z0-9&']{3,})\s+(spending|spend|spent|purchases?)\b", q)
            if miss and miss.group(1).lower() not in STOP and not match_category(miss.group(1))[0]:
                query.merchant_missing = miss.group(1)
    return query


def parse_llm(q: str, txns: list[dict]) -> Query | None:
    """Let the LLM map the question to a query. It sees names only, never amounts; its output is validated."""
    merchants = sorted({(t.get("merchant") or t["name"])[:40] for t in txns if t["amount_cents"] < 0})[:80]
    system = (
        "You turn a personal-finance question into a JSON query for a calculator. You never answer it yourself. "
        'Reply with only a JSON object: {"intent": one of ' + ", ".join(INTENTS)
        + ', "category": one of ' + ", ".join(CATEGORY_NAMES) + ' or null, "subcategory": "FOOD_AND_DRINK_GROCERIES" or '
        '"FOOD_AND_DRINK_RESTAURANT" or null, "merchant": a single lowercase word from one of the merchant names or null, '
        '"period": one of ' + ", ".join(PERIODS) + ', "days": integer 1-90 for upcoming bills, '
        '"amount": the amount of money written in the question as a number, or null}.'
    )
    data = ai.chat_json(system, f"Merchants: {merchants}\nQuestion: {q}")
    if not data or data.get("intent") not in INTENTS:
        return None
    cat = data.get("category") if data.get("category") in CATEGORY_NAMES else None
    sub = data.get("subcategory") if data.get("subcategory") in SUB_NAMES else None
    if sub:
        cat = "FOOD_AND_DRINK"
    merchant = data.get("merchant")
    merchant = merchant.lower() if isinstance(merchant, str) and re.fullmatch(r"[a-zA-Z]{3,}", merchant) else None
    if merchant and not any(merchant in merchant_key(t.get("merchant") or t["name"]).split() for t in txns):
        merchant = None
    period = data.get("period") if data.get("period") in PERIODS else "this_month"
    try:
        days = max(1, min(90, int(data.get("days") or 30)))
    except (TypeError, ValueError):
        days = 30
    # The amount must be one the user actually wrote: the model may read it, never invent it.
    amount = parse_amount(q) if data.get("amount") is not None else None
    return Query(data["intent"], cat, sub, merchant, period, days, amount)


def day_offset(q: str, as_of: date) -> date | None:
    """A single day the question names — yesterday, last friday, 昨天 — as a date."""
    s = q.lower()
    if re.search(r"\byesterday\b|昨天|昨日", s):
        return as_of - timedelta(days=1)
    if re.search(r"\btoday\b|今天", s):
        return as_of
    weekdays = {"monday": 0, "tuesday": 1, "wednesday": 2, "thursday": 3, "friday": 4, "saturday": 5, "sunday": 6}
    zh_days = {"周一": 0, "星期一": 0, "周二": 1, "星期二": 1, "周三": 2, "星期三": 2, "周四": 3, "星期四": 3,
               "周五": 4, "星期五": 4, "周六": 5, "星期六": 5, "周日": 6, "星期日": 6, "周天": 6, "星期天": 6}
    m = re.search(r"(?:last\s+)?(monday|tuesday|wednesday|thursday|friday|saturday|sunday)", s)
    if m:
        wd = weekdays[m.group(1)]
        delta = (as_of.weekday() - wd) % 7 or 7
        return as_of - timedelta(days=delta)
    z = re.search(r"(上?周[一二三四五六日天]|上?星期[一二三四五六日天])", q)
    if z:
        for k, wd in zh_days.items():
            if z.group(1).endswith(k):
                delta = (as_of.weekday() - wd) % 7 or 7
                if z.group(1).startswith("上"):
                    delta += 7
                return as_of - timedelta(days=delta)
    return None


def month_window(month: int, as_of: date) -> tuple[date, date]:
    """The full window of a named calendar month, nearest past occurrence."""
    year = as_of.year if month <= as_of.month else as_of.year - 1
    start = date(year, month, 1)
    end = (date(year + (month == 12), month % 12 + 1, 1) if month < 12 else date(year + 1, 1, 1)) - timedelta(days=1)
    end = (date(year, month + 1, 1) - timedelta(days=1)) if month < 12 else (date(year + 1, 1, 1) - timedelta(days=1))
    return start, min(end, as_of)


def window(period: str, as_of: date) -> tuple[date, date]:
    if period == "last_month":
        end = as_of.replace(day=1) - timedelta(days=1)
        return end.replace(day=1), end
    if period == "last_30":
        return as_of - timedelta(days=29), as_of
    if period == "last_90":
        return as_of - timedelta(days=89), as_of
    if period == "this_year":
        return as_of.replace(month=1, day=1), as_of
    return as_of.replace(day=1), as_of




def _txn_out(t: dict) -> dict:
    return {k: t.get(k) for k in ("id", "date", "name", "merchant", "amount_cents", "category_name", "account_name", "logo")}


# Phrases the rules parse back to the same category, used to build follow-up questions.
CATEGORY_PHRASES = {
    "FOOD_AND_DRINK": "food", "RENT_AND_UTILITIES": "rent and utilities", "GENERAL_MERCHANDISE": "shopping",
    "TRANSPORTATION": "transportation", "TRAVEL": "travel", "ENTERTAINMENT": "entertainment", "MEDICAL": "health",
    "LOAN_PAYMENTS": "loans", "BANK_FEES": "fees", "PERSONAL_CARE": "personal care", "HOME_IMPROVEMENT": "home",
}


def followups(q: Query, res: dict, o: dict) -> list[str]:
    """Two or three natural next questions, each one the rules can answer."""
    if chinese(res.get("question", "")):
        if q.intent == "spending":
            other = "这个月外出吃饭花了多少？" if q.period == "last_month" else "上个月外出吃饭花了多少？"
            return [other, "未来两周有什么账单？", "我每个月订阅多少钱？"]
        if q.intent == "bills":
            return ["我每个月订阅多少钱？", "现在还有多少现金？", "这个月外出吃饭花了多少？"]
        if q.intent == "subscriptions":
            return ["未来两周有什么账单？", "这个月外出吃饭花了多少？"]
        if q.intent == "net_worth":
            return ["现在还有多少现金？", "上个月收入怎么样？"]
        if q.intent == "credit":
            return ["我的信用卡利息一年要花多少？", "我的净资产是多少？"]
        if q.intent in ("income", "cash_flow"):
            return ["这个月钱都花在哪里了？", "未来两周有什么账单？"]
        if q.intent == "cancel":
            return ["我每个月订阅多少钱？", "未来两周有什么账单？"]
        if q.intent == "payday":
            return ["上个月收入怎么样？", "未来两周有什么账单？"]
        if q.intent == "deposit_pattern":
            return ["什么时候发工资？", "上个月收入怎么样？", "未来两周有什么账单？"]
        if q.intent == "interest":
            return ["我的净资产是多少？", "现在还有多少现金？"]
        if q.intent == "afford":
            return ["未来两周有什么账单？", "这个月钱都花在哪里了？", "我能放心花多少？"] if q.amount_cents is not None else ["未来两周有什么账单？", "什么时候发工资？", "这个月钱都花在哪里了？"]
        return ["这个月钱都花在哪里了？", "我的净资产是多少？", "我每个月订阅多少钱？"]
    if q.intent == "spending":
        what = q.merchant or {"FOOD_AND_DRINK_GROCERIES": "groceries", "FOOD_AND_DRINK_RESTAURANT": "eating out"}.get(q.subcategory or "") or CATEGORY_PHRASES.get(q.category or "")
        out = []
        if what:
            prep = "at" if q.merchant else "on"
            other = "last month" if q.period != "last_month" else "this month"
            out.append(f"How much did I spend {prep} {what} {other}?")
            if q.period != "this_year":
                out.append(f"How much did I spend {prep} {what} this year?")
        else:
            out.append("Where is my money going this month?")
        out.append("Can I afford $200 this week?")
        return out
    if q.intent == "afford":
        if q.amount_cents is None:
            return ["What bills are due in the next 2 weeks?", "When do I get paid?", "Where is my money going this month?"]
        return ["How much can I safely spend?", "What bills are due in the next 2 weeks?", "Where is my money going this month?"]
    if q.intent == "bills":
        return ["Can I afford $300 this week?", "What am I paying for subscriptions?"]
    if q.intent == "subscriptions":
        subs = [r for r in o["recurring"] if r["kind"] == "subscription"]
        word = next((w for r in subs for w in merchant_key(r["merchant"]).split() if len(w) >= 4 and w not in STOP), None)
        out = [f"How much did I spend at {word} this year?"] if word else []
        return out + ["What bills are due in the next 2 weeks?"]
    if q.intent == "top_categories":
        cats = [c for c in o["spending"]["categories"] if c["cents"] > 0 and c["id"] in CATEGORY_PHRASES]
        out = [f"How much did I spend on {CATEGORY_PHRASES[cats[0]['id']]} last month?"] if cats else []
        return out + ["Did I save money last month?", "What am I paying for subscriptions?"]
    if q.intent == "income":
        return ["Did I save money last month?", "What's my net worth?"]
    if q.intent == "cash_flow":
        return ["Where is my money going this month?", "How much did I make last month?"]
    if q.intent == "net_worth":
        return ["How much cash do I have?", "Did I save money last month?"]
    if q.intent == "credit":
        return ["What does my credit card interest cost me?", "What's my net worth?"]
    if q.intent == "payday":
        return ["How much did I make last month?", "What bills are due in the next 2 weeks?"]
    if q.intent == "deposit_pattern":
        return ["When do I get paid?", "How much did I make last month?", "What bills are due in the next 2 weeks?"]
    if q.intent == "cancel":
        return ["What am I paying for subscriptions?", "What bills are due in the next 2 weeks?"]
    if q.intent == "interest":
        return ["What's my net worth?", "How am I doing financially?"]
    if q.intent == "cash":
        return ["Can I afford $400 this week?", "What bills are due in the next 2 weeks?"]
    return []


def respond(question: str, q: Query, router: str, o: dict, txns: list[dict], hidden_set: set[str]) -> dict:
    """One calculation's answer, with the cards that illustrate it."""
    if q.intent == "top_categories" and (q.month or q.period != "this_month"):
        q.intent = "spending"  # "where did my money go in October" is about October, not the running month
    res = _calc(question, q, router, o, txns, hidden_set)
    ctx = res.pop("_ctx", {})
    if q.intent == "spending":
        ctx = {**ctx, "category": q.category, "subcategory": q.subcategory}
    built = widgets.build(q.intent, res, o, txns, ctx)
    res["widgets"] = res.get("widgets") or built   # some calculations (what_if) build their own
    return res


def _zh_purchase_what(q: Query) -> str:
    return q.merchant or SUB_NAMES_ZH.get(q.subcategory or "") or CATEGORY_NAMES_ZH.get(q.category or "", "这类东西")


def localize_purchase_zh(a: dict, q: Query, cur: str) -> dict:
    """Use the structured purchase calculation to write the fallback in Chinese; numbers are unchanged."""
    m = lambda c: fmt(c, cur)
    d = dict(a["data"])
    amount, typical, usual_month, this_month = d["amount"], d.get("typical"), d.get("usual_month"), d.get("this_month")
    surplus, safe = d["surplus"], d["safe"]
    until = day(date.fromisoformat(d["until"]), zh=True)
    held = f"{until}前要付的账单 {m(d['due'])}" + (f"和预留的税款 {m(d['tax'])}" if d.get("tax") else "")
    what = _zh_purchase_what(q)
    headlines = {"yes": "可以买", "comfortable": "可以轻松承担", "splurge": "可以，但有点奢侈", "big": "可以，但金额不小",
                 "stretch": "有点吃力", "tight": "会很紧", "no": "现在不建议"}
    parts: list[str] = []
    if a["verdict"] == "no":
        parts.append(f"{m(amount)}超过你当前可动用的现金 {m(d['cash'])}")
    elif a["verdict"] == "tight":
        parts.append(f"虽然有这些现金，但花完后只剩 {m(d['cash'] - amount)}，不够{held}")
    else:
        if d.get("dips"):
            parts.append(f"它超过了{until}前能放心花的 {m(max(0, safe))}，会动用你在{held}之外留的 {d['cushion_months']:g} 个月安全垫（{m(d['cushion_floor'])}）")
        if typical and amount >= typical * 2:
            parts.append(f"它相当于你平时一次{what} {m(typical)} 的 {amount / typical:.1f} 倍")
        if this_month is not None and usual_month and this_month + amount > usual_month:
            parts.append(f"本月{what}会达到 {m(this_month + amount)}，通常是 {m(usual_month)}")
        if surplus > 0:
            share = round(amount / surplus * 100)
            if share > 100:
                parts.insert(0, f"这相当于你 {amount / surplus:.1f} 个月的通常结余（每月 {m(surplus)}）")
            else:
                parts.append(f"会用掉你每月通常结余 {m(surplus)} 的 {share}%")
        elif surplus <= 0:
            parts.append("最近你的支出大约高于收入，所以这笔钱会直接动用存款")
        if a["profile"].get("irregular") and amount > max(1, a["profile"].get("flexible_cents", 0)) * 0.2:
            parts.append("你的收入不稳定，大额一次性支出最好等下一笔收入到账后再付")
        if a["profile"].get("high_apr_debt") and amount > 10_000:
            debt = a["profile"]["high_apr_debt"][0]
            parts.append(f"{debt['name']}还有 {m(debt['balance_cents'])}、利率 {debt['apr']}% 的欠款；先还它相当于确定获得同样利率的回报")
        if not parts:
            parts.append(f"买完后，{until}前你仍能放心花 {m(safe - amount)}")
    answer = "；".join(parts[:3]) + "。"
    facts = a["facts_zh"]
    method = [f"把 {m(amount)} 与{until}前能放心花的钱比较：现金 {m(d['cash'])}，减去账单 {m(d['due'])}"
              + (f"、预留税款 {m(d['tax'])}" if d.get("tax") else "") + f"，再留出 {d['cushion_months']:g} 个月的安全垫 {m(d['cushion_floor'])}，剩下 {m(safe)}。",
              "你的通常月份取最近几个完整月的平均：收入减去支出后得到每月结余。",
              "同类消费的中位数来自过去一年你的真实交易。",
              "必需开支包括住房、水电、贷款、保险、医疗、交通、税费和食品杂货。"]
    return {**a, "headline": headlines.get(a["verdict"], a["headline"]), "answer": answer, "facts": facts, "method": method}


def safe_answer(sf: dict, cur: str, zh: bool, question: str = "") -> dict:
    """The answer to "how much can I spend / what's left after tax", built only from safe.safe_to_spend."""
    m = lambda c: fmt(c, cur)  # noqa: E731
    until = date.fromisoformat(sf["until"])
    ni = sf.get("next_income")
    cents, per_day, cash, bills, tax, cushion = sf["cents"], sf["per_day_cents"], sf["cash_cents"], sf["bills_cents"], sf["tax_cents"], sf["cushion_cents"]
    months, rate, se, later = sf["cushion_months"], sf["tax_rate_pct"], sf["self_employed"], sf.get("bills_after_income_cents", 0)
    asks_tax = bool(re.search(r"tax|税", question, re.I))
    irregular_default = sf.get("cushion_source") == "auto" and sf.get("irregular")
    if zh:
        lead = "" if ni else "目前没有能确定的固定收入，所以按 30 天算。"
        when = f"到{day(until, zh=True)}（{ni['merchant']} 预计到账约 {m(ni['cents'])}）之前" if ni else f"到{day(until, zh=True)}前"
        daily = f"，每天大约 {m(per_day)}" if per_day > 0 and sf["days"] > 1 else ""
        bills_zh = f"这期间到期的账单 {m(bills)}" if not later else f"要留给账单的 {m(bills)}（含发薪后下一笔收入不够付的部分）"
        parts = (f"现金 {m(cash)}，减去{bills_zh}" + (f"、预留税款 {m(tax)}（按 {rate}% 估算）" if se else "")
                 + f"，再留出 {months:g} 个月的安全垫 {m(cushion)}")
        target = sf.get("cushion_target_cents", cushion)
        if cents > 0:
            answer = f"{lead}{when}，你能放心花 {m(cents)}{daily}。算法是：{parts}。"
        elif sf.get("shortfall"):
            answer = (f"{lead}{when}，钱不够：这期间的账单" + ("和预留税款" if se else "") + f"比你手上的现金 {m(cash)} 多 {m(-cents)}。"
                      "先付必需的账单，其他消费先缓一缓。")
        else:
            answer = (f"{lead}{when}，暂时没有能放心花的钱。付完这期间的账单 {m(bills)}" + (f" 和预留税款 {m(tax)}" if se else "")
                      + f" 后，剩下的 {m(cushion)} 都留作安全垫（目标是 {months:g} 个月必要开支 {m(target)}）。安全垫攒够之前，先只花必需的。")
        if se and asks_tax:
            answer += f"税款已经单独留好 {m(tax)}，这个数字是扣完税之后的。"
        elif asks_tax:
            answer += "目前没有预留税款：你没有设置“我自己交税”，也没发现预缴税记录；如果你自己报税，可以在设置里打开。"
        if sf.get("provisional"):
            answer += f"这是暂定数字：{sf['provisional_reason_zh']}"
        facts = [{"label": "可用现金", "value": m(cash)}, {"label": f"{day(until, zh=True)}前到期的账单" if not later else "要留给账单", "value": m(bills)}]
        if se:
            facts.append({"label": f"预留税款（按 {rate}% 估算）", "value": m(tax)})
        facts += [{"label": f"安全垫（{months:g} 个月必要开支）", "value": m(cushion) if cushion >= sf.get("cushion_target_cents", cushion) else f"{m(cushion)} / {m(sf['cushion_target_cents'])}"},
                  {"label": f"{day(until, zh=True)}前能放心花", "value": m(cents)}]
        if per_day > 0 and sf["days"] > 1:
            facts.append({"label": "每天大约", "value": m(per_day)})
        method = ["能放心花 = 现金 − 下次进账前到期的账单 − 预留税款（仅自己交税的人）− 安全垫。首页、问答、提醒和买前检查都用这一个数字。",
                  (f"下次进账：{ni['merchant']}，按它的固定节奏预计在{day(until, zh=True)}到账。" if ni else "没有能预测的固定收入，所以按未来 30 天计算。"),
                  "账单是这期间预计的定期付款，包括按你的还卡习惯预计的信用卡还款" + (f"；另外留了 {m(later)}，因为发薪后紧接着的账单，后面几笔收入不够付。" if later else "。"),
                  (f"税款是估算：上次预缴税之后收到的自雇收入 × {rate}%（工资已经代扣税，不计入），且不少于 30 天内要交的预缴税。" if se
                   else "没有预留税款：你没有被标记为自己交税。"),
                  f"安全垫是 {months:g} 个月的必要开支（住房、水电、贷款、保险、食品杂货、交通等，不含税款）"
                  + ("；你的收入不稳定，所以默认留 2 个月。" if irregular_default else "；这是你自己设的。" if sf.get("cushion_source") == "user" else "。")]
    else:
        when = f"until {day(until)}, when about {m(ni['cents'])} from {ni['merchant']} should arrive" if ni else f"until {day(until)}"
        daily = f"about {m(per_day)} a day" if per_day > 0 and sf["days"] > 1 else ""
        tail = " (with no steady income to count on, this covers 30 days)" if not ni else (f", {daily}" if daily else "")
        mo = f"{months:g} month" + ("" if months == 1 else "s")
        bills_en = "in bills due by then" if not later else "kept for bills (some fall after payday, and the coming pay won't cover them)"
        parts = (f"{m(cash)} in cash, minus {m(bills)} {bills_en}" + (f", {m(tax)} set aside for tax ({rate}% estimate)" if se else "")
                 + f" and a {months:g}-month safety cushion of {m(cushion)}")
        target = sf.get("cushion_target_cents", cushion)
        if cents > 0:
            answer = f"You can safely spend {m(cents)} {when}{tail}. That's {parts}."
        elif sf.get("shortfall"):
            answer = (f"You're {m(-cents)} short {when}: the bills" + (" and tax set aside" if se else "")
                      + f" due by then come to more than your {m(cash)} in cash. Pay the essentials first and hold off on extras.")
        else:
            answer = (f"Nothing is safe to spend {when}. After {m(bills)} in bills" + (f" and {m(tax)} set aside for tax" if se else "")
                      + f", the {m(cushion)} left goes toward your {months:g}-month cushion ({m(target)} target). Until it's full, stick to essentials.")
        if se and asks_tax:
            answer += f" Tax is already set aside ({m(tax)}), so this is what's left after tax."
        elif asks_tax:
            answer += " No tax is set aside: you aren't marked as paying your own tax and no estimated-tax payments were found. If you do, turn it on in settings."
        if sf.get("provisional"):
            answer += f" Provisional: {sf['provisional_reason']}"
        facts = [{"label": "Cash available", "value": m(cash)}, {"label": f"Bills due by {day(until)}" if not later else "Kept for bills", "value": m(bills)}]
        if se:
            facts.append({"label": f"Tax set aside ({rate}% estimate)", "value": m(tax)})
        facts += [{"label": f"Safety cushion ({mo} of essentials)", "value": m(cushion) if cushion >= sf.get("cushion_target_cents", cushion) else f"{m(cushion)} of {m(sf['cushion_target_cents'])}"},
                  {"label": f"Safe to spend until {day(until)}", "value": m(cents)}]
        if per_day > 0 and sf["days"] > 1:
            facts.append({"label": "About per day", "value": m(per_day)})
        method = ["Safe to spend = cash − bills due before your next income − tax set aside (only if you pay your own tax) − safety cushion. "
                  "Home, Ask, alerts and the purchase check all use this one number.",
                  (f"Next income: {ni['merchant']} on {day(until)}, predicted from its steady rhythm." if ni else "No steady income could be predicted, so this covers the next 30 days."),
                  "Bills are the recurring payments expected by then, including card payments your habit predicts" + (f"; it also keeps {m(later)} for bills right after that payday that the next paychecks won't cover." if later else "."),
                  (f"Tax is an estimate: {rate}% of the self-employment income received since your last estimated-tax payment (wages are left out, their tax is withheld), "
                   "and never less than an estimated-tax payment due within 30 days." if se else "No tax is set aside: you're not marked as paying your own tax."),
                  f"The cushion is {mo} of essentials (housing, utilities, loans, insurance, groceries, transport; tax left out)"
                  + ("; 2 months because your income is irregular." if irregular_default else "; you chose it." if sf.get("cushion_source") == "user" else ".")]
    return {"headline": m(cents), "answer": answer, "facts": facts, "method": method}


def localize_health_zh(a: dict) -> dict:
    """Write the deterministic financial-health fallback in Chinese from its structured profile."""
    p = dict(a["profile"])
    cur = a["currency"]
    m = lambda c: fmt(c, cur)
    notes: list[str] = []
    if p.get("cushion_months") is not None:
        tail = "，缓冲很扎实" if p["cushion_months"] >= 6 else "，低于常见的三到六个月缓冲" if p["cushion_months"] < 3 else ""
        notes.append(f"你的现金可以覆盖 {p['cushion_months']} 个月的必需开支{tail}")
    if p.get("savings_rate") is not None:
        notes.append(f"你大约能存下收入的 {p['savings_rate']}%" if p["savings_rate"] >= 0 else f"你的支出大约比收入多 {-p['savings_rate']}%")
    if p.get("high_apr_debt"):
        d = p["high_apr_debt"][0]
        notes.append(f"{d['name']}还有 {m(d['balance_cents'])}、利率 {d['apr']}% 的欠款，这是成本最高的一笔钱")
    elif p.get("carried_debt_no_apr"):
        d = p["carried_debt_no_apr"][0]
        extra = f"（今年已实际产生 {m(p['interest_ytd_cents'])} 信用卡利息）" if p.get("interest_ytd_cents") else ""
        notes.append(f"{d['name']}还有 {m(d['balance_cents'])} 的未还欠款，银行未提供利率，只要没全额还清就会继续计息{extra}")
    if p.get("irregular"):
        notes.append(f"收入不稳定（最近 {p['months']} 个月里有 {p['months_without_income']} 个月没有入账），所以现金缓冲更重要")
    answer = "；".join(notes) + "。" if notes else "历史数据还不够，暂时无法完整判断。"
    facts = a["facts_zh"]
    headline = f"每月存下 {p['savings_rate']}%" if p.get("savings_rate") is not None and p["savings_rate"] >= 0 else (f"每月超支 {-p['savings_rate']}%" if p.get("savings_rate") is not None else a.get("headline"))
    method = [f"取最近 {p['months']} 个完整月的收入和支出平均值（不含转账和信用卡还款）。",
              "必需开支包括住房、水电、贷款、保险和服务、医疗、交通、税费以及食品杂货。",
              "现金缓冲等于可动用现金除以一个月的必需开支。"]
    return {**a, "headline": headline, "answer": answer, "facts": facts, "method": method}


def _calc(question: str, q: Query, router: str, o: dict, txns: list[dict], hidden_set: set[str]) -> dict:
    cur = o["currency"]
    as_of = date.fromisoformat(o["as_of"])
    m = lambda c: fmt(c, cur)

    res: dict = {"question": question, "intent": q.intent, "router": router, "currency": cur, "as_of": o["as_of"],
                 "facts": [], "method": [], "transactions": [], "items": [], "suggestions": []}

    if q.intent == "readonly":
        # the honest boundary: Plainsight never moves money, and the answer says what it CAN do instead
        zh = chinese(question)
        if zh:
            res["headline"] = "我不动钱"
            res["answer"] = f"{BRAND} 对你的银行只有只读权限——永远不可能转账、付款或动任何钱。我能做的是告诉你转不转得起、什么时候转安全。"
        else:
            res["headline"] = "I never move money"
            res["answer"] = f"{BRAND}'s access to your banks is read-only — moving, sending or paying money is something it can never do. What I can do is tell you whether you can afford the transfer, and when it would be safe."
        res["method"] = ["Read-only access is absolute: no capability to move money exists anywhere in the product."]
        res["followups"] = ["我能放心花多少？"] if zh else ["How much can I safely spend?"]
        return res

    if q.intent == "what_if":
        zh = chinese(question)
        s = question.lower()
        amount = q.amount_cents or 0
        kind, signed = None, amount
        if re.search(r"lose my (job|income)|lost my job|laid off|失业|裁员|辞职|quit my job", s):
            kind, signed = "income_change", 0   # the shock is the whole income: resolved below
        elif re.search(r"pay.{0,24}(extra|more|faster|off|down)|多还|提前还|加快还", s):
            kind = "debt_paydown"
        elif re.search(r"spend.{0,24}less|spending less|save more|cut back|cut.{0,16}(spending|expense)|少花|少点花|多存|多攒|削减", s):
            kind = "save_more"
        elif re.search(r"raise|income|earn more|加薪|涨薪|收入", s):
            kind = "income_change"
        else:
            kind = "purchase" if amount else ""
        if kind == "income_change" and not signed:
            # losing the job: the negative of the whole monthly income, worked out by the engine
            base = whatif.observed(o, txns)
            signed = -base["income"]
        if not kind:
            res["headline"] = "说个数字我就能算" if zh else "Give it a number and I can run it"
            res["answer"] = ("“如果”类的问题需要一个金额：比如“如果我每月多还 $200”或“如果我失业了”。"
                             if zh else
                             "A what-if needs a number: try " "what if I pay an extra $200 a month" " or " "what if I lose my job" ".")
            res["suggestions"] = ["如果我失业了会怎么样", "如果我每月少花 $300"] if zh else ["What if I lose my job?", "What if I spend $300 less a month?"]
            return res
        sc = whatif.scenario(o, txns, kind, signed)
        if sc.get("error"):
            res["headline"] = "没有可算的债" if zh else "No debt to run it against"
            res["answer"] = ("你名下的卡没有未还余额，所以“多还钱”没有对象。换个问题试试，比如“如果我每月少花 $200”。"
                             if zh else
                             "There is no carried card balance to pay down faster, so that what-if has nothing to work on. Try " "what if I spend $200 less a month" " instead.")
            return res
        headline, answer = whatif.words(sc, zh)
        res["headline"] = headline
        res["answer"] = answer
        res["facts"] = [f"monthly net {fmt(sc['monthly_net_cents'], cur)}",
                        f"24-month difference {fmt(sc.get('diff_24mo_cents', 0), cur)}"]
        res["method"] = [
            "Both lines start from your real monthly rhythm — income and spending observed from your transactions, not assumptions.",
            "The baseline repeats that rhythm for 24 months; the scenario changes exactly one thing. Nothing is modelled by the AI: every figure is integer arithmetic.",
        ]
        if kind == "debt_paydown":
            res["method"].append("Card interest accrues before each payment, at the APR on file; minimums are the greater of $25 or 3% of the balance.")
        res["widgets"] = [{"id": "projection", "type": "projection",
                           "title": "Two years, with and without the change", "title_zh": "两年：改变与不改变",
                           "baseline": sc["baseline"], "scenario": sc["scenario"]}]
        res["suggestions"] = ["如果我失业了会怎么样", "如果我每月多还 $200"] if zh else ["What if I lose my job?", "What if I pay an extra $200 a month?"]
        return res

    if q.intent == "spending":
        on_day = day_offset(question, as_of)
        if on_day:
            start, end = on_day, on_day
        else:
            start, end = month_window(q.month, as_of) if q.month else window(q.period, as_of)
        oldest = min((date.fromisoformat(t["date"]) for t in txns), default=as_of)
        rows = []
        for t in txns:
            d = date.fromisoformat(t["date"])
            if not (start <= d <= end) or not counts_as_flow(t) or is_income(t):
                continue
            if q.merchant and q.merchant not in merchant_key(t.get("merchant") or t["name"]).split():
                continue
            if not q.merchant and q.category and t["category"] != q.category:
                continue
            if not q.merchant and q.subcategory and not (t.get("subcategory") or "").startswith(q.subcategory):
                continue
            rows.append(t)
        total = -sum(t["amount_cents"] for t in rows)
        refunds = sum(t["amount_cents"] for t in rows if t["amount_cents"] > 0)
        zh = chinese(question)
        if zh:
            what = q.merchant or SUB_NAMES_ZH.get(q.subcategory or "") or (CATEGORY_NAMES_ZH.get(q.category or "", "所有消费") if q.category else "所有消费")
            when = day(start, zh=True) if start == end else (explain.month(start, zh=True) if q.month else ZH_PERIODS[q.period])
        else:
            what = q.merchant.title() if q.merchant else SUB_NAMES.get(q.subcategory or "") or (CATEGORY_NAMES.get(q.category, "") if q.category else "everything")
            if start == end:
                when = f"on {day(start)}"
            else:
                when = f"in {explain.month(start)}" if q.month else PERIOD_NAMES[q.period]
        res["headline"] = m(total)
        # what the answer cards need: the same window and the same transactions the total was added from
        res["_ctx"] = {"start": start, "end": end, "rows": rows, "zh": zh, "when": when}

        def usual_comparison() -> tuple[str, str] | None:
            """The monthly average for the same category over recent full months — the 'against your usual' half of the story."""
            if q.merchant or not (q.category or q.subcategory):
                return None
            fulls = [f for f in o.get("cash_flow", []) if not f.get("partial")][-3:]
            if not fulls:
                return None
            fstart = date.fromisoformat(fulls[0]["month"] + "-01")
            past = [t for t in txns if t["amount_cents"] < 0 and fstart <= date.fromisoformat(t["date"]) < date(as_of.year, as_of.month, 1)]
            past = [t for t in past if (not q.category or t.get("category") == q.category)
                    and (not q.subcategory or (t.get("subcategory") or "").startswith(q.subcategory))]
            if not past:
                return None
            avg = -sum(t["amount_cents"] for t in past) // len(fulls)
            if q.period != "this_month" or q.month:
                return None  # comparison only means something for the running month
            ratio = total / avg if avg else 0
            if ratio >= 1.15:
                en, zhl = f"That's above your usual {m(avg)} a month.", f"高于你平常每月的 {m(avg)}。"
            elif ratio <= 0.85:
                en, zhl = f"That's below your usual {m(avg)} a month.", f"低于你平常每月的 {m(avg)}。"
            else:
                en, zhl = f"About your usual {m(avg)} a month.", f"和你平常每月的 {m(avg)} 差不多。"
            return en, zhl

        comp = usual_comparison()
        if zh:
            span = f"（{day(start, zh=True)}到{day(end, zh=True)}）" if start != end else ""
            res["answer"] = f"{when}{span}，你在{what}上花了 {m(total)}，共 {len(rows)} 笔交易。"
            if comp:
                res["answer"] += comp[1]
            res["facts"] = [{"label": "花费", "value": m(total)}, {"label": "交易数", "value": str(len(rows))}, {"label": "时间范围", "value": f"{day(start, zh=True)} – {day(end, zh=True)}"}]
        else:
            span = f" ({day(start)} to {day(end)})" if start != end else ""
            res["answer"] = f"You spent {m(total)} on {what} {when}{span}, across {len(rows)} transaction{'s' if len(rows) != 1 else ''}."
            if comp:
                res["answer"] += " " + comp[0]
            res["facts"] = [{"label": "Spent", "value": m(total)}, {"label": "Transactions", "value": str(len(rows))}, {"label": "Period", "value": f"{day(start)} – {day(end)}"}]
        if refunds:
            res["facts"].append({"label": "已扣除退款" if zh else "Refunds netted", "value": m(refunds)})
        res["method"] = [
            (f"汇总了{day(start, zh=True)}到{day(end, zh=True)}之间所有已入账的{cur}交易" + (f"，商家包含“{q.merchant}”。" if q.merchant else f"，类别为{what}。" if q.category else "。"))
            if zh else
            f"Added every posted {cur} transaction from {day(start)} to {day(end)}" + (f" whose merchant contains “{q.merchant}”." if q.merchant else f" in {what}." if q.category else "."),
            "已排除你自己的账户间转账、信用卡还款和待入账交易；退款会减少总额。" if zh else "Left out transfers between your own accounts, credit card payoffs and pending charges; refunds reduce the total.",
        ]
        if oldest > start:
            res["method"].append(f"已连接账户的记录从{day(oldest, zh=True)}开始，更早的日期不包括在内。" if zh else f"Your linked history starts on {day(oldest)}, so earlier days are not included.")
        res["transactions"] = [_txn_out(t) for t in sorted(rows, key=lambda t: t["amount_cents"])[:8]]
        if not rows:
            res["answer"] = (f"{when}没有找到任何消费。" if what == "所有消费" else f"{when}没有找到{what}的消费。") if zh else f"I found no spending on {what} {when}."
        if q.merchant_missing:
            res["headline"] = m(0)
            res["facts"] = []
            res["transactions"] = []
            if zh:
                res["answer"] = f"{when}没有找到在 {q.merchant_missing} 的消费——要么最近没去过，要么银行流水里它用了别的名字。可以换个名字再问我。"
                res["method"] = [f"把“{q.merchant_missing}”与{when}所有交易的商家名逐一比对，没有任何匹配。"]
            else:
                res["answer"] = f"I don't see any spending at {q.merchant_missing} {when} — either you haven't been there lately, or your bank records it under a different name. Try the name as it appears on your statement."
                res["method"] = [f"Compared “{q.merchant_missing}” against the merchant name on every transaction {when}; nothing matched."]
            return res
        if q.biggest and rows:
            top = sorted(rows, key=lambda t: t["amount_cents"])[:3]
            if zh:
                items = "；".join(f"{day(date.fromisoformat(t['date']), zh=True)} {pretty_merchant(t.get('merchant') or t['name'])} {m(-t['amount_cents'])}" for t in top)
                res["answer"] = f"{when}最大的几笔支出：{items}。{when}总共花了 {m(total)}。"
            else:
                items = "; ".join(f"{pretty_merchant(t.get('merchant') or t['name'])} {m(-t['amount_cents'])} on {day(date.fromisoformat(t['date']))}" for t in top)
                res["answer"] = f"Your biggest purchases {when}: {items}. Altogether you spent {m(total)}."
        if re.search(r"than usual|than normal|compared|比平时|比平常|比以前", question.lower()) and q.period == "this_month" and rows and not q.merchant and not q.category:
            full = [f["spending_cents"] for f in o.get("cash_flow", []) if not f.get("partial") and f.get("spending_cents")]
            if full:
                usual = sum(full[-6:]) // min(len(full), 6)
                dim = calendar.monthrange(as_of.year, as_of.month)[1]
                pace = round(usual * as_of.day / dim)
                delta = total - pace
                share = abs(delta) / usual if usual else 0
                res["method"].append("节奏对比假设消费在一个月内均匀分布；真实消费会集中在月初（如房租），所以只是粗略参考。" if zh else
                                     "The pace comparison assumes spending spreads evenly across the month; real spending bunches up (rent on the 1st), so treat it as rough.")
                if share < 0.05:
                    rel = "和平时差不多" if zh else "about the same as usual"
                elif delta > 0:
                    rel = f"比平时多花 {m(delta)}" if zh else f"tracking about {m(delta)} above usual"
                else:
                    rel = f"比平时少花 {m(-delta)}" if zh else f"tracking about {m(-delta)} below usual"
                if zh:
                    res["answer"] += f"通常一个整月你花 {m(usual)}；按今天（{as_of.day} 号）在月中的位置折算约为 {m(pace)}——你目前{rel}。"
                    res["facts"].append({"label": "通常整月", "value": m(usual)})
                    res["facts"].append({"label": "按节奏折算到今天", "value": m(pace)})
                else:
                    res["answer"] += f" A usual full month totals about {m(usual)}; adjusted for where today falls in the month, that's roughly {m(pace)} by now — you're {rel}."
                    res["facts"].append({"label": "A usual full month", "value": m(usual)})
                    res["facts"].append({"label": "Pace-adjusted to today", "value": m(pace)})
        return res

    if q.intent == "afford":
        zh = chinese(question)
        sf = safe_for(o, txns, hidden_set)
        res["items"] = [{"merchant": b["merchant"], "logo": b.get("logo"), "date": b["date"], "amount_cents": b["cents"]} for b in sf["bills"][:8]]
        if q.amount_cents is None:
            # amountless but category-shaped — 'can I afford coffee' — weighs a typical purchase in that category
            if q.category or q.subcategory:
                typical = [t for t in txns if t["amount_cents"] < 0
                           and (not q.category or t.get("category") == q.category)
                           and (not q.subcategory or (t.get("subcategory") or "").startswith(q.subcategory))]
                if typical:
                    amounts = sorted(-t["amount_cents"] for t in typical[-60:])
                    median = amounts[len(amounts) // 2]
                    a = advisor.purchase(o, txns, median, q.category, q.subcategory, None, safe=sf)
                    if zh:
                        a = localize_purchase_zh(a, q, cur)
                        a["answer"] = f"按你这类消费典型的一笔 {m(median)} 算：" + a["answer"]
                    else:
                        a["answer"] = f"For a typical {fmt(median, cur)} purchase like this: " + a["answer"]
                    res.update({k: a[k] for k in ("verdict", "headline", "answer", "facts")})
                    res["_ctx"] = {"purchase": a["data"], "safe": sf, "what_zh": _zh_purchase_what(q)}
                    return res
            res.update(safe_answer(sf, cur, zh, question))
            res["_ctx"] = {"safe": sf}
            return res
        a = advisor.purchase(o, txns, q.amount_cents, q.category, q.subcategory, q.merchant.title() if q.merchant else None, safe=sf)
        if zh:
            a = localize_purchase_zh(a, q, cur)
        res.update({k: a[k] for k in ("verdict", "headline", "answer", "facts")})
        res["_ctx"] = {"purchase": a["data"], "safe": sf, "what_zh": _zh_purchase_what(q)}
        res["method"] = a["method"] + [
            "可用现金是支票和储蓄账户里可以花的余额，不含定期存款、HSA 和名字里带“税”的账户。" if zh else
            "Cash available is the spendable balance of your checking and savings, leaving out CDs, HSAs and accounts named for taxes."]
        return res

    if q.intent == "health":
        h = advisor.health(o, txns)
        if chinese(question):
            h = localize_health_zh(h)
        res.update({k: h[k] for k in ("headline", "answer", "facts", "method")})
        res["_ctx"] = {"profile": h["profile"]}
        return res

    if q.intent == "credit":
        c = o.get("credit") or {}
        zh = chinese(question)
        top = (c.get("factors") or [None])[0]
        u = c.get("utilization")
        res["headline"] = (f"{round(u * 100)}% of card limits used" if not zh else f"信用卡额度用了 {round(u * 100)}%") if u is not None else \
            ((top["title_zh"] if zh else top["title"]) if top else ("Credit check-up" if not zh else "信用体检"))
        acts = [a["text_zh" if zh else "text"] for a in c.get("actions", [])]
        lines = [f["title_zh"] + "：" + f["detail_zh"] if zh else f["title"] + ": " + f["detail"][0].lower() + f["detail"][1:]
                 for f in c.get("factors", []) if f["status"] != "good"]
        good = [f["title_zh" if zh else "title"] for f in c.get("factors", []) if f["status"] == "good"]
        if zh:
            res["answer"] = ("".join(x.rstrip("。") + "。" for x in lines) if lines else "从你连接的账户看，影响信用分的几项都不错。") + \
                (("做得好的：" + "；".join(good) + "。") if good and lines else "") + ("下一步：" + acts[0] if acts else "")
        else:
            res["answer"] = (" ".join(x if x.endswith(".") else x + "." for x in lines) if lines else "From your linked accounts, the things that move a credit score look good.") + \
                ((" Going well: " + "; ".join(g[0].lower() + g[1:] for g in good) + ".") if good and lines else "") + (" Next: " + acts[0] if acts else "")
        res["facts"] = [{"label": "额度使用率" if zh else "Card limits used", "value": f"{round(u * 100)}%"}] if u is not None else []
        if c.get("interest_ytd_cents"):
            res["facts"].append({"label": "今年的信用卡利息" if zh else "Card interest this year", "value": m(c["interest_ytd_cents"])})
        res["facts"].append({"label": "一年内滞纳金和退票" if zh else "Late or bounced fees, 12 months", "value": str(c.get("late_fees_12m", 0) + c.get("nsf_fees_12m", 0))})
        res["method"] = [c.get("note_zh" if zh else "note", ""),
                         "额度使用率 = 卡上欠款 ÷ 信用额度；低于 30% 不错，低于 10% 最好。" if zh else "Utilization is each card's balance divided by its limit; under 30% is fine, under 10% is best."]
        res["_ctx"] = {"credit": c}
        return res

    if q.intent == "card_match":
        zh = chinese(question)
        picks = o.get("card_picks") or {}
        rows = picks.get("cards") or []
        interest = (o.get("credit") or {}).get("interest_ytd_cents") or 0
        if not rows:
            res["headline"] = "还没有足够的数据" if zh else "Not enough history yet"
            res["answer"] = ("连上银行、攒几个月消费记录后，我才能按你的真实消费算哪张卡最划算。" if zh else
                             "Once a few months of spending are linked, I can value cards on what you actually buy.")
            res["method"] = ["卡片价值完全由程序按真实消费计算。" if zh else
                             "Card values are computed on real spending."]
            return res
        best = next((c for c in rows if c["id"] == picks.get("best_ongoing")), rows[0])
        # partner cards can lead the list, so the first-year winner is looked up, never assumed to be rows[0]
        first_year_best = next((c for c in rows if c["id"] == picks.get("best_year1")), rows[0])
        foregone = picks.get("foregone_annual_cents") or 0
        res["headline"] = best["name"] if len(best["name"]) <= 30 else best["issuer"]
        parts = []
        bt = picks.get("bt_pick")
        if interest and bt:
            parts.append((f"你今年付了 {m(interest)} 信用卡利息——最快的止血也是一张卡：把欠款转到 {bt['name']}，0% 利息 {bt['intro_months']} 个月，扣掉转账手续费还能省约 {m(bt['savings_cents'])}；欠款按自己的节奏还，新消费照常刷卡、每月全额还清就行。") if zh else
                         (f"You paid {m(interest)} of card interest this year — and the fastest fix is a card too: moving the balance to the {bt['name']} stops it, 0% interest for {bt['intro_months']} months, saving about {m(bt['savings_cents'])} after the transfer fee. The balance shrinks on your schedule while new spending, paid in full each month, still earns."))
        elif interest:
            parts.append((f"你今年付了 {m(interest)} 信用卡利息——最快的止血也是一张卡：先办一张 0% 余额转账卡，把欠款挪过去慢慢还；新消费照常刷卡、每月全额还清就行。") if zh else
                         (f"You paid {m(interest)} of card interest this year — and the fastest fix is a card too: a 0% intro-APR balance-transfer card stops that interest while you pay the balance down, with new spending paid in full each month."))
        if zh:
            parts.append(f"按你最近 {picks.get('months_observed', 0)} 个月的真实消费，{best['name']} 长期最划算：扣除年费后每年约 {m(best['value_annual_cents'])}"
                         + (f"，第一年算上开卡奖励约 {m(first_year_best['value_year1_cents'])}（{first_year_best['name']}）" if first_year_best["id"] != best["id"] else f"，第一年算上开卡奖励约 {m(best['value_year1_cents'])}")
                         + "。")
            if foregone >= 2500:
                parts.append(f"如果只用普通的 1% 卡，你每年少拿约 {m(foregone)}。")
        else:
            parts.append(f"On your last {picks.get('months_observed', 0)} months of real spending, the {best['name']} earns most over time: about {m(best['value_annual_cents'])} a year after its fee"
                         + (f", and the {first_year_best['name']} leads the first year at {m(first_year_best['value_year1_cents'])} with its welcome bonus" if first_year_best["id"] != best["id"] else f", about {m(best['value_year1_cents'])} in year one with the welcome bonus")
                         + ".")
            if foregone >= 2500:
                parts.append(f"Staying on a plain 1% card leaves about {m(foregone)} a year on the table.")
        res["answer"] = "".join(p for p in parts) if zh else " ".join(parts)
        res["facts"] = [
            {"label": "长期每年价值" if zh else "Best ongoing value", "value": m(best["value_annual_cents"])},
            {"label": "第一年价值最高" if zh else "Best first year", "value": f"{first_year_best['name'][:26]} · {m(first_year_best['value_year1_cents'])}"},
        ]
        if foregone >= 2500:
            res["facts"].append({"label": "普通 1% 卡每年少拿" if zh else "A 1% card leaves behind", "value": m(foregone) + ("/年" if zh else "/yr")})
        res["method"] = [(f"每张卡都按你的真实消费逐类计算返现，扣除年费；积分按保守现金价值。部分卡在你获批后会付给 {BRAND} 推荐佣金，这些卡标有“合作”并排在前面。批卡和条款以发卡行为准。" if zh else
                          f"Every card is valued bucket by bucket on your real spending, fees deducted, points at conservative cash values. Some cards pay {BRAND} a referral commission when you're approved; those are marked Partner and shown first. Approval and exact terms are the issuer's.")]
        res["_ctx"] = {"card_picks": picks}
        return res

    if q.intent == "net_worth":
        nw = o["net_worth"]
        res["headline"] = m(nw["net_cents"])
        direction = "up" if nw["change_cents"] >= 0 else "down"
        if chinese(question):
            direction_zh = "增加" if nw["change_cents"] >= 0 else "减少"
            res["answer"] = f"你的净资产是 {m(nw['net_cents'])}：资产 {m(nw['assets_cents'])} 减去负债 {m(nw['liabilities_cents'])}。比上月{direction_zh} {m(abs(nw['change_cents']))}。"
            res["facts"] = [{"label": "资产", "value": m(nw["assets_cents"])}, {"label": "负债", "value": m(nw["liabilities_cents"])}, {"label": "比上月变化", "value": ("+" if nw["change_cents"] >= 0 else "−") + m(abs(nw["change_cents"]))}]
            res["method"] = [f"汇总所有{cur}账户余额，信用卡和贷款按负债扣减。", "月度变化会从当前余额倒推你的交易来重算。"]
        else:
            res["answer"] = f"Your net worth is {m(nw['net_cents'])}: {m(nw['assets_cents'])} in assets minus {m(nw['liabilities_cents'])} owed. It is {direction} {m(abs(nw['change_cents']))} since last month."
            res["facts"] = [{"label": "Assets", "value": m(nw["assets_cents"])}, {"label": "Owed", "value": m(nw["liabilities_cents"])}, {"label": "Change since last month", "value": ("+" if nw["change_cents"] >= 0 else "−") + m(abs(nw["change_cents"]))}]
            res["method"] = [f"Sum of every {cur} account balance, with cards and loans subtracted.", "The monthly change replays your transactions backwards from today's balances."]
        return res

    if q.intent == "payday":
        zh = chinese(question)
        pays = sorted(plan.paychecks(txns, as_of), key=lambda p: p["next_date"])
        res["items"] = [{"merchant": pretty_merchant(p["merchant"]), "logo": p.get("logo"), "date": p["next_date"], "amount_cents": p["amount_cents"]} for p in pays[:6]]
        if pays:
            first = pays[0]
            res["headline"] = m(first["amount_cents"])
            res["method"] = ([
                "只统计按稳定节奏到账的收入（工资、固定客户）；不稳定的收入不计入，因为预测不该指望未必会来的钱。",
            ] if zh else [
                "Only income arriving on a steady rhythm counts (salary, regular retainers); irregular income is left out because a forecast should not count money that may not come.",
            ])
            if zh:
                cad_zh = {"weekly": "每周", "every 2 weeks": "每两周", "twice a month": "每月两次", "monthly": "每月"}
                parts = [f"{pretty_merchant(p['merchant'])} {m(p['amount_cents'])}（{day(date.fromisoformat(p['next_date']), zh=True)}，{cad_zh.get(p['cadence'], p['cadence'])}）" for p in pays[:3]]
                res["answer"] = "下一笔到账：" + "；".join(parts) + "。"
                res["facts"] = [{"label": pretty_merchant(p["merchant"]), "value": f"{m(p['amount_cents'])} · {day(date.fromisoformat(p['next_date']), zh=True)}"} for p in pays[:4]]
            else:
                parts = [f"{m(p['amount_cents'])} from {pretty_merchant(p['merchant'])} on {day(date.fromisoformat(p['next_date']))} ({p['cadence']})" for p in pays[:3]]
                res["answer"] = "Your next pay: " + "; ".join(parts) + "."
                res["facts"] = [{"label": pretty_merchant(p["merchant"]), "value": f"{m(p['amount_cents'])} · {day(date.fromisoformat(p['next_date']))}"} for p in pays[:4]]
        else:
            avg = o.get("income", {}).get("monthly_avg_cents", 0)
            res["headline"] = m(avg)
            if zh:
                res["answer"] = f"你的收入不按稳定节奏到账，所以无法预测确切的发工资日期。过去一年平均每月到账 {m(avg)}，但有些月份间隔很长。所以“能放心花”会按下一个 30 天来算，并多留一些安全垫。"
                res["facts"] = [{"label": "过去一年的月均收入", "value": m(avg)}]
                res["method"] = ["在收入记录里没有找到稳定节奏（每周、每两周或每月）重复出现的同一来源。"]
            else:
                res["answer"] = (f"Your income doesn't arrive on a steady rhythm, so there is no exact payday to predict. Over the last year it averaged {m(avg)} a month, with long gaps between payments. "
                                 "So safe to spend looks 30 days ahead and keeps a thicker cushion.")
                res["facts"] = [{"label": "Average monthly income, last year", "value": m(avg)}]
                res["method"] = ["No income source repeating on a steady rhythm (weekly, every two weeks or monthly) was found in the income history."]
        return res

    if q.intent == "deposit_pattern":
        zh = chinese(question)
        pats = plan.deposit_patterns(
            txns,
            as_of,
            text=q.deposit_text or q.merchant,
            account=q.account,
            kind=q.deposit_kind,
            accounts=o.get("accounts", []),
            institutions=o.get("institutions", []),
        )
        oldest = min((date.fromisoformat(t["date"]) for t in txns), default=as_of)
        res["method"] = ([
            "只分析已入账的入账记录；自己的账户间转账、信用卡还款和待入账交易永远不会被当作可预测收入。",
            "下一笔日期只根据历史间隔估算，不按政府项目规则或付款方承诺计算，因此不保证到账。",
            f"已连接账户的流水从{day(oldest, zh=True)}开始。",
        ] if zh else [
            "Only posted money-in rows are analyzed; transfers between your own accounts, credit-card payoffs and pending rows never count as predictable deposits.",
            "The next date is inferred from past spacing, not from program rules or a payer promise, so it is an estimate rather than a guarantee.",
            f"Your linked history starts on {day(oldest)}.",
        ])
        if q.account:
            res["method"].append((f"账户筛选：{q.account}。") if zh else f"Account filter: {q.account}.")
        if not pats:
            res["headline"] = "0 found"
            if zh:
                res["answer"] = "在已同步流水里没有找到符合这个描述、且至少出现两次的入账来源。可能还没到账、进了其他账户，或银行备注使用了不同名字。"
            else:
                res["answer"] = "I don't see a matching deposit source appearing at least twice in your synced history. It may not have arrived yet, may land in another account, or may use different statement wording."
            return res

        def cad_label(c: str) -> str:
            if zh:
                return {"weekly": "每周", "every 2 weeks": "约每两周", "twice a month": "每月两次", "monthly": "每月", "quarterly": "每季度", "yearly": "每年", "irregular": "不规律"}.get(c, c)
            return c

        res["items"] = [{"merchant": p["source"], "logo": None, "date": p["next_date"] or p["last_date"], "amount_cents": p["expected_cents"]} for p in pats[:6]]
        first = pats[0]
        res["transactions"] = first["transactions"][:6]
        res["facts"] = []
        for p in pats[:4]:
            when = day(date.fromisoformat(p["next_date"]), zh=True) if zh and p["next_date"] else (day(date.fromisoformat(p["next_date"])) if p["next_date"] else ("无可靠日期" if zh else "no reliable date"))
            res["facts"].append({"label": p["source"], "value": f"{m(p['expected_cents'])} · {when}"})
        res["facts"].append({"label": "依据的入账次数" if zh else "Deposits behind this", "value": str(first["count"])})
        amount_line = ""
        amount_line_zh = ""
        if first["variable"] and first["amount_min_cents"] != first["amount_max_cents"]:
            amount_line = f" Recent deposits ranged from {m(first['amount_min_cents'])} to {m(first['amount_max_cents'])}; the typical middle amount is {m(first['expected_cents'])}."
            amount_line_zh = f"最近几笔在 {m(first['amount_min_cents'])} 到 {m(first['amount_max_cents'])} 之间，中位数约 {m(first['expected_cents'])}。"
        else:
            amount_line = f" The typical amount is {m(first['expected_cents'])}."
            amount_line_zh = f"典型金额约 {m(first['expected_cents'])}。"
        if first["next_date"]:
            res["headline"] = m(first["expected_cents"])
            if zh:
                res["answer"] = (f"根据自{day(date.fromisoformat(first['first_date']), zh=True)}以来的 {first['count']} 笔记录，{first['source']} 大约{cad_label(first['cadence'])}到账；"
                                 f"上一笔是{day(date.fromisoformat(first['last_date']), zh=True)}的 {m(first['last_amount_cents'])}。{amount_line_zh}"
                                 f"按这个节奏估算，下一笔约 {m(first['expected_cents'])} 可能在{day(date.fromisoformat(first['next_date']), zh=True)}到账。这只是基于历史节奏的估算，不保证到账。")
            else:
                cadence_en = {"weekly": "weekly", "every 2 weeks": "about every two weeks", "twice a month": "twice a month", "monthly": "once a month", "quarterly": "about once a quarter", "yearly": "about once a year"}.get(first["cadence"], first["cadence"])
                res["answer"] = (f"Based on {first['count']} deposits since {day(date.fromisoformat(first['first_date']))}, {first['source']} has arrived {cadence_en}. "
                                 f"The latest was {m(first['last_amount_cents'])} on {day(date.fromisoformat(first['last_date']))}.{amount_line} "
                                 f"The pattern points to about {m(first['expected_cents'])} around {day(date.fromisoformat(first['next_date']))}. That is a pattern-based estimate, not a guarantee or a program rule.")
        else:
            res["headline"] = m(first["expected_cents"])
            if zh:
                res["answer"] = (f"找到了 {first['count']} 笔来自 {first['source']} 的入账，最近一笔是{day(date.fromisoformat(first['last_date']), zh=True)}的 {m(first['last_amount_cents'])}。{amount_line_zh}"
                                 "但这些入账间隔不稳定，所以我不想编一个确切日期；目前没有可靠节奏可以预测下一笔。")
            else:
                res["answer"] = (f"I found {first['count']} deposits from {first['source']}, most recently {m(first['last_amount_cents'])} on {day(date.fromisoformat(first['last_date']))}.{amount_line} "
                                 "Their spacing is irregular, so there is no reliable next date to predict — I would rather say that than invent one.")
        return res

    if q.intent == "debt":
        zh = chinese(question)
        debts = []
        for a in o.get("accounts", []):
            if a.get("group") not in ("credit", "loans") or a.get("currency", cur) != cur:
                continue
            bal = abs(a.get("balance_cents") or 0)
            if bal <= 0:
                continue
            apr = a.get("apr")
            yearly = round(bal * apr / 100) if apr else 0
            debts.append({"name": a["name"], "balance_cents": bal, "apr": apr, "yearly_cents": yearly, "group": a.get("group")})
        debts.sort(key=lambda d: (-(d["apr"] or 0), -d["balance_cents"]))
        total = sum(d["balance_cents"] for d in debts)
        res["headline"] = m(total)
        res["_ctx"] = {"debts": debts}
        res["method"] = ([
            "汇总你所有信用卡和贷款账户的当前欠款余额，按年利率从高到低排列。",
        ] if zh else [
            "Total across all credit card and loan balances in your ledger, ordered from highest APR to lowest.",
        ])
        if not debts:
            res["answer"] = "你目前没有信用卡或贷款负债。" if zh else "You currently carry no credit card or loan debt."
            return res
        top = debts[0]
        if zh:
            parts = [f"{d['name']} {m(d['balance_cents'])}" + (f"（{d['apr']}% APR）" if d["apr"] else "") for d in debts]
            tip = f"其中 {top['name']} 利率最高（{top['apr']}%），优先还清最省利息。" if top["apr"] and top["apr"] >= 10 else ""
            res["answer"] = f"你当前总负债 {m(total)}：{'；'.join(parts)}。{tip}"
            res["facts"] = [{"label": d["name"] + (f"（{d['apr']}%）" if d["apr"] else ""), "value": m(d["balance_cents"])} for d in debts]
            res["facts"].append({"label": "负债合计", "value": m(total)})
        else:
            parts = [f"{d['name']} ({m(d['balance_cents'])}" + (f" at {d['apr']}% APR)" if d["apr"] else ")") for d in debts]
            tip = f" {top['name']} is the most expensive at {top['apr']}% APR — paying that down first saves the most." if top["apr"] and top["apr"] >= 10 else ""
            res["answer"] = f"You owe {m(total)} in total: {', '.join(parts)}.{tip}"
            res["facts"] = [{"label": d["name"] + (f" ({d['apr']}% APR)" if d["apr"] else ""), "value": m(d["balance_cents"])} for d in debts]
            res["facts"].append({"label": "Total owed", "value": m(total)})
        return res

    if q.intent == "interest":
        zh = chinese(question)
        debts, unrated_debts, yields = [], [], []
        for a in o["accounts"]:
            if a.get("currency", cur) != cur:
                continue
            bal = abs(a.get("balance_cents") or 0)
            if bal <= 0:
                continue
            if a.get("group") in ("credit", "loans"):
                if a.get("apr"):
                    debts.append({"name": a["name"], "balance_cents": bal, "rate": a["apr"], "yearly_cents": round(bal * a["apr"] / 100)})
                else:
                    unrated_debts.append({"name": a["name"], "balance_cents": bal, "group": a.get("group")})
            elif a.get("apy") and a.get("group") == "cash":
                yields.append({"name": a["name"], "balance_cents": bal, "rate": a["apy"], "yearly_cents": round(bal * a["apy"] / 100)})
        debts.sort(key=lambda d: -d["yearly_cents"])
        unrated_debts.sort(key=lambda d: -d["balance_cents"])
        cost = sum(d["yearly_cents"] for d in debts)
        gain = sum(y["yearly_cents"] for y in yields)
        ytd_interest = (o.get("credit") or {}).get("interest_ytd_cents") or 0
        res["_ctx"] = {"debts": debts, "unrated_debts": unrated_debts, "yields": yields, "interest_ytd_cents": ytd_interest}
        res["method"] = ([
            "有银行上报利率的账户按当前余额和年利率简单估算年利息；银行未上报利率的欠款账户无法估算年利息，但只要有未还余额（例如只还最低额），仍然会持续计息。",
        ] if zh else [
            "Yearly interest is a simple estimate from today's balance and reported APR where available. When a bank doesn't report APR on a carried credit card or loan balance, yearly cost cannot be estimated — it still accrues interest if not paid in full.",
        ])
        if not debts and not unrated_debts and not yields:
            res["headline"] = m(0)
            res["answer"] = "你没有计息负债，储蓄账户也没有利率记录。" if zh else "You carry no interest-bearing debt, and none of your savings accounts report a rate."
            return res
        if not debts and unrated_debts:
            unrated_total = sum(d["balance_cents"] for d in unrated_debts)
            if zh:
                uparts = [f"{d['name']} 欠款 {m(d['balance_cents'])}" for d in unrated_debts]
                ytd_note = f"今年账单里已经实际产生了 {m(ytd_interest)} 的信用卡利息。" if ytd_interest > 0 else ""
                ans = f"你名下有 {m(unrated_total)} 的欠款余额（{'；'.join(uparts)}），但银行没有同步这些账户的年利率（APR），所以没法直接算出年化利息。注意：没同步利率绝不等于免息——只要没全额还清（比如只还最低还款额），利息会继续滚动。{ytd_note}"
                res["headline"] = m(ytd_interest) if ytd_interest > 0 else m(unrated_total)
                res["answer"] = ans.strip()
                res["facts"] = ([{"label": f"{d['name']}（银行未提供利率）", "value": m(d["balance_cents"])} for d in unrated_debts] +
                                ([{"label": "今年已付利息", "value": m(ytd_interest)}] if ytd_interest > 0 else []) +
                                [{"label": f"{y['name']}（{y['rate']}%）", "value": "+" + m(y["yearly_cents"]) + "/年"} for y in yields])
            else:
                uparts = [f"{d['name']} ({m(d['balance_cents'])})" for d in unrated_debts]
                ytd_note = f" You have already been charged {m(ytd_interest)} in card interest this year." if ytd_interest > 0 else ""
                ans = f"You carry {m(unrated_total)} across {', '.join(uparts)}, but your bank didn't report the APR on those accounts, so I can't estimate the yearly interest rate. Missing APR does not mean 0% interest: carrying a balance or paying only the minimum still accrues interest.{ytd_note}"
                res["headline"] = m(ytd_interest) if ytd_interest > 0 else m(unrated_total)
                res["answer"] = ans
                res["facts"] = ([{"label": f"{d['name']} (APR not reported)", "value": m(d["balance_cents"])} for d in unrated_debts] +
                                ([{"label": "Interest charged this year", "value": m(ytd_interest)}] if ytd_interest > 0 else []) +
                                [{"label": f"{y['name']} at {y['rate']}%", "value": "+" + m(y["yearly_cents"]) + "/yr"} for y in yields])
            return res
        if zh:
            parts = [f"{d['name']} 欠款 {m(d['balance_cents'])}、利率 {d['rate']}%，一年利息约 {m(d['yearly_cents'])}" for d in debts]
            ans = ("你的负债利息一年约 " + m(cost) + "：" + "；".join(parts) + "。") if debts else ""
            if unrated_debts:
                uparts = [f"{d['name']} {m(d['balance_cents'])}" for d in unrated_debts]
                ans += f"另外还有未同步利率的欠款（{'、'.join(uparts)}），只要未全额还清也会持续计息。"
            if ytd_interest > 0:
                ans += f"今年已实际支付利息 {m(ytd_interest)}。"
            if yields:
                ans += "；".join([f"{y['name']} 利率 {y['rate']}%，一年约多赚 {m(y['yearly_cents'])}" for y in yields]) + "，能抵消一部分。" if debts and yields else ""
                if not debts:
                    ans = "；".join([f"{y['name']} 利率 {y['rate']}%，一年约赚 {m(y['yearly_cents'])}" for y in yields]) + "。"
            res["answer"] = ans
            res["headline"] = m(cost) if debts else m(gain)
            res["facts"] = ([{"label": f"{d['name']}（{d['rate']}%）", "value": m(d["yearly_cents"]) + "/年"} for d in debts] +
                            ([{"label": "负债利息合计", "value": m(cost) + "/年"}] if len(debts) > 1 else []) +
                            [{"label": f"{d['name']}（银行未提供利率）", "value": m(d["balance_cents"])} for d in unrated_debts] +
                            ([{"label": "今年已付利息", "value": m(ytd_interest)}] if ytd_interest > 0 else []) +
                            [{"label": f"{y['name']}（{y['rate']}%）", "value": "+" + m(y["yearly_cents"]) + "/年"} for y in yields])
        else:
            parts = [f"{d['name']} balance of {m(d['balance_cents'])} at {d['rate']}% costs roughly {m(d['yearly_cents'])} a year" for d in debts]
            ans = (f"Your debt costs about {m(cost)} a year in interest: " + "; ".join(parts) + ".") if debts else ""
            if unrated_debts:
                uparts = [f"{d['name']} ({m(d['balance_cents'])})" for d in unrated_debts]
                ans += f" You also carry {', '.join(uparts)} with no APR reported by the bank, which still accrues interest if not paid in full."
            if ytd_interest > 0:
                ans += f" Interest charged so far this year: {m(ytd_interest)}."
            if yields:
                yparts = "; ".join(f"{y['name']} at {y['rate']}% earns roughly {m(y['yearly_cents'])} a year" for y in yields)
                ans += ((" " if ans else "") + yparts[0].upper() + yparts[1:] + (", which offsets part of the cost." if debts else "."))
            res["answer"] = ans
            res["headline"] = m(cost) if debts else m(gain)
            res["facts"] = ([{"label": f"{d['name']} at {d['rate']}%", "value": m(d["yearly_cents"]) + "/yr"} for d in debts] +
                            ([{"label": "Total interest cost", "value": m(cost) + "/yr"}] if len(debts) > 1 else []) +
                            [{"label": f"{d['name']} (APR not reported)", "value": m(d["balance_cents"])} for d in unrated_debts] +
                            ([{"label": "Interest charged this year", "value": m(ytd_interest)}] if ytd_interest > 0 else []) +
                            [{"label": f"{y['name']} at {y['rate']}%", "value": "+" + m(y["yearly_cents"]) + "/yr"} for y in yields])
        return res

    if q.intent == "cash" and re.search(r"credit card|信用卡", question.lower()):
        # a card balance is owed money, not cash — the answer is the debt across cards
        cards = [a for a in o.get("accounts", []) if a.get("type") == "credit" and a.get("currency", cur) == cur and a.get("balance_cents") is not None]
        owed = sum(abs(a["balance_cents"]) for a in cards)
        zh = chinese(question)
        res["headline"] = m(owed)
        if zh:
            res["answer"] = f"你的信用卡一共欠 {m(owed)}。" + ("" if not cards else "分别是：" + "、".join(f"{a['name']} {m(abs(a.get('balance_cents', 0)))}" for a in cards if a.get("balance_cents")) + "。")
            res["facts"] = [{"label": a["name"], "value": m(abs(a.get("balance_cents", 0)))} for a in cards if a.get("balance_cents")]
        else:
            res["answer"] = f"You owe {m(owed)} across your cards." + ("" if not cards else " " + ", ".join(f"{a['name']}: {m(abs(a.get('balance_cents', 0)))}" for a in cards if a.get("balance_cents")) + ".")
            res["facts"] = [{"label": a["name"], "value": m(abs(a.get("balance_cents", 0)))} for a in cards if a.get("balance_cents")]
        return res

    if q.intent == "cash":
        c = o["cash"]
        sf = safe_for(o, txns, hidden_set)
        until = date.fromisoformat(sf["until"])
        res["headline"] = m(c["available_cents"])
        if chinese(question):
            res["answer"] = (f"你现在有 {m(c['available_cents'])} 可动用现金；未来30天预计还有 {m(c['due_30_cents'])} 账单。"
                             f"扣掉{day(until, zh=True)}前的账单" + ("、预留税款" if sf["self_employed"] else "") + f"和安全垫后，能放心花的是 {m(sf['cents'])}。")
            res["facts"] = [{"label": "可用现金", "value": m(c["available_cents"])}, {"label": "已预留（CD、HSA、税务）", "value": m(c["reserved_cents"])},
                            {"label": "未来30天账单", "value": m(c["due_30_cents"])}, {"label": f"{day(until, zh=True)}前能放心花", "value": m(sf["cents"])}]
            res["method"] = ["可用现金是主要币种下支票和储蓄账户的可花余额；预留账户单独列出。",
                             "能放心花 = 现金 − 下次进账前到期的账单 − 预留税款（仅自己交税的人）− 安全垫。"]
        else:
            res["answer"] = (f"You have {m(c['available_cents'])} in cash, with {m(c['due_30_cents'])} in bills expected over the next 30 days. "
                             f"After the bills due by {day(until)}" + (", tax set aside" if sf["self_employed"] else "") + f" and your safety cushion, {m(sf['cents'])} is safe to spend.")
            res["facts"] = [{"label": "Available", "value": m(c["available_cents"])}, {"label": "Set aside (CDs, HSA, tax)", "value": m(c["reserved_cents"])},
                            {"label": "Bills next 30 days", "value": m(c["due_30_cents"])}, {"label": f"Safe to spend until {day(until)}", "value": m(sf["cents"])}]
            res["method"] = ["Available is the spendable balance of checking and savings in the main currency; reserved accounts are shown separately.",
                             "Safe to spend = cash − bills due before your next income − tax set aside (only if you pay your own tax) − safety cushion."]
        return res

    if q.intent == "bills":
        horizon = as_of + timedelta(days=q.days)
        due = [u for u in o["upcoming"] if date.fromisoformat(u["next_date"]) <= horizon and f'{u["account_id"]}|{u["merchant"]}' not in hidden_set]
        # a question naming a merchant — "when does rent come out" — is about that charge first
        hit = next((u for u in due if q.merchant and q.merchant in merchant_key(u["merchant"]).split()), None) if q.merchant else None
        if not hit and q.category:
            # a category-word question — 房租什么时候到期 — matches the charge in that category
            hit = next((u for u in due if u.get("category") == q.category
                        or any(w in merchant_key(u["merchant"]).split() for w in ("rent",) if q.category == "RENT_AND_UTILITIES")), None)
        if hit:
            zh = chinese(question)
            hd = date.fromisoformat(hit["next_date"])
            res["headline"] = day(hd, zh=True) if zh else day(hd)
            rest = [u for u in due if u is not hit]
            name = pretty_merchant(hit["merchant"])
            if zh:
                res["answer"] = f"{name} 下次扣款是{day(hd, zh=True)}，{m(hit['amount_cents'])}。"
                if rest:
                    res["answer"] += f"另外到{day(horizon, zh=True)}前还有 {len(rest)} 笔，共 {m(sum(u['amount_cents'] for u in rest))}。"
            else:
                res["answer"] = f"{name} next charges {day(hd)}, {m(hit['amount_cents'])}."
                if rest:
                    res["answer"] += f" {len(rest)} other payment{'s' if len(rest) != 1 else ''} follow by {day(horizon)}, {m(sum(u['amount_cents'] for u in rest))} together."
            res["items"] = [{"merchant": u["merchant"], "logo": u.get("logo"), "date": u["next_date"], "amount_cents": u["amount_cents"], "variable": u.get("variable")} for u in [hit] + rest]
            res["facts"] = [{"label": pretty_merchant(hit["merchant"])[:24], "value": m(hit["amount_cents"])}]
            res["method"] = ["Each next date is the last charge plus the usual gap, from your recurring-payment history."]
            return res
        total = sum(u["amount_cents"] for u in due)
        res["headline"] = m(total)
        zh = chinese(question)
        if not due:
            res["answer"] = (f"到{day(horizon, zh=True)}前没有发现要付的账单。等流水里出现重复扣款，我会提前列在这里。" if zh else
                             f"No bills expected by {day(horizon)}. When repeating charges show up in your activity, they will be listed here ahead of time.")
        else:
            res["answer"] = (f"到{day(horizon, zh=True)}前，预计有 {len(due)} 笔定期付款，共 {m(total)}。" if zh else
                             f"{len(due)} recurring payment{'s' if len(due) != 1 else ''} totalling {m(total)} {'are' if len(due) != 1 else 'is'} expected by {day(horizon)}.")
        res["items"] = [{"merchant": u["merchant"], "logo": u.get("logo"), "date": u["next_date"], "amount_cents": u["amount_cents"], "variable": u.get("variable")} for u in due]
        res["facts"] = ([{"label": "付款笔数", "value": str(len(due))}, {"label": "合计", "value": m(total)}] if zh else
                        [{"label": "Payments", "value": str(len(due))}, {"label": "Total", "value": m(total)}])
        res["method"] = (["定期付款是同一商家按每周、双周或每月稳定节奏重复扣款。",
                          "每个下次日期都是上次扣款加上通常间隔；金额会变的账单取最近三次平均。",
                          "你已忽略的账单不计入。"] if zh else
                         ["Recurring payments are charges to the same merchant at a steady weekly, two-weekly or monthly rhythm.",
                          "Each next date is the last charge plus the usual gap; variable bills use the average of the last three charges.",
                          "Bills you marked as ignored are left out."])
        return res

    if q.intent == "cancel":
        zh = chinese(question)
        subs = [r for r in o["recurring"] if f'{r["account_id"]}|{r["merchant"]}' not in hidden_set]
        hit = next((r for r in subs if q.merchant and q.merchant in merchant_key(r["merchant"]).split()), None)
        if not hit:
            res["headline"] = m(0)
            res["answer"] = (f"没有找到与“{q.merchant}”对应的定期扣款；它可能不是周期性订阅，或者商家名写法不同。" if zh else
                             f"I found no recurring charge matching “{q.merchant}” — it may not be a repeating subscription, or the merchant spells it differently.")
            res["method"] = ["在检测到的周期性扣款（账单和订阅）里按商家名匹配。"] if zh else ["Matched the merchant name against every detected recurring charge, bills and subscriptions alike."]
            return res
        monthly, yearly = hit["monthly_cents"], hit["monthly_cents"] * 12
        mi = hit.get("merchant_info") or {}
        domain = (mi.get("manage_url") or "").split("//")[-1].split("/")[0] or None
        nxt = date.fromisoformat(hit["next_date"]) if hit.get("next_date") else None
        res["headline"] = f"{m(yearly)}/yr" if not zh else f"{m(yearly)}/年"
        pc = hit.get("price_change")
        if zh:
            res["answer"] = f"{hit['merchant']} 每月 {m(monthly)}，一年 {m(yearly)}。取消后这笔钱就省下了"
            if nxt:
                res["answer"] += f"；下次扣款是{day(nxt, zh=True)}，在那之前取消就不会再扣"
            if pc:
                res["answer"] += f"。它刚从 {m(pc['from_cents'])} 涨到 {m(pc['to_cents'])}"
            res["answer"] += f"。可以在 {domain} 管理或取消。" if domain else "。"
            res["facts"] = [{"label": "每月", "value": m(monthly)}, {"label": "每年", "value": m(yearly)}]
            if nxt:
                res["facts"].append({"label": "下次扣款", "value": day(nxt, zh=True)})
            res["method"] = ["周期性扣款按稳定节奏和同一名称的重复扣款识别；年度金额是月金额乘以十二，取消后不再发生。"]
        else:
            pretty = hit["merchant"]
            res["answer"] = f"{pretty} costs you {m(monthly)} a month — {m(yearly)} a year. Cancel it and that money stays with you"
            if nxt:
                res["answer"] += f"; the next charge is {day(nxt)}, so cancelling before then means it never lands"
            if pc:
                res["answer"] += f". It also just went up from {m(pc['from_cents'])} to {m(pc['to_cents'])}"
            res["answer"] += f". You can manage or cancel it at {domain}." if domain else "."
            res["facts"] = [{"label": "Per month", "value": m(monthly)}, {"label": "Per year", "value": m(yearly)}]
            if nxt:
                res["facts"].append({"label": "Next charge", "value": day(nxt)})
            res["method"] = ["Recurring charges are repeating debits with a steady cadence under the same merchant name; the yearly figure is twelve times the monthly one, and cancelling stops every future one."]
        return res

    if q.intent == "subscriptions":
        subs = [r for r in o["recurring"] if r["kind"] == "subscription" and f'{r["account_id"]}|{r["merchant"]}' not in hidden_set]
        total = sum(r["monthly_cents"] for r in subs)
        zh = chinese(question)
        res["headline"] = f"{m(total)}/月" if zh else f"{m(total)}/mo"
        if not subs:
            res["answer"] = ("还没有发现任何订阅。等流水里出现重复扣款，我会在这里列出来。" if zh else
                             "No subscriptions detected yet. When a repeating charge shows up in your activity, it will be listed here.")
        else:
            res["answer"] = (f"你有 {len(subs)} 项订阅，每月 {m(total)}，一年约 {m(total * 12)}。" if zh else
                             f"You have {len(subs)} subscription{'s' if len(subs) != 1 else ''} costing {m(total)} a month, about {m(total * 12)} a year.")
        res["items"] = [{"merchant": r["merchant"], "logo": r.get("logo"), "date": r["next_date"], "amount_cents": r["monthly_cents"], "price_change": r.get("price_change")} for r in subs]
        res["facts"] = ([{"label": "每月", "value": m(total)}, {"label": "每年", "value": m(total * 12)}] if zh else
                        [{"label": "Per month", "value": m(total)}, {"label": "Per year", "value": m(total * 12)}])
        ups = [r for r in subs if r.get("price_change")]
        if ups:
            res["answer"] += (f"{ups[0]['merchant']} 从 {m(ups[0]['price_change']['from_cents'])} 涨到 {m(ups[0]['price_change']['to_cents'])}。" if zh else
                              f" {ups[0]['merchant']} went up from {m(ups[0]['price_change']['from_cents'])} to {m(ups[0]['price_change']['to_cents'])}.")
        res["method"] = (["订阅是单笔低于 $100、按稳定节奏重复出现的娱乐和服务扣款；年度金额是月金额乘以十二。"] if zh else
                         ["Subscriptions are recurring entertainment and service charges under $100 per charge; the yearly figure is twelve times the monthly one."])
        return res

    if q.intent == "top_categories":
        cats = [c for c in o["spending"]["categories"] if c["cents"] > 0][:5]
        total = o["spending"]["total_cents"]
        res["headline"] = m(total)
        zh = chinese(question)
        if cats:
            top = cats[0]
            name = CATEGORY_NAMES_ZH.get(top["id"], top["name"]) if zh else top["name"]
            if zh:
                res["answer"] = f"本月至今你已花 {m(total)}。占比最高的是{name}，为 {m(top['cents'])}" + (
                    f"；完整月份通常是 {m(top['prior_avg_cents'])}。" if top["prior_avg_cents"] else "。")
            else:
                res["answer"] = f"You've spent {m(total)} so far this month. The biggest share is {name} at {m(top['cents'])}" + (
                    f", against a usual {m(top['prior_avg_cents'])} for a full month." if top["prior_avg_cents"] else ".")
        else:
            res["answer"] = "本月还没有记录到消费。" if zh else "No spending recorded yet this month."
        res["items"] = [{"merchant": c["name"], "amount_cents": c["cents"], "prior_avg_cents": c["prior_avg_cents"]} for c in cats]
        res["method"] = (["按类别汇总本月至今消费，排除转账和信用卡还款；通常值取最近三个完整月的平均。"] if zh else
                         ["Month-to-date spending by category, excluding transfers and card payoffs; the usual figure averages the last three full months."])
        return res

    if q.intent in ("income", "cash_flow"):
        flows = o["cash_flow"]
        full = [f for f in flows if not f["partial"]]
        target = None
        if q.period == "this_month":
            target = flows[-1] if flows else None
        elif full:
            target = full[-1]
        zh = chinese(question)
        if not target:
            res["headline"] = "—"
            res["answer"] = "历史数据还不够，暂时无法回答。" if zh else "There isn't enough history yet to answer that."
            return res
        mon = date.fromisoformat(target["month"] + "-01")
        label = explain.month(mon, zh) + (("至今" if zh else " so far") if target["partial"] else "")
        if q.intent == "income" and q.merchant:
            # a payer-focused income question — 'uber earnings' — answers about that payer, not all income
            start2, end2 = window(q.period, as_of)
            inflows = [t for t in txns if t["amount_cents"] > 0 and start2 <= date.fromisoformat(t["date"]) <= end2
                       and q.merchant in merchant_key(t.get("merchant") or t["name"])]
            total_in = sum(t["amount_cents"] for t in inflows)
            name = pretty_merchant(q.merchant) if "pretty_merchant" in dir() else q.merchant.title()
            res["headline"] = m(total_in)
            if zh:
                res["answer"] = (f"{label}，{name} 给你进账 {m(total_in)}，共 {len(inflows)} 笔。" if inflows else
                                 f"{label}没有找到 {name} 的进账——要么没跑车，要么流水里它用了别的名字。")
                res["facts"] = [{"label": f"{name} 进账", "value": m(total_in)}, {"label": "笔数", "value": str(len(inflows))}]
            else:
                res["answer"] = (f"{name} paid you {m(total_in)} in {label}, across {len(inflows)} deposit{'s' if len(inflows) != 1 else ''}." if inflows else
                                 f"I don't see any deposits from {name} in {label} — either none landed, or your bank records it under another name.")
                res["facts"] = [{"label": f"{name} deposits", "value": m(total_in)}, {"label": "Count", "value": str(len(inflows))}]
        elif q.intent == "income":
            res["headline"] = m(target["income_cents"])
            if zh:
                res["answer"] = f"{label}，你有 {m(target['income_cents'])} 入账。过去一年月均收入是 {m(o['income']['monthly_avg_cents'])}。"
                if o["income"]["irregular"]:
                    res["answer"] += "你的收入每月波动很大，所以“能放心花”会多留一些安全垫。"
                res["facts"] = [{"label": label, "value": m(target["income_cents"])}, {"label": "月均收入", "value": m(o["income"]["monthly_avg_cents"])}]
            else:
                res["answer"] = f"You brought in {m(target['income_cents'])} in {label}. Your monthly average over the last year is {m(o['income']['monthly_avg_cents'])}."
                if o["income"]["irregular"]:
                    res["answer"] += " Your income swings a lot month to month, so safe to spend keeps a thicker cushion."
                res["facts"] = [{"label": label, "value": m(target["income_cents"])}, {"label": "Monthly average", "value": m(o["income"]["monthly_avg_cents"])}]
        else:
            net = target["net_cents"]
            res["headline"] = ("+" if net >= 0 else "−") + m(abs(net))
            # a deficit question — how much do I lose each month — is about the average, not one partial month
            deficit_q = re.search(r"deficit|lose|losing|亏|赤字", question.lower())
            full = [f for f in flows if not f["partial"]]
            avg_net = sum(f["net_cents"] for f in full[-6:]) // len(full[-6:]) if full else None
            if zh:
                ending = f"因此结余 {m(net)}。" if net >= 0 else f"因此支出比收入多 {m(-net)}。"
                res["answer"] = f"{label}，你入账 {m(target['income_cents'])}，支出 {m(target['spending_cents'])}，{ending}"
                if deficit_q and avg_net is not None:
                    res["answer"] += f"看完整月份更接近真实：近 {min(len(full), 6)} 个月平均每月{'结余 ' + m(avg_net) if avg_net >= 0 else '亏 ' + m(-avg_net)}。"
                res["facts"] = [{"label": "入账", "value": m(target["income_cents"])}, {"label": "支出", "value": m(target["spending_cents"])}, {"label": "净额", "value": res["headline"]}]
                if deficit_q and avg_net is not None:
                    res["facts"].append({"label": "月均净额", "value": ("+" if avg_net >= 0 else "−") + m(abs(avg_net))})
                    res["headline"] = ("+" if avg_net >= 0 else "−") + m(abs(avg_net)) + "/月"
            else:
                res["answer"] = f"In {label} you brought in {m(target['income_cents'])} and spent {m(target['spending_cents'])}, so you " + (f"kept {m(net)}." if net >= 0 else f"spent {m(-net)} more than you made.")
                if deficit_q and avg_net is not None:
                    res["answer"] += f" Full months tell the truer story: over the last {min(len(full), 6)} you averaged " + (f"{m(avg_net)} kept" if avg_net >= 0 else f"{m(-avg_net)} lost") + " a month."
                res["facts"] = [{"label": "In", "value": m(target["income_cents"])}, {"label": "Out", "value": m(target["spending_cents"])}, {"label": "Net", "value": res["headline"]}]
                if deficit_q and avg_net is not None:
                    res["facts"].append({"label": "Monthly average", "value": ("+" if avg_net >= 0 else "−") + m(abs(avg_net))})
                    res["headline"] = ("+" if avg_net >= 0 else "−") + m(abs(avg_net)) + "/mo"
        res["items"] = [{"merchant": explain.month(f["month"], zh, short=True), "amount_cents": f["income_cents"] if q.intent == "income" else f["net_cents"]} for f in flows[-6:]]
        res["method"] = (["收入是标记为工资或存款的入账；你自己的账户间转账和退款不算收入。",
                          "支出不含转账和信用卡还款，所以还信用卡不会被重复计算。"] if zh else
                         ["Income is money in labelled as pay or deposits; transfers between your own accounts and refunds are not income.",
                          "Spending excludes transfers and card payoffs, so paying a card is not counted twice."])
        return res

    res["headline"] = None
    if chinese(question):
        res["answer"] = "我可以根据你的真实交易回答消费、账单、订阅、现金、收入和净资产问题。可以试试："
        res["suggestions"] = ZH_SUGGESTIONS
    else:
        res["answer"] = "I can answer questions about your spending, bills, subscriptions, cash, income and net worth. Try one of these:"
        res["suggestions"] = SUGGESTIONS
    return res
