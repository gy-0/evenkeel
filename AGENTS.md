# Plainsight: rules for any coding agent

Product direction (owner): replace opening separate bank apps to check balances and transactions. Lead with a unified read-only ledger, cash, assets and debts. Cash planning and Ask are secondary; card referrals are a revenue stream, not a reason to distort the ranking. Generated handoffs describe implementation, not permanent product strategy.
Live at https://plainsight.gaoyuan.work. Read `HANDOFF.md` ("Start here") before changing anything.

## Non-negotiables
- **Money is integer cents.** The LLM never computes, rounds or invents an amount; `agent.py` rejects replies containing numbers no tool produced. Keep it that way.
- **Read-only.** Plaid `transactions` only. Never add Auth, Transfer or anything that moves money.
- **Secrets stay server-side.** Never log, return, commit or paste `DEEPSEEK_API_KEY`, `PLAID_SECRET` or any other key. `.env*` and `.vercel` are gitignored.
- **Never set or change `PLAINSIGHT_SEAL_KEY` or `PLAID_SECRET` in production.** Saved bank connections are sealed with them; changing either breaks every user's connection.
- **No competitor names on public pages** (ChatGPT, Grok, Perplexity, OpenAI, Copilot Money…). Sell what Plainsight does; never compare.
- **No covert data collection.** Personalisation must be visible and editable by the user.
- **One visual system: ink on warm paper** (owner decision, 2026-11-28). Warm neutral paper, near-black ink for actions and the selected state, green only for money in, red and amber only as small signals, Ask's rainbow orb as the one colourful *object*. Data is drawn in colour (owner, 2026-11-28): charts, split bars, asset groups and category bars use the calm data palette `--chart-1..5`; actions and text stay ink. No themes or accent colours to choose from, no gradient or coloured hero slabs, no tinted icon tiles. Dark mode is the same system reversed. The tokens live in `frontend/src/index.css` (`:root`, and `.dark` for what differs in dark mode).
- **Never strip crafted visual identity when redesigning** (owner enforced, 2026-11-30). Merchant and bank MerchantLogo brand colours and images, the Odometer count-up and staged reveal motion, the Ask orb, and the display figure type are product identity. A redesign keeps every logo, colour and motion it inherits; it may only improve how they sit. Before shipping any visual change, compare before and after screenshots in both languages at 375px and desktop. Removing logos, colours or motion without the owner's explicit request is a release-blocking regression.
- **A real bank needs an account.** No route hands the browser a bank connection or reads bank data from one; members link through `/api/me/connect`. The demo and CSV import need no account.
- **"Today" is the visitor's calendar day.** The browser sends `X-Client-Date`; `backend/plainsight/clock.py` uses it when it is within a day of the server's date. Never call `date.today()` for a user-facing date.
- **The product's name and contact live in `frontend/src/brand.ts`** (a rename is under way: see `docs/naming.md`). Contact: support@gaoyuan.work.
- **Copy style:** sentence case. No ALL-CAPS tracked "AI-looking" labels. One idea per line. Every UI string needs English and Simplified Chinese (`useAppLang()`; landing copy in `frontend/src/copy.ts`).
- **One definition of "safe to spend":** until the next predicted income (else 30 days): cash (the lower of available and balance, so an overdraft line never counts) − bills due by then, including card payments the user's habit predicts − tax set aside (only if self-employed) − a cushion of 1 month of essentials (2 if income is irregular; user can change it). The cushion is a target: it holds back only what's left, so safe is 0 while it fills and negative only for a real shortfall (`safe.safe_to_spend` in `backend/plainsight/safe.py` → `cash.safe`, mirrored in `cash.free_cents`). Home, the purchase check, Ask, alerts and the reveal dialog all read it; nothing computes its own.

## Work loop
1. Branch from `main` (or the branch named in `HANDOFF.md`); one workstream per branch or worktree.
2. Tests must stay green:
   - `cd backend && ruff check && python3 -m pytest -q` (731 tests; ruff runs the pyflakes rules in `backend/ruff.toml`)
   - `cd frontend && npx tsc -b && npm run build && npx playwright test --trace off` (174 tests; needs the build)
3. Add a test with every behaviour change. Never skip or delete a test to get green.
4. Commit, push, then deploy that pushed commit to production. Deploys are git revisions, so roll back by redeploying an older SHA. See "Deploy" in `HANDOFF.md`.
5. Check the live site (`/api/health` should show `ai: true` and `plaid_env: production`).

## Owner preferences
- Reply in Simplified Chinese, warm and encouraging; give clickable links rather than instructions.
- Don't stop to ask for routine approvals; act, verify, report. Ask only for product-direction decisions or anything irreversible.
