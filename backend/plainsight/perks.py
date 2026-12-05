"""Deterministic merchant perks and gift-card savings matched to a household's real spending.

Every figure is integer cents summed directly from posted outflow rows over the trailing 365 days — nothing is
estimated from generic averages. Partner gift-card and cashback links go through our outbound attribution hop
(`/api/perks/go/{perk_id}`); Plainsight never moves money or processes gift-card checkout itself.
"""
from __future__ import annotations

import re
from datetime import date, timedelta

from . import logos
from .money import counts_as_flow, is_income

# Curated US & CA merchant savings / gift-card catalog.
# discount_bps: user savings in basis points (450 = 4.5%).
# commission_bps: server-side partner take-rate in basis points (used for ranking alongside user value, never sent to client).
PERKS_CATALOG: list[dict] = [
    {
        "id": "amazon-gc-us",
        "merchant": "Amazon",
        "merchant_zh": "Amazon 亚马逊",
        "domain": "amazon.com",
        "countries": ("us",),
        "patterns": (r"\bamazon\b", r"\bamzn\b", r"\bwhole\s*foods\b"),
        "discount_bps": 350,
        "commission_bps": 150,
        "kind": "gift_card",
        "partner": True,
        "url": "https://www.amazon.com/gift-cards/",
        "how_en": "Buy an instant partner gift card before checkout or reload your Amazon balance.",
        "how_zh": "结账前通过合作渠道购买即时电子礼品卡并充值到账户余额。",
    },
    {
        "id": "amazon-gc-ca",
        "merchant": "Amazon.ca",
        "merchant_zh": "Amazon.ca 加拿大站",
        "domain": "amazon.ca",
        "countries": ("ca",),
        "patterns": (r"\bamazon\.ca\b", r"\bamazon\b", r"\bamzn\b"),
        "discount_bps": 350,
        "commission_bps": 150,
        "kind": "gift_card",
        "partner": True,
        "url": "https://www.amazon.ca/gift-cards/",
        "how_en": "Buy an instant partner gift card before checkout or reload your Amazon.ca balance.",
        "how_zh": "结账前通过合作渠道购买即时电子礼品卡并充值到 Amazon.ca 余额。",
    },
    {
        "id": "uber-gc",
        "merchant": "Uber & Uber Eats",
        "merchant_zh": "Uber 与 Uber Eats",
        "domain": "uber.com",
        "countries": ("us", "ca"),
        "patterns": (r"\buber\b", r"\buber\s*eats\b"),
        "discount_bps": 500,
        "commission_bps": 220,
        "kind": "gift_card",
        "partner": True,
        "url": "https://www.uber.com/us/en/gift-cards/",
        "how_en": "Load discounted Uber Cash gift cards once a month — applies automatically to rides and Uber Eats.",
        "how_zh": "每月提前充值折扣 Uber Cash 礼品卡，打车与点餐自动抵扣。",
    },
    {
        "id": "doordash-gc",
        "merchant": "DoorDash",
        "merchant_zh": "DoorDash 外卖",
        "domain": "doordash.com",
        "countries": ("us", "ca"),
        "patterns": (r"\bdoordash\b", r"\bdd\s*doordash\b"),
        "discount_bps": 600,
        "commission_bps": 250,
        "kind": "gift_card",
        "partner": True,
        "url": "https://www.doordash.com/gift-cards/",
        "how_en": "Apply discounted DoorDash gift cards to your account balance before ordering.",
        "how_zh": "下单前将折扣 DoorDash 礼品卡充入账户余额，立省配送与餐费。",
    },
    {
        "id": "starbucks-gc",
        "merchant": "Starbucks",
        "merchant_zh": "星巴克 Starbucks",
        "domain": "starbucks.com",
        "countries": ("us", "ca"),
        "patterns": (r"\bstarbucks\b",),
        "discount_bps": 450,
        "commission_bps": 180,
        "kind": "gift_card",
        "partner": True,
        "url": "https://www.starbucks.com/gift",
        "how_en": "Reload your Starbucks app with a discounted partner eGift card and still earn Stars.",
        "how_zh": "用折扣合作电子卡给星巴克 App 充值，同时照常累积星星积分。",
    },
    {
        "id": "tim-hortons-gc-ca",
        "merchant": "Tim Hortons",
        "merchant_zh": "Tim Hortons",
        "domain": "timhortons.ca",
        "countries": ("ca",),
        "patterns": (r"\btim\s*hortons\b", r"\btimmies\b"),
        "discount_bps": 500,
        "commission_bps": 200,
        "kind": "gift_card",
        "partner": True,
        "url": "https://www.timhortons.ca/timcard",
        "how_en": "Top up your Tim Card through a partner gift card for instant savings on daily coffee.",
        "how_zh": "通过合作渠道充值 Tim Card，日常咖啡与早餐立享折扣。",
    },
    {
        "id": "target-gc-us",
        "merchant": "Target",
        "merchant_zh": "Target 塔吉特",
        "domain": "target.com",
        "countries": ("us",),
        "patterns": (r"\btarget\b",),
        "discount_bps": 400,
        "commission_bps": 160,
        "kind": "gift_card",
        "partner": True,
        "url": "https://www.target.com/c/gift-cards/-/N-5xsxu",
        "how_en": "Stack discounted Target eGift cards with Target Circle offers in the app.",
        "how_zh": "折扣电子礼品卡可与 Target Circle 会员优惠叠加使用。",
    },
    {
        "id": "rei-gc-us",
        "merchant": "REI",
        "merchant_zh": "REI 户外",
        "domain": "rei.com",
        "countries": ("us",),
        "patterns": (r"\brei\b",),
        "discount_bps": 550,
        "commission_bps": 240,
        "kind": "gift_card",
        "partner": True,
        "url": "https://www.rei.com/gift-card/purchase",
        "how_en": "Use a discounted REI eGift card on gear purchases and still collect Co-op member rewards.",
        "how_zh": "购买装备前使用折扣 REI 礼品卡，依然保留 Co-op 会员返点。",
    },
    {
        "id": "air-canada-gc-ca",
        "merchant": "Air Canada",
        "merchant_zh": "加拿大航空 Air Canada",
        "domain": "aircanada.com",
        "countries": ("ca", "us"),
        "patterns": (r"\bair\s*canada\b",),
        "discount_bps": 400,
        "commission_bps": 200,
        "kind": "gift_card",
        "partner": True,
        "url": "https://www.aircanada.com/ca/en/aco/home/book/payment-methods/gift-cards.html",
        "how_en": "Apply an Air Canada eGift card at flight checkout for instant savings on North American & transpacific routes.",
        "how_zh": "订票结账时使用加航电子礼品卡，北美及跨太平洋航线直接省钱。",
    },
    {
        "id": "alaska-air-gc-us",
        "merchant": "Alaska Airlines",
        "merchant_zh": "阿拉斯加航空",
        "domain": "alaskaair.com",
        "countries": ("us",),
        "patterns": (r"\balaska\s*air",),
        "discount_bps": 450,
        "commission_bps": 200,
        "kind": "gift_card",
        "partner": True,
        "url": "https://www.alaskaair.com/content/gifts-and-products/gift-cards-certificates/gift-card-overview",
        "how_en": "Redeem a discounted Alaska Airlines gift certificate in your wallet before booking flights.",
        "how_zh": "订票前将折扣礼品券充入钱包，机票与选座费直接抵扣。",
    },
    {
        "id": "apple-gc",
        "merchant": "Apple & iCloud+",
        "merchant_zh": "Apple 与 iCloud+",
        "domain": "apple.com",
        "countries": ("us", "ca"),
        "patterns": (r"\bapple\b", r"\bicloud", r"\bapp\s*store\b"),
        "discount_bps": 400,
        "commission_bps": 160,
        "kind": "gift_card",
        "partner": True,
        "url": "https://www.apple.com/shop/gift-cards",
        "how_en": "Redeem discounted Apple Gift Cards to your Apple Account — pays for iCloud+, App Store & hardware.",
        "how_zh": "将折扣 Apple 礼品卡充入 Apple 账户，iCloud+、App 订阅和硬件消费全自动抵扣。",
    },
    {
        "id": "netflix-gc",
        "merchant": "Netflix",
        "merchant_zh": "Netflix",
        "domain": "netflix.com",
        "countries": ("us", "ca"),
        "patterns": (r"\bnetflix\b",),
        "discount_bps": 400,
        "commission_bps": 180,
        "kind": "gift_card",
        "partner": True,
        "url": "https://www.netflix.com/redeem",
        "how_en": "Preload a discounted Netflix gift card so monthly renewals draw from your cheaper balance.",
        "how_zh": "提前充入折扣 Netflix 礼品卡，每月续费直接扣减优惠余额。",
    },
    {
        "id": "spotify-gc",
        "merchant": "Spotify",
        "merchant_zh": "Spotify",
        "domain": "spotify.com",
        "countries": ("us", "ca"),
        "patterns": (r"\bspotify\b",),
        "discount_bps": 500,
        "commission_bps": 210,
        "kind": "gift_card",
        "partner": True,
        "url": "https://www.spotify.com/redeem/",
        "how_en": "Apply discounted Spotify gift cards to prepay Individual Premium months.",
        "how_zh": "使用折扣 Spotify 礼品卡预付会员月费，长期订阅立省 5%。",
    },
    {
        "id": "walgreens-gc-us",
        "merchant": "Walgreens",
        "merchant_zh": "Walgreens 药妆",
        "domain": "walgreens.com",
        "countries": ("us",),
        "patterns": (r"\bwalgreens\b",),
        "discount_bps": 450,
        "commission_bps": 190,
        "kind": "gift_card",
        "partner": True,
        "url": "https://www.walgreens.com/topic/promotion/giftcards.jsp",
        "how_en": "Use a discounted Walgreens eGift card at checkout alongside myWalgreens cash rewards.",
        "how_zh": "结账时使用折扣电子礼品卡，与 myWalgreens 会员积分同享。",
    },
    {
        "id": "winners-tjx-gc-ca",
        "merchant": "Winners / HomeSense",
        "merchant_zh": "Winners / HomeSense",
        "domain": "winners.ca",
        "countries": ("ca",),
        "patterns": (r"\bwinners\b", r"\bhomesense\b", r"\bmarshalls\b"),
        "discount_bps": 500,
        "commission_bps": 220,
        "kind": "gift_card",
        "partner": True,
        "url": "https://www.winners.ca/en/gift-cards",
        "how_en": "Load a discounted TJX Canada gift card usable across Winners, Marshalls and HomeSense.",
        "how_zh": "折扣 TJX 加拿大礼品卡在 Winners、Marshalls、HomeSense 通用。",
    },
    {
        "id": "xbox-gc",
        "merchant": "Xbox & Game Pass",
        "merchant_zh": "Xbox 与 Game Pass",
        "domain": "xbox.com",
        "countries": ("us", "ca"),
        "patterns": (r"\bxbox\b", r"\bgame\s*pass\b"),
        "discount_bps": 700,
        "commission_bps": 280,
        "kind": "gift_card",
        "partner": True,
        "url": "https://www.xbox.com/en-US/promotions/gift-cards",
        "how_en": "Buy discounted Xbox digital gift cards to lower Game Pass and store purchases.",
        "how_zh": "通过合作折扣购买 Xbox 数字礼品卡，Game Pass 与游戏消费立省 7%。",
    },
    {
        "id": "taco-bell-gc-us",
        "merchant": "Taco Bell",
        "merchant_zh": "Taco Bell",
        "domain": "tacobell.com",
        "countries": ("us",),
        "patterns": (r"\btaco\s*bell\b",),
        "discount_bps": 600,
        "commission_bps": 240,
        "kind": "gift_card",
        "partner": True,
        "url": "https://www.tacobell.com/gift-cards",
        "how_en": "Load a discounted Taco Bell eGift card into the app for quick-service savings.",
        "how_zh": "把折扣电子礼品卡充进 Taco Bell App，日常快餐立省 6%。",
    },
    {
        "id": "wendys-gc",
        "merchant": "Wendy's",
        "merchant_zh": "Wendy's",
        "domain": "wendys.com",
        "countries": ("us", "ca"),
        "patterns": (r"\bwendy'?s\b",),
        "discount_bps": 500,
        "commission_bps": 200,
        "kind": "gift_card",
        "partner": True,
        "url": "https://www.wendys.com/gift-cards",
        "how_en": "Use a discounted Wendy's eGift card in the app and stack with Wendy's Rewards.",
        "how_zh": "在 App 内用折扣电子礼品卡结账，叠加官方积分奖励。",
    },
]

