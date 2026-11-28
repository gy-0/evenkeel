# Monetization paths for Plainsight — researched 2026-11-29

Research-backed options ranked by fit. Sources inline. Nothing here ships without the owner's call.

## The landscape, honestly

The personal-finance subscription market sets the price ceiling:

| App | 2026 price | Notes |
|---|---|---|
| Monarch Core | $99.99/yr or $14.99/mo | US+CA, hard paywall + 7-day trial |
| YNAB | $109/yr or $14.99/mo | 34-day trial |
| Copilot Money | ~$95/yr or $13/mo | US only, Apple-first |
| Quicken Simplifi | ~$47.88/yr | the budget outlier |
| Empower dashboard | free | monetizes via 0.89% AUM advisory — the free anchor pressuring everyone |

Conversion reality (RevenueCat 2026, 115k+ apps): freemium converts ~2% of downloads, hard paywalls 10%+ — but hard paywalls need a famous brand or a killer first session. AI inference costs $0.05–0.60/active-user/month on budget models (DeepSeek off-peak halves that), i.e. 1–10% of a $4–9/month ARPU. Margins only break if free users get unlimited agentic AI.

## Path 1 — subscription (the spine)

**What**: free tier does aggregation + safe-to-spend; Plus unlocks unlimited Ask, card recommendations with real math, the planner depth, history beyond N months.
**Why it fits**: the product's value is ongoing, private, and personal — the opposite of ad-funded. DeepSeek inference costs cents per user-month, so even a $3-4/month price has healthy margin.
**Numbers**: 1,000 paying users at $4/month ≈ $48k/yr. At 2% freemium conversion that needs ~50k downloads; at 5% (good first session) ~20k.
**Cost discipline that matters more than model choice**: cached context, compact prompts, cap free-tier AI, off-peak batch jobs, and — biggest of all — web billing instead of app-store 15-30%.

## Path 2 — card affiliate (the big CPA, heavily constrained)

US cards pay **$50–$200+ per approved application** (Amex premium reported up to $300; mass-market ~$40). Canada: Scotiabank CA$99 via Fintel Connect, Neo CA$52 live on MaxBounty. These are the highest CPAs in consumer finance for a reason: approvals are scarce.

**Hard constraints discovered:**
- FTC: disclosure must be *unavoidable*, adjacent to links, plain language. The LendEDU settlement punished exactly "objective-looking rankings that were actually paid placement."
- CFPB Circular 2024-01: steering in comparison tools is abusive — the safest posture is **compensation-blind ranking + prominent monetization disclosure**, which is what the card-picks feature already implements (ranked purely by user math).
- Canada: Competition Act material-connection disclosure + Ad Standards guidelines (EN *and* FR).
- Programs enforce product-data accuracy with termination + withheld commissions — our verified catalogue with sources is actually an asset here.
- No company needed to apply (Impact accepts sole proprietors; W-9/W-8 before payout), but approval requires a live site with real traffic and original content.

**Verdict**: the natural monetization for the card feature *once traffic exists*. Honest math + disclosure is the differentiator. Do not apply before the product has a traffic story — rejection is near-certain and first impressions stick.

## Path 3 — everything else (smaller, later)

- **Card-linked offers**: merchant-funded 5-12% gross, but bank-scale integrations (Cardlytics) are closed to small apps; net ≈ $0.25–0.75 per redeemed transaction. Retention feature, not a revenue line.
- **HISA/deposit referrals**: strong CPA ($250-350 advertiser-side) but rare conversion events (funded + direct deposit requirements). Worth it once users have visible idle cash.
- **Brokerage referrals**: $33.75–$250 per funded account; regulatory scrutiny is higher; investing-engaged users only.
- **Insurance leads**: $15–75/lead; fits awkwardly in a read-only tracker.

## Recommended sequence

1. **Now**: ship the honest card math (done), keep it compensation-free, use it as the trust story.
2. **Next**: Plus subscription at a fair price (~$4-6/month or ~$40-60/yr, undercutting Monarch/YNAB) with the AI features metered. Annual billing, web checkout.
3. **When traffic > ~10k MAU**: apply to Fintel Connect (US+CA, finance-only) and one general network; wire affiliate links *alongside* the honest ranking with unavoidable disclosure — ranking math unchanged.
4. **Never**: sell placement, hide the math, or let compensation touch ordering. The moment ranking is for sale, the product is LendEDU.

## Sources

- Fintel Connect CPA benchmarks: https://www.fintelconnect.com/fr/blog/affiliate-cpa-for-banks/
- Scotiabank publisher program CA$99: https://www.affiliateprogramdb.com/brands/scotiabank-affiliate-program/
- Neo MaxBounty CA$52: https://mthink.com/offers/neo-credit-card-cpa-ca/
- FTC endorsement FAQ: https://web.archive.org/web/20260101014024/https://www.ftc.gov/business-guidance/resources/ftcs-endorsement-guides-what-people-are-asking
- FTC LendEDU settlement: https://www.ftc.gov/news-events/news/press-releases/2020/05/ftc-finalizes-settlement-lendedu-case-related-deceptive-rankings-fake-reviews
- CFPB Circular 2024-01: https://www.consumerfinance.gov/compliance/circulars/consumer-financial-protection-circular-2024-01-preferencing-and-steering-practices-by-digital-intermediaries-for-consumer-financial-products-or-services/
- Ad Standards Canada disclosure guidelines: https://adstandards.ca/wp-content/uploads/Ad-Standards-Influencer-Marketing-Disclosure-Guidelines-2025-10-08.pdf
- RevenueCat State of Subscription Apps 2026: https://www.revenuecat.com/blog/growth/subscription-app-trends-benchmarks-2026
- Monarch pricing: https://www.monarch.com/pricing · YNAB: https://www.ynab.com/pricing
- DeepSeek pricing: https://api-docs.deepseek.com/quick_start/pricing
