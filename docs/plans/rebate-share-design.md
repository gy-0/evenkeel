# Rebate-share design — GCR-style commission sharing for card applications

Researched and drafted 2026-11-29. Sources inline. Nothing here ships without the owner's call, and nothing
here works at all until the company exists and affiliate programs approve us — the same gate as
`docs/plans/monetization.md` path 2. This document assumes that gate is passed and designs what comes after.

## 0. The idea, stated plainly

When a member applies for a card through a Plainsight link and the issuer approves, a CPA network pays us
$25–$200. We share a fixed slice of it — $5–$20 — back with the member as a rebate. Applying through us
then strictly beats applying direct (the card's own welcome offer is untouched either way), the issuer gets
a customer it would not otherwise have had, and we keep the rest of the commission. Win-win-win, and —
importantly — **the rebate cost scales 1:1 with revenue**: a rebate is only ever owed on a conversion that
also pays us, so the model cannot lose money per-unit. The risks are operational (support load), temporal
(cash-flow gap), legal (disclosure and program terms), and reputational (breakage temptation). This document
designs around all four.

Precedent is real and close to home: Great Canadian Rebates (GCR) pays CA$50–$125+ for card applications —
e.g. Tangerine Money-Back World Mastercard at a $125 rebate, MBNA cards at $30–$50, "Cash Back Rebate will
be paid by GCR upon credit card account approval by MBNA", explicitly "not offered on repeat cardholders"
— and has done so for years ([GCR cashback cards](https://www.greatcanadianrebates.ca/subcat/Cashback-Cards/)).
Canadian churning communities treat GCR rebates as a standard input to which card to get next
([RedFlagDeals thread](https://forums.redflagdeals.com/credit-card-cashback-sites-question-2781014/)).
The model is proven; the question is how to run it *honestly* at our scale.

---

## 1. Unit economics

### 1.1 Margin per conversion (gross, before payout/support costs)

Commission scenarios are anchored in `docs/plans/monetization.md`: US cards $50–$200+, Canada CA$52–$99.

| Commission | Rebate $5 | Rebate $10 | Rebate $20 |
|---|---|---|---|
| **$25** | $20 (80%) | $15 (60%) | $5 (20%) ⚠ |
| **$50** | $45 (90%) | $40 (80%) | $30 (60%) |
| **$100** | $95 (95%) | $90 (90%) | $80 (80%) |
| **$200** | $195 (97.5%) | $190 (95%) | $180 (90%) |

**Design rule that falls out of the table:** the rebate must be set per-card (or per-tier) as a share of
that card's *actual* commission, never flat across the catalogue. A flat $20 rebate is generous on a $200
card (10% share) and structurally broken on a $25 card (80% share, $5 margin — one support ticket wipes it).
Recommended share: **10–20% of the card's commission, rounded to a user-legible number** ($5/$10/$15/$20).
At 20% share the margin floor is 80% of commission everywhere, and the user's reason to click through us
is concrete: "this card pays you $15 through Plainsight, $0 direct."

### 1.2 Cost per payout, by rail

| Rail | Cost to us per payout | Notes |
|---|---|---|
| Manual Interac e-Transfer (CA) | $0–$1.50 | plan-dependent, ~$1–1.50 typical for business accounts ([Wise CA business guide](https://wise.com/ca/blog/interac-web-payment-guide), [PhotonPay comparison](https://www.photonpay.com/ca/blog/article/interac-vs-eft-canada)); daily send limits ~$10k at most banks — fine for years |
| Manual PayPal "friends" transfer | **Do not use** — violates PayPal terms for business disbursements | use Payouts instead |
| PayPal Payouts API | $0.25 per US-domestic payment; 2% capped internationally (cap $20 USD) | sender-side fee; recipient never charged ([PayPal Payouts fees](https://developer.paypal.com/payouts/fees.md), [fee schedule](https://www.paypalobjects.com/marketing/ua/OA/merchant-fees/en-IL-070626.pdf), [$0.25/$20-cap breakdown](https://www.trendful.com/faq/what-does-paypal-charge-for-payouts)) |
| Tremendous — gift/prepaid cards | **$0 platform fee, face value** (Tremendous is paid by reward brands) | 2,300+ options, API, fraud tooling, W-9/1099 automation free ([Tremendous pricing](https://www.tremendous.com/pricing/)) |
| Tremendous — PayPal/Venmo/Cash App/bank transfer | 4–6% of amount | i.e. $0.20–$1.20 on a $5–20 rebate — small in dollars, but gift cards at face value beat it |
| Bulk Interac e-Transfer APIs (VoPay, APG, ICICI bulk) | ~$0–$1.95+0.2% | file-upload or API disbursements up to 10,000/file, CA$25k per transaction ([ICICI bulk e-Transfer](https://www.icicibank.ca/business-banking/services/bulk-interac-e-transfer), [VoPay integration](https://blog.vopay.com/integrate-interac-e-transfer-business/), [Invincible Pay pricing](https://invinciblepay.com/pricing)) |

Reading: at rebate sizes of $5–$20, **per-payout rail cost is never the problem** — worst case ~$1.20.
The cost that matters is human time.

### 1.3 Break-even support cost per payout

Support-ticket benchmarks for B2C/self-serve products run ~$3–$8 per resolution fully loaded; manual
back-office work (what a missing-rebate investigation actually is: pull the click log, match the network
postback, reply to the user) costs more like 10–20 minutes of owner time ([cost-per-ticket benchmarks](https://supp.support/blog/cost-per-ticket-by-channel), [SMB/SaaS benchmark compilation](https://forgeflowkit.com/en/customer-support/support-cost-optimization-benchmark/)).

| Scenario | Margin after rebate | Break-even support budget per conversion | Interpretation |
|---|---|---|---|
| $100 commission, $10 rebate | $90 | $90 of support ≈ 18–30 tickets | support is a rounding error |
| $50 commission, $10 rebate | $40 | $40 ≈ 8–13 tickets | healthy |
| $50 commission, $20 rebate | $30 | $30 ≈ 6–10 tickets | still fine |
| $25 commission, $5 rebate | $20 | $20 ≈ 4–6 tickets | the floor of viability |
| $25 commission, $20 rebate | $5 | $5 ≈ **one single ticket** | structurally broken — never offer |

**The real break-even is not money, it is minutes.** At phase 0/1 volume (single-digit conversions per
month) the owner can absorb everything manually. The design implication: invest in making tracking
*provable* (§5 ledger states visible to the user) so that "where's my rebate?" is answered by the product,
not by a ticket — Rakuten-class portals live or die on exactly this complaint surface
([GoCashBack's Trustpilot is a graveyard of missing-cashback rage](https://uk.trustpilot.com/review/gocashback.com)).

---

## 2. Payout mechanics and the cash-flow gap

### 2.1 The timeline, honestly

```
Day 0    user clicks through Plainsight, applies
Day 1–14 issuer approves (or declines) — network conversion recorded, status "pending"
         (card CPA validates on APPROVAL, not on application; many bank programs validate
          in monthly batches, so approval→recorded can itself take weeks)
Day ~40  advertiser review/locking window closes (CJ: transactions lock on the 10th of the
         month after the event; custom advertisers anywhere from 7 to 60+ days —
         [CJ payment cycle](https://junction.cj.com/article/cookie-dough-understanding-publisher-payment-cycle))
Day ~60  network pays publisher — NET-60 is the default publisher term at networks like
         FlexOffers ([FlexOffers review](https://affmojo.com/affiliate-network/flexoffers)); faster terms
         must be negotiated after volume ([net-terms guide](https://dailyintelservice.com/faq/how-do-affiliates-actually-get-paid-nets-thresholds-fees))
Day 60–90+  cash actually in our bank
```

Total: **2–4 months from click to cash**. Meanwhile the user — who just did the thing we asked — expects
their reward in days, because every other internet reward arrives in days.

### 2.2 How the incumbents handle it

- **GCR: pass the wait through, enlarged.** Rebate posts to the user's GCR balance, then pays out only
  after the balance is **58+ days old** — "All rebates will be posted into your account with us and then
  paid out after 45 days. We need that time for tracking returns" — with monthly payment runs on the 28th,
  minimums ($10 eGift / $12 direct deposit), and a per-card caveat like "Cash Back will be paid out after
  minimum 45 days following confirmation from MBNA"
  ([GCR payment info](https://www.greatcanadianrebates.ca/mobile/aboutpayments.php), [GCR about](https://greatcanadianrebates.ca/mobile/about.php), [GCR/MBNA card page](https://www.greatcanadianrebates.ca/subcat/Rewards-Card/)).
  GCR floats nothing; the user absorbs the entire network delay plus a margin of safety.
- **Rakuten: batch and float.** Confirmed cash back accumulates and pays **quarterly** (Feb/May/Aug/Nov 15),
  $5 minimum, confirmation itself taking "3 to 14 weeks" for retail — because Rakuten eats return-risk by
  confirming before the merchant's return window fully closes, then pays on a fixed calendar regardless of
  when each merchant's money lands ([Rakuten: when will I get paid](https://www.rakuten.com/help/article/getting-started-with-rakuten-360002117667)).
  Rakuten can float because it is huge and diversified across thousands of merchants; a one-person shop
  floating card CPA has concentration risk (one issuer reversal wave = real money).

### 2.3 Our options

| Model | User experience | Cash-flow need | Reversal risk | Verdict |
|---|---|---|---|---|
| **A. Pay when paid** — rebate released only after network cash clears | slow but *honest and trackable* | $0 float | zero — money in hand first | **phase 0–1 default** |
| **B. Float on approval** — pay when the network confirms the conversion, weeks before cash | fast, delightful | conversions × rebate ≈ $500–$2k at phase-1 volume | issuer/network reversal after we paid: unreclaimable | phase 2 candidate, with a reserve |
| **C. Hybrid** — float small rebates ($5–10) once validated, large ones when paid | mostly fast | half of B | halved | phase 2 refinement |

The critical reframe: in card CPA, **fast payout is not on the table for anyone** — validation itself takes
weeks regardless of float. So speed is not the differentiator; *transparency* is. GCR's opacity ("why is my
money stuck?") is the genre's biggest complaint. Our edge is a live status tracker the user can watch
(§5 states are user-visible), plus an email at every state change. That is a trust feature no incumbent in
this niche offers, and it costs nothing.

**Working-capital note for later:** if phase 2 floats $15 × 40 conversions/month with a 60-day gap,
peak exposure ≈ 2 months of pipeline ≈ $1,200 plus a reversal reserve (~10% of floated volume) — trivial
in absolute terms, but it must be *pre-committed* money, never rent money.

### 2.4 The rails decision

- **Phase 0–1 (volume < ~20 payouts/month): manual.** Canada: Interac e-Transfer from the business account
  ($0–$1.50 each, minutes to arrive, universally loved). US: PayPal Payouts web interface or even manual
  commercial payment is murky — use the Payouts API surface once volume justifies setup, or Tremendous
  gift cards from day one (see next). Skip Venmo direct — Venmo business disbursements really want to flow
  through a payer platform (Tremendous carries Venmo at 4–6%).
- **Phase 2: Tremendous API** as the spine — free platform, gift cards at face value (a $20 Amazon.ca card
  costs exactly $20), monetary rails at 4–6% for users who insist on cash, built-in fraud controls, and —
  the sleeper feature — **automated W-9 collection and 1099 prep** ([pricing](https://www.tremendous.com/pricing/), [monetary options](https://www.tremendous.com/products/monetary-options/)).
  Canadians can receive CAD gift cards or PayPal International transfers ([Americas catalog](https://help.tremendous.com/hc/en-us/articles/42824840128275-Reward-options-in-the-Americas)).
  Alternative for a Canada-only path: bulk e-Transfer file upload or API (VoPay/ICICI-style) at $0–$2 per
  item — cheaper than Tremendous monetary rails, but no US coverage, no W-9 automation, no recipient-choice UX.

---

## 3. The compliance frame

### 3.1 Program terms: incentivized traffic is a *category*, and card programs gate it

Affiliate program management treats incentivized traffic as a first-class fraud/compliance risk category —
networks literally scan for it alongside cookie stuffing and user farms
([impact.com program-management guide](https://go.impact.com/rs/280-XQP-994/images/PDFdownload-PC-ED-How-To-Manage-An-Affiliate-Program-Effectively.pdf)). Program terms bifurcate:

- **Prohibited or restricted by default in premium card programs.** Amex's program notes: "Incentivized
  traffic (cashback/points given by the affiliate) is often restricted"
  ([UpPromote's Amex program summary](https://uppromote.com/affiliate-directory/american-express/));
  Capital One's offers are "governed by strict compliance rules"
  ([UpPromote's Capital One summary](https://uppromote.com/affiliate-directory/capital-one/)).
- **Explicitly allowed when disclosed and pre-approved.** Network-level program terms routinely carve out
  cashback/loyalty publishers: "Cashback and loyalty affiliates must: clearly disclose rewards to customers…
  Incentivized traffic **without disclosure** [is] strictly prohibited"
  ([Awin advertiser terms, Skyborne example](https://ui.awin.com/advertiser-terms/124202?setLocale=sv_SE));
  partner-type taxonomies include "Cashback", "Loyalty" and "Virtual incentives" as *approvable* categories
  ([Awin terms example listing allowed partner types](https://ui.awin.com/advertiser-terms/115871/ppc?setLocale=nb_NO)).
- **Proven in-market for cards specifically:** GCR's long-running, per-card disclosed rebates with Canadian
  issuers (MBNA, Scotiabank, Tangerine) demonstrate that at least the Canadian card programs serviced by
  their networks accept disclosed cashback publishers ([GCR cashback cards](https://www.greatcanadianrebates.ca/subcat/Cashback-Cards/)).

**Operating rule:** apply to each program *declaring ourselves as a loyalty/cashback publisher*, with the
rebate-sharing model written into the application and a live rebate page to point at. If a program's terms
exclude incentive publishers, that card simply carries no rebate — the catalogue entry stays honest either
way. Never run a rebate silently on a program that hasn't accepted the model in writing; the penalty is
termination plus withheld commissions, which is the entire business.

### 3.2 FTC / regulator disclosure for the user-facing copy

- **Material connection must be disclosed clearly and conspicuously** — unavoidable, adjacent to the
  endorsement/link, in plain language, before the user engages, not buried below the fold or behind a
  "more" link ([FTC endorsement-guides FAQ, archived](https://web.archive.org/web/20260101014024/https://www.ftc.gov/business-guidance/resources/ftcs-endorsement-guides-what-people-are-asking), [FTC .com Disclosures guidance](https://www.ftc.gov/policy/public-comments/com-disclosures-business-guidance-publication)).
  Interesting nuance: the rebate itself is a *user-visible benefit*, so the disclosure risk is not the
  rebate existing — it is **failing to say that Plainsight is paid a larger commission by the issuer**.
  The honest sentence is also the disclosing sentence; there is no tension.
- **CFPB Circular 2024-01** (already the spine of the card surface): steering in comparison tools is
  regulated terrain, so commission-aware ordering must be transparent rather than hidden. The rebate and the
  commission may be inputs to card ordering alongside user value because monetization is the business, but the
  ranking basis, the user's math and the material connection must be plainly disclosed. The LendEDU failure was
  deceptive paid placement, not the mere existence of compensation-aware ordering
  ([CFPB 2024-01](https://www.consumerfinance.gov/compliance/circulars/consumer-financial-protection-circular-2024-01-preferencing-and-steering-practices-by-digital-intermediaries-for-consumer-financial-products-or-services/), [FTC LendEDU settlement](https://www.ftc.gov/news-events/news/press-releases/2020/05/ftc-finalizes-settlement-lendedu-case-related-deceptive-rankings-fake-reviews)).
- **Canada:** Competition Act material-connection disclosure, bilingual
  ([Ad Standards influencer/disclosure guidelines PDF](https://adstandards.ca/wp-content/uploads/Ad-Standards-Influencer-Marketing-Disclosure-Guidelines-2025-10-08.pdf)) — the copy system already requires EN+ZH;
  add FR if/when Quebec is targeted.

Concrete copy pattern for every card row/detail page (EN):
> "Apply through Plainsight and we'll share **$15** of the commission the issuer pays us — paid to you
> ~60–90 days after approval. Rankings weigh your math and the compensation we may earn; that incentive is
> disclosed wherever you apply. We may earn a commission when you apply through links on this page."

### 3.3 What Rakuten's disclosures look like — the template to copy

Rakuten's help copy is the cleanest reference implementation of honest mechanics:

1. **One plain sentence naming the model:** "When you shop through Rakuten, stores pay Rakuten a commission
   for sending you their way, and Rakuten shares part of that commission with you as Cash Back."
   ([How does Rakuten work](https://www.rakuten.com/help/article/how-does-rakuten-work-360002117047))
2. **The payout schedule and minimum are stated in the same breath as the promise** — quarterly dates
   named exactly, $5.01 threshold, 3–14 week confirmation windows disclosed up front, not in fine print
   ([When will I get paid](https://www.rakuten.com/help/article/getting-started-with-rakuten-360002117667)).
3. **Tracking failure is acknowledged as normal** with a missing-cashback claim path — the honesty move
   that keeps rage off Trustpilot.

What Rakuten puts in the *shadows* — and we must not: a **$5/month maintenance fee** deducted from idle
balances after 12 months without a shopping trip, draining small stranded balances to zero
([terms analysis](https://zealy.io/blog/money-earning-apps-ranked), [Rakuten ToS watchdog summary](https://terms.law/ToS-Watchdog/cashback-apps/rakuten/), [inactivity-fee comparison](https://www.cashbackhubs.com/learn/do-cashback-rewards-expire)). That is breakage-as-strategy wearing a terms-of-service costume. §4 is about refusing it.

### 3.4 Tax and money-transmission flag (needs professionals, noted now)

US recipients earning $600+/yr in rebates trigger 1099-NEC collection duties (Tremendous automates W-9/1099 —
one more reason it is the phase-2 spine); Canadian T4A treatment at scale needs an accountant's letter.
Money-transmission licensing almost certainly does *not* apply to one-way marketing rebates, but that is a
paragraph for counsel before phase 2, not a guess to ship on.

---

## 4. The honesty boundary: no breakage-as-strategy

### 4.1 What breakage is worth — the number we are refusing

Breakage (rewards earned but never redeemed) is a core profit center of the loyalty industry: unredeemed
rates of 30–70% are described as normal for points programs
([industry discussion](https://yukaichou.com/loyalty/rewardme-inforgraphic-friday-what-happens-to-loyalty-program-points/comment-page-1/)), and even engaged credit-card users leave money behind — 23% of rewards
cardholders redeemed *nothing* in a given year ([Bankrate 2024 survey](https://www.bankrate.com/credit-cards/news/credit-card-rewards-survey/)). Rebate-type promotions explicitly budget "slippage" — buyers who never
claim ([slippage explainer](https://trevor.services/what-is-slippage-in-cashback-promotion/)). Rakuten's mechanics
(quarterly-only payouts, $5.01 minimum, $5/month dormancy drain) are engineered breakage: friction at every
step between earning and receiving.

Modeled on 1,000 conversions/year at a $10 rebate ($10,000 of rebates earned):

| Redemption design | Redemption rate | Annual payout cost | "Breakage profit" kept |
|---|---|---|---|
| Breakage-optimized (Rakuten-style: minimums, quarterly windows, dormancy drain, claim-it-or-lose-it) | 50–70% | $5,000–$7,000 | $3,000–$5,000 |
| Neutral (pay on request, low friction, one reminder) | 80–90% | $8,000–$9,000 | $1,000–$2,000 |
| **Honest (this design: automatic push payout)** | **97–99%** | **$9,700–$9,900** | **~$0–$300** |

So honesty "costs" **$3–5 per conversion** against the breakage-optimized alternative — roughly 4–12% of
the per-conversion margin from §1. That is the entire price of the moat, and it is cheap:

1. **The alternative is structurally unavailable to us anyway.** Rakuten can amortize breakage across
   millions of users who forget; a niche trust product's *entire* distribution is word-of-mouth in exactly
   the communities (RedFlagDeals, churning forums, immigrant WeChat groups) that document and punish
   breakage publicly. One viral "Plainsight never paid me" thread costs more than a decade of breakage profit.
2. **Breakage income is legally fragile.** Unredeemed cash balances are unclaimed property in most US states
   and Canadian provinces, with escheatment duties — breakage-as-revenue invites a compliance problem the
   size of the company. Auto-pushing payouts makes escheatment structurally impossible, which is worth
   real money in legal risk avoided.
3. **The rebate is the acquisition loop.** A user who actually receives $15 tells the group chat; a user
   who forgets to claim it tells nobody. Redemption rate *is* the viral coefficient.

### 4.2 The honest design, mechanically

- **No minimum.** If the network paid us, the user gets paid — a $4.20 balance is their money. (TopCashback
  already proves no-minimum is survivable: cash out any balance any time — [their help page](https://www.topcashback.com/help/minimum-payment-requirement/).)
- **Push, never pull.** The user never "requests" a payout. Payout details are collected up front (or at
  approval time), and the money is *sent automatically* the moment the ledger hits `payable` (§5).
  Redemption friction approaches zero; "redemption rate" stops being a meaningful metric because there is
  nothing to redeem — there is only money arriving.
- **No expiry, no dormancy fees, ever.** Balances cannot be forfeited or drained. Put this sentence in the
  public terms; it is a marketing asset, not just a legal one.
- **Failed payouts escalate to the user, not to our P&L.** If an e-Transfer bounces or a PayPal address is
  wrong: email/push reminders at +2, +7, +30 days with a one-tap fix flow. After 90 days of failure,
  monthly reminders continue indefinitely and the balance sits claimable forever (escheatment counsel only
  becomes relevant at scale — and only because we did the honest thing and kept trying).
- **The one legitimate friction: payout-method choice.** Gift cards via Tremendous are free to us and instant;
  cash rails cost 4–6%. Offering a small *bonus* for gift-card payout (GCR does exactly this — up to 4%
  bonus on eGift payout, [GCR payments](https://www.greatcanadianrebates.ca/mobile/aboutpayments.php)) is
  honest arbitrage the user controls, not breakage.

---

## 5. Database / service sketch

### 5.1 The ledger

Two tables. Money in integer cents, like everything else in Plainsight.

```
ps_rebate_clicks                       -- the attribution chain
  id            uuid pk
  user_id       text not null          -- member who clicked (rebates require an account)
  card_id       text not null          -- catalogue id
  network       text not null          -- 'impact' | 'cj' | 'fintel' | ...
  program_id    text not null          -- network's program/offer id
  sub_id        text not null unique   -- random token embedded in the outbound link (?subId=)
  clicked_at    timestamptz not null
  ip/ua hash    text                   -- fraud review only, never displayed
  landing_url   text

ps_rebates                             -- one row per conversion event, the ledger of record
  id              uuid pk
  click_id        uuid references ps_rebate_clicks   -- null only for manual-claim rows
  user_id         text not null
  card_id         text not null
  state           text not null        -- state machine below
  commission_cents integer             -- what the network owes/paid us (null until tracked)
  rebate_cents    integer not null     -- what we owe the user, frozen at click time
  currency        text not null        -- 'USD' | 'CAD' — never mixed in one row
  network_ref     text                 -- network conversion/transaction id
  state_changed_at timestamptz
  paid_at         timestamptz
  payout_method   text                 -- 'interac' | 'paypal' | 'tremendous_gc' | 'manual'
  payout_ref      text                 -- e-transfer ref / paypal batch id / tremendous order id
  payout_detail   text                 -- destination hint (masked email), never full credentials
  notes           text                 -- support annotations
```

### 5.2 State machine (user-visible — this *is* the transparency feature)

```
clicked          click recorded, no conversion yet (informational; not a rebate row until tracked)
   │
tracked          network postback: application/approval recorded, commission pending validation
   │               copy: "card application confirmed — the bank is validating it (usually 2–6 weeks)"
   ▼
approved         advertiser/network validated the conversion; commission locked
   │               copy: "approved! your $15 rebate is confirmed — payment arrives after the network pays us"
   ▼
payable          network funds received in our bank — rebate is due NOW
   │               (automatic payout job fires here; nothing is ever user-claimed)
   ▼
paid             payout sent and reference recorded — terminal
   │
   ├── reversed      network clawed back the conversion (fraud, duplicate, repeat cardholder) — terminal
   ├── declined      application tracked but not approved / validation failed — terminal
   └── payout_failed bounce/bad details — auto-escalating reminder loop, returns to payable on fix
```

Plus a parallel manual path: `claimed` — user reports a missing conversion (screenshot of approval email,
no tracking); owner investigates against the network's missing-transaction process, and the row joins the
machine at `tracked` or dies as `declined`. **No state ever transitions on user trust alone** — every
forward step is keyed to network evidence.

### 5.3 Fraud basics — the ordering rule that makes fraud cheap

**Golden rule: a rebate can only reach `payable` after the network's money is in our bank.** Every fraud
vector in this business is ultimately a fake *conversion*, and fake conversions never survive network
validation — networks claw back reversed commissions from the publisher, which is precisely why the money
must clear first. This single ordering turns fraud from a financial risk into an annoyance.

Residual controls (cheap, sufficient at our scale):

- **Velocity caps:** max 2 rebate-eligible applications per user per 90 days (also matches issuer reality —
  rapid-fire applications get declined anyway); "not offered on repeat cardholders of the same card" per
  GCR's precedent, enforced in the ledger.
- **Self-referral is… fine, actually.** Unlike retail cashback, the user applying for a card *for themselves*
  through their own link IS the intended transaction — the issuer gets a real customer. What must be caught
  is **fake applications** (no intention to use the card, synthetic identity, or application rings selling
  rebates). Signatures: clusters of users sharing device/IP hash, rebate-chasing sequences (apply → never
  activate card → apply again), mismatched geography. Networks catch most of this before validation;
  anything odd at payout time gets a manual review hold (one click for the owner) before money moves.
- **No payout-method reuse across users** — one PayPal address / e-Transfer email per user, flagged if
  shared by 2+ accounts (application-ring tell).
- **Rebate amounts frozen at click time** — if the network commission comes in lower than expected, the
  promised rebate still pays (the user shouldn't eat network variance); if a card's commission drops,
  future clicks promise less. Honesty asymmetry deliberately favors the user.

---

## 6. Phased rollout

### Phase 0 — prove conversion, zero code (1–3 months, <10 conversions/mo)

*Goal: verify that "apply through Plainsight, get $15" actually moves applications, before building anything.*

- One network (whichever approves first — Fintel Connect for CA, Impact/CJ for US), 3–6 cards chosen for
  commission ≥$50 and mainstream appeal. Rebate per card at 10–20% of commission, per §1.
- The card detail page carries the honest disclosure copy and a "how the rebate works" explainer; clicks
  tagged with a manual sub-id or even just network-native reporting per link.
- The owner **personally e-transfers/PayPals each approved user**, with a short human note. Every payout is
  a conversation — this is unscalable on purpose; the conversations ARE the phase-0 research (did the rebate
  decide the click? what did they expect on timing?).
- Tracking in a spreadsheet; states communicated by personal email. Success gate for phase 1: ≥5 approved
  conversions AND at least one user who says they applied *because of* the rebate.

### Phase 1 — semi-automated (3–9 months, 10–50 conversions/mo)

- The ledger tables and state machine ship (small backend module + a "My rebates" surface in the app with
  the live tracker); clicks auto-tagged with `sub_id` tokens; network postbacks ingested (most networks
  support server-to-server conversion postbacks or scheduled report pulls).
- Payouts still human-triggered but batch-prepared: the system produces the weekly payout list, the owner
  executes it in one banking session (bulk e-Transfer where the bank supports it, else manual).
- Automatic state-change emails ("your rebate was approved", "your $15 is on its way") — the transparency
  feature that pre-empts support tickets.
- Success gate for phase 2: payout operations <30 min/week AND missing-rebate claims <10% of conversions
  AND no fraud losses.

### Phase 2 — integrated (50+ conversions/mo)

- Tremendous API integration: payout fires automatically when a row hits `payable`; user picks gift card
  (free) or cash rail (small fee disclosed) at signup-of-the-rebate, recipient-choice UX handled by
  Tremendous; W-9 collection automated for US users approaching $600/yr.
- Revisit the float decision (§2.3 model B/C): with a reversal-rate baseline measured in phase 1, decide
  whether floating small rebates on validation is worth it. Only with a dedicated reserve.
- Per-program expansion: more cards, more networks — each with written acceptance of the cashback-publisher
  model per §3.1.

### Explicitly never (any phase)

- No breakage mechanics: no minimums that strand balances, no expiry, no dormancy fees, no claim-it-or-lose-it.
- No rebate influence on card ranking (CFPB/LendEDU).
- No undisclosed rebates on programs whose terms exclude incentive publishers.
- No advertising exact payout timing we don't control — always "typically 60–90 days after approval,
  trackable live," never "fast cash."

---

## Sources

**Payout mechanics & incumbents**
- GCR payments (58-day aging, minimums, monthly runs, eGift bonus): https://www.greatcanadianrebates.ca/mobile/aboutpayments.php
- GCR about (45-day posting rationale): https://greatcanadianrebates.ca/mobile/about.php
- GCR cashback-card rebates & MBNA 45-day/approval/repeat-cardholder terms: https://www.greatcanadianrebates.ca/subcat/Cashback-Cards/ · https://www.greatcanadianrebates.ca/subcat/Rewards-Card/
- RedFlagDeals community on GCR card rebates: https://forums.redflagdeals.com/credit-card-cashback-sites-question-2781014/
- Rakuten how it works (commission-sharing disclosure): https://www.rakuten.com/help/article/how-does-rakuten-work-360002117047
- Rakuten payout schedule/minimums/confirmation windows: https://www.rakuten.com/help/article/getting-started-with-rakuten-360002117667
- Rakuten $5/mo maintenance fee: https://zealy.io/blog/money-earning-apps-ranked · https://terms.law/ToS-Watchdog/cashback-apps/rakuten/ · https://www.cashbackhubs.com/learn/do-cashback-rewards-expire
- TopCashback no-minimum: https://www.topcashback.com/help/minimum-payment-requirement/
- CJ publisher payment cycle (locking/validation stages): https://junction.cj.com/article/cookie-dough-understanding-publisher-payment-cycle
- FlexOffers NET-60: https://affmojo.com/affiliate-network/flexoffers · net-terms overview: https://dailyintelservice.com/faq/how-do-affiliates-actually-get-paid-nets-thresholds-fees
- Affiliate locking/validation explained: https://vaultnow.co/blog/affiliate-payouts

**Payout rails**
- Tremendous pricing (free platform; gift cards face value; monetary 4–6%; W-9/1099 free): https://www.tremendous.com/pricing/
- Tremendous monetary options (PayPal/Venmo/bank, CAD support): https://www.tremendous.com/products/monetary-options/ · https://help.tremendous.com/hc/en-us/articles/42824840128275-Reward-options-in-the-Americas
- PayPal Payouts fees ($0.25 domestic API / 2% capped international): https://developer.paypal.com/payouts/fees.md · https://www.paypalobjects.com/marketing/ua/OA/merchant-fees/en-IL-070626.pdf · https://www.trendful.com/faq/what-does-paypal-charge-for-payouts
- Interac business e-Transfer costs/limits: https://wise.com/ca/blog/interac-web-payment-guide · https://www.photonpay.com/ca/blog/article/interac-vs-eft-canada
- Bulk e-Transfer rails: https://www.icicibank.ca/business-banking/services/bulk-interac-e-transfer · https://blog.vopay.com/integrate-interac-e-transfer-business/ · https://invinciblepay.com/pricing

**Compliance**
- impact.com program-management guide (incentivized traffic as monitored fraud category): https://go.impact.com/rs/280-XQP-994/images/PDFdownload-PC-ED-How-To-Manage-An-Affiliate-Program-Effectively.pdf
- Amex incentive restriction note: https://uppromote.com/affiliate-directory/american-express/ · Capital One strict compliance: https://uppromote.com/affiliate-directory/capital-one/
- Awin terms — cashback/loyalty disclosure carve-out: https://ui.awin.com/advertiser-terms/124202?setLocale=sv_SE · partner-type taxonomy: https://ui.awin.com/advertiser-terms/115871/ppc?setLocale=nb_NO
- FTC endorsement guides FAQ (archived): https://web.archive.org/web/20260101014024/https://www.ftc.gov/business-guidance/resources/ftcs-endorsement-guides-what-people-are-asking
- FTC .com Disclosures guidance: https://www.ftc.gov/policy/public-comments/com-disclosures-business-guidance-publication
- FTC LendEDU settlement: https://www.ftc.gov/news-events/news/press-releases/2020/05/ftc-finalizes-settlement-lendedu-case-related-deceptive-rankings-fake-reviews
- CFPB Circular 2024-01: https://www.consumerfinance.gov/compliance/circulars/consumer-financial-protection-circular-2024-01-preferencing-and-steering-practices-by-digital-intermediaries-for-consumer-financial-products-or-services/
- Ad Standards Canada disclosure guidelines: https://adstandards.ca/wp-content/uploads/Ad-Standards-Influencer-Marketing-Disclosure-Guidelines-2025-10-08.pdf

**Breakage & support costs**
- Bankrate rewards-redemption survey (23% redeemed nothing in a year): https://www.bankrate.com/credit-cards/news/credit-card-rewards-survey/
- Loyalty breakage 30–70% discussion: https://yukaichou.com/loyalty/rewardme-inforgraphic-friday-what-happens-to-loyalty-program-points/comment-page-1/
- Rebate slippage concept: https://trevor.services/what-is-slippage-in-cashback-promotion/
- Support cost benchmarks: https://supp.support/blog/cost-per-ticket-by-channel · https://forgeflowkit.com/en/customer-support/support-cost-optimization-benchmark/
- What missing-cashback rage looks like: https://uk.trustpilot.com/review/gocashback.com
