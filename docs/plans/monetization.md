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
- CFPB Circular 2024-01 scrutinizes steering in comparison tools. Commission value is a legitimate ranking input, but the user-facing math, compensation and ranking basis must be plain, prominent and not deceptive.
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

1. **Now**: ship the honest card math (done), keep user value explicit, and prepare compensation-aware ranking with clear disclosure.
2. **Next**: Plus subscription at a fair price (~$4-6/month or ~$40-60/yr, undercutting Monarch/YNAB) with the AI features metered. Annual billing, web checkout.
3. **When traffic > ~10k MAU**: apply to Fintel Connect (US+CA, finance-only) and one general network; wire affiliate links into the ranking model with unavoidable disclosure. Expected commission may weigh alongside user value because monetization is the business.
4. **Never**: hide compensation, misstate the user's math, or warn users away from applying. Welcome bonuses and 0% balance-transfer offers are real user value; deception is the LendEDU failure, not compensation-aware ordering itself.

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

---

## Execution log — 2026-11-29 (goal window, ~10h)

The 30-day sprint planned this morning was largely completed in one day:

**Shipped and live (all verified in production):**
- Public card matcher `/cards` — no account needed; full rules of 63 cards (now 64); shareable URLs encode the query; share button + auto-recompute
- 64 per-card terms pages `/cards/<id>` — rates, caps, welcome-offer requirements, exclusions, honest verdicts
- 11×2×2 comparison pages `/cards/best/<bucket>` — adjustable amounts, recomputed live; honest methodology
- Server-injected per-route OG/title meta — crawlers never run JS, so previews are written server-side
- sitemap.xml: 160 URLs; robots.txt references it; llms.txt indexes the card surface for AI search engines, including the matcher's URL grammar
- Plus gates per owner decision: what-if projections and push knocks become genuinely Plus — gated **only once billing is enabled**, so nothing is taken from anyone before they can buy (no rug-pull)
- First-connect narration, funnel events (csv_imported / card_picks_viewed / whatif_used / move_opened), plus_interest waitlist signal
- Demo opening chips now offer the what-if question — the storefront shows its best work
- Catalogue freeze sweep: Robinhood Gold Card added (flat-rate leader, membership cost priced in honestly, July 2026 FX-fee landmine documented); Apple Card issuer transition noted; CSP Global Entry credit noted
- 803 backend + 191 e2e tests green; sitemap coverage regression test guards forever

**Owner decisions taken today:**
1. Pricing stays $7.99/mo, $79.99/yr — reconsider later
2. Paywall honesty fixed by changing the product (done above), not the copy
3. Dodo registration: owner does it himself — **the single remaining blocker to first revenue** (then: 4 env vars, ~10 minutes to live checkout)