_COMPILED = [(p, tuple(re.compile(pat, re.I) for pat in p["patterns"])) for p in PERKS_CATALOG]
_BY_ID = {p["id"]: p for p in PERKS_CATALOG}


def perk_by_id(perk_id: str) -> dict | None:
    return _BY_ID.get(perk_id)


def _country_for(currency: str) -> str:
    return "ca" if currency == "CAD" else "us"


def _match_perk(text: str, country: str) -> dict | None:
    if not text:
        return None
    for perk, regexes in _COMPILED:
        if country in perk["countries"] and any(rx.search(text) for rx in regexes):
            return perk
    return None


def for_merchant(merchant_name: str, currency: str = "USD") -> dict | None:
    """Look up a matching perk for one merchant name, or None."""
    perk = _match_perk(merchant_name or "", _country_for(currency))
    if not perk:
        return None
    return {
        "id": perk["id"],
        "merchant": perk["merchant"],
        "merchant_zh": perk["merchant_zh"],
        "domain": perk["domain"],
        "logo": logos.url(perk["domain"]),
        "discount_pct": round(perk["discount_bps"] / 100, 2),
        "kind": perk["kind"],
        "partner": perk["partner"],
        "how_en": perk["how_en"],
        "how_zh": perk["how_zh"],
    }


