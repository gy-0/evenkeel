"""Deterministic Year-End Tax & Freelance Deduction Pack built strictly from posted ledger rows.

Scans a household's real posted transactions for the calendar year to produce:
1. Gross Income by source (1099 / freelance / salary inflows, exact integer cents);
2. Potentially deductible expenses grouped by IRS Schedule C / CRA T2125 buckets (Software & SaaS 100%,
   Home Office & Utilities, Business Travel & Transit 100%, Client Meals 50% statutory cap, Professional Services,
   Health Insurance / Medical), every item linking straight back to posted transaction IDs;
3. Estimated tax payments already made (IRS EFTPS, CRA, Receiver General) vs estimated liability;
4. Quarterly estimated-tax calendar & cross-border multi-currency informational checklist;
5. CPA-ready CSV export.

Informational organization only — never legal or tax advice.
"""
from __future__ import annotations

import csv
import io
import re
from collections import defaultdict
from datetime import date

from .money import counts_as_flow, is_income

# Deduction rules: (bucket_id, label_en, label_zh, deduction_pct, category_ids, merchant_regex)
_DEDUCTION_RULES: tuple[tuple[str, str, str, int, tuple[str, ...], str], ...] = (
    (
        "software_saas",
        "Software, Cloud & AI Tools",
        "软件、云服务与 AI 工具",
        100,
        (),
        r"\b(chatgpt|openai|figma|adobe|github|notion|dropbox|icloud|google\s*one|microsoft|vercel|aws|linear|slack|zoom|anthropic|claude|canva|webflow|stripe|domains?)\b",
    ),
    (
        "home_office_comms",
        "Internet, Phone & Home Office",
        "网络、通讯与居家办公",
        100,
        (),
        r"\b(xfinity|comcast|verizon|t-?mobile|at&t|rogers|bell\b|telus|fido|spectrum|starlink|fiber|internet)\b",
    ),
    (
        "travel_transit",
        "Business Travel & Transit",
        "差旅机酒与交通",
        100,
        ("TRAVEL",),
        r"\b(air\s*canada|alaska\s*air|united|delta|american\s*air|southwest|westjet|uber\b|lyft|hotel|airbnb|marriott|hilton|amtrak|via\s*rail)\b",
    ),
    (
        "client_meals",
        "Meals & Dining (50% statutory cap)",
        "餐饮招待（按 50% 法定上限）",
        50,
        (),
        r"\b(restaurant|bistro|cafe|coffee|starbucks|gene'?s|dining|grill|kitchen|sushi|steakhouse)\b",
    ),
    (
        "professional_services",
        "Professional Services & Education",
        "专业服务、工具与培训",
        100,
        ("GENERAL_SERVICES",),
        r"\b(accounting|cpa|legal|consulting|coworking|wework|coursera|udemy|oreilly|linkedin|domain)\b",
    ),
    (
        "health_medical",
        "Health Insurance & Medical",
        "医保与医疗健康",
        100,
        ("MEDICAL",),
        r"\b(providence\s*health|blue\s*cross|kaiser|aetna|cigna|unitedhealth|sun\s*life|manulife|health\s*plan|dental|pharmacy)\b",
    ),
)
_COMPILED_RULES = [
    (bid, en, zh, pct, set(cats), re.compile(rx, re.I))
    for bid, en, zh, pct, cats, rx in _DEDUCTION_RULES
]
_TAX_PAYMENT_RE = re.compile(
    r"\b(irs|eftps|usataxpymt|treasury|cra\b|canada\s*revenue|receiver\s*general|revenu\s*qu|estimated\s*tax|franchise\s*tax|state\s*tax)\b",
    re.I,
)


def _match_bucket(t: dict) -> tuple[str, str, str, int] | None:
    text = f"{t.get('merchant') or ''} {t.get('name') or ''}"
    cat = t.get("category") or ""
    sub = t.get("subcategory") or ""
    # Skip groceries from client meals bucket
    if sub == "FOOD_AND_DRINK_GROCERIES" or re.search(r"\b(trader\s*joe|whole\s*foods|safeway|kroger|loblaws|no\s*frills|costco|walmart|supermarket|grocery)\b", text, re.I):
        return None
    for bid, en, zh, pct, cats, rx in _COMPILED_RULES:
        if rx.search(text):
            return bid, en, zh, pct
        if cat in cats and bid not in ("client_meals",):
            return bid, en, zh, pct
    return None


