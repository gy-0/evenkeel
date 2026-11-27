# Plainsight: rules for any coding agent

Plainsight is a read-only personal finance app. It puts every bank in one place and adds an AI planner ("Ask") whose numbers are always computed by code, never by the model.
Live at https://plainsight.gaoyuan.work. Read `HANDOFF.md` ("Start here") before changing anything.

## Non-negotiables
- **Money is integer cents.** The LLM never computes, rounds or invents an amount; `agent.py` rejects replies containing numbers no tool produced. Keep it that way.
- **Read-only.** Plaid `transactions` only. Never add Auth, Transfer or anything that moves money.
- **Secrets stay server-side.** Never log, return, commit or paste `DEEPSEEK_API_KEY`, `PLAID_SECRET` or any other key. `.env*` and `.vercel` are gitignored.
- **Never set or change `PLAINSIGHT_SEAL_KEY` or `PLAID_SECRET` in production.** Saved bank connections are sealed with them; changing either breaks every user's connection.
- **No competitor names on public pages** (ChatGPT, Grok, Perplexity, OpenAI, Copilot Money…). Sell what Plainsight does; never compare.
- **No covert data collection.** Personalisation must be visible and editable by the user.
- **Copy style:** sentence case. No ALL-CAPS tracked "AI-looking" labels. One idea per line. Every UI string needs English and Simplified Chinese (`useAppLang()`; landing copy in `frontend/src/copy.ts`).
- **One definition of "safe to spend":** until the next predicted income (else 30 days): cash (the lower of available and balance, so an overdraft line never counts) − bills due by then, including card payments the user's habit predicts − tax set aside (only if self-employed) − a cushion of 1 month of essentials (2 if income is irregular; user can change it). The cushion is a target: it holds back only what's left, so safe is 0 while it fills and negative only for a real shortfall (`money.safe_to_spend` → `cash.safe`, mirrored in `cash.free_cents`). Home, the purchase check, Ask, alerts and the reveal dialog all read it; nothing computes its own.

## Work loop
1. Branch from `main` (or the branch named in `HANDOFF.md`); one workstream per branch or worktree.
2. Tests must stay green:
   - `cd backend && python3 -m pytest -q` (627 tests)
   - `cd frontend && npx tsc -b && npm run build && npx playwright test --trace off` (151 tests; needs the build)
3. Add a test with every behaviour change. Never skip or delete a test to get green.
4. Commit, push, then deploy that pushed commit to production. Deploys are git revisions, so roll back by redeploying an older SHA. See "Deploy" in `HANDOFF.md`.
5. Check the live site (`/api/health` should show `ai: true` and `plaid_env: production`).

## Owner preferences
- Reply in Simplified Chinese, warm and encouraging; give clickable links rather than instructions.
- Don't stop to ask for routine approvals; act, verify, report. Ask only for product-direction decisions or anything irreversible.
