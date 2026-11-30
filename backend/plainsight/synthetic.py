"""Seeded synthetic bank histories for the no-signup demo. Same persona + as_of -> same data."""
from __future__ import annotations

import random
from dataclasses import dataclass
from datetime import date, timedelta

from .models import Txn


@dataclass(frozen=True)
class Persona:
    id: str
    name: str
    tagline: str
    country: str
    currency: str
    tax_rate_pct: float
    starting_buffer_cents: int
    prior_year_tax_cents: int
    opening_balance_cents: int
    name_zh: str = ""       # the same label in Simplified Chinese, for the app's 中文 mode
    tagline_zh: str = ""


PERSONAS = {
    p.id: p
    for p in (
        Persona("maya", "Maya, freelance product designer", "Portland, OR · 3-6 clients · big gaps between invoices", "US", "USD", 28.0, 400000, 1960000, 450000,
                "Maya，自由职业产品设计师", "俄勒冈州波特兰 · 3 到 6 个客户 · 两笔款之间常常隔很久"),
        Persona("diego", "Diego, delivery rider + part-time barista", "Austin, TX · weekly app payouts + a small paycheck", "US", "USD", 18.0, 120000, 310000, 140000,
                "Diego，外卖骑手兼职咖啡师", "得州奥斯汀 · 平台每周结算 + 一份小额工资"),
        Persona("priya", "Priya & Sam, one salary + freelance translation", "Toronto, ON · CAD · Sam is salaried, Priya invoices", "CA", "CAD", 25.0, 500000, 1100000, 800000,
                "Priya 和 Sam，一份工资 + 自由翻译", "安大略省多伦多 · 加元 · Sam 拿工资，Priya 接单开发票"),
        Persona("sam", "Sam Torres, warehouse associate", "Columbus, OH · biweekly paycheck · the month runs tight", "US", "USD", 12.0, 90000, 90000, 140000,
                "Sam，仓库理货员", "俄亥俄州哥伦布 · 双周发工资 · 每个月都紧巴巴"),
    )
}


CUSHION_CENTS = 50_000


def _months_back(as_of: date, n: int) -> date:
    y, m = as_of.year, as_of.month - n
    while m <= 0:
        m += 12
        y -= 1
    return date(y, m, 1)


def _days(start: date, end: date):
    d = start
    while d <= end:
        yield d
        d += timedelta(days=1)