def build(overview: dict, year: int | None = None) -> dict:
    """Build a deterministic, traceable Tax & Deduction Pack from an Overview dict."""
    as_of = date.fromisoformat(overview["as_of"])
    tax_year = year or as_of.year
    cur = overview.get("currency", "USD")
    country = "CA" if cur == "CAD" else "US"
    safe_block = (overview.get("cash") or {}).get("safe") or {}
    self_employed = bool(safe_block.get("self_employed"))
    est_rate_pct = int(safe_block.get("tax_rate_pct") or (25 if self_employed else 22))
    foreign_currencies = list(overview.get("other_currencies") or [])

    income_sources: dict[str, dict] = {}
    deductions_by_bucket: dict[str, dict] = {}
    tax_payments: list[dict] = []
    deductible_rows: list[dict] = []
    gross_income_cents = 0
    total_posted_spending_cents = 0

    for t in overview.get("transactions") or []:
        if t.get("pending") or (t.get("currency") or cur) != cur:
            continue
        d_str = t.get("date") or ""
        if not d_str.startswith(f"{tax_year}-"):
            continue
        label = (t.get("merchant") or t.get("name") or "Transaction").strip()
        amt = t["amount_cents"]

        # Tax payments (even if classified under GOVERNMENT_AND_NON_PROFIT or neutral)
        if amt < 0 and _TAX_PAYMENT_RE.search(label):
            tax_payments.append({
                "id": t["id"],
                "date": d_str,
                "name": label,
                "amount_cents": -amt,
            })
            continue

        if not counts_as_flow(t):
            continue

        if is_income(t) and amt > 0:
            gross_income_cents += amt
            slot = income_sources.setdefault(label, {"source": label, "amount_cents": 0, "count": 0, "txn_ids": []})
            slot["amount_cents"] += amt
            slot["count"] += 1
            if len(slot["txn_ids"]) < 5:
                slot["txn_ids"].append(t["id"])
        elif amt < 0:
            spend = -amt
            total_posted_spending_cents += spend
            hit = _match_bucket(t)
            if hit:
                bid, en, zh, pct = hit
                ded_cents = (spend * pct + 50) // 100
                b = deductions_by_bucket.setdefault(bid, {
                    "id": bid,
                    "label_en": en,
                    "label_zh": zh,
                    "deduction_pct": pct,
                    "gross_cents": 0,
                    "deductible_cents": 0,
                    "count": 0,
                    "txn_ids": [],
                })
                b["gross_cents"] += spend
                b["deductible_cents"] += ded_cents
                b["count"] += 1
                if len(b["txn_ids"]) < 5:
                    b["txn_ids"].append(t["id"])
                deductible_rows.append({
                    "id": t["id"],
                    "date": d_str,
                    "merchant": label,
                    "bucket_id": bid,
                    "bucket_en": en,
                    "bucket_zh": zh,
                    "gross_cents": spend,
                    "deduction_pct": pct,
                    "deductible_cents": ded_cents,
                    "account_name": t.get("account_name") or "",
                })

    income_list = sorted(income_sources.values(), key=lambda x: -x["amount_cents"])
    deduction_list = sorted(deductions_by_bucket.values(), key=lambda x: -x["deductible_cents"])
    total_deductible_cents = sum(x["deductible_cents"] for x in deduction_list)
    estimated_tax_savings_cents = (total_deductible_cents * est_rate_pct + 50) // 100
    net_taxable_cents = max(0, gross_income_cents - total_deductible_cents)
    estimated_tax_due_cents = (net_taxable_cents * est_rate_pct + 50) // 100 if self_employed else 0
    tax_paid_ytd_cents = sum(x["amount_cents"] for x in tax_payments)
    remaining_tax_cents = max(0, estimated_tax_due_cents - tax_paid_ytd_cents)

    # Quarterly estimated-tax schedule
    quarters_spec = (
        (("Q1", f"{tax_year}-04-15"), ("Q2", f"{tax_year}-06-15"), ("Q3", f"{tax_year}-09-15"), ("Q4", f"{tax_year + 1}-01-15"))
        if country == "US"
        else (("Q1", f"{tax_year}-03-15"), ("Q2", f"{tax_year}-06-15"), ("Q3", f"{tax_year}-09-15"), ("Q4", f"{tax_year}-12-15"))
    )
    quarterly_target = estimated_tax_due_cents // 4 if estimated_tax_due_cents > 0 else 0
    by_q: dict[str, int] = defaultdict(int)
    for p in tax_payments:
        m = int(p["date"][5:7])
        q = "Q1" if m <= 4 else "Q2" if m <= 6 else "Q3" if m <= 9 else "Q4"
        by_q[q] += p["amount_cents"]
    quarters = [
        {
            "quarter": q,
            "due_date": due,
            "target_cents": quarterly_target,
            "paid_cents": by_q.get(q, 0),
            "status": "paid" if by_q.get(q, 0) > 0 else ("past_due" if due < as_of.isoformat() else "upcoming"),
        }
        for q, due in quarters_spec
    ]

    return {
        "year": tax_year,
        "as_of": as_of.isoformat(),
        "country": country,
        "currency": cur,
        "form_hint_en": "IRS Schedule C & Form 1040-ES" if country == "US" else "CRA Form T2125 & Instalments",
        "form_hint_zh": "美国 IRS Schedule C / 1040-ES 参考清单" if country == "US" else "加拿大 CRA T2125 / 季度预缴参考清单",
        "self_employed": self_employed,
        "estimated_rate_pct": est_rate_pct,
        "gross_income_cents": gross_income_cents,
        "total_posted_spending_cents": total_posted_spending_cents,
        "total_deductible_cents": total_deductible_cents,
        "estimated_tax_savings_cents": estimated_tax_savings_cents,
        "net_taxable_cents": net_taxable_cents,
        "estimated_tax_due_cents": estimated_tax_due_cents,
        "tax_paid_ytd_cents": tax_paid_ytd_cents,
        "remaining_tax_cents": remaining_tax_cents,
        "income_sources": income_list,
        "deductions": deduction_list,
        "deductible_rows": sorted(deductible_rows, key=lambda r: r["date"], reverse=True),
        "tax_payments": sorted(tax_payments, key=lambda r: r["date"], reverse=True),
        "quarters": quarters,
        "cross_border": {
            "has_foreign_accounts": bool(foreign_currencies),
            "foreign_currencies": foreign_currencies,
            "note_en": "Multi-currency accounts detected. Check FBAR (FinCEN 114, >$10k aggregate) or CRA Form T1135 (>C$100k foreign property) thresholds with your CPA."
            if foreign_currencies else "Single-currency ledger for this tax year.",
            "note_zh": "检测到多币种跨境账户，报税时请与会计师确认美国 FBAR（海外账户合计超 $10,000）或加拿大 T1135 海外资产申报门槛。"
            if foreign_currencies else "本年度账本为单一币种。",
        },
        "disclaimer_en": "Organized deterministically from your posted ledger rows for CPA handoff. Verify eligibility with a qualified tax professional.",
        "disclaimer_zh": "以下数据全部由程序根据已入账流水汇总，供交付会计师或自报参考，不构成正式税务建议。",
    }


def to_csv(pack: dict) -> str:
    """Export CPA-ready deductible expenses & tax payments as clean UTF-8 CSV."""
    buf = io.StringIO()
    w = csv.writer(buf)
    w.writerow(["Section", "Date", "Merchant / Payer", "Category", "Account", "Gross Amount", "Deduction %", "Deductible Amount", "Currency", "Transaction ID"])
    cur = pack["currency"]
    for r in pack["deductible_rows"]:
        w.writerow([
            "Deductible Expense",
            r["date"],
            r["merchant"],
            r["bucket_en"],
            r["account_name"],
            f"{r['gross_cents'] / 100:.2f}",
            f"{r['deduction_pct']}%",
            f"{r['deductible_cents'] / 100:.2f}",
            cur,
            r["id"],
        ])
    for p in pack["tax_payments"]:
        w.writerow([
            "Tax Payment Made",
            p["date"],
            p["name"],
            "Estimated Tax Payment",
            "",
            f"{p['amount_cents'] / 100:.2f}",
            "100%",
            f"{p['amount_cents'] / 100:.2f}",
            cur,
            p["id"],
        ])
    return buf.getvalue()