def match(txns: list[dict], currency: str, as_of: date) -> dict:
    """Match trailing 12-month posted spending to everyday merchant perks.

    Returns exact integer-cent totals, ranked by combined user savings and partner commission value
    (commission stays server-side and never leaves this module).
    """
    country = _country_for(currency)
    cutoff = (as_of - timedelta(days=365)).isoformat()
    today_iso = as_of.isoformat()
    buckets: dict[str, dict] = {}
    for t in txns:
        if t.get("currency", currency) != currency:
            continue
        if not counts_as_flow(t) or is_income(t) or t["amount_cents"] >= 0:
            continue
        d = t.get("date") or ""
        if not (cutoff <= d <= today_iso):
            continue
        label = t.get("merchant") or t.get("name") or ""
        perk = _match_perk(label, country)
        if not perk:
            continue
        pid = perk["id"]
        slot = buckets.setdefault(pid, {"perk": perk, "spend_cents": 0, "txn_count": 0, "txn_ids": [], "last_date": ""})
        slot["spend_cents"] += -t["amount_cents"]
        slot["txn_count"] += 1
        if len(slot["txn_ids"]) < 5:
            slot["txn_ids"].append(t["id"])
        if d > slot["last_date"]:
            slot["last_date"] = d

    items = []
    for slot in buckets.values():
        perk = slot["perk"]
        spend = slot["spend_cents"]
        if spend < 1000:  # ignore under $10/yr trivial matches
            continue
        savings = (spend * perk["discount_bps"] + 5000) // 10000
        if savings <= 0:
            continue
        # Commercial + user ranking score (server-side only): weighs user annual savings alongside partner revenue.
        partner_rev = (spend * perk["commission_bps"] + 5000) // 10000
        rank_score = savings + partner_rev * 2
        items.append((rank_score, {
            "id": perk["id"],
            "merchant": perk["merchant"],
            "merchant_zh": perk["merchant_zh"],
            "domain": perk["domain"],
            "logo": logos.url(perk["domain"]),
            "discount_pct": round(perk["discount_bps"] / 100, 2),
            "spend_12m_cents": spend,
            "yearly_savings_cents": savings,
            "txn_count": slot["txn_count"],
            "txn_ids": slot["txn_ids"],
            "last_date": slot["last_date"],
            "kind": perk["kind"],
            "partner": perk["partner"],
            "how_en": perk["how_en"],
            "how_zh": perk["how_zh"],
        }))

    items.sort(key=lambda row: (-row[0], -row[1]["yearly_savings_cents"], row[1]["id"]))
    public_items = [row[1] for row in items]
    return {
        "country": country,
        "currency": currency,
        "total_yearly_savings_cents": sum(x["yearly_savings_cents"] for x in public_items),
        "matched_spend_12m_cents": sum(x["spend_12m_cents"] for x in public_items),
        "items": public_items,
    }
