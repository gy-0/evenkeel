# Architecture map

The one description of how Plainsight is put together. `backend/tests/test_architecture.py` reads the table below:
it fails if a backend module exists that the table doesn't name, if any import points up the table, or if the import
graph gains a cycle.

## Backend (`backend/plainsight/`), bottom to top
Dependencies only point down this list. Everything is integer cents; no module computes a figure another owns.

| Layer | Modules | Owns |
|---|---|---|
| Foundation | `brand` · `config` · `errors` · `clock` · `limits` · `models` · `logos` · `memory` · `ai` · `store` · `vault` · `webpush` | the product's name and site, settings, the one error-response shape, hourly caps, "today", shared types, logo lookup, remembered facts, the LLM client, persistence, token sealing, push |
| Primitives | `money` · `merchants` · `classify` · `explain` · `engine` · `credit` | categories (with `CATEGORY_NAMES_ZH`), accounts, recurring bills, Plaid conversion; merchant sites; money and date text; the paycheck engine; the credit check-up |
| Sources | `plaid` · `csvimport` · `synthetic` · `households` | turning a bank feed, a CSV or a demo household into accounts and transactions (demo households are categorised by `money`) |
| Analyses | `advisor` · `plan` · `review` · `alerts` · `digest` · `service` · `evals` · `widgets` | spending profile and purchase judgement, paychecks and the 30-day forecast, monthly review and moves, alerts, the weekly email, the demo/CSV paycheck pipeline and its evals, answer cards |
| Safe to spend | `safe` | **the** definition of safe to spend (AGENTS.md); everything reads it, nothing recomputes it |
| Overview | `overview` | `overview.build`: one screen's data for a household, the only place that knows how the modules fit |
| Ask | `rules` · `agent` · `ask` | the deterministic rules engine, the tool-calling agent, and `ask.answer`, the one entry that picks between them |
| Members and HTTP | `auth` · `billing` · `me` · `jobs` · `app` | passkeys, Plus billing, member routes, webhooks and cron, and `app` (the HTTP entry; nothing imports it) |

## Frontend (`frontend/src/`)
| Part | Owns |
|---|---|
| `App.tsx` | the session: which source is loaded, the overview data, navigation; pages receive `d: Overview` and callbacks |
| `api.ts` | the wire contract (types for every response) and the fetch helpers |
| `pages/` | one file per destination section; no data fetching of their own beyond what `App` hands them |
| `components/` | product components; `components/ui/` shadcn primitives; `components/fx/` motion primitives (adapted from MIT libraries, credited in each file) |
| `format.ts` · `i18n.ts` · `copy.ts` | money and date formatting, category names in Chinese (matched to the backend by a test), language, landing copy |
| `index.css` | the one design (ink and paper), its tokens and component styling |

Enforced: `frontend/scripts/check-architecture.mjs` (in `npm run build`) and `backend/tests/test_architecture.py`.
Decisions: `decisions.md`. Work in progress and the task pool: `progress.md`.
