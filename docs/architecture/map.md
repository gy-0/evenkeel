# Architecture map

The one description of how Plainsight is put together. `backend/tests/test_architecture.py` reads the table below:
it fails if a backend module exists that the table doesn't name, if any import points up the table, or if the import
graph gains a cycle.

## Backend (`backend/plainsight/`), bottom to top
Dependencies only point down this list. Everything is integer cents; no module computes a figure another owns.

| Layer | Modules | Owns |
|---|---|---|
| Foundation | `brand` · `account_identity` · `config` · `errors` · `clock` · `limits` · `models` · `logos` · `memory` · `ai` · `store` · `vault` · `webpush` | the product's name and site, settings, the one error-response shape, hourly caps, "today", shared types, logo lookup, remembered facts, the LLM client, persistence, token sealing, push |
| Primitives | `money` · `merchants` · `adapt_merchants` · `classify` · `explain` · `engine` · `credit` · `cards` · `cards_zh` · `card_offers` · `perks` · `yield_offers` | categories (with `CATEGORY_NAMES_ZH`), accounts, recurring bills, Plaid conversion; merchant sites (and the offline tool that drafts more of them with the cheap model); money and date text; the paycheck engine; the credit check-up; the card catalogue and its valuation on real spending; the catalogue fine print's Simplified Chinese translations; merchant gift-card/cashback perks; high-yield cash and cross-border FX partner offers |
| Sources | `plaid` · `csvimport` · `ledger` · `wechatimport` · `alipayimport` · `synthetic` · `households` · `enrich` | turning a bank feed, a CSV, a WeChat Pay or Alipay bill or a demo household into accounts and transactions (demo households are categorised by `money`); the shared import ledger with currency and neutral rows; looking up clean display names and site icons for unrecognised outflow merchants |
| Analyses | `advisor` · `plan` · `review` · `alerts` · `digest` · `service` · `evals` · `widgets` · `whatif` · `cardmoments` · `close_sheet` · `monthclose` · `taxpack` | spending profile and purchase judgement, paychecks and the 30-day forecast, monthly review and moves, alerts, the weekly email, the demo/CSV paycheck pipeline and its evals, answer cards, 24-month what-if scenarios, card-offer timing moments, year-end tax & deduction pack |
| Safe to spend | `safe` | **the** definition of safe to spend (AGENTS.md); everything reads it, nothing recomputes it |
| Overview | `overview` | `overview.build`: one screen's data for a household, the only place that knows how the modules fit |
| Ask | `rules` · `agent` · `ask` | the deterministic rules engine, the tool-calling agent, and `ask.answer`, the one entry that picks between them |
| Members and HTTP | `auth` · `billing` · `me` · `jobs` · `statement_check` · `close_routes` · `app` | passkeys, Plus billing, member routes, webhooks and cron, and `app` (the HTTP entry; nothing imports it) |

## Frontend (`frontend/src/`)
`check-architecture.mjs` fails if a top-level module or a `lib/` module exists that this table doesn't name.

| Part | Owns |
|---|---|
| `main.tsx` · `App.tsx` | the entry; the session: which source is loaded, the overview data, navigation. Pages get `d: Overview` and callbacks |
| `Ask.tsx` | Ask: the conversation, answer cards, memory chips |
| `api.ts` | the wire contract (types for every response) and the request helpers; with `auth.ts` (passkeys) and `analytics.ts` (its own endpoint), the only code that calls `fetch` |
| `useScrollFade.ts` | watches a horizontal scroller and reports which edges can scroll further, driving the .fade-l/.fade-r masks — hidden-scrollbar rows always signal more content |
| `pages/` · `components/` | one file per destination section; product components, `components/ui/` shadcn primitives, `components/fx/` motion primitives (adapted from MIT libraries, credited in each file). The overview comes from `App`; a panel may load its own small data (settings, notifications, a merchant's details) through `api.ts` |
| `lib/transactionReview.ts` · `components/AccountChangeReview.tsx` · `components/MonthlyCloseStudio.tsx` · `components/StatementCheck.tsx` · `components/CloseUpgradeChoice.tsx` | Explicit reviewed state, reconstructed balance comparisons and the month-close review and export workspace. |
| `components/LedgerExport.tsx` · `components/BankLedger.tsx` · `components/BankStatementPreview.tsx` | Local filtered statement export, bank-first account overview, and explicitly fictional landing preview. |
| `components/PurchaseWallet.tsx` | Anonymous purchase reward comparison across user-selected cards; only public catalogue terms are fetched. |
| `components/PurchaseCheck.tsx` | Local one-purchase scenario against the server’s safe-to-spend value. |
| `components/MoneyDrain.tsx` | Year-long silent-leak timeline: per-kind daily accumulation rows, solid for what has already leaked this year against a faded remainder, a combined bar on top and template-computed real-world equivalences. |
| `components/FlowCompare.tsx` | The one visual language for money in versus money out: paired proportional bars (positive green for in, ink for out) sharing a single scale, a dashed notch on the longer bar where the shorter ends, and the signed net. DayRibbon, the month stat grid and the transactions summary all render through it. |
| `components/CashSleeve.tsx` | The cash sleeve: one strip of today's cash with translucent ink sleeves sliding on from the right (bills, taxes, cushion — never a zero segment), the bare coloured end being the safe number itself. Owns the one animation clock the big figure counts down on (`useSleeveProgress`); interactive sleeves open the breakdown sheet. |
| `components/DayRibbon.tsx` | FortnightFloat: the two-week cash forecast as a body of water. Absolute scale anchored at 0, a dashed critical level, risk fill where the surface ducks under it, hollow ink buoys for outflows and solid positive ones for income in three size tiers, several events on one day stacking vertically around their shared surface point, the lowest day carrying the flag and a roomiest-day flag when the water never ducks; seven days a screen on phones with a blurred continuation edge; tapping a buoy or day opens its detail rows. |
| `lib/billCalendar.ts` | Private, local iCalendar export of predicted bill days. |
| `lib/balanceCoverage.ts` | Account balance availability, native-currency subtotals and ledger amount labels. |
| `format.ts` · `lib/zh.ts` | money (`symbol`, `money`, `compact`) and dates as text; category names in Chinese (matched to the backend by a test); Chinese for data values such as cadences and account types (cadences matched to the backend by a test) |
| `i18n.ts` · `copy.ts` | the interface language; the landing page's copy |
| `cardlib.ts` | the card-terms wire shape and the bilingual bucket/tier labels every card surface shares — detail and versus never drift apart on what a tier is called |
| `brand.ts` | the product's name, site and contact, and the stored default member name (ADR-016) |
| `theme.ts` · `index.css` · `lib/motion.ts` · `lib/viewTransition.ts` | light, dark or system and concrete theme colours; the one design (ink and paper) and its tokens; the named easing curves and move durations; a row growing into its details panel and back (View Transitions, plain update where missing) |
| `safe.ts` · `plus.ts` · `notify.ts` · `cards.ts` | a visitor's own tax and cushion settings; the way to Plus checkout; one-off confirmations (Sonner); the visitor's declared credit profile for card picks |
| `lib/utils.ts` | `cn()`, the class-name joiner shadcn components use |

Enforced: `frontend/scripts/check-architecture.mjs` (in `npm run build`) and `backend/tests/test_architecture.py`.
Decisions: `decisions.md`. Work in progress and the task pool: `progress.md`.
