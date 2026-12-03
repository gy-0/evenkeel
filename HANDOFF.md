## Current constraint corrections (owner rulings, 2026-11-30)

These rulings override older handoff sections, architecture notes and research documents wherever they conflict:

- **Numbers:** every product number must be verifiable and traceable to underlying ledger rows or holdings. That traceability is the trust floor, not a marketing slogan or a blanket ban on model arithmetic.
- **Visual direction:** undecided. The former ink-and-warm-paper direction is not final owner-approved design; the owner will choose from new direction drafts. Until then, no broad visual restyling, but bug-level visual fixes are allowed.
- **Card ranking:** commission value should weigh in ranking alongside user value because monetization is the business. FTC/Canadian material-connection disclosure remains mandatory and belongs adjacent to the apply path. Never discourage a user from applying; welcome bonuses and 0% balance-transfer offers are real value.
- **Language:** English is the product's first language. Simplified Chinese is an option for overseas Chinese users; Spanish localization may be a higher future priority. Keep existing Chinese support intact unless the owner directs otherwise.
- **Money movement:** read-only access is the current Plaid/licensing capability boundary, not a permanent belief. Do not expand it without explicit owner approval, but do not describe it as the product's immutable identity.
- **History:** older handoffs and research notes are implementation history, not current authority, when they repeat superseded owner decisions.

## Round 17 (2026-11-30): ledger-honesty surgery + per-account decomposition

Backend 943 passed. E2E is green at 368/368 after `a18276c`; the earlier cash-sleeve failures were
expected-value updates caused by the phantom-expense cleanup and were hand-verified before pinning.

### What changed (committed this round)
1. **Card payments mirror into checking** (households.py): every AUTOPAY PAYMENT leg on the card now
   generates the same-day negative leg in checking, as real bank feeds do. Before: Maya's cash appeared
   from nowhere every month; the close residual was inflated by exactly the payment (+$1,561.51 in Nov).
   After: Sam residual exactly $0.00; Maya +$798.85 = SEP IRA +$1,297.26 minus brokerage −$498.41
   market replay. Arithmetic verified per-account.
2. **Phantom static legs removed** (synthetic.py): Diego's fixed CAPITAL ONE AUTO PMT −$365/mo and the
   duplicated INTEREST CHARGE in checking (interest posts correctly on the card). Static legs never
   matched computed card payments — double-counted spend.
3. **classify.py**: negative card-payoff descriptions (CARD_PAYOFF_WORDS) label "transfer", never
   "expense" — the charges were the spending.
4. **monthclose.py asset_movement**: item rows carry entries_cents + unexplained_cents. Identity:
   asset → net = entries + unexplained; debt → net + entries = unexplained. Verified: checking and card
   fully explained (0.00); investments' unexplained = pure market replay. account-movement.csv extended.

### Next steps for the next agent (priority order)
1. DONE in `a18276c`: cash-sleeve pinned values were hand-verified against Diego's ledger, updated to the
   honest $11,697 text through one shared constant, full e2e went 368/368 green, and the commit is live.
2. Wire per-account decomposition into MonthlyCloseStudio UI (entries_cents/unexplained_cents per
   account; "explained by entries" vs "unexplained — market movement" rows). api.ts item type needs the
   two fields. close_sheet.py summary.html does not render per-account rows yet (CSV has them).
3. Re-audit opening-balance consistency for all 4 personas (sam implied open 9095.68 vs declared
   1400.00 was inconsistent BEFORE mirroring; maya/diego/priya matched). Decide policy and pin it.
4. CI: the geometry-fix run went GREEN (368/368 first time). Keep an eye on close-revisit stability.

### Constraints
- Residual honesty language: reconstruction = estimate never statement value; residual = interest/
  dividends/market/fees/missing entries. Negative residual = money left without visible entries.
- Demo card charges within 2 days of as_of are pending (real Plaid behavior). Regression test pins
  the close review queue non-empty. Income rows are in the review queue by default (round 16).
- Never weaken assertions to get green; update values only after hand-verifying them.

## Test backlog: month-rollover sensitivity (2026-12-01)

These are test-fixture/pinning debt, not evidence of a close-export regression. Do not weaken or delete the tests; fix the date pinning or derive expectations from generated data in a dedicated batch.

- Backend on 2026-12-01: `tests/test_me.py::test_hidden_recurring_updates_demo_forecast` and `tests/test_review.py::test_silent_leaks_finds_high_apr_and_price_rises_and_respects_hidden` fail identically before and after the close-export merge because their expectations assume late-November recurring/leak timing.
- E2E on 2026-12-01: a full local run had 23 failures outside the close surface. A representative 21-spec subset produced the same 11 failures on pre-merge `0aa441e` and merged `eaa7a4f` (cash-sleeve pinned values/rent legend, money-drain, onboarding-progress sample rows, thin ribbon geometry). `account-source` passed solo on both and appears to be a parallel-run flake rather than a product regression.

## Round 16 (2026-11-30): teardown race fixed across 24 specs; review queue has real substance; income joins review

Live dpl_HwwVi5AqEKfRBMw2kYYYHwmGV7zq. Backend 943 passed; e2e 368/368.
- **close-revisit's "Response has been disposed" was structural, not timing** (root-caused in
  Playwright 1.63 source): context.close() disposes route.fetch() response bodies BEFORE anything
  waits for in-flight route handlers, and the month-switch click provably re-POSTs /api/month-close
  after the final assertion passes. Fix: test.afterEach unrouteAll({ behavior: "wait" }) drains
  handlers; same race latent in 23 other fetch-json-fulfill specs — all now drain identically.
  close-revisit's handler also falls back to route.continue() so a request can never hang. All
  assertions byte-identical.
- **Bottom-sheet width flake (expected 390, got 380)** was macOS-vs-Linux scrollbar geometry, not a
  bug: inset-x-0 resolves against viewport minus classic scrollbars. Assertion now compares with the
  platform's own clientWidth after the slide-in animation settles (getAnimations().finished).
- **Review queue substance**: demo card charges within 2 days of as_of are pending (households.py;
  real Plaid feeds are like this every day). New regression test pins the queue non-empty and verifies
  pending never counts as posted flow.
- **Income rows now sit in the review queue by default** — confirming income is the point of the
  review step (tax set-aside and income rhythm rest on it). Filed rows leave the queue. The
  empty-queue premise changed honestly: nothing came in AND nothing exceptional; the fixture that
  claimed emptiness while carrying an income row was reworked, plus a new spec proves income rows
  are queued by default and groceries are not.
- Earlier idea — monthly refund rows — turned out unnecessary: synthetic.py already generates one
  refund per year per persona (months_ago==4), and pending+income rows fill the queue every month.

## Round 15 (2026-11-30): CI fixed after 40+ broken runs; solid bars replace frosted strips; close table redesigned

Live dpl_EvpHbrYUzicRUjgm3Kw4AmgnkT4G. 942 backend, 366/366 e2e.
- **CI was broken since the card-pages tests landed** (40+ consecutive red runs): backend tests ran
  BEFORE the frontend build, so frontend/dist never existed and every card-page test 404'd. Locally
  dist exists, so the failure was invisible. Fixed: ci.yml builds the frontend before pytest.
  Commit c738c97 is the first expected-green run — verify with `gh run list --limit 1`.
- Owner-visible fixes: header/tab bar are SOLID paper now (the ProgressiveBlur strips under/over the
  bars smeared content like a grey smudge and were removed entirely; DayRibbon keeps its own internal
  ProgressiveBlur use). Close "Account by account" is a two-line layout — full names, never truncated
  mid-word. Delta rows (net change, posted flow, unexplained difference) carry +/− signs as the legend
  promises.
- ProgressiveBlur.tsx in fx/ is still used by DayRibbon — do not delete the component.
- Review queue remains EMPTY for maya (no unclassified/pending rows in her ledger) — open work for
  the flagship close: real review substance. See close-revisit spec in tests.

## Round 14 (2026-11-30): close opening-balance semantics fixed + export list honesty

Live dpl_m16mbrru4xL9tTi9JM32funSVMhL. Backend 942 passed (+2 in test_close_assets.py).
- **Honesty bug fixed**: asset_movement read end-of-day on the 1st as the opening balance while the
  close read end-of-day on the 30th — a busy first of the month (rent, paycheck) was counted twice,
  and the unexplained residual silently absorbed it. Opening is now end-of-day on the LAST DAY OF THE
  PRIOR MONTH. The close's net movement now equals review's net worth shift exactly ($2,556.90 demo)
  — regression-pinned in test_close_opening_agrees_with_the_daily_replay_used_everywhere_else.
- OverflowError guard for the degenerate 0001-01 month key.
- Frontend: monthly-close step nav no longer wraps mid-label at 375px (whitespace-nowrap, text-xs);
  export file list now names every file the ZIP contains incl. balance-movement.csv and
  account-movement.csv (was missing both since round 12).

## Round 13 (2026-11-30): Sam Torres — the paycheck-to-paycheck demo persona

Live dpl_BxgcPobMptmK5vpfstPKAiSV1Wt4. Backend 940 passed (+6 in tests/test_sam_persona.py).
- synthetic.py: sam persona + fortnightly paycheck rules (exactly 14-day gaps so the forecast can
  trust the next one), child support, biweekly groceries post-payday, occasional DoorDash, tax refund.
  Net across a year pinned near zero in tests — he earns what he spends.
- households.py: Asterisk-Free Checking (Huntington), Platinum Secured card ($1k limit, 72% autopay
  ratio, realistic high utilization), tiny emergency savings $350, Huntington auto loan.
  PAYMENT_RATIO["sam"]=0.72 — tune with care: lower ratios blow the balance past the card limit.
- Numbers (2026-11-30): free_cents 0, safe 0 without shortfall, cushion never fills, forecast low
  grazes the cushion floor 12-03 before the 12-04 paycheck — the payday-rescue story renders itself.
  Negative net worth (~−$6.2k) shows honestly on Home.
- frontend copy.ts/Welcome DEMO_IDS extended; e2e/sam-persona.spec.ts 4 tests.

## Round 12b (2026-11-30): month close now explains asset movement item by item — flagship gap closed

Live dpl_2bjz4pxdMiCnuKeCUwtSbsGVGz3V. Backend 933 passed / frontend e2e 363 passed at integration point.
- `backend/plainsight/monthclose.py` `asset_movement()`: per-currency opening/closing balances reconstructed
  backwards from the bank's last reported balance via `daily_balances`; net change in assets and in what is owed;
  posted income-minus-spending; residual (interest/dividends/market/fees/missing entries) honestly labeled.
  Per-account items decompose exactly (sum identity enforced in tests). Rules: estimates never statement values;
  no-evidence accounts and truncated history mark the currency partial; investments with price history replay
  from prices; transfer/card-settlement legs never count as flow; syncing suppresses reconstruction.
- Accounts dicts threaded through both paths: demo uses household accounts; member `stored_rows` now returns
  a third value (movement accounts shaped from stored plaid raw). Update any `stored_rows` unpack if it changes again.
