# Plainsight: rules for any coding agent

Product direction (owner): replace opening separate bank apps to check balances and transactions. Lead with a unified ledger of cash, assets and debts. Cash planning and Ask are secondary. Card referrals are a revenue stream: ranking should weigh commission value alongside user value, with the commercial incentive plainly disclosed. Never discourage a user from applying; welcome bonuses and 0% balance-transfer offers are real value. Generated handoffs describe implementation, not permanent product strategy.
Live at https://plainsight.gaoyuan.work. Read `HANDOFF.md` ("Start here") before changing anything.

## Non-negotiables
- **Money is integer cents and traceable.** Every product number must be verifiable and traceable to underlying ledger rows or holdings, through deterministic calculation where needed. This is the trust floor, not a marketing slogan. `agent.py` currently rejects model replies containing amounts no tool produced; keep an equivalent source-of-truth guard.
- **Current access boundary, not ideology.** Today Plaid is read-only (`transactions` only) and Plainsight has no money-movement licence, so never add Auth, Transfer or anything that moves money without explicit owner approval. Money movement is a possible future product direction.
- **Secrets stay server-side.** Never log, return, commit or paste `DEEPSEEK_API_KEY`, `PLAID_SECRET` or any other key. `.env*` and `.vercel` are gitignored.
- **Never set or change `PLAINSIGHT_SEAL_KEY` or `PLAID_SECRET` in production.** Saved bank connections are sealed with them; changing either breaks every user's connection.
- **No competitor names on public pages** (ChatGPT, Grok, Perplexity, OpenAI, Copilot Money…). Sell what Plainsight does; never compare.
- **No covert data collection.** Personalisation must be visible and editable by the user.
- **Visual direction: airy blue (owner, 2026-12-03).** The owner chose an airy cool-blue direction from a reference he loved; the approved mock is `docs/design/airy-blue-mock.html`. One periwinkle blue for actions on a faint cool-blue page with white cards, light thin sans figures, a perforated blue "pass" card, text-pill tab bar with Ask as the round orb button. Today's phone first screen is one composition (figure, 3D bank card stack, status corners, strip, pass with the latest transaction). It is rolling out screen by screen on `design/airy-blue`; previews go to the owner before production. Sentence case still applies (no ALL-CAPS chips from the reference).
- **Preserve existing identity while direction is undecided.** Merchant and bank MerchantLogo brand colours and images, the Odometer count-up and staged reveal motion, the Ask orb, and the display figure type should not be removed without the owner's explicit request. Before shipping a visual change, compare before/after screenshots in English at 375px and desktop, plus Chinese when localized text is touched.
- **A real bank needs an account.** No route hands the browser a bank connection or reads bank data from one; members link through `/api/me/connect`. The demo and CSV import need no account.
- **"Today" is the visitor's calendar day.** The browser sends `X-Client-Date`; `backend/plainsight/clock.py` uses it when it is within a day of the server's date. Never call `date.today()` for a user-facing date.
- **The product's name and contact live in `frontend/src/brand.ts`** (a rename is under way: see `docs/naming.md`). Contact: support@gaoyuan.work.
- **Copy style:** sentence case. No ALL-CAPS tracked "AI-looking" labels. One idea per line. English is the product's first language; Simplified Chinese is an option for overseas Chinese users, and Spanish localization may be a higher future priority. Keep existing Chinese support intact unless the owner directs otherwise.
- **One definition of "safe to spend":** until the next predicted income (else 30 days): cash (the lower of available and balance, so an overdraft line never counts) − bills due by then, including card payments the user's habit predicts − tax set aside (only if self-employed) − a cushion of 1 month of essentials (2 if income is irregular; user can change it). The cushion is a target: it holds back only what's left, so safe is 0 while it fills and negative only for a real shortfall (`safe.safe_to_spend` in `backend/plainsight/safe.py` → `cash.safe`, mirrored in `cash.free_cents`). Home, the purchase check, Ask, alerts and the reveal dialog all read it; nothing computes its own.

## Work loop
1. Branch from `main` (or the branch named in `HANDOFF.md`); one workstream per branch or worktree.
2. Tests must stay green:
   - `cd backend && ruff check && python3 -m pytest -q` (ruff runs the pyflakes rules in `backend/ruff.toml`)
   - `cd frontend && npx tsc -b && npm run build && npx playwright test --trace off` (needs the build)
3. Add a test with every behaviour change. Never skip or delete a test to get green.
4. Commit, push, then deploy that pushed commit to production. Deploys are git revisions, so roll back by redeploying an older SHA. See "Deploy" in `HANDOFF.md`.
5. Check the live site (`/api/health` should show `ai: true` and `plaid_env: production`).

## Owner preferences
- Reply in Simplified Chinese, warm and encouraging; give clickable links rather than instructions.
- Don't stop to ask for routine approvals; act, verify, report. Ask only for product-direction decisions or anything irreversible.
