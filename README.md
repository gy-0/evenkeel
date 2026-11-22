# Evenkeel

All-in-one, read-only money app. Evenkeel aggregates bank accounts, cards, investments and loans through Plaid (Sandbox in this build) and shows net worth, cash flow, spending, recurring bills and subscriptions in one place. Income smoothing, which turns lumpy deposits into a safe fixed paycheck with a tax set-aside and runway forecast, is an optional module inside it.

This MVP needs no bank login: try one of three synthetic demo households, or import a bank CSV export. It never moves money.

## What it does

| Page | What it shows |
| --- | --- |
| Paycheck | Next fixed paycheck, what is left until payday per day, buffer after the tax reserve, runway with no new income and with slow-month income |
| Last 12 months | Backtest: monthly after-tax income vs the fixed paycheck, missed paychecks, tightest buffer point |
| Income inbox | Every inflow labelled as income, salary, transfer, refund or reimbursement; low-confidence labels ask for review; a correction becomes a rule for that payer |
| Taxes | Reserve to hold now, quarterly due dates and safe-harbor target (US estimated payments, Canadian instalments) |
| Privacy & method | Data handling, how numbers are computed, live classification and explanation checks |

## How the numbers are made

- All money is integer cents (`backend/evenkeel/engine.py`). Tax uses basis points, rounded half up.
- The paycheck is the largest amount, rounded down to $10, that would have been paid on every payday of the history window without the buffer dropping below the floor after tax. It is also capped so the window's paydays never exceed its after-tax income.
- AI is optional and only labels ambiguous inflows and rewords explanations. With `ANTHROPIC_API_KEY` set, Claude gets only date, description and amount; a reworded explanation is rejected if it contains any number the engine did not produce. Without the key, deterministic rules and templates are used.
- `backend/evenkeel/evals.py` measures labelling accuracy on the synthetic data (ground truth included) and explanation consistency, exposed at `/api/evals`.

## Error states

Empty, oversized or unreadable CSV; missing date/description/amount columns; invalid dates or amounts; under 12 weeks of history; no income found; no balance column (balance estimated, can be set in Settings); low-confidence labels; network and server errors.

## Run locally

```bash
pip install -r backend/requirements.txt
cd frontend && npm ci && npm run build && cd ..
cd backend && python3 -m uvicorn evenkeel.app:app --port 8000
```

Open http://localhost:8000. For frontend development, run `npm run dev` in `frontend/` (proxies `/api` to port 8000). Tests: `cd backend && python3 -m pytest`.

## Room for the Albert research tracks

The product map and user-complaint research shape what this version does not do: no subscription, no money movement, nothing to cancel or unlink, and human-readable explanations instead of AI-only answers. Next steps that fit the engine without changing it:

- Read-only bank connection (Plaid Transactions) as a third source next to `demo` and `csv` in `backend/evenkeel/service.py`.
- Transparent pricing and one-click cancellation if a paid tier is added.
- Typed question answering over engine results (`analyze()` output), keeping AI away from arithmetic.

## Deploying to Vercel

`scripts/vercel-bundle.sh` builds the frontend and writes a self-contained `.vercel-bundle/` directory (`app.py` entrypoint, `evenkeel/` backend, `public/` static frontend) that Vercel deploys as a FastAPI app. The production deployment is https://evenkeel-realgaoyuans-projects.vercel.app. Vercel turns on Vercel Authentication for `*.vercel.app` URLs by default; it is disabled on this project so the demo opens without a login.