**Not done (next windows):**
- Email delivery for the weekly digest (digest.py renders; no provider chosen — owner decision)
- Google Search Console submission of the sitemap (needs owner's Search Console)
- Cold-start distribution: sharing the matcher in communities where card questions live


### Afternoon additions (2026-11-29, shipped)

- **Conversion deep links**: `/?signup` opens the registration sheet directly (q.has, not q.get — a bare param is falsy); the matcher's "start free" CTA lands inside it.
- **Landing hero**: the free matcher gets hero billing one line under the CTAs — a visitor not ready to connect a bank still has a reason to stay.
- **Onboarding**: hesitant members get the matcher as a no-bank-needed value path.
- **schema.org FAQPage** on every card detail page (honest fee + base-rate answers), server-injected.
- **First-party funnel** (`POST /api/funnel`): anonymous daily counts of a closed event set — no ids, no amounts, nothing about who. Built because the PostHog key never landed and measurement could not wait on it. Events instrumented: landing/demo/signup/ask/whatif/card_picks/csv/move/plus plus `match_page`, `best_page`, `detail_page`, `match_run`, `match_shared`.
- **`/pulse`**: the owner's funnel readout — day × step table, signed-in members only.
- **create_all hardened** against the serverless table-creation race (loser's duplicate-key violation treated as success).
- **Pricing copy aligned** with the exact gate: "push alerts", since in-app notices stay free.

### Impeccable design review round (12:20–13:00, shipped)

- **P0-1 fixed — the flagship demo now says the flagship sentence.** Maya's income was seeded as pure noise, so the demo could never anchor on a paycheck: no "through Dec 11", no per-day pace. Her Northwind Studio retainer ($2,400/fortnight, deterministic — no rng stream drift) now lands on the calendar; every demo visitor sees the product's whole promise in one number. Nine backend tests rewritten from frozen numbers to structural invariants.
- **P0-2 fixed — mobile reads hero → attention → ribbon.** Rent due Thursday no longer waits behind 31 days of bars.
- **P1 fixed — tax leaves the green-adjacent teal** (hue 190 vs money-in 160) for blue-violet: money held back never wears the hue of money coming in.
- **Honest rejections**: several critique hits were false positives (the ribbon always had weekday+date discs and a "lowest" callout; letter tiles are the merchant-logo fallback; muted contrast measured fine at ~7:1). No changes made on those.
- **Open questions carried to the owner**: the rainbow AI-input glow vs the sanctioned orb (two colourful objects on one screen?); whether richer Maya undermines demo relatability.

### Acquisition surface — second wave (16:30–16:55, shipped)

- **Versus pages** (`/cards/a/vs/b`): 17 curated head-to-head fights × 2 languages. Curated, never exhaustive — a machine-generated pair grid would be exactly the thin content these pages exist to outrank. The comparison never declares a winner: which card pays more depends on spending, so every verdict row ends at the matcher. Pair validity is enforced server-side (`/api/cards/versus/{a}/{b}`) so junk combinations can't borrow the catalogue's authority; either order resolves to one canonical identity.
- **Internal linking**: detail pages now link their curated fights — the crawler's path from any card into the versus graph.
- **Dynamic sitemap**: `/sitemap.xml` is generated from the catalogue itself (198 URLs) — the static copy it replaced would have rotted with the very next card addition.
- **Per-route url identity** (earlier same day): og:url + canonical per page — the crawler no longer sees fifty card pages as one page with fifty faces.

### Card affiliate — the owner's strategic correction (16:55, in progress)

The owner's call: card referral commissions ($25–$200+ per approved application) dwarf the subscription
(<$10/mo) as the revenue engine. The product must stop treating recommendations as a side feature.
Direction accepted with one hard boundary: we never shame or gatekeep users away from cards — the
catalogue already avoids this; factual eligibility notes (income requirements published by the issuer)
stay because they're the issuer's rules, not our judgment, and they *increase* approval rates which is
what programs pay on.

**What the research says** (sources verified 2026-11-29):
- Payouts are CPA on *approved* applications: typically **$50–$200+ per approval** for US cards;
  Capital One publicly ranges $10–$200+ by product ([UpPromote/Capital One](https://uppromote.com/affiliate-directory/capitalone/)).
- Access routes, easiest first:
  1. **Refer-a-friend links** — the owner can generate these TODAY for cards they hold (Chase, Amex,
     Capital One…). No approval needed. The catalogue's `referral_url` field now carries them.
  2. **FlexOffers / CJ Affiliate** — carry Discover (~$40), Experian, Credit.com and rotating issuer
     campaigns; approval is easier for new publishers ([affne finance programs](https://affne.com/blog/finance-affiliate-programs)).
  3. **Bankrate Credit Card Network / impact.com** — the premium payouts ($200+) but they vet for
     trust assets: content history, traffic, compliance pages. Our SEO surface (66 detail + 11 bucket
     + 17 versus pages, ×2 languages) is exactly the asset they're vetting for — every week it ages helps.
  4. **Direct issuer programs** — mostly invite-only at scale; the click-through data we now collect
     (`card_apply_clicked` per surface) is the negotiation evidence.
- **GCR/ cashback-share model** (owner's idea, validated): Great Canadian Rebates passes *most* of the
  commission back to the user as a rebate, payout after ~45 days, plus 15% referral-on-referral
  ([GCR about](https://greatcanadianrebates.ca/mobile/about.php)). Rakuten/Honey prove the scale
  ($4B acquisition, 17M users). The user's rebate makes our link strictly better than applying direct —
  the answer to "why not just go to the bank". Design notes for when a program lands: rebate ledger per
  user, payout threshold honesty (no breakage-as-strategy — it corrodes the trust that is our entire
  differentiation), CPA networks usually prohibit incentivized clicks UNLESS disclosed as cashback
  sharing, so the rebate model must be declared in the program application, not smuggled.
- **Compliance load-bearing facts**: FTC endorsement rules require clear disclosure when links are
  compensated; card CTAs in-app already route to issuers honestly, and the disclosure line ships with
  the first compensated link, not before (disclosing compensation you don't receive is its own confusion).

**Shipped this round**:
- `/api/cards/click` — every apply click counted per surface (match-hero/match/picks/best/versus/detail).
  This is the conversion evidence and the activation pipe: links are per-card `referral_url` in the
  catalogue, so adding a program is a data change, not a deploy.
- **Apply buttons everywhere**: match hero + rows, best pages, versus contenders, detail page,
  in-app picks. Before this there was literally no way to act on a recommendation — the engine had no driveshaft.
- **Card offers is now a first-class Plan view** (first position) instead of a strip buried mid-credit-health.
  Move cards ("switch cards") now land there.

### Remaining owner-only moves (nothing here is blocked on code)

1. **Refer-a-friend links — revenue this week, zero approval needed.** For every card the owner holds
   (or family holds), generate the refer-a-friend link and hand it over (paste into `cards.py` as
   `referral_url` or tell the agent). Chase/Amex/C1 typically pay the referrer $50–$200 per approval
   and often give the applicant a better bonus than the public offer — a genuine win-win the copy can say honestly.
2. **Apply to FlexOffers + CJ Affiliate** — the realistic first networks for a new publisher; carries
   Discover, Experian, rotating issuer campaigns. Use the live site as the application property.
3. **Dodo Payments account** — keys into Vercel env: `DODO_PAYMENTS_API_KEY`, `DODO_PRODUCT_MONTHLY`,
   `DODO_PRODUCT_YEARLY` (+ webhook secret). The gates activate themselves.
4. **Google Search Console** — verify the domain, submit `https://plainsight.gaoyuan.work/sitemap.xml` (now 198 URLs, generated live).
   The Bankrate/impact applications later will look for exactly this organic surface.
5. **Cold-start distribution** — share a personal matcher link in the communities the owner actually inhabits.
6. **Email provider decision** — for weekly digest delivery beyond push.