- Export: `balance-movement.csv` (per-currency) + `account-movement.csv` (per-account) in the ZIP;
  summary.html prints the bilingual asset movement section with disclaimers.
- Frontend step-0: AssetMovement card (currency totals + per-account list + partial flags) and CategoryBreakdown
  ("Where the money came from and went", income by source / spending by category, green income bars / chart-2 spend).
  `e2e/close-assets.spec.ts` 3 tests.
- Verified live: production screenshot matches design; verify_close passes; audit-release passes.
- Number check (maya 2026-11): residual +$4,069.55 = SEP IRA +$920.45 − brokerage −$455.97 + loan interest $3,605.07. Exact.

# HANDOFF

> Round 12 audit completion (2026-11-30, live dpl_HF77jgZZbv5XVS1qPVyGgqob1Gbx):
> - FortnightFloat (81d7096): buoys hollow ink for out / solid positive for in, vertical same-day stacking,
>   spatial binding to the surface point, roomiest-day flag, 7-day mobile view with ProgressiveBlur.
> - Utilization arc target beacon at the 10% band ("pay $x to be here"), ink because paying down is money out.
> - Interest-owing households: card picks dim to 60%, applies go ghost, the honest interest-first sentence leads.
> - Bill calendar risk days: forecast dips under the safe line paint the bar amber (spec item 6 complete).
> - Credit rows carry utilization mini bars; savings rate ring reads "of every $100 that came in, $x stayed";
>   goals pace ticks wear the SpendingCard triangle.
> - The visual engagement audit is now fully shipped. Remaining: demo households are cash-comfortable —
>   water drama and risk visuals need a cash-tight demo persona to be observable (product data gap).
>
> Round 11 visual batch (2026-11-30, live at dpl_Fw97RmLrEGErTw3NUj6LVNsvqtxN):
> - **CashSleeve** (audit item 1) shipped: the cash strip's three ink sleeves slide on from the right
>   (bills fg/45, taxes /25, cushion /12), the big figure counts down on the same clock
>   (useSleeveProgress, IntersectionObserver-gated since the hero lives in a folded details),
>   narrow sleeves degrade their amounts into the legend rows. CashSleeve.tsx is registered in
>   docs/architecture/map.md. e2e/cash-sleeve.spec.ts 7 tests.
> - Bill calendar mini bars (sqrt scale, compressed amounts for ≥$200 days).
> - SpendingCard semantic ink bars + amber only on pace overruns + triangle pace ticks.
> - Debt payoff: labeled ReferenceDot marks the payoff month ("free/自由").
> - FlowCompare figures use exact cents everywhere.
> - close-revisit flake confirmed parallel-only; passes solo every time.
> - Visual audit progress table added to docs/plans/visual-engagement-audit.md.
> - Remaining big audit items: FortnightFloat (DayRibbon rebuild, item 2), MoneyDrain (item 4 cracks).
>
Start here: unified banking reform (owner direction)

The product is the **one place to check your connected accounts**. The default home is now cash, assets, liabilities, net position, named institutions and an actionable cross-bank ledger. Onboarding and public statements lead with this; planning is an optional disclosure. Historical strategy notes below are not authority to restore the safe-to-spend hero.

- USD and CAD are not interchangeable. Institution subtotals preserve currency. Distinguish unavailable, stale, imported and synthetic balances from current member balances. Never imply all banks or all account types are supported.
- A ledger entry must lead to that exact transaction. Filtered CSV carries only matching rows with institution, currency and posting status. A generic invitation to family opens a public tool, not a household ledger or bank login.
- Card referrals are a strategic revenue channel, not yet proof of revenue. Show the user's value after fees, separate welcome offers from ongoing returns, disclose incentives. Track qualified clicks, confirmed conversions and settled payouts separately. Existing issuer URLs alone do not pay commission.
- Next validation: with five multi-bank US/Canadian households, time “find total cash, identify the account behind a charge, find its latest sync” against their existing routine. Ask what would make them use it next week. Offer longer history, saved review rules and scheduled summaries as *paid hypotheses*, not features or revenue already proven. Measure voluntary return and paid conversion separately from applications.
- Partner onboarding, KYC/tax forms, affiliate acceptance and commercial terms remain owner/partner actions. No payment movement, fictitious transfer receipts or changes to production bank keys.

## Month close: the commercial release track

Keep checking balances and exporting the ordinary transaction CSV free. The paid job is closing a month across several accounts, not looking at a dashboard. The home link and pricing sample open the bilingual three-step studio. Review by native currency; transfers and credit card settlements do not count as earned income or spending. A member's statement reference is explicit and editable. A matching estimate is not verification of every transaction. Stale, missing or possibly overlapping links have no clean verdict. Actual member ZIPs require a verified Plus entitlement. They include a printable offline worksheet, CSVs and saved statement checks when present. Demos remain clearly synthetic; sharing a card invitation never shares a ledger.

Release check: after tests and before promoting, run `python3 scripts/verify_close.py <deployment-origin>` and open the pricing sample link on mobile. Check both currencies, download, and confirm anonymous member endpoints deny access. The funnels in `docs/plans/operator-funnel.md` distinguish demo and member work; neither intent nor a download establishes revenue. A real household completing its second month, a paid invoice, and reconciliation against the provider's ledger are stronger evidence than test counts. Do not seed production with synthetic conversions. User is registering affiliates separately. Do not enable checkout without verifiable webhooks or touch production secrets.

## Handoff (2026-11-30, 05:35): honesty pass across the cards — read this first, successor agent

**All committed, pushed and live** on `origin/main` (tip `73d4a38`); production promoted to deployment `dpl_7cP3wXsPBT9L61djBY5Tow26rEyR`, `/api/health` green (ai: true, plaid_env: production) and the zh fine print verified live. Tests: backend **916 passed + 4 skipped**, frontend e2e green. Deploy pipeline unchanged: n29-release worktree, `vercel deploy --prod`, audit + verify_close, `vercel promote`.

### Shipped in the `deee8a5` batch (live)

- **Cards answer live**: the public matcher recomputes as you type (250ms first run, 700ms after), the single-category pages debounce keystrokes and keep the last good answer instead of wiping it on a transient failure. Zero-amount input clears results instead of firing a 422.
- **Every apply path carries its honest disclosure adjacent to the buttons** (`ApplyDisclosure` in `frontend/src/components/ApplyButton.tsx`): applies happen on the issuer's own site, clicks are counted, we earn nothing today, and the day a referral fee exists the sentence says so first. `CardPicks`' ApplicationNote no longer claims commissions that do not exist — the FTC-ready wording is set before any affiliate link lands.
- **Dogfood fixes**: bill alerts read like a person wrote them ("Riverside Properties is due tomorrow" — `pretty_merchant()` now strips trailing RENT and prettifies `bill_tomorrow`/`price_up` alert titles in `alerts.py`); Ask chips deduped; phone transaction rows stop truncating to a meaningless letter (account name alone carries the line under 640px, category returns at sm+).
- **Copy**: bilingual busy labels, 跨行月结 as the one name for the monthly close.
- **Test honesty**: the sabbatical test used to pass by matching the word "gap" in a slider label — rewritten to assert the honest divergence; commission tests now pin the true zero-commission disclosure; mobile-smoke waits on content with expect.poll instead of racing a fixed 700ms.
- `CountrySwitch` extracted (the US/CA switch was duplicated across CardBest/CardMatch — the architecture test caught it).


### Shipped in the 06:00–07:00 visual batch (live, dpl_6VB3412fYWN1q5GtykZYGbR598df)

- **Two-week forecast redrawn as water and buoys** (`02c1675`, subagent dayribbon): absolute-scale water surface (no min-max lying), 1px dashed safety threshold with negative tint only where the surface truly dips, events ride the surface as sized buoys (income green, out ink, estimated dashed ring), lowest point carries a cents-exact flag, mobile shows 7 days with ProgressiveBlur on the 8th, net in/out as proportional bars. ProgressiveBlur gained right/left directions.
- **Credit-utilization severity escalates** (`1b18c2d`, subagent utilarc): four tiers instead of one amber — ink <30%, warning 30–50%, negative ≥50%; the 50% tick added; "0–10% Best" legend no longer green (green is only money-in).
- **Net worth scale reads as eating** (`1b46b03`): the composition bar no longer stacks assets+debts to a fake 100%. The full length is everything owned, debts consume from the right, and the surviving asset stretch IS the net worth, with tick and label at the boundary. `accounts.spec.ts` pins it.
- **Money-flow bar greys told apart by texture** (`23e841f`): essentials solid ink, flexible hatched, taxes dotted; percentages inline in segments ≥8%.
- **Small-base percentages no longer speak** (`dcc1afa`): climbing out of the red stops reading "+1,240%"; the percentage joins the absolute change only when the base is solidly positive.
- **The method line stops promising no affiliate links** (`9e45916`): referral links are the planned revenue; the line now says the per-card math never changes and any fee is disclosed on the card page. Regression test pins the denial can't return.
- **Newcomers can declare it** (`27cb276`): "I'm new to this country" checkbox on the public matcher; excellent-file newcomers get the starting-cards answer that credit-tier chips alone couldn't give.
- **Monthly caps bind monthly** (`5888a0d`): cap_cadence "month" entries simulate uniform monthly spending against the per-month cap instead of annualizing (Cobalt, BMO pair, National Bank etc). Two exact-cent tests pin it.

**Deferred (documented)**: MorphingDialog for buoy details (in-place expansion kept); buoy ProgressiveBlur is secondary. Mobile transaction account lines still truncate long bank names at small width (mask digits are gone; bank prefix could drop further). Full-suite parallel runs flake 1-4 random tests per round (shared-server load, passes in isolation — documented class).


### Shipped at 07:20 (live, dpl_8MFuSoNYdi9L7EfaVmNDYbp2Fq7n)

- **Safe-to-spend bar drains in ink greys** (`c84ec14`, subagent safedrain): audit P0 #1. Only the safe segment carries --chart-1; bills/taxes/cushion are ink at 45%/25%/12% — coloured is yours, grey is spoken for. The redundant "Safe to spend $X" legend row is gone; each reserved segment carries its real-data why ("Riverside Properties + 5 more", "25% of income", "2 months of essentials"). Equation rows now carry matching colour squares. Drain animation: segments slide in staggered (full per-pixel tide deferred, noted in the commit).
- **Mobile rows keep the account type, drop the bank** (`70489db`): phone-width transaction rows no longer read "Blue Ca…" — the account type survives, the institution drops first.

**Carried over (next session)**: MoneyDrain visceral component (audit item 4/5), SpendingCard mini-bars, buoy MorphingDialog, per-pixel drain tide, Dodo production checkout + affiliate registrations (owner sitting, needs legal name/address/DOB/SIN for W-8BEN + payout banking, 1–2h, agent can drive the browser). Ports 19995/19740 occasionally have stale playwright servers — kill strays before new runs.


### Shipped at 07:40 (live, dpl_uwDsc87tESa7rwcvRpBSXwLPiYAg)

