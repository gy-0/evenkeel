# Plainsight handoff

State as of 2026-11-26, for whoever picks this up next (any agent, local or cloud).

## What it is

Read-only, all-in-one money app: accounts, balances and transactions aggregated through Plaid (Sandbox), shown as net worth, cash, spending, recurring bills/subscriptions and activity. Income smoothing (fixed paycheck, tax set-aside, runway) is an optional "Paycheck" tab. It never moves money. Home also has **Ask**: plain-language questions answered by the deterministic engine (`ask.py`), with the working shown. The project is a portfolio piece aimed at fintech teams (Albert in particular), so README, screenshots, CI and the live demo matter as much as features.

- Live: https://plainsight.gaoyuan.work (custom domain, attached to the Vercel project; DNS is a CNAME in Cloudflare, where gaoyuan.work is hosted, to `7d148d9006bc247a.vercel-dns-017.com`). Fallback: https://plainsight-realgaoyuans-projects.vercel.app
- The app was renamed from Evenkeel to Plainsight. The GitHub repo (`gy-0/evenkeel`, until the owner renames it) and the token-sealing salt keep the old name; `PLAINSIGHT_*` env vars fall back to `EVENKEEL_*`, and the browser migrates `evenkeel.*` localStorage keys once.
- Repo: https://github.com/gy-0/evenkeel
- Everything through PR https://github.com/gy-0/evenkeel/pull/4 is merged into `main` (security hardening, Monthly Brief, Planner & Scenarios, privacy-safe share cards, in-app EN/ZH i18n, opt-in FX reference view, Ask reliability fixes, deposit-pattern answers, and the ranked "next best money moves" action plan). Production is deployed from the tip of `main` with `vercel deploy --prod`; a fresh cloud agent should branch off `main`.

## Layout

| Path | Role |
| --- | --- |
| `backend/plainsight/app.py` | FastAPI app. `/api/overview` (sources `plaid`, `demo`, `csv`), `/api/analyze` (Paycheck engine), `/api/plaid/{status,link-token,connect,remove}` |
| `backend/plainsight/ask.py` | Ask: rules (or an optional LLM) turn a question into a typed query; the answer is integer-cent math over the overview |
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

Vercel project `plainsight` (formerly `evenkeel`; id `prj_6WL7hSnv25ypb0pDicmr2YMPxotJ`) in the personal scope `realgaoyuans-projects` (team id `team_KRfTts3bP4MhtyRY1vIkSlgm`). The repository root deploys as is (`app.py`, `requirements.txt`, `vercel.json`). DNS for plainsight.gaoyuan.work is a CNAME in Cloudflare (DNS only, not proxied). The project is not linked to Git, so a push does not deploy on its own. Options: (1) connect the GitHub repo in the Vercel dashboard for push-to-deploy and PR previews (requires the owner's browser oauth once); (2) any machine with a `VERCEL_TOKEN` can run `vercel deploy --prod` from the repo root — the project/team ids live in `.vercel/project.json`, which is gitignored, so a fresh clone needs `vercel link` (non-interactive: `vercel link --yes --project plainsight` with the token's scope, or commit a copy of project.json); (3) the Vercel connector's `create_deployment` with `gitSource` github `gy-0/evenkeel`, branch and sha, `target: "production"`. Tests and demo mode need no secrets: pytest, the vite build and all 41 Playwright tests run against synthetic households without Plaid/LLM keys.

Project env vars (already set): `PLAID_CLIENT_ID`, `PLAID_SECRET`, `PLAID_ENV=production`, `PLAINSIGHT_PLUS_USERS=*` (every signed-in user is treated as Plus while billing is not yet enforced; set to the owner's user id when real paid gating should apply). Optional: `PLAINSIGHT_SEAL_KEY` (otherwise derived from `PLAID_SECRET`; changing either invalidates every saved browser connection), `PLAINSIGHT_LLM_API_KEY` or `DEEPSEEK_API_KEY` (+ optional `PLAINSIGHT_LLM_BASE_URL`, `PLAINSIGHT_LLM_MODEL`; question routing, inflow labels and explanation wording only, never amounts). Vercel Authentication is turned off on the project so the URL is public.

Plaid dashboard login is `yuan.email@icloud.com` with authenticator 2FA; 源 holds the password, 2FA seed and recovery code in his password manager.

## Design rules to keep

- All money is integer cents; AI never computes or changes an amount.
- Read-only Plaid `transactions` product only; no Auth or Transfer.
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
- `billing.py`: Dodo Payments (preferred; Merchant of Record, accepts sellers with a Chinese ID) or Stripe. Dodo needs DODO_PAYMENTS_API_KEY, DODO_PAYMENTS_WEBHOOK_KEY, DODO_PRODUCT_MONTHLY, DODO_PRODUCT_YEARLY (+ DODO_PAYMENTS_ENV=test while testing); webhook /api/dodo/webhook, events subscription.*. Stripe needs STRIPE_SECRET_KEY and STRIPE_WEBHOOK_SECRET (/api/stripe/webhook).
- `plan.py`: 30-day cash forecast (steady paychecks only) and monthly goal caps; Ask's `set_goal` tool proposes one.
- Frontend: Settings page, bell, Planning cards (attention, forecast, goals), transaction edit sheet, MobileAsk orb, RevealDialog, dark theme (app only), /zh landing (`copy.ts`), FreeTools, live landing demo snapshot and Ask examples, production PWA shell (offline static assets only; API responses are never cached), and an integrated mobile bottom navigation with Ask in the centre.
- Set on Vercel already: PLAINSIGHT_VAPID_PRIVATE, CRON_SECRET, PLAID_WEBHOOK_URL. Still needed from the owner: a Postgres database (Vercel → Storage → Neon), Dodo Payments keys and products.
- Do not set PLAINSIGHT_SEAL_KEY in production: the sealing key falls back to PLAID_SECRET, and changing it invalidates every saved connection.
