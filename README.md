# Plainsight

[![CI](https://github.com/gy-0/evenkeel/actions/workflows/ci.yml/badge.svg)](https://github.com/gy-0/evenkeel/actions/workflows/ci.yml)

**A read-only, all-in-one money app built for people with uneven income.** Plainsight connects bank accounts through Plaid and shows net worth, cash after upcoming bills, spending, subscriptions and cash flow in one place. You can ask it questions in plain English ("Can I afford $400 this week?"). For freelancers it can also turn lumpy deposits into a fixed paycheck, with tax held back.

**Live demo:** https://plainsight.gaoyuan.work. Pick a demo household; there's no sign-up and no real bank needed.

![Landing page](docs/screenshots/landing.png)

![Overview: net worth, safe to spend, Ask, spending, bills and cash flow](docs/screenshots/home.png)

## What's inside

| Tab | What it does |
| --- | --- |
| **Home** | Net worth with a 12-month trend; cash available against bills due in the next 30 days; month-to-date spending by category against your usual pace; and insights such as price hikes, spending spikes and card utilization |
| **Ask** (on Home) | Plain-language questions about spending, affordability, bills, subscriptions, income, cash flow and net worth, answered with the calculation shown |
| **Accounts** | Every linked account grouped as cash, credit, investments or loans; accounts in another currency are listed but never converted or summed |
| **Activity** | Searchable transactions with categories, transfers and card payoffs labelled |
| **Bills** | Recurring charges detected from history (weekly, every two weeks or monthly), each with its next date, price-change alerts, and an option to ignore a false positive |
| **Paycheck** | Income smoothing: the largest fixed paycheck your history could have paid every payday, a tax set-aside (US quarterly estimates or Canadian instalments), runway and a 12-month backtest |
| **Privacy** | What is stored (nothing on the server), how each number is made, and per-bank disconnect |

<table>
<tr>
<td width="62%"><img src="docs/screenshots/ask.png" alt="Ask: can I afford $2,500, with the working shown"></td>
<td><img src="docs/screenshots/mobile.png" alt="Mobile layout with an answered question"></td>
</tr>
</table>

![Paycheck: fixed paycheck from irregular income](docs/screenshots/paycheck.png)

## Design principles

These shaped every decision, and the tests enforce them.

1. **The math is deterministic, and AI never touches an amount.** All money is integer cents. Tax uses basis points rounded half up. An LLM is optional and is limited to three narrow jobs: routing a question to a calculation, labelling ambiguous deposits, and rewording an explanation. A reworded explanation is thrown away if it contains any number the engine didn't produce. An amount the router returns is used only if the user actually typed it.
2. **Trust comes from showing the working.** Every answer lists the steps behind it ("Subtracted every recurring bill expected from Nov 22 to Dec 22 (9 payments)") and says whether rules or a model read the question.
3. **It's read-only.** It uses Plaid's `transactions` product only: no Auth, no Transfer, nothing that can move money.
4. **Money is counted once.** Card payoffs and transfers between your own accounts are neither spending nor income. A generic "AUTOMATIC PAYMENT" is paired with the matching card credit before it is treated as a transfer, and refunds net against spending.
5. **One failure doesn't hide the rest.** If one bank fails, the others still show; balances turn to "unavailable" rather than $0; saved connections are never deleted on error.
6. **It costs nothing to run by default.** Without an LLM key, everything (including Ask) runs on rules and templates.

## How Ask works

```
"Can I afford $2,500 before December?"
        │
        ▼
 1. Understand ──► Query{intent: afford, amount: 250000¢, days: 30}
    rules by default; optionally an LLM via any OpenAI-compatible API (DeepSeek by default)
    the LLM sees only the question + category and merchant names: no balances, no amounts
        │
        ▼
 2. Calculate ──► available cash − bills due in window = safe to spend   (integer cents)
        │
        ▼
 3. Explain ───► headline, sentence, facts, matched bills or transactions, "how this was worked out"
```

The LLM's output is validated. An unknown intent falls back to the rules, an unknown merchant is dropped, and an amount the user didn't write is ignored (`backend/tests/test_ask.py`).

## Architecture

```
frontend/  React 19 + TypeScript (Vite), Tailwind CSS v4, shadcn/ui (Radix), Recharts, Motion
  src/App.tsx         shell and tabs
  src/Ask.tsx         question box and answer card
  src/Smoothing.tsx   Paycheck module
  e2e/                Playwright tests against the real app
backend/   FastAPI, stateless, no database
  plainsight/money.py      overview math: net worth, cash vs bills, cash flow, categories, recurring detection, insights
  plainsight/ask.py        question → typed query → answer from the overview
  plainsight/engine.py     income-smoothing engine (paycheck, tax reserve, runway, backtest)
  plainsight/plaid.py      small httpx Plaid client (link, sync with pagination restarts, item removal)
  plainsight/vault.py      Fernet-sealed access tokens, held by the browser
  plainsight/csvimport.py  locale-aware CSV import (decimal comma, DD/MM, headerless bank exports)
  plainsight/ai.py         optional OpenAI-compatible LLM client (DeepSeek by default)
  plainsight/households.py three synthetic demo households (US and Canada)
```

All three sources (Plaid, demo and CSV) normalize into the same accounts and transactions shape and go through one `overview.build()` function. The Plaid access token is sealed server-side and kept in the browser's localStorage, so the server stores nothing. A production build would move tokens to server-side storage behind user accounts.

## Run locally

```bash
pip install -r backend/requirements.txt
cd frontend && npm ci && npm run build && cd ..
cd backend && python3 -m uvicorn plainsight.app:app --port 8000
```

Open http://localhost:8000 and pick a demo household. For frontend work, run `npm run dev` in `frontend/`; it proxies `/api` to port 8000.

Optional environment variables:

| Variable | Effect |
| --- | --- |
| `PLAID_CLIENT_ID`, `PLAID_SECRET`, `PLAID_ENV=sandbox` | Enables "Connect with Plaid" and the one-tap Sandbox banks |
| `PLAINSIGHT_LLM_API_KEY` (or `DEEPSEEK_API_KEY`) | Turns on the optional LLM layer |
| `PLAINSIGHT_LLM_BASE_URL`, `PLAINSIGHT_LLM_MODEL` | Any OpenAI-compatible endpoint; defaults to `https://api.deepseek.com` and `deepseek-chat` |
| `PLAINSIGHT_SEAL_KEY` | Key for sealing Plaid tokens; derived from `PLAID_SECRET` if unset |

## Tests

```bash
cd backend && python3 -m pytest          # engine, overview math, Ask, API
cd frontend && npm run build && npm run e2e   # type-check, build, Playwright end-to-end
```

CI runs all of these on every push and pull request.

## Deploy

The repository root is a Vercel FastAPI project: `app.py` is the entrypoint, `requirements.txt` holds the runtime dependencies, and `vercel.json` builds the frontend into `public/`, which the CDN serves. Deploy with `vercel deploy --prod` from the repository root, or let Vercel build a pushed commit. `scripts/vercel-bundle.sh` still builds a self-contained `.vercel-bundle/` for manual deploys.
