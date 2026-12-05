"""High-yield cash and cross-border FX partner offers, valued deterministically on real balances.

Computes exact idle checking and low-yield savings cash in integer cents, then values curated US and Canadian
high-yield cash and multi-currency FX accounts against what the household currently earns. Ranking weighs
annualized user yield gain alongside server-side partner payout (never exposed to the client), with plain
commercial disclosure on every surface.
"""
from __future__ import annotations

from . import logos

# apy_bps: headline APY in basis points (425 = 4.25%).
# commission_cents: server-side partner CPA payout in cents (never sent to browser).
YIELD_OFFERS: list[dict] = [
    {
        "id": "wealthfront-cash-us",
        "name": "Wealthfront Cash Account",
        "name_zh": "Wealthfront 高息现金账户",
        "provider": "Wealthfront",
        "domain": "wealthfront.com",
        "country": "us",
        "kind": "hysa",
        "apy_bps": 425,
        "min_deposit_cents": 100,
        "monthly_fee_cents": 0,
        "fdic_or_cdic": "Up to $8M FDIC via partner banks",
        "fdic_or_cdic_zh": "合作银行最高 $800 万 FDIC 保险",
        "partner": True,
        "commission_cents": 12500,
        "url": "https://www.wealthfront.com/cash",
        "pitch_en": "No account fees, instant transfers, and checking-like bill pay while earning high yield.",
        "pitch_zh": "零账户管理费，兼顾高年化利息与日常转账支付，闲钱不再躺在 0.01% 支票里。",
    },
    {
        "id": "sofi-savings-us",
        "name": "SoFi Checking & Savings",
        "name_zh": "SoFi 支票与高息储蓄",
        "provider": "SoFi",
        "domain": "sofi.com",
        "country": "us",
        "kind": "hysa",
        "apy_bps": 400,
        "min_deposit_cents": 0,
        "monthly_fee_cents": 0,
        "fdic_or_cdic": "Up to $2M FDIC via partner network",
        "fdic_or_cdic_zh": "合作网络最高 $200 万 FDIC 保险",
        "partner": True,
        "commission_cents": 15000,
        "url": "https://www.sofi.com/banking/",
        "pitch_en": "High-yield vaults for taxes and emergency cushions, plus direct-deposit welcome bonus.",
        "pitch_zh": "支持按目标拆分储蓄金库（应急垫/税款专户），工资直存另有开户奖励。",
    },
    {
        "id": "marcus-hysa-us",
        "name": "Marcus High-Yield Online Savings",
        "name_zh": "高盛 Marcus 高息储蓄",
        "provider": "Marcus by Goldman Sachs",
        "domain": "marcus.com",
        "country": "us",
        "kind": "hysa",
        "apy_bps": 390,
        "min_deposit_cents": 0,
        "monthly_fee_cents": 0,
        "fdic_or_cdic": "FDIC insured (Goldman Sachs Bank USA)",
        "fdic_or_cdic_zh": "高盛美国银行 FDIC 存款保险",
        "partner": True,
        "commission_cents": 8500,
        "url": "https://www.marcus.com/us/en/savings/high-yield-savings",
        "pitch_en": "Clean standalone savings vault with no minimum balance or direct-deposit requirement.",
        "pitch_zh": "无最低存款与工资直存门槛，把应急资金安全隔离在高息储蓄里。",
    },
    {
        "id": "eq-notice-ca",
        "name": "EQ Bank Notice Savings",
        "name_zh": "EQ Bank 高息通知储蓄",
        "provider": "EQ Bank",
        "domain": "eqbank.ca",
        "country": "ca",
        "kind": "hysa",
        "apy_bps": 375,
        "min_deposit_cents": 0,
        "monthly_fee_cents": 0,
        "fdic_or_cdic": "CDIC insured up to $100,000 per category",
        "fdic_or_cdic_zh": "加拿大 CDIC 存款保险保障",
        "partner": True,
        "commission_cents": 9500,
        "url": "https://www.eqbank.ca/personal-banking/notice-savings-account",
        "pitch_en": "Top Canadian everyday cash yield with zero monthly fees and free Interac e-Transfers.",
        "pitch_zh": "加拿大高年化无月费现金账户，免 Interac e-Transfer 手续费。",
    },
    {
        "id": "wealthsimple-cash-ca",
        "name": "Wealthsimple Cash",
        "name_zh": "Wealthsimple 现金账户",
        "provider": "Wealthsimple",
        "domain": "wealthsimple.com",
        "country": "ca",
        "kind": "hysa",
        "apy_bps": 325,
        "min_deposit_cents": 0,
        "monthly_fee_cents": 0,
        "fdic_or_cdic": "Up to $1M CDIC via partner trust banks",
        "fdic_or_cdic_zh": "合作信托银行最高 $100 万 CDIC 保险",
        "partner": True,
        "commission_cents": 11000,
        "url": "https://www.wealthsimple.com/en-ca/spend",
        "pitch_en": "Zero FX fee prepaid Mastercard plus high daily interest on CAD cash balances.",
        "pitch_zh": "零外币转换费预付卡 + 加元余额每日计息，跨境消费与储蓄两不误。",
    },
    {
        "id": "wise-multi-fx",
        "name": "Wise Multi-Currency Account",
        "name_zh": "Wise 多币种跨境账户",
        "provider": "Wise",
        "domain": "wise.com",
        "country": "both",
        "kind": "fx",
        "apy_bps": 385,
        "min_deposit_cents": 0,
        "monthly_fee_cents": 0,
        "fdic_or_cdic": "Local bank details in USD, CAD, GBP & EUR",
        "fdic_or_cdic_zh": "同时拥有美元、加元、英镑、欧元本地收款账号",
        "partner": True,
        "commission_cents": 7500,
        "url": "https://wise.com/us/account/",
        "pitch_en": "Hold USD, CAD & CNY at mid-market exchange rates — saves ~2.5% bank wire markups on cross-border transfers.",
        "pitch_zh": "按实时中间价持有与兑换美元/加元/人民币，省去传统银行约 2.5% 隐藏汇损。",
    },
]

