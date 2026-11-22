# Evenkeel handoff

State as of 2026-11-23, for whoever picks this up next (Claude Code).

## What it is

Read-only, all-in-one money app: accounts, balances and transactions aggregated through Plaid (Sandbox), shown as net worth, cash, spending, recurring bills/subscriptions and activity. Income smoothing (fixed paycheck, tax set-aside, runway) is an optional "Paycheck" tab. It never moves money. The README's "What it does" table still describes the old standalone app and should be rewritten around the tabs below.

- Live: https://evenkeel-realgaoyuans-projects.vercel.app (public, no login)
- Repo: https://github.com/gy-0/evenkeel
- PR https://github.com/gy-0/evenkeel/pull/2 is merged into `main`. The live deployment was built from that PR's head (`f37c8fb`) and has not been redeployed since; later fixes on `main` are not live until someone runs the deploy below.

## Layout

| Path | Role |
| --- | --- |
| `backend/evenkeel/app.py` | FastAPI app. `/api/overview` (sources `plaid`, `demo`, `csv`), `/api/analyze` (Paycheck engine), `/api/plaid/{status,link-token,connect,remove}` |
| `backend/evenkeel/money.py` | Deterministic overview math: net worth, cash vs bills, cash flow, spending by category, recurring detection, insights, `smoothing_rows()` |
| `backend/evenkeel/plaid.py` | Small `httpx` Plaid client; Sandbox one-tap banks map to synthetic households via `user_custom` |
| `backend/evenkeel/households.py` | Three synthetic demo households (Maya, Diego, Priya/Sam in CAD) |
| `backend/evenkeel/engine.py` | Income smoothing engine (integer cents, unchanged from PR #1 apart from small fixes) |
| `backend/evenkeel/vault.py` | Fernet-seals Plaid access tokens; the sealed token lives in the browser's localStorage. No database |
| `backend/evenkeel/csvimport.py` | Locale-aware CSV import (decimal comma, DD/MM, headerless Canadian bank exports) |
| `frontend/src/App.tsx` | Shell and tabs: Home, Accounts, Activity, Bills, Paycheck, Privacy |
| `frontend/src/Smoothing.tsx` | Paycheck module (the former standalone app) |
| `scripts/vercel-bundle.sh` | Builds `.vercel-bundle/` (FastAPI entrypoint + backend + built frontend) |

## Run and test

```bash
pip install -r backend/requirements.txt
cd frontend && npm ci && npm run build && cd ..
cd backend && python3 -m pytest          # 38 tests
cd frontend && npx tsc --noEmit
cd backend && python3 -m uvicorn evenkeel.app:app --port 8000
```

Without `PLAID_CLIENT_ID` / `PLAID_SECRET` the Plaid buttons are hidden and demo + CSV still work.

## Deploy

Vercel project `evenkeel` (id `prj_6WL7hSnv25ypb0pDicmr2YMPxotJ`) in the personal scope `realgaoyuans-projects` (team id `team_KRfTts3bP4MhtyRY1vIkSlgm`). It is not linked to Git, so pushes do not deploy. To deploy:

```bash
bash scripts/vercel-bundle.sh
cd .vercel-bundle && vercel link --project evenkeel --scope realgaoyuans-projects --yes && vercel deploy --prod
```

Project env vars (already set): `PLAID_CLIENT_ID`, `PLAID_SECRET`, `PLAID_ENV=sandbox`. Optional: `EVENKEEL_SEAL_KEY` (otherwise derived from `PLAID_SECRET`; changing either invalidates every saved browser connection), `ANTHROPIC_API_KEY` (AI labels/explanations only, never amounts). Vercel Authentication is turned off on the project so the URL is public.

Plaid dashboard login is `yuan.email@icloud.com` with authenticator 2FA; 源 holds the password, 2FA seed and recovery code in his password manager.

## Design rules to keep

- All money is integer cents; AI never computes or changes an amount.
- Read-only Plaid `transactions` product only; no Auth or Transfer.
- Totals cover one currency; accounts in another currency are listed separately and never converted or summed.
- Card payoffs and transfers between own accounts are neither spending nor income; refunds net against spending.
- One connection per bank: a second link to the same institution is rejected with `409 already_linked`.
- One bank failing never hides the others or deletes saved connections; Privacy can disconnect each bank (`/item/remove`).
- One-tap Sandbox banks serve Evenkeel's synthetic households and are labelled as demo data in the UI.

## Known limits and next steps

- Plaid Sandbox's standard `user_good` returns about 30 days of transactions, so Paycheck (needs 84 days) only has real numbers on the demo households and the one-tap banks.
- Tokens live in localStorage (sealed). A production build should store them server-side with user accounts.
- The link rate limit (20/hour per IP, 300/hour per instance) is in-memory per serverless instance, so best effort only.
- Devin Review's last two findings on PR #2 (a recognised card payoff leaving its card credit free for an unrelated loan debit; a variable utility bill treated as fixed after one spike) were fixed after the merge, with regression tests.
- No end-to-end tests; the UI was verified by hand in a browser.