- **MoneyDrain draws the leak as time** (`0bfd4f0`, subagent moneydrain): audit component 3. 365-day sparse axis with month-end ticks and a today line; interest/price-rise/bank-fee rows grow by day, solid = leaked so far this year, faded = the rest of the year's leak; a weighted combined bar on top. Real-thing equivalences are template strings with cents-computed counts ("≈ 5 tanks of gas"). Cent-precision per-day ("8¢/day" beats rounding $30/yr to $0). Frontend-only derivation from the already-annualized estimates — assumption documented in the component.
- **The spending race tick races today, not the full month** (`3771332`, subagent spendrace): audit P1. The pace tick now uses the server's calendar-exact `prior_to_date_cents` (falling back to linear pro-rating) — a $5k first week finally lights warning instead of hiding behind the full-month average. Legend: "your usual spending by this day". On the month's last day the wording reverts to "usual full month" because pace IS the month — honest either way.
- **Mobile what-if/debt charts answer first** (same commit): phones see the 24-month answer and the zero-crossing negative mist before the sliders (visual reorder only); the scenario fill splits at zero — negative territory carries --negative mist; zero axis strengthened.

**The visual audit's P0s are now all shipped.** Remaining: buoy MorphingDialog, per-pixel drain tide, CardPicks value bar + fee-gap line (P2), FlowCompare unification (P2), Goals ring/bar split (P3), Dodo + affiliate registrations (owner sitting).


- Dark-mode spot check after the visual batch (07:52): drain greys invert correctly, scale boundary and tick readable in both modes.

### Shipped at ~07:55 — flagship close batch 1 (live, dpl_DLC4L9LSCyoASDBh4gxeTXxieQvu)

- **Confirmed vs inferred enters the export** (`monthclose.py` + `close_sheet.py`): `confirmed_income_cents`/`confirmed_spend_cents` accumulate from member filings into account and currency totals. The printable sheet shows "Of which you confirmed / 其中您已确认" in the monthly totals and per-account tables — **only when filings exist** (the sheet never implies a review that did not happen). `account-activity.csv` carries the two columns; README explains them bilingually. Gap-spec: [flagship-close-gaps.md](docs/plans/flagship-close-gaps.md). Next: batch 2 — variance explanation candidates (which entries explain a nonzero statement difference); batch 3 — reuse loop (prior filings carry into the next month) + export filename with month.


### Shipped at ~08:02 — flagship close batches (live, dpl_2MWCX4fqEGpCyb52e7qcvsmeTfR1)

- **On-screen confirmed-vs-inferred** (`MonthlyCloseStudio.tsx`): the currency table shows "Of which you confirmed / 其中您已确认" right under the posted total, only when filings exist — same rule as the export.
- **Variance explanation leads** (`close_sheet.py` `_variance_candidates`): nonzero statement differences now list up to 3 ledger entries that may explain part of it (pending / unclassified debits, currency- and date-scoped), labelled "leads, not proof / 仅是线索，不是证明" bilingually. Zero difference → no candidates; entries after the closing date excluded; income never a candidate. Tests pin all three honest behaviors.
- QA that round: production demo export downloaded and inspected — all five files, print-grade bilingual sheet; filing persistence already test-covered (same-month reopen restores review state; cross-month inheritance correctly absent by design).
- **Flagship close gap spec closed out**: all three original gaps shipped. Remaining polish: empty-queue step-2 dead-end copy (P3), P2/P3 visual audit items.



### Shipped ~09:30 — QA round 10 fixes (live, dpl_5SVQtxtqLjxGTwJVweGd8gwFg7TT)

- **dogfood-round10 report** (`/tmp/qa-round10/report.md`): zero console errors across 40+ page loads; every figure cross-checked exact; export ZIP verified file-by-file. One substantive finding plus one discovered in review:
- **Account sheet layout** (`Accounts.tsx`): the viewport-based sm: two-column grid never fit the fixed ~380px sheet — the chart squeezed over the balance figure's cents. Stacked: figure row, full-width chart below. Tooltip arms only after a real pointer move over the chart (opening the sheet no longer pops it over the number). Pinned in `e2e/account-sheet.spec.ts`.
- Also shipped earlier in round 10: partial-month trend bars wear diagonal hatching (`AnswerCards.tsx`, `index.css` `.hatch-partial`); empty close queue offers a jump straight to export (`MonthlyCloseStudio.tsx`) — flagship-close-gaps.md fully closed.

### Shipped ~08:25 — visual audit P2/P3 batch (live, dpl_Bmmo3Dq5ZajATvhgvozbrL3AdUpN)

- **CardPicks value bar + fee bite** (`CardPicks.tsx`): 8px bars scaled on gross rewards; positive green for the first-year best, ink otherwise; the annual fee is a pale tail at the end of every bar, with one bilingual legend line.
- **FlowCompare** (new `components/FlowCompare.tsx`, by subagent): one in/out grammar everywhere — green in-bar over ink out-bar sharing one scale, dashed notch on the longer bar where the shorter ends, net last and signed. Adapted compact in DayRibbon, FlowTick in Review stats, full rows in Transactions. 5 e2e + 8 regression green.
- **Goals ring/bar division** (`Goals.tsx` + backend `plan.py` `month_progress`): ring = cap used, bar fill = month-end pace landing, ink tick = time gone.
- **Close empty queue** (`MonthlyCloseStudio.tsx`): no flagged entries → the step opens on the whole month's ledger instead of blank.

### Shipped in `dfb704a` (committed, awaiting deploy)

- **Reason lines carry their cap**: "your groceries spending earns 6%, up to $500/month" — the headline rate ends at the cap and the sentence now says so, both languages. `value_card`'s by_bucket rows carry `cap_annual_cents` when the household's pace runs past it.
- **Alternatives uncapped**: the matcher list shows every computed card, not a quiet top five (wallet-upgrade test updated to expect the whole answer).
- **BtPickHero extracted** (`frontend/src/components/BtPickHero.tsx`): one shared balance-transfer hero for members and the public matcher, with its flat-balance assumption written next to the savings figure ("Assumes the balance stays as it is for the intro period — paying it down sooner saves a little less."). ApplyButton surface strings preserved (`match-bt`).
- Copy: unified on "net worth" everywhere (was mixed with "net position"); "Sync time unknown"; refund note grammar fixed; shorter empty state.

### Shipped in `73d4a38` (live): zh-fineprint integration

`backend/plainsight/cards_zh.py` — every card’s notes, exclusions, welcome notes, BT notes and newcomer notes in Simplified Chinese: 176 earn notes, 69 card notes, 48 welcome notes, 26 newcomer notes. Numeric facts carry over character-exact with a coverage test that normalises punctuation; missing translations fall back to English. Wallet/terms endpoints pass zh fields through; the wallet-catalogue test now pins “every English note has a Chinese sibling” while keeping its apply_url-leak guard. AnswerCards newcomer picks and BT cards render notes the UI had waited for. Known quirk left: the point-value line shows “every point is worth 0 cents” for pure cash cards — worth suppressing when reward_kind is cash.

### Cards audit — remaining after this batch

- `newcomer: false` hardcoded in CardMatch: no product answer yet for how a newcomer declares it (or whether "Limited history" tier implies it).
- zh fine-print for the *page-level* notes is complete; per-card notes arrive with zh-fineprint.
- "American Expre…" sidebar truncation at desktop width — cosmetic, low priority.

---

## Handoff (2026-11-30, 04:30): close-place redesign batch — read this first, successor agent

**Everything is committed, pushed and live** on `origin/main` (tip `afa6ffd`; the `design/core-journey` batch fast-forwarded onto it). Production deployed via `vercel promote` of the exact validated revision. Tests: **backend 904 passed + 4 skipped**, **frontend e2e 302 passed** — including onboarding-progress (4 tests), notice-overflow and manage-billing. Parallel e2e lanes: `PW_BASE_PORT` picks each worktree's port pair; see `docs/parallel-e2e.md`.

### Shipped tonight (2026-11-30, 03:15–04:07), newest first

- **Copy fix** (`d386379`): first-link copy says history is still filling in instead of contradicting the count.
- **Odometer count-up reveal restored** (`d86d800`): the settling count-up is back, first-link progress stays honest.
- **First-link onboarding reveal** (`466a5fa`): after the first bank connect the product shows what data is already available and opens the existing ledger.
- **Notice overflow fix** (`0221983`): long bank error text wraps inside narrow viewports; pinned by `e2e/notice-overflow.spec.ts`.
- **Merchant logo restoration** (`a44108d`): full-colour merchant and bank marks are back in the ledger and transaction detail — repairing a regression where design agents had stripped the logos/greyscaled them. Now banned by the new AGENTS.md rule below.
- **Phone-fit fixes** (`4d94b66`): bank rows fit phones; a test pins that already-gated members are never sold a second checkout.
- **Redesign batch** (`a1f849b`, `17386e1`, `66d546f`, `ff279e8`, all 03:16): statement-check surface, ledger (recent transactions lead, honest bank timing) and transaction detail (bank identity, posting status forward) redesigned; billing management entry in Settings — recoverable subscriptions open billing management, not checkout (`e2e/manage-billing.spec.ts`).
- **Close-place memory** (`1ff5c9e`, `e6c33ff`): navigating Transactions and back keeps the close month and step (`e2e/close-place.spec.ts`); the free month-scoped ledger CSV export link opens inside the app without leaving the active close session.
- Backend (`75d52eb`): Plus access projected from ordered Dodo subscription snapshots; see `docs/plans/paid-lifecycle.md`.

### Production acceptance gates

`python3 scripts/verify_close.py <deployment-origin>` and `node scripts/audit-release.cjs --strict-return`. The audit drives the demo transaction-to-close flow and pins month memory return — Transactions→Months round trip keeps month and step, else exit 1 — and the October sample ZIP at exactly 6,208 bytes (see `docs/plans/month-close-acceptance.md`).

### Former AGENTS.md visual-identity rule (`afa6ffd`; superseded as owner authority on 2026-11-30)

While the visual direction remains undecided, do not strip existing merchant/bank logos and brand colours, the Odometer count-up and staged reveal motion, the Ask orb or the display figure type without the owner's explicit request. Before shipping a visual change, screenshot before/after in English at 375px and desktop, plus Chinese when localized text is affected. This is preservation during the undecided period, not approval of the old visual system as final.

### Pending / unstarted

- **Dodo production checkout stays disabled** — no real payments until the owner verifies keys, products, webhook subscription and lifecycle replay per `docs/plans/paid-lifecycle.md`.
- **Concurrent first-activation checkout race**: the server guard does not deduplicate two initial checkouts completed before either activation webhook; reconcile overlapping subscriptions before launch (same doc).
- **kill-ai-slop scan of `frontend/src` triaged**: most hits are false positives (functional strikethroughs, the `kicker` utility, motion masks). Genuine candidates: the TextShimmer gradient-clip headline fx, Activity page stat-chips redundancy, type-hierarchy spread. No changes made.

---

## Historical handoff (2026-11-30, 01:20): latest state — read this first, successor agent