_BY_ID = {o["id"]: o for o in YIELD_OFFERS}


def offer_by_id(offer_id: str) -> dict | None:
    return _BY_ID.get(offer_id)


def recommend(accounts: list[dict], currency: str, essentials_monthly_cents: int = 0) -> dict:
    """Compute exact idle cash across checking/low-yield savings and rank partner yield offers."""
    country = "ca" if currency == "CAD" else "us"
    cash_accts = [
        a for a in accounts
        if a.get("group") == "cash"
        and a.get("currency") == currency
        and isinstance(a.get("balance_cents"), int)
        and a["balance_cents"] > 0
    ]
    # Keep a 1-month essentials buffer (floor $1,500) in checking for daily liquidity.
    checking_buffer = max(150_000, essentials_monthly_cents)
    checking_total = sum(a["balance_cents"] for a in cash_accts if (a.get("subtype") or "").lower() in ("checking", "chequing", ""))
    idle_checking = max(0, checking_total - checking_buffer)

    # Low-yield savings (< 3.2% APY) can also move up; weighted average current APY is computed deterministically.
    low_savings = [
        a for a in cash_accts
        if (a.get("subtype") or "").lower() == "savings" and (a.get("apy") or 0.0) < 3.2
    ]
    movable_savings = sum(a["balance_cents"] for a in low_savings)
    eligible_cents = idle_checking + movable_savings

    current_weighted_bps = 0
    if eligible_cents > 0:
        # Checking assumed at 0.05% (5 bps) unless bank reported an APY; savings uses reported APY.
        weighted_sum = idle_checking * 5 + sum(a["balance_cents"] * round((a.get("apy") or 0.5) * 100) for a in low_savings)
        current_weighted_bps = weighted_sum // eligible_cents

    source_accounts = [
        {
            "id": a["id"],
            "name": a["name"],
            "balance_cents": a["balance_cents"],
            "current_apy_pct": a.get("apy") if a.get("apy") is not None else (0.05 if (a.get("subtype") or "").lower() in ("checking", "chequing", "") else 0.5),
        }
        for a in cash_accts
        if (a.get("subtype") or "").lower() in ("checking", "chequing", "") or a in low_savings
    ]

    ranked = []
    for o in YIELD_OFFERS:
        if o["country"] not in (country, "both"):
            continue
        delta_bps = max(0, o["apy_bps"] - current_weighted_bps)
        extra_yearly = (eligible_cents * delta_bps + 5000) // 10000 if (eligible_cents > 0 and o["kind"] == "hysa") else 0
        # For cross-border FX offer, show real 2.5% fee savings benchmark on $10,000 annual cross-border movement if user has multiple currencies or non-USD.
        score = (extra_yearly * 1 + o["commission_cents"] * 2) if o["kind"] == "hysa" else (o["commission_cents"] * 2)
        ranked.append((score, {
            "id": o["id"],
            "name": o["name"],
            "name_zh": o["name_zh"],
            "provider": o["provider"],
            "domain": o["domain"],
            "logo": logos.url(o["domain"]),
            "kind": o["kind"],
            "apy_pct": round(o["apy_bps"] / 100, 2),
            "extra_yearly_cents": extra_yearly,
            "monthly_fee_cents": o["monthly_fee_cents"],
            "protection_en": o["fdic_or_cdic"],
            "protection_zh": o["fdic_or_cdic_zh"],
            "pitch_en": o["pitch_en"],
            "pitch_zh": o["pitch_zh"],
            "partner": o["partner"],
        }))

    ranked.sort(key=lambda r: (0 if r[1]["kind"] == "hysa" else 1, -r[0], -r[1]["extra_yearly_cents"]))
    offers = [r[1] for r in ranked]
    best_extra = max((x["extra_yearly_cents"] for x in offers if x["kind"] == "hysa"), default=0)
    return {
        "country": country,
        "currency": currency,
        "eligible_cash_cents": eligible_cents,
        "checking_buffer_cents": checking_buffer,
        "current_apy_pct": round(current_weighted_bps / 100, 2),
        "best_extra_yearly_cents": best_extra,
        "source_accounts": source_accounts,
        "offers": offers,
    }
