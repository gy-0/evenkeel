# State ownership

Where each piece of state lives, who may write it, and how long it lasts. Money is never state: every figure is
recomputed from the bank data on each request (`overview.build`), so nothing below caches a balance or a total.
`backend/tests/test_architecture.py` and `frontend/scripts/check-architecture.mjs` fail when a table or a browser
storage key exists that this page doesn't list.

## Database (`store.py`, Postgres on Neon; SQLite in tests)
| Table | Holds | Written by | Read by |
|---|---|---|---|
| `ps_users` | a member: name, plan, billing ids | `auth` (sign-up), `billing` (plan changes), `store.delete_user` | `auth`, `billing`, `jobs` |
| `ps_billing_subscriptions` | latest verified Dodo snapshot per subscription (member, customer, status, event time, access deadline); deleted with account, no raw webhook or payer details | `billing` | `billing`, member deletion guard |
| `ps_passkeys` | a member's passkeys | `auth` | `auth` |
| `ps_credentials` | a member's email/password scrypt hash or OAuth identity (Google, Apple) | `auth` | `auth` |
| `ps_statement_refs` | member-entered official statement closing balances in integer cents, scoped by owner, linked item, account, currency and close date; erased on unlink/deletion | `statement_check` | member statement checks and authorized private month close export |
| `ps_transaction_reviews` | member and linked item, reviewed row-version key only; deleted on unlink or account deletion | `me` explicit review/unreview | `me` |
| `ps_close_filings` | member, linked item, calendar month, versioned row digest and one worksheet-only classification; no amounts, merchant text or notes; removed on unlink or account deletion | `close_routes` validates a visible posted row; `store.change_close_filing` saves or clears that single filing | `close_routes` month preview and export |
| `ps_sessions` | signed-in sessions (the `ps_session` cookie) | `auth` | `auth` |
| `ps_items` | linked banks: the sealed Plaid token (`vault`), sync cursor, status | `me` (link, sync), `jobs` (a Plaid webhook marks an error) | `me`, `jobs` |
| `ps_prefs` | a member's own settings: hidden bills, edits, rules, goals, tax and cushion, memory, dismissed alerts, card profile | `store.set_prefs` (called by `me`) | `store.get_prefs` |
| `ps_notifications` | alerts already raised, so each is sent once | `jobs` | `jobs` |
| `ps_push` | web-push subscriptions | `jobs` | `jobs` |
| `ps_usage` | Asks used per member per month (the Plus allowance) | `me` | `me` |
| `ps_ask_logs` | Ask questions, intents, routers, answers, fallback flags and latency for quality review | `me` (`record_ask_log`), `app` | `me` (`/api/me/ask-logs`) |
| `ps_merchant_names` | cached clean display names and domains for unrecognised merchant descriptors (misses cached too) | `enrich` | `enrich` |
| `ps_funnel` | anonymous daily counts of closed-set product events (no user ids, no amounts) | `app` | `store` |
| `ps_visitor_salts` | today's random salt for counting unique visitors; every other day's row is deleted on the first visit of a new day | `app` | `store` |
| `ps_visitors` | one 16-hex salted hash per browser per day (no IP, no user agent, no user id); the count is the daily unique visitors | `app` | `store` |
| `ps_referral_clicks` | one row per click through the card gateway: token (sub-ID attribution key), card, surface, state machine clicked→approved→payable→paid/forfeited; user_id only when the clicker was signed in | `app` | `store` |

Demo-only review marks use `ps.demo.reviews.<persona>` in tab session storage; neither member nor CSV transaction data is written there.

## Server memory (per serverless instance; lost on a cold start, never shared)
| What | Owner | Bound |
|---|---|---|
| merchant and bank icons | `logos._ICONS`, `plaid._LOGOS` | 512 / 500 entries, least recent dropped |
| enriched merchant names and domains | `enrich._CACHE` | 2,048 entries, least recent dropped |
| landing snapshot and example answers | `app._DEMO_SNAPSHOTS`, `app._DEMO_EXAMPLES` | one day's entries |
| hourly caps on bank links, model calls and merchant lookups | `app.CONNECT_LIMIT`, `app.LLM_LIMIT`, `enrich.ENRICH_LIMIT` (`limits.HourlyLimit`) | one hour |
| passkey challenges already used (replay guard) | `auth._USED_CHALLENGES` | until expiry |
| the database engine, the eval run | `store._engine`, `evals.run` (`lru_cache`) | process |

## Request scope
| What | Owner |
|---|---|
| the visitor's calendar day (`X-Client-Date`) | `clock` (a `ContextVar`, set by `app`'s middleware) |

## Browser (`localStorage` unless noted)
"Delete my data" in Settings removes every key below except the language and the theme.

| Key | Holds | Owner |
|---|---|---|
| `plainsight.lang` | interface language, once chosen (a `?lang=` link or the language switch; until then the browser's language) | `i18n.ts` (the only reader and writer) |
| `plainsight.theme` | light, dark or system | `theme.ts` |
| `plainsight.member` | "this browser has signed in before", so the app asks for the session first | `App.tsx` |
| `plainsight.connections.v1` | which demo or CSV source was open | `App.tsx` |
| `plainsight.goals.v1` | a visitor's goals (members keep them in `ps_prefs`) | `App.tsx` |
| `plainsight.memory.v1` | a visitor's remembered facts (members: `ps_prefs`) | `App.tsx` |
| `plainsight.hidden-recurring.v1` | a visitor's hidden bills (members: `ps_prefs`) | `App.tsx` |
| `plainsight.dismissed-attention.v1` | dismissed "needs you" items | `components/NeedsYou.tsx` |
| `plainsight.month-card.v1` | the month card already seen | `pages/Home.tsx` |
| `plainsight.safe-settings.v1` | a visitor's tax and cushion settings (members: `ps_prefs`) | `safe.ts` |
| `plainsight.card-profile.v1` | a visitor's own answers about their credit standing (members: `ps_prefs`) | `cards.ts` |
| `plainsight.aid` | the anonymous analytics id | `analytics.ts` |
| `plainsight.link-session.v2` (sessionStorage) | only during bank sign-in: ephemeral Link token, member ID, deadline, and for update mode an owner/item-scoped verification proof. Never an access token. Cleared on completion, exit, sign-out or fresh non-callback boot. | `App.tsx` |
| `plainsight-link-token` (sessionStorage, retired) | removed on boot, never resumed without a bound member | `App.tsx` |
| `plainsight-web` | not stored: the analytics event source name | `analytics.ts` |