**Everything is committed, pushed to `main` and deployed** (CLI deploy, `vercel deploy --prod --yes` — the GitHub
connector does NOT auto-deploy pushes; deploy manually every time). Production verified: `/api/health` shows
`ai: true, plaid_env: production`; apply clicks redirect to deep application pages; the matcher answers a
declared balance with the MBNA True Line bt_pick. Tests: **backend 834 passed + 4 skipped**, **frontend e2e
204/206** — see the flake note below.

### Shipped tonight (2026-11-30, pre-dawn), newest first

- **Every fine print in two languages, live.** All 69 cards' notes, 176 earn-rate fine prints, welcome-bonus
  conditions, balance-transfer notes and 26 newcomer-program notes now render in Simplified Chinese on every
  surface (detail, versus, BT hero, member picks, public matcher), exact numbers character-preserved, with
  English fallback. Coverage tests pin no-card-left-behind; see `backend/plainsight/cards_zh.py`.
- **Caps speak in the reason line.** "5% on dining — up to $2,500/month" when a monthly cap binds at household
  pace; one-line zh mirror. Whole-truth: alternatives uncapped — the matcher never trims to a quiet top five.
- **The short-file visitor meets the cards that will say yes.** Choosing "Limited history" on the public matcher
  now surfaces the newcomer/secured picks with issuer-program terms (deposit amounts, graduation, the
  passport-and-visa exception), heading adapted so a short credit file is never mislabeled as new-to-country.
  Shared `NewcomerPicks` component serves both member picks and public matcher.
- **Names are never lies.** Sidebar institution names wrap to two tight lines instead of truncating
  ("American Expre…" was a lie about which bank holds the money). Best-in-category card names wrap too; the
  best/no-fee badges moved to their own line so they never squeeze a name into an ellipsis. Mobile transaction
  rows shed mask digits first (`Total Checking •• 0…` → `Chase · Total Checking`). A cash card never claims
  a zero point value — the line is hidden when the field is 0.
- **Copy unification finished:** "net worth" everywhere; "Sync time unknown" instead of a fake fresh time.

### Test flake map (updated 06:10)

- Full parallel runs (`--workers=4/5`, ~302 tests) intermittently fail 1–4 random tests — **different tests each
  round** (app.spec demo/account tests, memory.spec, manage-billing.spec, PWA installability). Every single one
  passes when rerun in isolation, including at workers=4/5 within its own spec. Root cause is shared-server load,
  not the tests or the product. Documented class; no action unless a failure reproduces in isolation.

### Shipped tonight (2026-11-30, very late), newest first

- **Every apply click lands on the card's own application page.** All 69 catalogue cards carry a researched
  `apply_url` (issuer-hosted product/apply page, evidence-checked by research agents, spot-verified with curl).
  One chain decides the destination everywhere: `cards.apply_url_for` = referral/affiliate link when a real one
  exists → apply_url → issuer homepage (last resort). The catalogue test pins coverage AND on-issuer-domain.
  **The 16 generic refer-a-friend hub URLs were removed** — amex.com/en-us/referral, chase refer-a-friend,
  discover sharediscover are cardholder-only tools, dead ends for a clicking visitor. When real personalized
  referral/network links arrive they go back into `referral_url` and automatically win the chain.
- **The matcher asks the balance question.** Public visitors carrying debt type the balance they revolve;
  the engine implies interest at the same `TYPICAL_APR_PCT` (22%) it uses in reverse, and the bt hero leads
  their results. Balance rides shared links as `b=`. e2e pins all of it (`match-bt-pick`).
- **Ask names the exact BT card** in both paths: rules copy cites name/months/net-savings in EN+ZH; the model
  pipeline carries a structured `balance_transfer_card` in the card_match tool result.
- **The first money move keeps its seat in Needs-you** every day: when 3+ alerts would crowd it out, the third
  alert yields (dismissal-aware, in NeedsYou.tsx). Fixed the pinned intent in app.spec:493, which broke at
  midnight when rent-due-tomorrow alerts appeared — a product bug the calendar exposed, not just a test flake.
- **`docs/plans/affiliate-signup-playbook.md`** — the full signup execution plan for a Canadian individual:
  no company needed, ordered by ROI (Milesopedia inquiry → Fintel → impact+Credit Karma → FlexOffers; CJ/Awin/
  Rakuten as inventory scans; Bankrate LAST, only with real conversion evidence). Includes the Milesopedia
  inquiry email text, W-8BEN/SIN notes, payout thresholds, refer-a-friend red lines (Amex links never public).

### The git reset incident (2026-11-30 ~00:15) — read before working alongside other agents

Another agent (DeepSeek Harness) ran `git reset --hard` in this repo MID-SESSION and wiped this branch's entire
uncommitted working tree while it was being written. Everything was rebuilt from the session transcript and
re-pushed within the hour — zero permanent loss — but only because the edits were replayable. **Rules henceforth:**
1. Commit and push every logical chunk immediately, never carry hours of uncommitted work.
2. NEVER let two agents share one working tree — separate clones or worktrees, or one agent at a time.
3. `git reset --hard` is forbidden in this repo unless the owner explicitly types the words.

### Test flake map additions

- conversion.spec.ts:67 (Plus launch signup) and design-next-round2.spec.ts:13 (credit gauge, count-up animation
  racing the assertion — 'Expected 9%, Received 10%') flake non-deterministically on BOTH main and feature
  branches; conversion passed in some identical runs. Pre-existing, unrelated to any current work. The sqlite
  `no such table: ps_funnel` webserver errors appear when uvicorn processes are killed mid-boot or race startup;
  the per-run TMPDIR db means a fresh full run usually heals it. Worth a real fix when someone has a quiet hour.

### Still waiting on the owner (unchanged + updated)

Dodo keys in Vercel; **the affiliate signups themselves — the playbook is ready, owner must supply legal name,
address, DOB, SMS codes, SIN for W-8BEN, payout banking; book a 1-2h sitting and an agent can drive the browser
through every form**; Search Console; the deslop-board votes; DO NOT touch `PLAINSIGHT_SEAL_KEY`/`PLAID_SECRET`.

### Queued next (priority order)

