# Help-shaped monetization — the Plainsight playbook

Researched and drafted 2026-11-29. Sources inline. Nothing here ships without the owner's call.
Companion documents: `docs/plans/monetization.md` (the money), `docs/plans/rebate-share-design.md` (the
rebate-share mechanics). This one is about **when and how an offer may appear** so that it reads as help,
never as advertising. `backend/plainsight/cardmoments.py` already implements moments 1 and 2 of the catalog —
this document is the full design space around them.

The owner's directive, restated as a testable rule: **a card offer may appear only when it is the honest
answer to a question the user's own numbers just asked.** Everything below — the player research, the
moment catalog, the frequency governance — is in service of that one sentence.

---

## Part 1 — What the five players teach

### 1. NerdWallet: editorial trust is the product, offers are the checkout

**How it works.** NerdWallet's machine is a three-step conveyor: free editorial content ranks in search →
the reader trusts it → decision tools ("which card is best for me") end at card offers that pay per approved
application. The trust assets are deliberate and public: 47 distinct rating methodologies, 1,800+ products
rated, formulas published in full ([nerdwallet.com/methodology](https://www.nerdwallet.com/methodology)),
including the exact base-rating arithmetic for cash-back cards
([credit-cards methodology](https://www.nerdwallet.com/credit-cards/methodology)).

**The disclosure, verbatim.** Every monetized page carries, at the top:

> "Many, or all, of the products featured on this page are from our advertising partners who compensate us
> when you take certain actions on our website or click to take an action on their website. However, this
> does not influence our evaluations. Our opinions are our own. Here is a list of our partners and here's
> how we make money." — seen across their article templates, e.g. the copies preserved at
> [michigansbdc.org mirror](https://michigansbdc.org/wp-content/uploads/2024/10/24-10.23-NerdWallet.pdf)

And the structural firewall, in their editorial guidelines: writers "never receive direct compensation from
business partners," and evaluations/compensation of editorial staff are unaffected by whether reviews are
favorable ([editorial guidelines](https://www.nerdwallet.com/l/nerdwallet-editorial-guidelines),
[NerdWallet Canada version](https://www.nerdwallet.com/ca/p/corporate/editorial-guidelines)). Their
how-we-make-money page concedes the uncomfortable half honestly: "This may influence which products we
review and write about (and where those products appear on the site), but it in no way affects our
recommendations" ([how we make money](https://www.nerdwallet.com/p/how-we-make-money)).

**The tell that the model works:** NerdWallet's investor materials note that because consumers trust the
editorial assessment, "some financial services partners choose to market special or unique offers first or
only through NerdWallet" ([2022 annual report, SEC](https://www.sec.gov/Archives/edgar/data/1625278/000119312523100640/d400075dars.pdf)).
Trust doesn't just convert — it eventually buys *better offers for users*, which compounds the trust.

**What Plainsight takes:** (a) disclosure placed where the decision happens, not in a footer; (b) the
methodology itself published as a trust asset — our matcher math already is; (c) the commercial incentive
stated where the decision happens: ranking may weigh commission value alongside user math because monetization
is the business, but the user-facing math and the incentive must remain plain. We have no editors to protect —
the disclosed math is the editor.

**What we don't take:** the conveyor. NerdWallet's reader came for an article and is *converted* toward an
offer. Our user came for their own money; the offer is only legitimate when their data raises its hand first.

### 2. Credit Karma: the approval-odds machine — and exactly where it became fraud

**The legitimate core.** Credit Karma's "Approval Odds" compare the user's credit profile to other members
who were approved for a card, labeled excellent/good/fair, with a real disclaimer: odds are not a guarantee;
income verification and lender-specific account limits can still sink an application
([creditkarma.com](https://www.creditkarma.com/lp/free-credit-score-3)). Timing is the other half of the
machine: credit-monitoring alerts (score changes, new accounts) are the retention hook, and offers ride the
same rail — "receive helpful alerts so you never miss a score change or new rate opportunity." An alert
about *your* credit event earns the open; the offer monetizes it.

**The 2022 FTC case — precisely what was deceptive.** From **February 2018 to April 2021**, Credit Karma
told consumers they were "pre-approved" or had "90% odds" for specific cards
([FTC press release, Sept 2022](https://www.ftc.gov/news-events/news/press-releases/2022/09/ftc-takes-action-stop-credit-karma-tricking-consumers-allegedly-false-pre-approved-credit-offers)). The deception, count by count:

1. **The claims were false for a huge share of recipients.** Nearly **one-third** of consumers who applied
   to "pre-approved" offers were denied ([Vice coverage](https://www.vice.com/en/article/z34zb8/credit-karma-hurt-peoples-credit-scores-using-dark-patterns-ftc-alleges),
   [deceptive.design case file](https://deceptive.design/articles/credit-karma-said-users-were-pre-approved-for-credit-cards-feds-say-they-weren-t/)).
2. **The language was chosen *because* it was deceptive.** In Credit Karma's own marketing tests,
   "pre-approved" got more clicks than the honest "excellent odds" phrasing — and they kept using it
   anyway ([American Banker](https://www.americanbanker.com/news/credit-karmas-3-million-fine-for-alleged-false-pre-approvals-finalized)).
   That is the whole dark pattern in one sentence: conversion data was allowed to override literal truth.
3. **The fine print existed and didn't cure it.** The emails carried disclaimers — "Approval is not
   guaranteed and is subject to checks," "90% of pre-approved applicants get this card" — visible in the
   FTC's redacted exhibits ("Congrats, you're pre-approved for an American Express Card… Best of all,
   you're pre-approved.*")
   ([FTC exhibit PDF](https://www.ftc.gov/system/files/ftc_gov/pdf/Redacted%20%20%20Sanitized%20Exhibits%208-30-22%20--%20redacting%202022-06-07%20-%20CK%20Exhibit%20Redactions%20v3_Redacted.pdf)).
   A headline claim contradicted by footnotes is still deceptive; net impression is what counts.
4. **The harm was concrete, not aesthetic.** A denied application is a hard inquiry — real credit-score
   damage — plus wasted time, inflicted on exactly the users trying hardest to build credit. Read the
   victims' own comments under the FTC's consumer alert: users applied repeatedly because the app kept
   saying pre-approved, collected denials, and watched their scores drop
   ([FTC consumer alert comments](https://consumer.ftc.gov/consumer-alerts/2022/09/ftc-orders-credit-karma-halt-deceptive-pre-approved-credit-offers)).

**The consequences:** $3M in consumer redress, final order January 2023
([FTC final order](https://www.ftc.gov/news-events/news/press-releases/2023/01/ftc-finalizes-order-requiring-credit-karma-pay-3-million-halt-deceptive-pre-approved-claims));
497,425 consumers noticed for the claims process
([FTC claims process](https://www.ftc.gov/news-events/news/press-releases/2023/12/ftc-announces-claims-process-consumers-harmed-credit-karma-pre-approved-offers-which-they-were));
50,994 valid claimants paid roughly $49 each from a $2.5M+ distribution
([Yahoo Finance](https://finance.yahoo.com/news/ftc-sends-over-2-5-202835959.html)).

**What Plainsight takes:** credit events are the best timing signal in consumer finance — a score jump, a
paid-off balance, a utilization drop are moments when a card recommendation is genuinely *more true* than
it was yesterday. And approval framing is legitimate when honest.

**What we refuse, in writing:** we never use the words "pre-approved," "pre-qualified," or any odds
percentage we cannot reproduce from the issuer's own published criteria. Our eligibility claims are
checkable facts ("the published income requirement for this card is $60,000; your linked income clears it")
or silence. Language is never A/B-tested for conversion against truth — the moment a phrase exists because
it clicks better rather than because it is accurate, we are in the exhibit PDF.

### 3. Rakuten: "we pay YOU" — monetization that wears the shape of generosity

**The framing, in their own sentence:** "When you shop through Rakuten, stores pay Rakuten a commission for
sending you their way, and Rakuten shares part of that commission with you as Cash Back"
([How does Rakuten work](https://www.rakuten.com/help/article/how-does-rakuten-work-360002117047)).
Every element does work: the merchant is named as the payer (not you), the split is admitted openly, and
the user's cut is the headline. The payout itself is branded as celebration — the quarterly **"Big Fat
Check"** ([Rakuten blog](https://www.rakuten.com/blog/rakuten-big-fat-check-schedule-faqs/)) — turning an
accounts-payable event into the product's most loved ritual. Scale proof: $3.6B+ paid out over its life
([DMNews analysis](https://dmnews.com/dmn-rakuten-has-paid-shoppers-3-6-billion-and-bought-a-map-of-their-buying-lives/)).

**The honest analyst's view** (same DMNews piece): the shopper "is, in a strict sense, working… for the
retailer whose commission funds her rebate" — a rebate on a marketing budget. It doesn't matter. The
framing survives the analysis because the money flow is real: the user genuinely ends up better off than
shopping direct. That is the entire trick, and it is not a trick: **the value is real, so the generosity is real.**

**The shadow side** — documented in `docs/plans/rebate-share-design.md` §3.3/§4: quarterly-only payout
windows, a $5.01 minimum, and a $5/month dormancy fee that drains stranded balances
([Rakuten payout terms](https://www.rakuten.com/help/article/getting-started-with-rakuten-360002117667),
[terms.law watchdog](https://terms.law/ToS-Watchdog/cashback-apps/rakuten/)). Rakuten's generosity is
engineered to be partially unclaimed. That is breakage, and we refuse it.

**What Plainsight takes:** the commission-sharing sentence, verbatim-honest, applied to card CPA — "the
issuer pays us X when you're approved; we pass $Y of it to you." And the GCR framing the owner already
validated (per `monetization.md`): applying through us is *strictly better* than applying direct, which is
the only sustainable answer to "why not just go to the bank."

**What we add that Rakuten never will:** no minimum, no expiry, no dormancy fee, push-don't-pull payouts —
the honesty deltas are in the rebate-share design and are part of the offer copy itself, because they're
the reason a sophisticated user should believe us.

### 4. Amex Offers / Chase Offers: merchant-funded discounts inside the most trusted surface in finance

**The mechanics.** Issuers run merchant-funded offer platforms inside their own apps. The consumer flow is
three steps — browse offers, **activate** ("add to card"), pay with the card, statement credit arrives
automatically within days, no codes or coupons ([chase.com merchant offers](https://www.chase.com/personal/merchant-offer-soc),
[Bankrate's Chase Offers guide](https://www.bankrate.com/credit-cards/reviews/chase-offers-guide/)).
Behind the curtain, merchants fund everything — campaign fees, per-redemption payments, or true-ups —
because issuers offer closed-loop attribution: they see both sides of the transaction and can prove the
offer caused the sale ([AdExchanger on Amex's closed loop](https://www.adexchanger.com/marketers/amex-is-making-a-statement-with-closed-loop-measurement/),
[Cardlytics platform docs](https://platform.cardlytics.com/publisher-integrations/docs/welcome#content)).
Amex's merchant-facing numbers: $147M in redemption spend, 817K redemptions, 173M impressions in 2024
([Amex merchant page](https://www.americanexpress.com/ca/en/merchant/amex-offers.html)). Chase bought the
card-linked platform Figg in 2022 and now sells it as Chase Media Solutions — brands are charged only when
a customer views a campaign *and* transacts ([AdSovereign breakdown](https://adsovereign.com/networks/chase-media-solutions)).

**Why it feels like a perk, not an ad — the transferable anatomy:**

1. **The user never pays and is never the product being visibly sold.** No sponsored labels, no ad chrome.
   The offer sits inside the surface they already trust most (their own bank), styled as a membership benefit.
2. **Activation is a choice, and choosing feels like winning.** "Add to card" is a micro-commitment that
   converts passive exposure into intentional participation — users complain when offers are *targeted away*
   from them, which is the opposite of ad sentiment. There's no penalty for an unused activation
   ([Bankrate](https://www.bankrate.com/credit-cards/reviews/chase-offers-guide/)) — zero downside framing.
3. **Relevance is bought with data the user already gave the bank.** Targeting uses up to a year of purchase
   history; the uncanny valley is avoided because users *expect* their bank to know their spending.
4. **The value is small but certain.** 5–10% back at a merchant you already use beats a theoretically larger
   reward you might not qualify for. Certainty is the texture of a perk.

**What Plainsight takes:** our surface has the same trust properties as the banking surface — the user is
literally looking at their own transactions when an offer appears. Offers must be styled as member benefits
of being known by the app ("you already shop here; your card will pay you $40 back if you activate this"),
never as promotions. And the zero-downside pattern is free to copy: an offer never asks the user to spend —
it only ever offers to *pay more for spending that already exists*.

### 5. Frequency governance: the evidence on fatigue, caps, and digests

The public numbers converge hard:

**Frequency itself.**
- 2–5 pushes/week is the fintech sweet spot; beyond 5, uninstall rates spike — and caps must be **global
  across channels** (4 pushes + 3 emails + 2 SMS = 9 touches even if each channel is "within limits")
  ([Plotline fintech push guide](https://www.plotline.so/blog/push-notification-best-practices-fintech-apps/)).
- 50M pushes across 200 apps: 1–2/week opens at 15–25%, 3–5/week at 12–20% (the sweet spot), 3+/*day*
  collapses below 5% open with 5–8% *weekly* opt-out ([Retenshun](https://retenshun.com/blog/push-notification-frequency-sweet-spot)).
- 46% of users disable push entirely when they receive 2–5 *irrelevant* notifications per week
  ([boundev UX playbook](https://www.boundev.com/blog/push-notification-best-practices-ux-guide)); a single
  irrelevant weekly push already uninstalls 6% ([getapploy](https://getapploy.com/blog/how-many-push-notifications-is-too-many-what-unsubscribe-data-actually-shows)).

**Relevance beats frequency.** "Frequency alone is not what drives opt-outs. Relevance-to-frequency ratio
is" ([getapploy](https://getapploy.com/blog/how-many-push-notifications-is-too-many-what-unsubscribe-data-actually-shows)).
Content-type performance: personalized insights open at 24% with *very low* opt-out impact; generic
promotions at 12% with medium impact; generic reminders 8% with high impact. Notifications about **the
user's own data** structurally outperform notifications about the product
([Retenshun](https://retenshun.com/blog/push-notification-frequency-sweet-spot)). Promotional content sits
in the middle — tolerated *when relevant*, which is the entire design constraint for card offers.

**Fintech-specific.** Banking/fintech pushes should anchor "almost entirely to account events and
transactional triggers"; apps in the mushy middle — neither high-frequency-high-value nor strictly curated —
are the ones users abandon ([InsiderOne](https://insiderone.com/mobile-app-messaging-strategies/)).
Notification fatigue in wallets doesn't just cost engagement — users trained to ignore noise start missing
*fraud* alerts ([8x8 APAC wallet playbook](https://cpaas.8x8.com/sg/blog/digital-wallet-notifications/)).

**Digests retain where drips annoy.** The cleanest published experiment: an Indian wealth app moved passive
investors from daily portfolio pushes to one Saturday-morning weekly review — open rates 18% → **64%**,
blended CTR ×3.5, opt-outs −28%, "too many alerts" support complaints → zero
([productgrowth.in playbook](https://productgrowth.in/resources/playbooks/growth/daily-vs-weekly-reminders/)).
The mechanism: weekend delivery catches users with time to read, and consolidation makes each touch denser
in value. Plainsight's weekly digest (`backend/plainsight/digest.py`) is exactly this pattern already.

**Fatigue is a progression, and it's manageable.** Retenshun's three stages: selective ignoring (open rate
−20–30% from personal baseline) → habitual dismissal (−50–70%) → opt-out/uninstall (usually irreversible).
The prescribed interventions map directly to product logic: at stage 1, reduce frequency and raise
personalization; at stage 2, **silence everything non-essential for 7–14 days** and re-earn attention with
the single highest-value notification type. Golden windows: 8–9am, noon, 6–8pm local; 11pm–7am sends are
the #1-cited opt-out reason; personalized send times lift opens ~40%.

**The synthesis for card offers specifically:** a card offer is "promotional content" by category — the
tier users disable fastest — *unless* it is riding on the user's own data, in which case it inherits the
24%-open/very-low-opt-out profile of personalized insight. Every rule in Part 3 exists to keep our offers
in the second bucket.

---

## Part 2 — The model in one page

Five rules distilled from the players, before the catalog:

1. **NerdWallet's lesson:** publish the math; disclosure sits at the point of decision; compensation never
   orders anything. Our advantage: no editorial firewall needed — the engine *is* the editor.
2. **Credit Karma's lesson, inverted:** timing to credit/money events is legitimate and powerful; inflating
   certainty is fraud. We time aggressively and underclaim certainty religiously. Never "pre-approved" —
   only checkable facts or honest silence.
3. **Rakuten's lesson:** name who pays and share it visibly. "The issuer pays us; here's your cut" is the
   disclosing sentence and the marketing sentence at once. No breakage mechanics, ever.
4. **Amex/Chase's lesson:** inside a trusted money surface, an offer styled as a member benefit with zero
   downside reads as a perk. Activation-by-choice, never spend-pressure.
5. **The frequency evidence:** offers never travel alone. They ride the weekly digest or the user's own
   session, capped globally, silenced at the first sign of fatigue. A user who mutes us is worth less than
   a user who never needed to.

**The one-line test for any proposed offer surface:** *if the user screenshot it and posted it to
RedFlagDeals or a WeChat group with "look what my finance app just told me," would the replies be
"that's actually useful" or "uninstall"?* If there's doubt, it doesn't ship.

---

## Part 3 — The catalog: 12 help-shaped moments

Each moment: the data trigger (computable today from the overview payload or card picks unless noted), why
it feels like help, bilingual copy pattern, and monetize/trust classification. Money figures in copy must be
verifiable and traceable to underlying ledger rows or holdings. Copy below uses `$X`/`N` placeholders;
production strings format real cents.

M1 and M2 already ship in `cardmoments.py` and are repeated here for completeness of the catalog.

---

### M1 — The expiring welcome offer *(shipped)*

- **Trigger:** best-matched card's welcome bonus carries an issuer-published expiry ≤60 days out, bonus > 0.
- **Why it feels like help:** the urgency is the issuer's printed deadline, not our invented pressure —
  the copy says so explicitly, which is the difference between a calendar reminder and a countdown timer ad.
- **Copy pattern:**
  - EN: "The $X welcome offer on {card} ends in {N} days. The deadline is the issuer's own, not ours — and on your spending this is your best-valued card right now."
  - ZH: "{card} 的 $X 开卡奖励还剩 {N} 天截止。截止日期是发卡行官方条款里的，不是我们编的——按你的消费，它目前是最划算的一张。"
- **Class:** monetizes directly. **Honesty load-bearing detail:** if the issuer ever extends the deadline,
  the moment must die the day we learn — never run expired urgency.

### M2 — The foregone-value moment *(shipped)*

- **Trigger:** `foregone_annual_cents ≥ $200` and the household carries no interest (the suppression rule
  that has always been in the engine).
- **Why it feels like help:** it's the user's own spending read back to them — same spending, same habits,
  more money. Nothing to change except which plastic the spending touches.
- **Copy pattern:**
  - EN: "Your spending pattern is worth about $X more a year. Same spending, same you — {card} just pays more for it. Valued on your real transactions."
  - ZH: "你现在的消费模式，每年其实可以多拿回约 $X。消费不变、习惯不变——{card} 只是为同样的消费付得更多。按你的真实交易计算。"
- **Class:** monetizes directly.

### M3 — The interest-first truth

- **Trigger:** `interest_ytd_cents > 0` — the household paid card interest this year.
- **Why it feels like help:** it's the moment we *don't* sell. While interest is being paid, rewards are
  arithmetic noise — 2% back against 20%+ APR — and saying so proves the engine works for them. This is the
  single most trusted sentence the product can ever speak, and it costs us a commission in the short term.
- **Copy pattern:**
  - EN: "You paid about $X in card interest this year. No rewards card beats that math — the best card move right now is shrinking the interest, not switching for points. When it's gone, your spending is worth $Y a year in rewards. We'll remember."
  - ZH: "今年你已支付约 $X 的信用卡利息。在这个数字面前，任何返现都不划算——眼下最好的用卡策略是先消灭利息，而不是换卡赚积分。等利息清零，你的消费每年值 $Y 的奖励。我们会记着。"
  - Optional second beat, only if a 0%-intro balance-transfer card exists in the catalogue *and* the math
    survives its transfer fee: "One exception worth knowing: a 0% balance-transfer offer could stop the
    bleeding — here's the math both ways." Never presented as the headline.
- **Class:** builds trust (monetizes later — the "we'll remember" is literal: when interest clears, M2 fires).

### M4 — The category-fit moment

- **Trigger:** a single category (groceries, dining, gas, transit) is ≥15% of spend over ≥3 months, the
  user's current card earns base rate there, and a catalogued card earns materially more on exactly that
  category (net of annual fee, computed on their real category spend).
- **Why it feels like help:** it's not "here's a great card," it's "your life has a shape and your card
  doesn't match it." The user's own merchant history is the entire argument.
- **Copy pattern:**
  - EN: "Groceries are 22% of your spending — about $X a month — and your card treats them like everything else. {card} pays 4x there: roughly $Y a year on the spending you already do."
  - ZH: "买菜占你消费的 22%，每月约 $X，而你的卡对超市消费没有任何加成。{card} 在这类消费上返 4 倍——按你现有的消费，每年约多拿 $Y。"
- **Class:** monetizes directly. **Guard:** the category share must be computed on ≥90 days of data so a
  single big month can't fake a pattern.

### M5 — The trip-detection moment

- **Trigger:** first-time or rare travel booking transactions (airline, hotel, OTA) above a threshold, or a
  foreign-currency transaction in a household with no travel history in 12 months.
- **Why it feels like help:** the trip is already bought — we're not creating spend, we're protecting it.
  Timing is everything: the week someone books is the one week they actually care about FX fees, lounge
  access, and travel insurance. A month later the same offer is spam.
- **Copy pattern:**
  - EN: "Looks like a trip is coming — you booked {merchant} last week. Two things worth knowing before you fly: your current card charges a 2.5% foreign-transaction fee (about $X on a typical trip), and {card} waives it. Decide before you pack, not after the statement."
  - ZH: "看到您预订了 {merchant}——出行前有两件事值得知道：您现在的卡收 2.5% 外币交易费（一趟典型行程约 $X），而 {card} 免这笔费用。出发前决定，别等账单来。"
- **Class:** monetizes directly when a compensated no-FX/travel card matches; still worth showing when it
  doesn't, because the FX warning alone is pure help.
- **Guard:** one per trip; dedupe on a 90-day window regardless of how many bookings post.

### M6 — The FX-fee leak

- **Trigger:** foreign-transaction fees detected in ≥2 of the last 6 months (merchant-enriched or
  fee-line-item detection), totaling ≥$15/year annualized, and the user's card is known to charge one.
- **Why it feels like help:** it's a leak report — money silently evaporating that the user never agreed
  to in any vivid way. Leak-plugging is the most unambiguously helpful genre in all of fintech.
- **Copy pattern:**
  - EN: "You've paid about $X in foreign-transaction fees this year — a fee that does nothing for you. No-FX cards exist precisely for this. Even if you never travel more, the fee never comes back."
  - ZH: "今年您已支付约 $X 外币交易费——这笔钱没有换来任何服务。免货币转换费的卡就是为这个存在的。就算以后不再出国，这笔费用也不会再回来。"
- **Class:** monetizes directly if a compensated no-FX card wins the math; otherwise pure trust — and note
  the honesty asymmetry: we show it either way, because the leak is real either way.

### M7 — The annual-fee anniversary review

- **Trigger:** the anniversary month of a known annual-fee card approaches (requires card-account metadata
  we can infer from fee postings — the fee line item appears yearly), with rewards-earned vs fee math on
  the trailing 12 months.
- **Why it feels like help:** nobody reviews their annual fee; issuers count on it. Being the app that
  remembers is a concierge move. And the verdict can go either way — sometimes the honest answer is "keep
  it, you earned $X over the fee," which is the proof the reviews aren't rigged toward switching.
- **Copy pattern (keep verdict):**
  - EN: "Your {card}'s $X annual fee posts next month. On your year of spending it earned you about $Y over the fee — it's paying for itself. No action needed; we just check every year so you don't have to."
  - ZH: "您的 {card} 年费 $X 下月就要扣了。按您这一年的消费，它为您赚回的年费外收益约 $Y——这张卡是值的。不需要任何操作；我们每年替您检查一次。"
- **Copy pattern (switch verdict):**
  - EN: "Your {card}'s $X annual fee posts next month — but on your year of spending it only earned back $Y. Downgrading or moving this spending to {no-fee card} keeps about $Z a year in your pocket. Here's the math either way."
  - ZH: "您的 {card} 年费 $X 下月要扣——但按您这一年的消费，它只赚回 $Y。降级或把消费转到 {no-fee card}，每年能留下约 $Z。两种算法都摆在这。"
- **Class:** builds trust (keep verdict) / monetizes directly in a minority of cases (switch verdict).
  The keep verdict is the more valuable of the two — it is proof of work.

### M8 — The graduation moment

- **Trigger:** observable improvement in the user's own data — utilization dropping below a tier, a thin
  file thickening, income level crossing a card's *published* requirement, or 6+ consecutive months of
  full payment after a history of interest.
- **Why it feels like help:** it's the legitimate version of Credit Karma's credit-event timing — the offer
  arrives precisely when it became more true. The critical inversion: we never claim approval odds. We
  state checkable facts and let the user conclude.
- **Copy pattern:**
  - EN: "Since spring your utilization dropped from X% to Y% — nice work, that's real. Cards in the next tier up typically look for exactly that. {card} publishes a $60k income requirement; your linked income clears it. Approval is always the issuer's call — here's what we can and can't verify."
  - ZH: "从春天到现在，您的信用使用率从 X% 降到了 Y%——这是实打实的进步。高一档的卡看重的正是这一点。{card} 公布的收入要求是 $60k，您的入账收入已经达到。批不批永远是发卡行说了算——哪些能核实、哪些不能，我们都写清楚。"
- **Class:** monetizes directly. **Anti-CK firewall, non-negotiable:** the words "pre-approved,"
  "pre-qualified," "90% odds" or any approval probability are forbidden everywhere in the product unless
  the issuer itself extended a named pre-approval *to that user* and we can evidence it. The exhibit PDF is
  the pinned reference implementation of what we never do.

### M9 — The attainability check (inside the apply flow)

- **Trigger:** user clicks apply on a card whose welcome offer requires spend-to-earn (e.g. $4,000 in 3
  months); we compute their organic 3-month spend from real transactions.
- **Why it feels like help:** this is the anti-churning-conscience moment. The industry norm is to let
  users manufacture spend or fail the target; we tell them before they apply whether the bonus is
  *theirs already* or a trap. If they won't hit it organically, the copy says don't force it — which no
  affiliate-driven surface on the internet ever says.
- **Copy pattern (attainable):**
  - EN: "Your normal spending is about $X over 3 months — the $Y bonus needs $Z, so you'd clear it without changing a thing. This one's genuinely for you."
  - ZH: "您正常消费 3 个月约为 $X——$Y 的开卡奖励需要刷满 $Z，所以您不需要任何额外消费就能达标。这张卡是真的适合您。"
- **Copy pattern (unattainable):**
  - EN: "Honest check: your normal 3-month spending is about $X, but this bonus needs $Z. You'd have to manufacture $W of spend — don't. Either pick the version with the smaller bonus, or wait. The bonus is only free money if it's money you'd have spent anyway."
  - ZH: "说实话：您正常 3 个月消费约 $X，但这个奖励需要刷满 $Z——还差 $W 需要硬凑，别凑。要么选奖励门槛低的版本，要么再等等。开卡奖励只有在本就要花的钱上，才是白拿的钱。"
- **Class:** builds trust (and counterintuitively *increases* conversion quality — approvals plus retained
  users; issuers also prefer customers who don't instant-churn).

### M10 — The rebate moment — "apply through us, get an extra bonus"

- **Trigger:** any monetizable apply surface (M1/M2/M4/M5/M6/M8) where the card carries a compensating
  program that has accepted the cashback-publisher model in writing (per `rebate-share-design.md` §3.1).
- **The framing pattern, modeled on GCR's cashback framing:** GCR's entire business is saying "the bank
  pays us for the referral; we hand most of it to you" — their card pages show the rebate as the headline
  number and explain the mechanics in plain terms ([GCR cashback cards](https://www.greatcanadianrebates.ca/subcat/Cashback-Cards/),
  [GCR payments page](https://www.greatcanadianrebates.ca/mobile/aboutpayments.php)). The copy pattern
  generalizes: **[the card's own offer, untouched] + [our rebate, on top] = strictly better than applying
  direct.** Rakuten's sentence structure carries the disclosure: who pays, how it's split, when it arrives.
- **Copy pattern:**
  - EN: "Apply through Plainsight and this card pays you twice: the $X welcome bonus from the issuer (same as applying direct — we never touch that), **plus $Y from us**, because the issuer pays us a commission when you're approved and we share it. Typically 60–90 days after approval, tracked live in the app, no minimum, no expiry, paid automatically. We may earn a commission when you apply through links here — rankings weigh both your math and that compensation, and this incentive is disclosed."
  - ZH: "通过 Plainsight 申请，这张卡给您两份钱：发卡行的 $X 开卡奖励（和直接申请完全一样，我们分文不动），**外加我们给您的 $Y**——因为您获批后发卡行会付我们佣金，我们把它分给您。通常在批卡后 60–90 天到账，app 里实时可查，无最低门槛、永不过期、自动打款。您通过这里的链接申请，我们可能获得佣金——排序会同时考虑您的消费数据和这份佣金，并明确披露这层关系。"
- **Why it feels like help:** it *is* help, measurably — the user ends with strictly more money than any
  other application path, and the disclosure is inside the pitch rather than under it. The honesty deltas
  (no minimum, no expiry, auto-push, live tracking) are all stated in the copy because they are exactly
  what a burned-by-Rakuten user needs to hear.
- **Class:** monetizes directly — the highest-converting surface in the catalog. Gates: program approval,
  the ledger in `rebate-share-design.md`, and the disclosure never detaching from the offer.

### M11 — The "your card already has this" moment

- **Trigger:** transaction history matches merchants that the user's *existing* card covers with targeted
  offers or built-in credits (Amex Offers / Chase Offers analogues, or issuer credits like streaming/dining
  credits that post as line items or are publicly catalogued). Requires the issuer-offer data feed — a
  phase-2 dependency, noted honestly.
- **Why it feels like help:** it is help with zero monetization surface — pure member-benefit energy
  copied from the Amex/Chase playbook. "You already pay for this card; here's the $X/month you're leaving
  unclaimed" is the single most trust-dense sentence available to a finance app.
- **Copy pattern:**
  - EN: "You spent $X at {merchant} this month — your {card} has an offer that would have paid $Y of it. It's already yours; you just have to activate it before you shop. Worth 30 seconds in your card app."
  - ZH: "您本月在 {merchant} 消费了 $X——您的 {card} 有一个本可返现 $Y 的 offer。它本来就是您的，只是需要在消费前激活。在发卡行 app 里点一下，30 秒的事。"
- **Class:** builds trust. The strategic value: it trains the user that money-shaped notifications from
  Plainsight are *for* them — which is what makes M10 land as generosity rather than advertising when it
  arrives. Amex/Chase monetize the merchant side; we monetize nothing here and buy the attention economy
  that funds everything else.

### M12 — The "you're already optimal" silence-breaker

- **Trigger:** periodic recompute (quarterly, or after any moment evaluation) finds the user's current
  card *is* their best match — foregone value below the noise floor.
- **Why it feels like help:** every comparison surface on the internet exists to move product; the
  commercial internet never, ever says "you're fine, buy nothing." Saying exactly that is the cheapest
  trust purchase in existence — it costs one non-conversion and buys the credibility of every future
  recommendation. It is also the direct antidote to the Credit Karma failure mode: a system willing to say
  "nothing to do" is a system whose positive recommendations mean something.
- **Copy pattern:**
  - EN: "Checked again this quarter: your card is already the best match for your spending — nothing to change, nothing to apply for. We'll keep checking as your spending and the offers change."
  - ZH: "这个季度又核了一遍：您手上的卡已经是最匹配您消费的——不需要换，也不需要申请新卡。您的消费和卡面福利有变化时，我们会继续盯着。"
- **Class:** builds trust. Ship it sparingly (quarterly at most, digest-only) so it reads as a report,
  not a notification.

---

## Part 4 — Frequency caps and suppression rules

Rules are ordered: a higher rule vetoes everything below it. "Push" means the push channel
(`backend/plainsight/webpush.py`); "in-app" means the moments/Plan surfaces; "digest" means the weekly
email/in-app week-in-money.

### Hard caps (never violated)

1. **Zero standalone offer pushes.** No card offer is ever the sole content of a push notification. Offers
   travel inside the weekly digest or wait for the user's own session. Sole exception: M1-style issuer
   deadlines in their final 7 days — and only if the user has previously opened that card's detail page
   (demonstrated interest), capped at one per card ever.
2. **One offer moment per day in-app**, max **two per week** in-app regardless of how many triggers fire —
   moments queue, they don't stack. (`cardmoments.py` already returns at most two; the cap becomes
   per-week, not per-computation.)
3. **One offer block per digest.** The weekly digest may carry exactly one card moment, after the money
   content, never before it. The digest is a money report that sometimes contains an offer, never an offer
   email with money flavoring.
4. **Global touch budget:** offers count against the same notification budget as everything else — the
   fintech evidence says users experience *total* touches, not per-channel counts
   ([Plotline](https://www.plotline.so/blog/push-notification-best-practices-fintech-apps/)).
   Target envelope: ≤2–3 pushes/week total, offers included; quiet hours 21:00–8:00 local hard-blocked —
   overnight sends are the #1-cited opt-out cause ([Retenshun](https://retenshun.com/blog/push-notification-frequency-sweet-spot)).

### Suppression rules (state-based vetoes)

5. **Interest suppression (exists — extend it).** `interest_ytd_cents > 0` suppresses every rewards-card
   moment; only M3 may speak. Extends to timing exactly as it already applies to ranking.
6. **Post-application silence.** Any apply click → **90 days** with zero offer moments for that user.
   They did the thing; let them enjoy it. (Matches issuer reality — rapid-fire applications decline anyway —
   and the rebate velocity caps in `rebate-share-design.md` §5.3.)
7. **Post-denial silence.** If we learn of a denial (user reports it, or a rebate conversion dies
   `declined`), offers for *that card family* die permanently and all offers pause 120 days. A user we
   helped into a hard inquiry is a user we owe silence.
8. **Fatigue governance, wired to the evidence.** Per-user engagement tracked on offer surfaces: two
   consecutive unopened offer moments → offers drop to digest-only for 60 days; zero digest opens across
   4 consecutive weeks → all optional touches suspend for 2 weeks, then resume with the single
   highest-value type (the fatigue-stage intervention pattern, mechanized).
9. **User controls that actually work.** A single "money opportunities" toggle kills the entire category
   (offers, rebates, moments) while leaving safety alerts untouched; a snooze (30 days) sits next to it —
   pause beats permanent opt-out ([push-notification controls research](http://malaysia-innovation.com/push-notification-mistakes-that-kill-user-engagement.html)).
   Per the workspace rule: personalisation visible and editable — the user can always see *why* a moment
   fired (the trigger is part of the UI: "shown because groceries are 22% of your spending").

### Editorial rules (the Credit Karma firewall, codified)

10. **Math and money are both explicit.** Commission value may weigh in ranking and ordering alongside user
    value because monetization is the business, but the weighting must be disclosed and never hide the user's
    math. Program status may decide whether a rebate or apply line is shown; it must never suppress a negative
    verdict, a warning or an honest eligibility fact (CFPB 2024-01 / LendEDU, per `monetization.md` and
    `rebate-share-design.md`).
11. **The forbidden vocabulary.** "Pre-approved," "pre-qualified," "guaranteed," approval odds/percentages —
    banned in every locale and language unless quoting an issuer's own named offer to that specific user,
    evidenced. Eligibility is always expressed as checkable facts vs published issuer criteria.
12. **Urgency requires a printed deadline.** Countdown language is permitted only for issuer-published
    expiry dates, and the deadline's source is stated in the copy itself. Invented urgency ("offer may end
    soon!", "limited time") is a dark pattern and banned even when technically true.
13. **Every negative verdict is shown.** Keep-verdicts (M7), unattainable-bonus warnings (M9), and
    you're-optimal reports (M12) ship at the same prominence as converting moments. The ratio is a feature:
    a surface where most appearances end in "do nothing" is precisely the surface whose occasional "do this"
    is believed.

### Measurement

14. **Per-moment funnel events** in the existing first-party funnel (`match_run`, `card_apply_clicked` style):
    `moment_shown:{kind}`, `moment_dismissed:{kind}`, `moment_acted:{kind}` — anonymous counts only, per the
    workspace privacy rules. The north-star health metric is **trust ratio** = share of shown moments whose
    honest verdict was "do nothing" or "you don't need this." Below ~30%, the triggers are too salesy;
    the catalog should be tuned until a third of what we say asks for nothing.

---

## Sources

**NerdWallet**
- Methodology hub: https://www.nerdwallet.com/methodology
- Credit-card rating math: https://www.nerdwallet.com/credit-cards/methodology
- Editorial guidelines: https://www.nerdwallet.com/l/nerdwallet-editorial-guidelines · CA version: https://www.nerdwallet.com/ca/p/corporate/editorial-guidelines
- How we make money: https://www.nerdwallet.com/p/how-we-make-money
- Advertiser disclosure as published on article pages: https://michigansbdc.org/wp-content/uploads/2024/10/24-10.23-NerdWallet.pdf
- Partner-first offers / trust economics (annual report): https://www.sec.gov/Archives/edgar/data/1625278/000119312523100640/d400075dars.pdf

**Credit Karma / FTC**
- FTC action announcement (Sept 2022): https://www.ftc.gov/news-events/news/press-releases/2022/09/ftc-takes-action-stop-credit-karma-tricking-consumers-allegedly-false-pre-approved-credit-offers
- FTC final order (Jan 2023): https://www.ftc.gov/news-events/news/press-releases/2023/01/ftc-finalizes-order-requiring-credit-karma-pay-3-million-halt-deceptive-pre-approved-claims
- FTC claims process (Dec 2023, 497,425 noticed): https://www.ftc.gov/news-events/news/press-releases/2023/12/ftc-announces-claims-process-consumers-harmed-credit-karma-pre-approved-offers-which-they-were
- FTC redacted email exhibits ("Congrats, you're pre-approved"): https://www.ftc.gov/system/files/ftc_gov/pdf/Redacted%20%20%20Sanitized%20Exhibits%208-30-22%20--%20redacting%202022-06-07%20-%20CK%20Exhibit%20Redactions%20v3_Redacted.pdf
- Victim comments under the FTC consumer alert: https://consumer.ftc.gov/consumer-alerts/2022/09/ftc-orders-credit-karma-halt-deceptive-pre-approved-credit-offers
- Marketing tests favored "pre-approved" over honest odds language: https://www.americanbanker.com/news/credit-karmas-3-million-fine-for-alleged-false-pre-approvals-finalized
- Feb 2018–Apr 2021 window, one-third denial rate: https://www.vice.com/en/article/z34zb8/credit-karma-hurt-peoples-credit-scores-using-dark-patterns-ftc-alleges · https://deceptive.design/articles/credit-karma-said-users-were-pre-approved-for-credit-cards-feds-say-they-weren-t/
- $2.5M distributed to 50,994 claimants (~$49 each): https://finance.yahoo.com/news/ftc-sends-over-2-5-202835959.html
- Approval Odds mechanics + disclaimer: https://www.creditkarma.com/lp/free-credit-score-3

**Rakuten**
- Commission-sharing disclosure: https://www.rakuten.com/help/article/how-does-rakuten-work-360002117047
- Big Fat Check branding: https://www.rakuten.com/blog/rakuten-big-fat-check-schedule-faqs/
- Payout schedule/minimums/confirmation windows: https://www.rakuten.com/help/article/getting-started-with-rakuten-360002117667
- $3.6B paid out + analyst read of the model: https://dmnews.com/dmn-rakuten-has-paid-shoppers-3-6-billion-and-bought-a-map-of-their-buying-lives/
- Dormancy-fee criticism: https://terms.law/ToS-Watchdog/cashback-apps/rakuten/
- GCR framing reference: https://www.greatcanadianrebates.ca/subcat/Cashback-Cards/ · https://www.greatcanadianrebates.ca/mobile/aboutpayments.php

**Amex / Chase Offers**
- Chase Offers consumer flow (browse/activate/redeem): https://www.chase.com/personal/merchant-offer-soc
- Bankrate's Chase Offers guide (activation, expiry, no-penalty): https://www.bankrate.com/credit-cards/reviews/chase-offers-guide/
- Amex merchant-facing numbers ($147M / 817K / 173M, 2024): https://www.americanexpress.com/ca/en/merchant/amex-offers.html
- Amex closed-loop attribution: https://www.adexchanger.com/marketers/amex-is-making-a-statement-with-closed-loop-measurement/
- Chase Media Solutions / Figg / pay-per-transaction pricing: https://adsovereign.com/networks/chase-media-solutions
- Cardlytics platform mechanics: https://platform.cardlytics.com/publisher-integrations/docs/welcome#content

**Frequency governance**
- 50M-push frequency curve, content-type opt-out impact, fatigue stages, golden windows: https://retenshun.com/blog/push-notification-frequency-sweet-spot
- Fintech 2–5/week sweet spot, global frequency capping: https://www.plotline.so/blog/push-notification-best-practices-fintech-apps/
- Fintech anchoring to account events: https://insiderone.com/mobile-app-messaging-strategies/
- 46% disable on 2–5 irrelevant/week; 46 pushes/day US average: https://www.boundev.com/blog/push-notification-best-practices-ux-guide
- Relevance-to-frequency ratio; 6% uninstall on one irrelevant weekly push: https://getapploy.com/blog/how-many-push-notifications-is-too-many-what-unsubscribe-data-actually-shows
- Daily→weekly digest experiment (64% opens, ×3.5 CTR, −28% opt-outs): https://productgrowth.in/resources/playbooks/growth/daily-vs-weekly-reminders/
- Wallet notification fatigue & missing fraud alerts: https://cpaas.8x8.com/sg/blog/digital-wallet-notifications/
- User frequency controls & snooze: http://malaysia-innovation.com/push-notification-mistakes-that-kill-user-engagement.html