def generate(persona_id: str, as_of: date) -> list[Txn]:
    p = PERSONAS[persona_id]
    rng = random.Random(f"{persona_id}:{as_of.isoformat()}")
    start = _months_back(as_of, 13)
    rows: list[tuple[date, str, int, str]] = []

    def add(d: date, desc: str, dollars: float, label: str):
        if start <= d <= as_of:
            rows.append((d, desc, int(round(dollars * 100)), label))

    for d in _days(start, as_of):
        dow = d.weekday()
        months_ago = (as_of.year - d.year) * 12 + as_of.month - d.month
        season = 0.55 if d.month in (7, 8) and persona_id == "maya" else 1.0
        if persona_id == "diego" and d.month in (1, 2):
            season = 0.7

        if persona_id == "maya":
            if d.day == 1:
                add(d, "ZELLE PAYMENT TO RIVERSIDE PROPERTIES RENT", -1850, "expense")
            if d.day == 3:
                add(d, "PROVIDENCE HEALTH PLAN PREMIUM", -478.20, "expense")
            if d.day == 10:
                add(d, "GEICO AUTO INSURANCE", -138, "expense")
            if d.day == 9:
                add(d, "FIGMA INC SUBSCRIPTION", -15, "expense")
                add(d, "ADOBE *CREATIVE CLOUD", -59.99, "expense")
            if d.day == 18:
                add(d, "PORTLAND GENERAL ELECTRIC", -rng.uniform(70, 150), "expense")
            if dow == 5:
                add(d, "NEW SEASONS MARKET", -rng.uniform(80, 160), "expense")
            if rng.random() < 0.22:
                add(d, rng.choice(["STUMPTOWN COFFEE", "PINE STATE BISCUITS", "POWELLS BOOKS", "TRIMET HOP FASTPASS", "AMAZON MKTPLACE"]), -rng.uniform(6, 70), "expense")
            if (d.toordinal() % 14) == 5:
                # The anchor client: a fortnightly retainer, steady enough for the forecast to see the next one.
                add(d, "STRIPE TRANSFER - NORTHWIND STUDIO RETAINER", 2400, "self_employment_income")
            if dow in (1, 3) and rng.random() < 0.16 * season:
                client = rng.choice(["LUMEN HEALTH", "ACME ROBOTICS", "BRIGHTLINE FOODS", "OAK & IRON"])
                amt = rng.choice([1800, 2400, 3200, 4500, 6200, 8800]) * rng.uniform(0.9, 1.1)
                desc = rng.choice([f"STRIPE TRANSFER - {client}", f"ACH CREDIT {client} INV {rng.randint(1000, 9999)}"])
                add(d, desc, amt, "self_employment_income")
            if d.month == 8 and d.day == 12:
                add(d, "ONLINE TRANSFER FROM SAVINGS XXXX4412", 2500, "transfer")
            if d.day == 22 and months_ago in (2, 7):
                add(d, "VENMO CASHOUT FROM JORDAN K - dinner", 46.50, "reimbursement")
            if d.day == 25 and months_ago == 4:
                add(d, "AMAZON MKTPLACE REFUND", 64.18, "refund")
            if d.day == 27 and months_ago == 5:
                add(d, "MOBILE DEPOSIT CHECK 1042", 1250, "self_employment_income")
            if (d.month, d.day) in ((4, 15), (6, 15), (9, 15), (1, 15)):
                add(d, "IRS USATAXPYMT EFTPS", -4100, "tax_payment")

        elif persona_id == "diego":
            if d.day == 1:
                add(d, "EASTSIDE APARTMENTS RENT", -1250, "expense")
            if d.day == 12:
                add(d, "AUSTIN ENERGY UTILITY", -rng.uniform(60, 140), "expense")
                add(d, "T-MOBILE AUTOPAY", -65, "expense")
            if d.day == 20:
                add(d, "PROGRESSIVE INSURANCE", -112.40, "expense")
            if d.day == 8:
                add(d, "CAPITAL ONE AUTO PMT", -365, "expense")
                add(d, "AUSTIN COMMUNITY COLLEGE TUITION", -180, "expense")
                # He carries a balance on the card: purchase interest posts with the payment. A fixed amount
                # keeps the rest of his history (and every test built on it) exactly as it was.
                add(d, "CAPITAL ONE INTEREST CHARGE PURCHASES", -38.42, "expense")
            if rng.random() < 0.3:
                add(d, rng.choice(["CHEVRON 2231", "HEB CURBSIDE", "AMAZON MKTPLACE", "CVS PHARMACY"]), -rng.uniform(10, 45), "expense")
            if dow in (2, 6):
                add(d, rng.choice(["H-E-B #412", "SHELL OIL 5741", "WALMART SUPERCENTER"]), -rng.uniform(25, 90), "expense")
            if rng.random() < 0.2:
                add(d, rng.choice(["TACO DELI", "STARBUCKS", "AUTOZONE", "SPOTIFY"]), -rng.uniform(5, 40), "expense")
            if dow == 0:
                add(d, "DOORDASH DASHER PAYOUT", rng.uniform(260, 640) * season, "self_employment_income")
                if rng.random() < 0.6:
                    add(d, "UBER EATS DRIVER PAYOUT", rng.uniform(110, 300) * season, "self_employment_income")
            if dow == 4 and (d - date(2020, 1, 3)).days % 14 == 0:
                add(d, "BLUE BOTTLE CAFE PAYROLL DIR DEP", 612.44, "salary")
            if d.day == 5 and months_ago in (1, 3, 6, 9):
                add(d, "VENMO FROM ALEX ROOMMATE utilities", rng.uniform(40, 75), "reimbursement")
            if d.day == 16 and months_ago in (2, 8):
                add(d, "CASH APP FROM MARCUS T moving help", 380, "self_employment_income")
            if (d.month, d.day) in ((4, 15), (6, 15), (9, 15), (1, 15)):
                add(d, "IRS USATAXPYMT EFTPS", -650, "tax_payment")

        elif persona_id == "priya":
            if d.day == 1:
                add(d, "PRE-AUTH DEBIT GREENWOOD RESIDENCES RENT", -2600, "expense")
                add(d, "BRIGHT PATH DAYCARE", -910, "expense")
            if d.day == 15 or d == _last_day(d):
                add(d, "MAPLE HEALTH NETWORK PAYROLL", 2450, "salary")
            if d.day == 4:
                add(d, "TD AUTO FINANCE", -540, "expense")
                add(d, "INTACT INSURANCE", -265, "expense")
            if dow == 5 and rng.random() < 0.7:
                add(d, rng.choice(["COSTCO WHOLESALE", "CANADIAN TIRE", "SPORT CHEK", "SKIPTHEDISHES"]), -rng.uniform(60, 260), "expense")
            if d.day == 7:
                add(d, "ROGERS WIRELESS", -95, "expense")
                add(d, "TORONTO HYDRO", -rng.uniform(70, 130), "expense")
            if dow == 6:
                add(d, rng.choice(["LOBLAWS #1123", "NO FRILLS", "FARM BOY"]), -rng.uniform(110, 210), "expense")
            if rng.random() < 0.2:
                add(d, rng.choice(["TIM HORTONS", "PRESTO TRANSIT", "SHOPPERS DRUG MART", "INDIGO BOOKS"]), -rng.uniform(5, 60), "expense")
            if dow in (0, 3) and rng.random() < 0.14:
                amt = rng.choice([800, 1400, 2200, 3600]) * rng.uniform(0.9, 1.1)
                desc = rng.choice(["INTERAC E-TRANSFER FROM LINGUA PARTNERS INV", "WISE PAYMENT - TRANSPERFECT", "PAYPAL TRANSFER - GLOBALVOICE"])
                add(d, desc, amt, "self_employment_income")
            if d.day == 19 and months_ago in (1, 4, 10):
                add(d, "INTERAC E-TRANSFER FROM NADIA brunch", 38.25, "reimbursement")
            if d.day == 11 and months_ago == 6:
                add(d, "INTERNAL TRANSFER FROM TFSA SAVINGS", 1500, "transfer")
            if (d.month, d.day) in ((3, 15), (6, 15), (9, 15), (12, 15)):
                add(d, "CRA INSTALLMENT RECEIVER GENERAL", -2750, "tax_payment")

        elif persona_id == "sam":
            # Biweekly warehouse paycheck, net of withholding. Anchor: Friday every other week,
            # payday alternating so the month sometimes holds three of them.
            if dow == 4 and (d - date(2020, 1, 10)).days % 14 == 0:
                add(d, "GREAT LAKES LOGISTICS PAYROLL DIR DEP", 1462.35, "salary")
                if rng.random() < 0.18:
                    add(d, "GREAT LAKES LOGISTICS OT SHIFT PREMIUM", rng.uniform(95, 210), "salary")
            if d.day == 1:
                add(d, "RIVERS EDGE APARTMENTS RENT", -1185, "expense")
            if d.day == 3:
                add(d, "FIDO WIRELESS AUTOPAY", -58, "expense")
            if d.day == 5:
                add(d, "OHIO CHILD SUPPORT PAYMENT", -235, "expense")
                add(d, "PROGRESSIVE AUTO INSURANCE", -146.50, "expense")
            if d.day == 7:
                add(d, "COLUMBIA GAS OF OHIO", -rng.uniform(48, 120), "expense")
            if d.day == 14:
                add(d, "HUNTINGTON AUTO LOAN", -289, "expense")
            if d.day == 17:
                add(d, "AFFIRM LOAN PAYMENT", -87.34, "expense")
            if d.day == 19:
                add(d, "AEP OHIO POWER", -rng.uniform(65, 140), "expense")
            if d.day == 25:
                add(d, "SPECTRUM INTERNET", -64.99, "expense")
            if d.day == 26:
                add(d, "LIFE TIME FITNESS COLUMBUS", -34.95, "expense")
            # Groceries: small frequent trips, heavier right after payday — the paycheck rhythm shows in the food.
            if dow in (4, 5, 6) and rng.random() < 0.62:
                add(d, rng.choice(["KROGER #3482", "ALDI 58112", "WALMART SUPERCENTER"]), -rng.uniform(28, 95), "expense")
            if rng.random() < 0.16:
                add(d, rng.choice(["SPEEDWAY 8851", "CHEVRON 44321"]), -rng.uniform(18, 42), "expense")
            if rng.random() < 0.32:
                add(d, rng.choice(["MCDONALDS 11442", "TACO BELL 29813", "CHIPOTLE 2213", "WENDYS 5521", "DOLLAR GENERAL"]), -rng.uniform(8, 28), "expense")
            if rng.random() < 0.24:
                add(d, rng.choice(["KROGER #3482", "ALDI 58112", "DOLLAR TREE"]), -rng.uniform(12, 52), "expense")
            if rng.random() < 0.07:
                add(d, rng.choice(["AMAZON MKTPLACE", "DOLLAR TREE", "ROBLOX", "PLAYSTATION NETWORK"]), -rng.uniform(8, 42), "expense")
            if d.month >= 4 and rng.random() < 0.1:
                add(d, "VALVOLINE INSTANT OIL" if rng.random() < 0.3 else "OHIO BMV REGISTRATION", -rng.uniform(32, 110), "expense")
            # After the rent week clears, Saturday nights sometimes bring a few hours of delivery work.
            if d.day > 12 and dow in (5, 6) and rng.random() < 0.09:
                add(d, "DOORDASH DASHER PAYOUT", rng.uniform(38, 92), "self_employment_income")
            if d.day == 9 and months_ago in (3, 7):
                add(d, "VENMO FROM TONY R garage sale", rng.uniform(28, 60), "reimbursement")
            if d.month == 4 and d.day == 12:
                add(d, "IRS TREAS 310 TAX REF", 1840, "refund")

    rows.sort(key=lambda r: (r[0], -r[2]))
    # The history is regenerated relative to today, so on some dates the random draws would push checking
    # below zero a year back. A real household's account doesn't, so lift the opening balance just enough
    # to keep at least a small cushion on every day.
    low, run = 0, 0
    for _, _, cents, _ in rows:
        run += cents
        low = min(low, run)
    bal = max(p.opening_balance_cents, CUSHION_CENTS - low)
    out = []
    for i, (d, desc, cents, label) in enumerate(rows):
        bal += cents
        out.append(Txn(f"{persona_id}-{i:04d}", d, desc, cents, bal, label))
    return out


def _last_day(d: date) -> date:
    nxt = date(d.year + (d.month == 12), d.month % 12 + 1, 1)
    return nxt - timedelta(days=1)