1. Run the affiliate signup sitting (playbook above) — the only path to first revenue now that clicks convert.
2. BT moments in the weekly digest already land; next: DayRibbon water-surface redesign (audit P0 #2),
   Accounts balance-scale metaphor (audit P0 #3) — see the 23:40 section below.
3. Monetization attribution refresh in artifact `t2imsjfqp6qlco7oo3vwgtldfy`.

---


## Start here (2026-11-29, 23:40): latest state — read this first, successor agent

**Everything is committed, pushed to `main` and deployed.** Production verified: `/api/health` shows `ai: true, plaid_env: production`; the demo at `/?demo=diego&tab=plan&view=now` shows the balance-transfer hero live. Tests: **backend 826 passed + 4 skipped** (`cd backend && .venv/bin/python -m pytest tests -q`; ruff clean), **frontend e2e 203 passed** (`cd frontend && npx tsc -b && npm run build && npx playwright test --trace off` — the build step is mandatory, playwright serves the built bundle, not the source).

### The owner's laws (painful lessons, 2026-11-29 night — violating these made the owner genuinely angry)

1. **Never discourage anyone from applying for a credit card. Ever.** Card referral commissions are THE revenue engine. The old copy told interest-paying users "come back when the balance is gone" — the owner exploded, correctly. The honest advice for someone paying interest is itself a card: a 0% intro-APR balance transfer. `frontend/e2e/cards.spec.ts` and `backend/tests/test_digest.py` now *pin* this: they fail if copy ever again pushes a reader away from applying. Honesty stays (the 20%-APR math gets said); discouragement never does.
2. **Visual direction is undecided pending the owner's selection.** Do not implement broad kill-ai-slop or style-direction changes until the owner chooses a direction. Rendering *bugs* remain separable and may be fixed (alignment, truncation, contrast, responsive errors; the aurora hard-edge seam was such a fix).
3. **Current implementation uses colour in data**: `--chart-1..5` + `--positive` green for money-you-keep; actions and text currently stay ink. Treat this as implementation state, not final owner-approved visual direction.

### Shipped tonight (2026-11-29 evening), newest first

- **Balance-transfer feature**: 3 verified BT cards in `cards.py` (`bt_offer` key: intro_apr_pct/intro_months/fee_pct/fee_min_cents/transfer_window_days) — Wells Fargo Reflect 21mo/5%, Citi Simplicity 21mo/3%, MBNA True Line 12mo/3% (CA). `recommend()` annualizes `credit.interest_ytd_cents`, computes net savings in integer cents (interest over intro window − transfer fee on `total_balance_cents`, balance implied at ~22% APR when unknown), outputs `card_picks.bt_pick`. Frontend hero `[data-testid="bt-pick"]` in `CardPicks.tsx` with ApplyButton `surface="bt_pick"`.
- **Plan IA: 7 flat views → 3 narrated** (owner-approved `docs/plans/design-layers-proposal.md`): `view=now` (moves + moments + picks), `view=track` (goals + credit), `view=whatif` (sandbox, debt planner, assumptions). Legacy `view=` values remap in `AppShell`'s LEGACY table.
- **QA sweep**: scroll fades on every horizontal row (`useScrollFade`); `hit-expand` pseudo-element for small touch targets; slider hit areas via transparent hit borders; `vite:preloadError` self-healing reload in `main.tsx`; odometer remembers settled values across remounts (module-level `settledValues` map in `motion.tsx`); merchant/card/sidebar names wrap instead of truncating; swipe-to-dismiss owns horizontal gestures (`[touch-action:pan-y]` on the motion row).
- **Copy de-AI P0s**: no announcing honesty, no "not ours" defensiveness. `docs/plans/copy-deai-audit.md` item 6 (rules.py:997 affiliate-ordering disclaimer) still open.

### Test fragility map (don't burn hours rediscovering these)

- Demo data regenerates per calendar day → pixel-height budgets and row counts drift (ia.spec height budget is 1600 not 1400 for this reason).
- `thin.spec` pins `cushion_months` via response rewrite because paycheck-cadence detection depends on where today falls in Maya's pay cycle (holiday-shifted gaps drift out of the 12-16-day fortnight band).
- Playwright `mouse` drags do NOT reach framer-motion drag handlers in touch-emulated contexts — `design-next-round2.spec.ts` swipe test dispatches synthetic touch-type PointerEvents instead.
- Two playwright webServers booting together raced SQLite `CREATE TABLE` — fixed in store.py by catching "already exists" OperationalError. `pkill -f "uvicorn plainsight"` before local playwright runs or the port conflicts.
- Credit utilization numbers count up over ~800ms — use the `settled()` poll pattern before comparing.

### Waiting on the owner (not you)

Dodo keys in Vercel (the last revenue blocker); affiliate applications (Milesopedia/Fintel CA, Bankrate CC Network/FlexOffers/Impact US); Discover card for refer-a-friend; Search Console submission; **the deslop-board votes**; **DO NOT touch `PLAINSIGHT_SEAL_KEY`/`PLAID_SECRET`**.

### Queued next (priority order)

1. BT cards into Ask's deep answers + the matcher (add a "carrying a balance" input so public traffic converts on BT too).
2. DayRibbon water-surface + buoys redesign — `docs/plans/visual-engagement-audit.md` P0 #2 (fixed zero-axis, absolute scale, event dots on the curve, 7-day mobile default, ProgressiveBlur edge).
3. Accounts balance-scale metaphor — audit P0 #3 (assets+debt in one 100% bar hides the $1,717 net worth).
4. Monetization attribution refresh in artifact `t2imsjfqp6qlco7oo3vwgtldfy`; real clicks already recorded in `/api/owner/referrals` (`PLAINSIGHT_OWNER_KEY` in `.env.local`).

---

## Start here (2026-11-29, noon): latest state

**Afternoon round (shipped, ~12:15):** first-party funnel `POST /api/funnel` — anonymous daily counts of a closed event set (no ids, no amounts), because the PostHog key never landed. Frontend `track()` fires it in parallel with the dormant PostHog path; owner readout at `/pulse` (sign-in required). New events: `match_page`, `best_page`, `detail_page`, `match_run`, `match_shared`. Conversion plumbing: `/?signup` deep-opens registration; matcher "start free" deep-links into it; landing hero + Onboarding offer the matcher as a no-bank value path; schema.org FAQPage on every card detail page; pricing copy names "push alerts" exactly as the gate gates them. `create_all` hardened against the serverless race. Tests now: backend 807 passed + 4 skipped, e2e 194.

**Where things are.** The working branch is `main` (NOT main — production deploys ship the working tree directly via `vercel deploy --prod`). Production health green. Tests: backend 803 passed (+4 skipped), frontend e2e 191, ruff and check-architecture clean.

**Shipped on 2026-11-29 (monetization + acquisition day, owner goal window ~10h):**
- The credit card surface is the acquisition engine: public matcher `/cards` (no account; shareable URLs encode the query), 64 per-card terms pages `/cards/<id>`, 44 comparison pages `/cards/best/<bucket>` (adjustable amounts, live-recomputed), all bilingual. Server-injected per-route OG meta in `app.py`'s catchall (crawlers never run JS). sitemap.xml 160 URLs; llms.txt documents the matcher's URL grammar for AI search.
- Plus gates (owner decision): what-if projections and push knocks are genuinely Plus — gated ONLY when `billing.enabled()`; until Dodo keys land nobody loses anything. Composition lives in `me.py` (`plus=is_plus(u) or not billing.enabled()`) and `jobs.py::_may_receive_push`; `ask.answer` takes a `plus` parameter and must NEVER import billing (layer violation).
- Catalogue frozen after final sweep: 64 cards (US 37, CA 27). Robinhood Gold prices its $50/yr membership as the honest cost of entry. `test_the_sitemap_covers_every_card` guards sitemap coverage.
- Funnel events live: csv_imported / card_picks_viewed / whatif_used / move_opened; plus_interest waitlist in prefs.

**Owner decisions today:** pricing stays $7.99/$79.99 (revisit later); paywall fixed by changing product not copy; owner registers Dodo himself. **The single remaining blocker to first revenue: Dodo account + 4 env vars** (`DODO_PAYMENTS_API_KEY`, `DODO_PAYMENTS_WEBHOOK_KEY`, `DODO_PRODUCT_MONTHLY`, `DODO_PRODUCT_YEARLY`). Everything else in billing.py is built and tested.

**Still open:** email provider for digest delivery; Search Console sitemap submission (needs owner); cold-start distribution. Execution log in `docs/plans/monetization.md`.

## Previous state (2026-11-28, night)
Read this section, then `AGENTS.md`, then `docs/architecture/progress.md`.

**Where things are.** `main` is pushed. Production runs `a2c17be`, the last code change (the commits after it only
add the plan and this handoff). `/api/health` shows `ai: true`, `plaid_env: production`. Branches `arch/entropy` and
`claude/great-meitner-aeeip6` point at the same commit. Tests: backend 722 (+4 skipped), frontend e2e 172, ruff
and `frontend/scripts/check-architecture.mjs` clean.

**Done on 2026-11-28 (architecture work, 35 batches, ADR-001…ADR-028 in `docs/architecture/decisions.md`).**
One source of truth for each concept, guarded by `backend/tests/test_architecture.py` and
`frontend/scripts/check-architecture.mjs`; maps in `docs/architecture/map.md`, state in `state.md`, audit in
`audit.md`. Owner decisions taken and shipped the same day:
- one payment provider, Dodo (Stripe removed; `users.stripe_customer` keeps its name but holds the Dodo id);
- `/api/analyze` retired;
- UI colours only from tokens in `frontend/src/index.css` (ADR-025);
- first-visit language follows the browser; `?lang=` and the switch are remembered (ADR-027, `i18n.ts`);
- the QA walk-through moved out of the suite (`frontend/scripts/qa`, run with `npx playwright test -c scripts/qa`);
- one easing curve (`--ease-out` / `EASE_OUT`);
- data drawn in colour (ADR-028): `--chart-1..5` for the safe split, asset groups, category bars and charts; actions
  stay ink; the catch-all spending row is the neutral `--grp-other` grey;
- the bottom tab bar gives each of its five places an equal fifth.

**Waiting for the owner:** nothing from the architecture work. Still open from before: the new name
(`docs/naming.md`), `VITE_POSTHOG_KEY`, Dodo keys, an email provider key.

**Next up (owner said "开搞"):**
1. Merchant enrichment. The design is in `docs/plans/merchant-enrichment.md`; no code yet. The one trap: never
   change a row's `merchant`, because bill keys, hidden bills and edits key on `merchant or name`. Use a
   display-only field.
2. Card recommender groundwork: research and cite a starter set of Canadian credit cards (fees, earn rates, welcome
   offers, newcomer eligibility); an engine that values each card against the user's real spending; no affiliate
   links until the owner has a company and program approvals. Show a preview before shipping any screen.

**How to ship.** Work in a branch or worktree; tests green; commit; push to `main`; deploy that SHA with the Vercel
MCP `create_deployment` (team `team_KRfTts3bP4MhtyRY1vIkSlgm`, project `prj_6WL7hSnv25ypb0pDicmr2YMPxotJ`,
`gitSource {type: github, org: gy-0, repo: evenkeel, ref: main, sha}`, `target: production`); then check
`/api/health` and the changed screen on https://plainsight.gaoyuan.work. Any visual change needs before/after
screenshots; broad restyling waits for the owner's chosen direction, while bug-level visual fixes may ship after normal verification. Reply to the owner in Simplified Chinese.

## Earlier start-here notes (2026-11-26, evening)

The product direction is decided and shipped. Read `docs/product-spec.md` first: it is the owner-approved spec (diagnosis, positioning, cut list, IA, launch plan) and section 11 lists the decisions.

### 2026-11-28: one design, and the launch gaps closed
Read `docs/audit-2026-11-28.md` for the full audit this work came from (what was found, by area, and what is still open).

- **Former visual system, now implementation history: ink on warm paper.** This was the 2026-11-28 direction, not the final owner-approved visual system after the 2026-11-30 ruling. The implemented tokens are `:root` and `.dark` in `index.css`, there is no design class or switch, and `?design=` / `?accent=` in old links do nothing. Treat the rest of this entry as a record of what shipped, not as visual authority.
- **A real bank needs an account** (owner decision). `/api/plaid/link_token` needs a session, `/api/plaid/connect` is retired, and `/api/overview` and `/api/ask` no longer accept `source: "plaid"` with a sealed connection. "Connect your bank" opens sign-up first and Plaid straight after. Banks left in a browser from before are not opened: the landing page offers to move them into an account or remove them.
- **"Today" is the visitor's day.** Every request carries `X-Client-Date`; `clock.py` uses it when it is within a day of the server's UTC date.
- **Public legal pages:** `/privacy`, `/terms`, `/zh/privacy`, `/zh/terms` (`pages/Legal.tsx`), with support@gaoyuan.work. The text is a plain-language draft written for this product: have a lawyer read it before a public launch. Unknown addresses show a real "no page here" screen and answer 404; `robots.txt` and `sitemap.xml` are real files; the API docs are off unless `PLAINSIGHT_API_DOCS=1`.
- **Honest pricing:** while billing is off, the landing page says Plus isn't on sale yet and shows no trial or "Get Plus" button; the email summary is no longer promised. Every upgrade button goes through `plus.ts` (a POST; it says so when Plus isn't on sale).
- **Hardening:** the number guard also checks follow-up questions; text from banks, merchants and memory is marked as untrusted data in the prompt; memory refuses passwords and account or ID numbers on every path; Plus is granted by user id only; private responses are `no-store`; deleting an account names any bank Plaid didn't confirm, refuses while a paid plan is running, and clears the browser.
- **Money fixes:** twice-a-month bills and pay (the 1st and 15th, the 15th and the last day) are no longer read as fortnightly; a yearly Plaid stream that skipped its year is not predicted; idle-cash advice uses spendable cash; another currency's tax account never counts toward this one; the weekly digest uses the same income and spending rules as every screen; averages round the same way everywhere.
- **Analytics:** `analytics.ts` sends a small funnel (landing, demo, sign-up, link, Plus intent, Ask asked, page viewed) and uncaught errors to PostHog, and only when `VITE_POSTHOG_KEY` is set at build time. It is off in production until the owner adds the key. Never a balance, amount, merchant, bank name or question.
- **Live:** production runs `main`, deployed with `vercel deploy --prod --yes` from the repo root after pushing.
- **Later the same day (data honesty):** a second product of one brand known only from the bank's recurring feed is no longer dropped (Google One found, Google Fi kept); the card payment safe to spend sets aside is on the two-week calendar and in the balance line; a Zelle deposit or a transfer from another bank is not income by default in imported files; a bank that has stopped syncing shows since when, "synced" is as old as the oldest bank, and a failed recurring call keeps the bills already known.
- **Tests:** backend 696, frontend 165.

### Still open after 2026-11-28 (from the audit)
- The new name (candidates in `docs/naming.md`; Footing and Surefoot are out). `brand.ts`, `index.html`, the manifest, `llms.txt`, `og.png`, `robots.txt` and `sitemap.xml` carry the name and the domain.
- `VITE_POSTHOG_KEY` in Vercel; Dodo keys; an email provider key.
- Data quality: "one subscription on two cards counted twice" did not reproduce (a subscription that moves cards is one bill; two real plans stay two). What is real and still open: a subscription that alternates between two cards month by month is not detected at all.
- Accessibility: focus is now a solid outline, but the morphing move dialog does not trap focus and the memory panel does not return it; charts have no text alternative.
- Feature depth: savings goals, budgets, manual assets, split transactions.
- Sealed connections created before 2026-11-28 are still valid tokens until they are moved into an account or removed.

### 2026-11-27, afternoon: redesign round 2 (preview) and smoother switching
- **Switching pages:** every page's code is preloaded in idle time once the app shows; navigation runs in a React transition (old page stays until the new one is ready; nav highlights instantly). Live for everyone.
- **Redesign round 2, behind `?design=next` only** (owner approves before it becomes default; before/after in `docs/design-preview/round2-*.png`): credit check-up (gauge hero, factor tiles, card faces), safe-to-spend card with the cash split bar, carded transactions and bills, cushion & taxes as cards with a filled slider, goals with rings, sliding tab-bar pill, phone top bar that hides on scroll down (never on Ask), page fade. Components adapted from Magic UI and Motion Primitives (MIT) live in `frontend/src/components/fx/`. Keep the rainbow Ask styling.
- **Vercel function storage:** the free plan's 10 GB filled up; `vercel.json` `functions.app.py.excludeFiles` now keeps docs, screenshots, frontend sources and tests out of every deployment. The function serves the built app from `frontend/dist`, so never exclude that.

### 2026-11-27, evening: preview restyled to "ink and paper" after owner feedback
The owner rejected green as the theme colour and the colourful, flat look of round 2. The preview (`?design=next` adds `html.design-next`) now remaps the theme in `index.css`: warm neutral OKLCH grays (after Linear's 2026 refresh), near-black ink for actions, green only for money in, Ask's rainbow as the one colourful element; tactile buttons (inset highlight, 0.97 press, after coss UI); metal payment cards that tilt, catch light and turn over (`components/fx/TiltCard.tsx`). Before/after: `docs/design-preview/round3-*.png`. Still not the default until the owner approves.

### Owner decision, 2026-11-27: no private mode
Ask's AI sees real merchant, account and bank names, so answers can name the merchant and the charge. `privacy.py` (aliasing) is gone and nothing in the UI or on the landing page promises aliases any more. Account numbers and bank logins are still never sent (Plainsight does not hold them). The privacy page discloses this plainly.

### What changed today
- **Positioning:** for everyone in the US and Canada. One honest number: "Safe to spend until money comes in next" (EN headline "Know what's safe to spend.", ZH "能花多少，一眼就知道。"). The "pay yourself a paycheck" metaphor is gone.
- **One number:** `safe.safe_to_spend` → `overview.cash.safe` (cash − bills before next predicted income − tax set aside for the self-employed − cushion of 1–2 months, user-adjustable). Home, Ask (rules and agent tool `safe_to_spend`), purchase check, forecast and alerts all read it; `cash.free_cents` mirrors it. No per-day figure when the next income can't be predicted.
- **IA:** four destinations: Today, Money (accounts, transactions, bills, months), Plan, Ask. Since 2026-11-29 Plan reads as time in three narrated views (owner-approved `docs/plans/design-layers-proposal.md`): **do now** (`view=now`: action moves, card moments, card picks), **on track** (`view=track`: goals, credit health), **what if…** (`view=whatif`: life sandbox, then the debt planner, then the cushion/tax assumptions block). Before that it was seven flat views; every old `view=` deep link (planner, credit, goals, cushion, moves…) legacy-remaps in `AppShell`'s LEGACY table. Settings and Privacy sit in the "me" menu. The Paycheck page is deleted.
- **Landing:** rewritten; about 3,400px on desktop; the competitor table and every competitor or AI-vendor name are gone; one calculator; new `og.png`.
- **Chinese:** in-app pages, the ⌘K palette and backend-generated brief sentences have ZH; `e2e/i18n.spec.ts` guards it.
- **Privacy:** the AI vendor is not named in the UI (owner decision); a service-provider list is shown instead.
- **Live:** production runs branch `claude/great-meitner-aeeip6` (deployed with the Vercel connector). Fast-forward `main` to it before new work.
- **Tests:** backend 478, frontend 108.

## Overnight update (2026-11-27, morning) — 47 shipped batches (42–91)

### The highlight the owner should try first

In Chinese, in the demo: type **记一下我三月要生孩子**, then ask **这周能花 $200 吃晚饭吗**. The answer remembers,
weighs, and judges honestly — "可以，但算奢侈……三月要生孩子，我会把它当成一次庆祝，而不是新常态" — with every
number traceable to the household's real transactions. Then try the overnight routing harvest: **how much did I
spend in October** (the true month, not this one), **what did I buy yesterday** (the day, not the month),
**biggest purchase this month** (ranked, not "no spending at biggest"), **credit card balance** (the debt, not the
cash), **能花100吗** (the amount parses next to Chinese characters). The semantic eval tripled overnight
(90 → 291 lines), with a CI firewall pinning every phrasing that ever routed wrong.

Two red-line catches from the last hours: "credit card balance" used to answer with available cash — the exact
opposite of what was asked, in the most confident voice — and a malformed model reply once leaked raw JSON to a
user. Both are fixed, pinned in tests, and verified in production.

Read `docs/overnight-log.md` for the full batch-by-batch narrative (batches 42–86). The short version:

- **Thin-data honesty (42):** first-time bank links no longer pretend. `assumed_monthly_bills`, `profile_prudence`, irregular-unknown income, provisional suppression of idle-cash moves; the safe number shows its estimate honestly in the UI.
- **Ask memory (43, 47, 49):** "remember that…" in EN/ZH, always a proposal never a silent save, visible-editable-deletable, never input to math, aliased in private mode. On the landing demo. Semantic evals pin the guardrails; compound sentences store only the fact clause.
- **Income confirmation (44, 50, 57):** members confirm/correct what counts as earned income; refunds never count; dividends/interest/pension never enter the self-employment tax base. Bulk confirm-all in Money → Transactions → Income. Dismissals sync across devices.
- **What-if sandbox (45, 54):** a first-class Plan view, Plus-gated for free members (blurred own numbers behind the door), and — the important one — it no longer double-charges the self-employed their own taxes: income enters net of the member's rate, spending excludes tax installments.
- **Conversion paths (46, 50, 52, 55):** mobile landing compressed; plan-limit errors and low-answer notices carry the upgrade action; the demo reveal offers "link my bank"; signup invitations name the exact blocked action.
- **Passkey e2e infra (51):** CDP virtual authenticator drives real registration/sign-in ceremonies. It immediately caught two honesty bugs (silent signup from demo; Settings lying to signed-in members in demo).
- **Ask semantic evals (49, 53, 56):** 90 rows. Bills/income/cash/net-worth intents pinned; the anti-invention probe fails the build if any figure traces to nothing. It caught three real routing defects ("came in", "owe before payday", "我下个月要付什么").
- **Design audit (48):** memory panel phone overflow, subtitle clipping, headline sizing — fixed; everything else passed the screenshot review.

### Still open, needs the owner (unchanged since yesterday, plus none new)
- Dodo Payments keys and products (Plus checkout shows honest errors but can't convert).
- Email provider key (digest promised on the pricing page).
- `PRIVACY_CONTACT` and the founder line in `copy.ts`.
- Connect Vercel to Git for PR previews.
- Before scale: move the AI model to a US-hosted provider (spec §11.4).

### Known small gaps worth a morning decision (not blockers)
- Memory entry only lives in Ask; no data-management row in Settings/Privacy yet.
- No automated eval for "LLM mentions memory when irrelevant" (probe covers numbers, not mention discipline).
- The mobile hero is still ~1,084px; further compression is a design decision, not a mechanical one.
- Demo shows "store a memory" but not "memory changes the answer" (that demo needs the LLM; can't be deterministic).

### Open, needs the owner
- Dodo Payments keys and products (Plus checkout); an email provider key (daily/weekly summaries, which the pricing copy already promises).
- `PRIVACY_CONTACT` in `frontend/src/pages/Privacy.tsx` and the founder line in `frontend/src/copy.ts` (`trust.founder`, marked TODO(owner)).
- Connect Vercel to Git for PR previews.
- Before scale: move the AI model to a US-hosted provider (spec §11.4).

### Next workstreams (spec §10)
- Design system and accessibility audit.
- Ask memory ("remembers you").
- Billing and the email digest (blocked on keys).
- Thin-data and real-bank QA.
- Mobile landing length (about 6,200px).
- Hide the life-decision sandbox behind "What if…" inside `pages/Planner.tsx`.
- Income confirmation in "Needs you" (the overview has no income-inbox data yet).

## Earlier start-here notes (morning of 2026-11-26)

### Where things stand
- **Live:** https://plainsight.gaoyuan.work (Vercel project `plainsight`, team `team_KRfTts3bP4MhtyRY1vIkSlgm`). `/api/health` → `ai: true, plaid: true, plaid_env: production`.
- **Code:** branch `claude/confident-galileo-xt0z91` holds the newest work and is what production runs (it is ahead of `main`, with nothing on `main` that it lacks). Fast-forward `main` to it before starting new branches.
- **Tests:** backend 171 (pytest), frontend 45 (Playwright, demo households only, no keys needed).
- **Accounts:** passkey sign-up works in production (database configured, `accounts_enabled: true`).
- **Billing:** not live (`/api/billing/status` → `enabled: false`). Every member is treated as Plus (`PLAINSIGHT_PLUS_USERS=*`). Dodo Payments keys and products are still needed from the owner.
- **Pricing (decided):** Free, and Plus at $7.99/mo or $79.99/yr.

### What the product is today
- **Home:** a "letter", not a dashboard.
  - Greeting, then one lead sentence: free to spend after 30-day bills and a 3-month cushion.
  - Short lines below it: bills this week, month pace against the same day in earlier months, overspending trend, next income.
  - Beside it, a small net worth card; the full chart opens in a sheet.
  - Ask, then a 14-day "ribbon" of bills, income and the projected cash line.
  - Spending and goals sit beside "Needs your attention" and "next best money moves". The "Before you buy" check comes last.
- **Ask:** a DeepSeek tool-calling agent over deterministic tools, with a number guard, answer cards and follow-ups.
  - **Private Ask** is on by default: names are swapped for aliases before anything reaches the model, then restored on our server (`privacy.py`).
- **Other sections:** Accounts, Transactions, Recurring (bills and subscriptions), Monthly brief, Planner (idle cash, debt payoff, 24-month sandbox), Paycheck (income smoothing), Settings, Privacy.
- **First run:**
  - The landing page (EN at `/`, ZH at `/zh`) leads to a demo or to linking a bank.
  - New members get an onboarding screen ("One bank away") instead of the landing page.
  - Returning members see a skeleton while their data loads.
- **Demo households:** Maya (US freelancer, irregular income, overspending), Diego (US gig worker, tight), Priya and Sam (Canada, CAD).

### Honest assessment: what still keeps it from launch-grade
These are the owner's and the previous agent's views. Verify them, then fix or overrule them.

**Product concept**
1. **No single sharp wedge.**
   - The app does aggregation, an AI planner, income smoothing, scenario sandboxes, share cards, free tools and a monthly brief.
   - A launch needs one hero persona and one job-to-be-done. Everything else should either support that or be cut or hidden.
   - Candidates:
     - (a) "the money app that speaks first": a daily brief plus proactive alerts, for busy professionals;
     - (b) irregular-income workers: freelancers and gig workers, built around Paycheck smoothing;
     - (c) bilingual households: Chinese-speaking immigrants in the US and Canada.
   - `docs/strategy.md` has the market thinking.
2. **The retention loop is unproven.**
   - The daily brief and alerts exist: web push, plus a daily cron with weekly recap logic.
   - There is no email digest, and iOS push needs an installed PWA.
   - Define the habit (what brings someone back on day 2, day 7 and day 30) and instrument it.
3. **Trust is the conversion bottleneck.** A new brand asks for bank logins. It needs a real security page, a clear "what we can and can't see", the founder's story, and social proof.
4. **Monetisation is not live.** Plus has no checkout and no enforced paywall. Decide which moments trigger the upgrade.
5. **"Plainsight remembers you" was proposed but not built.** It would be a visible, editable memory that makes Ask feel personal, with no covert collection.

**Experience and design**
1. **The information architecture is crowded.**
   - There are 8 or more sections with overlapping concepts: Monthly brief vs Planner vs Paycheck, Recurring vs the bill calendar, Home "moves" vs Planner.
   - Consider three or four destinations at most.
2. **Home is still long below the fold, especially on mobile** (around 4,000px on an iPhone). Decide what earns a place on Home.
3. **Real-bank states are under-tested.** Demos are rich, but a real first link brings 30–90 days of data, pending transactions, sync errors and accounts in other currencies. Design for thin and messy data.
4. **The design system is informal.** Spacing, type scale and card styles drift between pages. Dark mode and accessibility (WCAG AA, keyboard use, screen readers) have not been audited page by page.
5. **The landing page is about 7,000px long.** It needs a tighter story, real product visuals and launch assets: Product Hunt kit, OG images, a 30-second demo video.
6. **Chinese coverage is not complete.** Home is fully Chinese now. Some deeper pages and backend-generated sentences may still be English, so sweep them in `zh` mode.

**Engineering**
1. **Vercel is not connected to Git**, so there are no PR preview URLs. Deploys happen through the Vercel connector or the CLI. Connecting Git in the Vercel dashboard is the single most useful change for running several agents in parallel: every PR gets a preview.
2. **The GitHub repo is still named `evenkeel`.** Rename it to `plainsight` when convenient. GitHub redirects the old URL.
3. **Some frontend files are large** (`Home.tsx`, `Planner.tsx`, `App.tsx`), and there is no visual regression testing.
4. **The charts bundle is about 390 kB** (lazy loaded) and the main bundle about 270 kB.

### Suggested parallel workstreams
Each one gets its own branch or worktree and its own agent session, and merges by PR into `main`. Run workstream 1 first, or at least at the same time: the others should follow its decisions.

| # | Workstream | Output |
| --- | --- | --- |
| 1 | Product lead: positioning, hero persona, IA cut, launch plan | A short product spec in `docs/` with a ruthless feature cut list |
| 2 | Home and core flows: redesign to the spec | Home, onboarding, first link, empty, thin and error states |
| 3 | Design system: tokens, type scale, components, dark mode, accessibility | A consistent UI and an accessibility audit |
| 4 | Ask quality: eval set, private memory ("remembers you"), Chinese parity | `evals.py` scores and the memory feature |
| 5 | Money: Dodo checkout, paywall moments, account lifecycle | Plus purchasable end to end |
| 6 | Launch: landing rewrite, security page, OG images, demo video, Product Hunt kit, README with screenshots | A launch-ready public face |
| 7 | QA and performance: real-bank sandbox runs, mobile and PWA, bundle size, Lighthouse | A bug list, fixed |

### Run, test, deploy (current)
```bash
pip install -r backend/requirements.txt && (cd frontend && npm ci)
cd backend && ruff check && python3 -m pytest -q
cd frontend && npx tsc -b && npm run build && npx playwright test --trace off
cd backend && python3 -m uvicorn plainsight.app:app --port 8000   # serves API + built frontend
```

Deploy one of these ways:
- Vercel CLI from the repo root: `vercel deploy --prod` (needs `vercel link --yes --project plainsight`).
- The Vercel connector's `create_deployment` with `gitSource {type: github, org: gy-0, repo: evenkeel, ref: <branch>, sha: <pushed sha>}` and `target: production`.

Roll back by redeploying an older SHA.

---

# History (older notes; some details are stale)

State as of 2026-11-26, for whoever picks this up next (any agent, local or cloud).

## What it is

At that time, a read-only all-in-one money app: accounts, balances and transactions aggregated through Plaid (Sandbox), shown as net worth, cash, spending, recurring bills/subscriptions and activity. Income smoothing (fixed paycheck, tax set-aside, runway) is an optional "Paycheck" tab. It did not move money. Home also has **Ask**: plain-language questions answered by the deterministic engine (`ask.py`), with the working shown. The project is a portfolio piece aimed at fintech teams (Albert in particular), so README, screenshots, CI and the live demo matter as much as features.

- Live: https://plainsight.gaoyuan.work (custom domain, attached to the Vercel project; DNS is a CNAME in Cloudflare, where gaoyuan.work is hosted, to `7d148d9006bc247a.vercel-dns-017.com`). Fallback: https://plainsight-realgaoyuans-projects.vercel.app
- The app was renamed from Evenkeel to Plainsight. The GitHub repo (`gy-0/evenkeel`, until the owner renames it) and the token-sealing salt keep the old name; `PLAINSIGHT_*` env vars fall back to `EVENKEEL_*`, and the browser migrates `evenkeel.*` localStorage keys once.
- Repo: https://github.com/gy-0/evenkeel
- Everything through PR https://github.com/gy-0/evenkeel/pull/4 is merged into `main` (security hardening, Monthly Brief, Planner & Scenarios, privacy-safe share cards, in-app EN/ZH i18n, opt-in FX reference view, Ask reliability fixes, deposit-pattern answers, and the ranked "next best money moves" action plan). Production is deployed from the tip of `main` with `vercel deploy --prod`; a fresh cloud agent should branch off `main`.

## Layout

| Path | Role |
| --- | --- |
| `backend/plainsight/app.py` | FastAPI app. `/api/overview` (sources `demo`, `csv`; members' banks through `/api/me`), `/api/plaid/{status,link-token,connect,remove}` (`/api/analyze` retired 2026-11-28) |
| `backend/plainsight/ask.py` | Ask's one entry: memory proposals, then the agent (`agent.py`) or the rules engine (`rules.py`). Module map: `docs/architecture/map.md` |
| `backend/plainsight/agent.py` | Tool-calling agent loop behind Ask (DeepSeek): typed tools, per-tool deterministic math, DSML/XML tool-markup leak interception, duplicate-call dedup |
| `backend/plainsight/review.py` | Monthly briefs, silent-leaks audit, idle-cash/debt optimizer inputs, ranked next-best-money-moves `actions`, share-card highlights, reference FX table |
| `backend/plainsight/ai.py` | Optional OpenAI-compatible LLM client, DeepSeek by default. No Anthropic dependency: the owner does not want to pay for the Claude API |
| `backend/plainsight/money.py` | Deterministic overview math: net worth, cash vs bills, cash flow, spending by category, recurring detection, insights, `smoothing_rows()` |
| `backend/plainsight/plaid.py` | Small `httpx` Plaid client; Sandbox one-tap banks map to synthetic households via `user_custom` |
| `backend/plainsight/households.py` | Three synthetic demo households (Maya, Diego, Priya/Sam in CAD) |
| `backend/plainsight/engine.py` | Income smoothing engine (integer cents, unchanged from PR #1 apart from small fixes) |
| `backend/plainsight/vault.py` | Fernet-seals Plaid access tokens; the sealed token lives in the browser's localStorage. No database |
| `backend/plainsight/csvimport.py` | Locale-aware CSV import (decimal comma, DD/MM, headerless Canadian bank exports) |
| `frontend/src/App.tsx` | Shell and tabs: Home, Monthly brief, Planner, Accounts, Activity, Bills, Paycheck, Privacy, Settings |
| `frontend/src/pages/Planner.tsx` | Idle Cash Radar, debt payoff simulator (avalanche/snowball), 24-month life decision sandbox |
| `frontend/src/components/ActionPlanCard.tsx` | Ranked next-best-money-moves card on Overview, deep-links into Planner/Recurring/Activity |
| `frontend/src/components/ShareCardDialog.tsx` | Privacy-safe share card studio (hides absolute amounts by default, Canvas-rendered PNG, 3 themes) |
| `frontend/src/i18n.ts` | App-wide EN/ZH language state and copy |
| `frontend/src/Ask.tsx` | Ask card on Home |
| `frontend/e2e/` | Playwright end-to-end tests (`npm run e2e`, needs `npm run build` first) |
| `.github/workflows/ci.yml` | pytest, type-check/build, Playwright on every push and PR |
| `frontend/src/Smoothing.tsx` | Paycheck module (the former standalone app) |
| `scripts/vercel-bundle.sh` | Builds `.vercel-bundle/` (FastAPI entrypoint + backend + built frontend) |

## Run and test

```bash
pip install -r backend/requirements.txt
cd frontend && npm ci && npm run build && cd ..
cd backend && python3 -m pytest          # 169 tests
cd frontend && npm run build && npm run e2e   # 41 Playwright tests
cd backend && python3 -m uvicorn plainsight.app:app --port 8000
```

Without `PLAID_CLIENT_ID` / `PLAID_SECRET` the Plaid buttons are hidden and demo + CSV still work.

## Deploy

Vercel project `plainsight` (formerly `evenkeel`; id `prj_6WL7hSnv25ypb0pDicmr2YMPxotJ`) in the personal scope `realgaoyuans-projects` (team id `team_KRfTts3bP4MhtyRY1vIkSlgm`). The repository root deploys as is (`app.py`, `requirements.txt`, `vercel.json`). DNS for plainsight.gaoyuan.work is a CNAME in Cloudflare (DNS only, not proxied). Since 2026-12-03 the project is linked to GitHub `gy-0/evenkeel` with production branch `main`: a push to any branch builds a preview, and a push to `main` deploys production. So a branch reaches `main` only when the owner says ship it. Other ways to deploy: (2) any machine with a `VERCEL_TOKEN` can run `vercel deploy --prod` from the repo root — the project/team ids live in `.vercel/project.json`, which is gitignored, so a fresh clone needs `vercel link` (non-interactive: `vercel link --yes --project plainsight` with the token's scope, or commit a copy of project.json); (3) the Vercel connector's `create_deployment` with `gitSource` github `gy-0/evenkeel`, branch and sha, `target: "production"`. Tests and demo mode need no secrets: pytest, the vite build and all 41 Playwright tests run against synthetic households without Plaid/LLM keys.

Project env vars (already set): `PLAID_CLIENT_ID`, `PLAID_SECRET`, `PLAID_ENV=production`, `PLAINSIGHT_PLUS_USERS=*` (every signed-in user is treated as Plus while billing is not yet enforced; set to the owner's user id when real paid gating should apply). Optional: `PLAINSIGHT_SEAL_KEY` (otherwise derived from `PLAID_SECRET`; changing either invalidates every saved browser connection), `PLAINSIGHT_LLM_API_KEY` or `DEEPSEEK_API_KEY` (+ optional `PLAINSIGHT_LLM_BASE_URL`, `PLAINSIGHT_LLM_MODEL`; question routing, inflow labels and explanation wording only, never amounts). Vercel Authentication is turned off on the project so the URL is public.

Plaid dashboard login is `yuan.email@icloud.com` with authenticator 2FA; 源 holds the password, 2FA seed and recovery code in his password manager.

## Historical implementation notes (partly superseded)

- All money is integer cents; every product number must be verifiable and traceable to underlying ledger rows or holdings.
- At the time this note was written, Plaid access was read-only (`transactions` only, no Auth or Transfer); read the current capability boundary in `AGENTS.md` before treating this as a constraint.
- Totals cover one currency; accounts in another currency are listed separately and never converted or summed.
- Card payoffs and transfers between own accounts are neither spending nor income; refunds net against spending.
- One connection per bank: a second link to the same institution is rejected with `409 already_linked`.
- One bank failing never hides the others or deletes saved connections; Privacy can disconnect each bank (`/item/remove`).
- One-tap Sandbox banks serve Plainsight's synthetic households and are labelled as demo data in the UI.

## Known limits and next steps

- Plaid Sandbox's standard `user_good` returns about 30 days of transactions, so Paycheck (needs 84 days) only has real numbers on the demo households and the one-tap banks.
- Tokens live in localStorage (sealed). A production build should store them server-side with user accounts.
- The link rate limit (20/hour per IP, 300/hour per instance) is in-memory per serverless instance, so best effort only.
- Devin Review's last two findings on PR #2 (a recognised card payoff leaving its card credit free for an unrelated loan debit; a variable utility bill treated as fixed after one spike) were fixed after the merge, with regression tests.
- Ask understands one question at a time (no follow-ups) and reads dates only as relative windows ("this week", "next 14 days"), not "before December".
- README screenshots are regenerated by hand with Playwright (demo households, `?demo=maya`).

## State after the Plainsight redesign (2026-11-23)

- Frontend: React 19, Tailwind v4, shadcn/ui (Radix), Recharts, Motion, Simple Icons. Type: Instrument Sans (UI) and Instrument Serif (`font-display`, titles and hero figures). Palette is cool neutral (`#f6f9fc`, navy `#0a2540` primary, emerald brand). `.flat` cards are editorial sections with a hairline rule. Motion tokens come from Stripe's and Plaid's CSS (`--ease-out`, `--ease-spring`).
- Landing: `SilkRibbon.tsx` is our own WebGL2 implementation of the technique behind Stripe's hero wave (twisting strip, derivative-driven fibres). Below the fold: product tiles, trust, pricing (Plus marked "Coming soon"), footer.
- App: sidebar with institution balances and a ⌘K `CommandPalette` (pages, accounts, transaction search, send a question to Ask). Overview hero is a serif figure with a daily net-worth chart (1M/3M/6M/YTD/1Y/All, scrubbing drives the headline) and a stats strip. Accounts group by type or institution and open a detail sheet.
- Data: demo households span 3-5 institutions; investments have a daily market path. `money.daily_balances` replays every account per day; overview returns `balances` and `net_worth.daily`. Accounts carry `institution_id`; Plaid connections keep the bank website for logos.
- Logos: `/api/logo/<domain>` fetches icons server-side from gstatic (DuckDuckGo fallback) for any well-formed domain. The browser shows Simple Icons glyphs for 41 brands and fits other favicons from their pixels.
- Ask: `agent.py` is a DeepSeek tool-calling agent over eleven deterministic tools with a number guard; it falls back to the single-step router, then rules. AI answers are metered (30/h per visitor via `x-vercel-forwarded-for`, 600/h per instance). The key is read from `DEEPSEEK_API_KEY` or `PLAINSIGHT_LLM_API_KEY`; production currently reports `ai: true` at `/api/health`. Tests never call a real model.
- Deploy: Vercel project `plainsight` builds from the repo root (`app.py`, `requirements.txt`, `vercel.json`); deploy a pushed commit with the Vercel connector's `create_deployment` (gitSource `gy-0/evenkeel`). DNS for plainsight.gaoyuan.work is a CNAME in Cloudflare (DNS only).
- Product strategy and freemium plan: `docs/strategy.md`.


## Impeccable critique + flagship demo round (Nov 29 afternoon)

- **Maya's income changed**: she now has a fortnightly "STRIPE TRANSFER - NORTHWIND STUDIO RETAINER" ($2,400, deterministic — deliberately zero rng consumption so the rest of the random stream never drifts). The demo now anchors on income: `until_kind` is "income", the hero reads "safe through <next payday>", and a per-day pace shows. Backend tests that froze her numbers were rewritten as structural invariants (four-way subtraction, reserve = max(accrued, due_by_next), bills-inside-forecast).
- **The 30-day fallback path is still test-covered** via a synthetic gigs-only fixture in `test_safe_to_spend.py::test_no_daily_figure_without_a_predicted_income`.
- **Mobile composition order**: hero → attention items → ribbon (CSS order 1/2/3; desktop grid unchanged). Do not regress this; the first cut put attention above the hero and was corrected.
- **Split-bar hues**: tax moved from chart-2 (cyan-teal, hue 190) to chart-5 because hue 190 reads within a glance of money-in green (hue 160). Cushion now wears chart-2. The mapping is semantic-adjacent, not arbitrary.
- **Thin-data ribbon**: the asterisk footnote shows whenever ANY assumed row is visible (`anyAssumed`), not only in the all-estimated desperate state.
- **Outreach**: `docs/outreach/cold-start-kit.md` holds archetype deep links (`/cards?c=us&g=…`) with matcher-computed numbers. The matcher route is `/cards` — `/cards/match` does NOT exist.

## Performance round (Nov 29, 13:00–13:30) — owner-reported pains

- **Never cache the app shell before its assets.** `frontend/public/sw.js` (v2 cache generation) writes the HTML to cache only after every asset it references is stored; stale chunks are swept in the same unit of work. The old order (shell first) left a broken pairing in long-lived browsers and soft refreshes painted a blank page — reproduce only in a browser with prior-visit state, never in a fresh profile.
- **`/assets/*` is immutable** (year-long browser cache + `CDN-Cache-Control` for the edge): Vite hashes make the URL the version. Before this, every refresh re-downloaded ~300KB of JS through the serverless function.
- **The API cold start is overlapped, not removed**: `main.tsx` fires `getJson("/api/health")` at boot so the ~1s serverless wake happens during script evaluation. Do not remove it.
- **IntersectionObserver visibility gates need hysteresis.** AskDemo's typewriter froze mid-word because threshold 0.2 flapped under layout shift. The pattern now in the code: enter at ratio ≥ 0.12, exit only at ratio 0 — reuse it anywhere else visibility gates playback.
- **The matcher chunk is prefetched on `/cards` routes** (parallel with boot); it's 14KB and every shared link depends on it.
- Measured after the round: shared matcher link cold 9.0s → **2.2s**; warm reload **0.26s**.

## Branch state (Nov 29, afternoon)

**Everything is on `main` now.** The feature branch era ended when `feat/card-recommender` (56 commits: card engine, what-if, funnel, pulse, performance round) fast-forwarded into `main` and all stale branches (polish/*, claude/*, devin/*, arch/entropy) — every one fully merged — were deleted local and remote. Work directly on `main`, commit, push, deploy.

## Overnight product pass (Nov 25)

- Read `docs/overnight-log.md` first for the batch-by-batch owner summary and screenshot paths.
- The visual world is now deliberately unified: deep navy, emerald, pale mint. The WebGL silk ribbon, Ask orb/glow, product mark and browser selection/caret/scrollbars all use it. Do not reintroduce rainbow AI styling.
- The first-run demo/connect flow now opens a reveal dialog before the Overview; e2e covers it. Attention alerts include 90-day price rises and month-to-date spending pace. Overview now puts safe-to-spend, cash, bills and debts before the net-worth chart; Activity is an editorial ledger with neutral transfer treatment; account sheets estimate yearly cost/yield from APR/APY; Chinese rule-fallback Ask answers and followups are in Chinese.
- Local dev often needs port 8001 because port 8000 is occupied on the owner's Mac: run the API on 8001 and start Vite with `PLAINSIGHT_API_ORIGIN=http://localhost:8001`.
- Production deploys were made with `vercel deploy --prod --yes` after linking the repo to `realgaoyuans-projects/plainsight`. `.vercel` and `.env*` are gitignored; never commit them.

## Ask as a planner (Nov 23)
- `backend/plainsight/advisor.py`: `purchase()` weighs a purchase against habits (share of a usual month's leftover, typical charge in that category, month-to-date there, months of essentials covered, high-APR card debt, irregular income); `health()` answers "how am I doing". Rules and the agent both use it.
- `agent.py`: language decided in code (`language()`), model returns JSON {headline, answer, followups}; one retry naming invented numbers; last step forces an answer; small counts allowed by `_stray`, money/percentages are not.
- Landing: `components/AskDemo.tsx` plays real Maya answers in the hero; dark "Should I?" section shows the tool trace. Plus is $7.99/mo or $79.99/yr.
- Recurring: monthly bills keep their day of month; quarterly/yearly cadences; estimated tax on IRS/CRA dates; linked banks also merge Plaid `/transactions/recurring/get` streams (`money.from_plaid_streams`, `merge_recurring`).

## Members, billing, alerts (Nov 23, later)
- Accounts: passkeys (`auth.py`), SQLAlchemy store (`store.py`; Postgres via DATABASE_URL/POSTGRES_URL, SQLite locally). Accounts switch on only when a real database is configured on Vercel (`/api/me` → `accounts_enabled`).
- Members' banks live server-side (`me.py`): incremental `/transactions/sync`, edits and rules, goals, Free limits (2 banks, 90 days, 10 AI answers/month).
- `jobs.py`: verified Plaid webhook (PLAID_WEBHOOK_URL), daily Vercel cron `/api/cron/daily` (CRON_SECRET), alerts (`alerts.py`) pushed with our own Web Push (`webpush.py`, PLAINSIGHT_VAPID_PRIVATE).
- `billing.py`: Dodo Payments, the one provider (owner, 2026-11-28; Merchant of Record, accepts sellers with a Chinese ID). It needs DODO_PAYMENTS_API_KEY, DODO_PAYMENTS_WEBHOOK_KEY, DODO_PRODUCT_MONTHLY, DODO_PRODUCT_YEARLY (+ DODO_PAYMENTS_ENV=test while testing); webhook /api/dodo/webhook, events subscription.*. Stripe was removed.
- `plan.py`: 30-day cash forecast (steady paychecks only) and monthly goal caps; Ask's `set_goal` tool proposes one.
- Frontend: Settings page, bell, Planning cards (attention, forecast, goals), transaction edit sheet, MobileAsk orb, RevealDialog, dark theme (app only), /zh landing (`copy.ts`), FreeTools, live landing demo snapshot and Ask examples, production PWA shell (offline static assets only; API responses are never cached), and an integrated mobile bottom navigation with Ask in the centre.
- Set on Vercel already: PLAINSIGHT_VAPID_PRIVATE, CRON_SECRET, PLAID_WEBHOOK_URL. Still needed from the owner: a Postgres database (Vercel → Storage → Neon), Dodo Payments keys and products.
- Do not set PLAINSIGHT_SEAL_KEY in production: the sealing key falls back to PLAID_SECRET, and changing it invalidates every saved connection.
