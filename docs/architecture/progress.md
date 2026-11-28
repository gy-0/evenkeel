# Architecture work: progress and task pool

**Status (2026-11-28): converged.** Every governance area has been audited (see "Done" and "Looked at and left alone");
what remains needs the owner ("Waiting for the owner"). 31 batches, 24 ADRs, every rule guarded by a test or the build. The area-by-area evidence is in `audit.md`.

Goal: lower entropy without changing behaviour. Each batch is one commit: baseline tests, migrate every caller,
delete what it replaces, add a guard so it can't come back. Decisions are in `decisions.md`; the map is `map.md`.

## Done
- **Batch 1 · one design, no flag (ADR-001).** Folded 19 always-true `useNext()` branches with a symbol-aware codemod,
  deleted 4 `*Classic` components and `useNext`, renamed the `*Next` components to plain names, fixed stale
  "preview" comments. −245 lines. Guard: `frontend/scripts/check-architecture.mjs` in `npm run build`.
  Frontend 166/166.
- **Batch 2 · layered domain (ADR-002).** `money.py` was primitives + safe to spend + overview assembly, importing
  upward through in-function imports (cycle money ↔ advisor/plan/review/credit). Now `money` ← `advisor/plan/review/
  credit` ← `safe` (the one definition) ← `overview` (`overview.build`). `advisor.purchase` takes `safe=` from its
  caller. Guard: `backend/tests/test_architecture.py` (no new cycles incl. late imports, known-cycle list only
  shrinks, money imports nothing above it, only safe.py defines safe to spend). Backend 700, frontend 166.
- **Batches 3–4 · no import cycles left (ADR-003, ADR-004).** `ask.py` → thin entry over `rules.py` (the engine,
  renamed) and `agent.py`; one Chinese category table (`money.CATEGORY_NAMES_ZH`, matched to the frontend by a
  contract test); `plaid_overview` moved from `app.py` to its only caller `me.py`. Guard: zero cycles, nothing
  imports `app`, `ask` above its engines, category table contract.
- **Batch 5 · one error shape (ADR-005).** `errors.error()` replaces `app.error` and four `_err` copies; two hand-built
  responses in me.py migrated. Guard: no hand-built error JSON. Backend 704.
- **Batch 6 · one list of settings (ADR-006).** `config.SETTINGS` (31 names, each described) and `config.get` are the
  only way to read the environment; the unused `EVENKEEL_*` fallback removed after checking production names.
  Guard: no environment reads outside config.py, every name read is listed.
- **Batch 7 · one money formatter (ADR-007).** `explain.money(cents, currency, places)` with `places` = auto, cents or
  whole; `money._m` deleted, `digest._m` delegates, the overview's whole-dollar text uses `places="whole"`. Guard: no
  hand-written `f"{x / 100:,…}"` outside explain.py. Backend 705, frontend 166.
- **Batch 8 · lint in CI (ADR-008).** ruff with the pyflakes rules (`backend/ruff.toml`); 35 findings fixed (dead
  imports left by the moves, four unused locals, an annotation naming `date` without importing it). Guard: CI step
  "Lint backend". Backend 706, frontend 166.
- **Batch 9 · today comes from the clock (ADR-009).** `clock.server_today()` names the one deliberate use of the
  server's date (the Ask allowance month); overview's empty-data fallback now uses the visitor's day. Guard: no
  system-date reads outside clock.py. Backend 707.
- **Batch 10 · one month-adder.** `money._add_month(d)` was `money.add_months(d, 1, d.day)` (checked equal on every
  day of 2020–2027); deleted.
- **Batch 11 · the map is enforced (ADR-010).** The table had two imports pointing up it (households → money,
  evals → service); the table was wrong, not the code. Fixed, and a guard now parses the table and fails on any
  upward import. Backend 708.
- **Batch 12 · one date formatter (ADR-011).** `explain.day` / `explain.month` replace six helpers and ~20 inline
  formats. Guard: no hand-written date formats outside explain.py; `test_explain.py` pins money and date text.
  Backend 712.
- **Batch 13 · private means private (ADR-012).** Seven underscored helpers used across modules got public names.
  Guard: no module imports or reaches another's `_name`. Backend 713.
- **Batch 14 · one money formatter in the frontend (ADR-013).** `format.symbol()` replaces six copies of the
  currency rule; "CA$" fixed in two places; `money()` prints "−" like every screen. Guard: build check + a CAD e2e.
- **Batch 15 · nothing unused stays (ADR-014).** Deleted 8 unused files and 3 unused exports, folded the last
  design-flag checks (Accounts, notify, `data-design`). Guard: every source file reachable from main.tsx.
- **Batch 16 · imports at the top (ADR-015).** 21 in-function imports hoisted (one a duplicate, two with comments
  about cycles that no longer exist); `auth.b64` and `safe._profile_essentials` deleted. Guard: ruff PLC0415.
- **Batch 17 · the name is written once (ADR-016).** 90 frontend and 17 backend hand-written "Plainsight"s now read
  `BRAND`; domain and support address from brand.ts; the stored default member name pinned on both sides. A rename is
  now brand.ts + brand.py + static assets. Guards on both sides; backend 716.
- **Batches 18–20 · infrastructure (ADR-017, ADR-018).** One hourly cap (`limits.HourlyLimit`) replaces two copies in
  app.py; icon fetching and its caches move from the HTTP entry to `logos.icon` and `plaid.logo`; `ai.py`'s two copies
  of the chat request become one `_complete`. Audited and found single-sourced already: logging (one logger per module,
  no prints), auth (every route resolves the member through `auth.current_user`), outbound HTTP (every call has a
  timeout; failures fall back to rules/templates or a clear error), frontend data access (all through api.ts).
- **Batch 21 · state map (ADR-019).** `state.md` maps tables, caches, limits and browser keys to owners; the dead
  browser-held `"plaid"` source is removed. Guards on both sides.
- **Batch 22 · one minus sign across the stack (ADR-020).** The backend prints "−" like the screens; `advisor`'s two
  hand-built signs become `m(x)`. Closes the pool's "cross-stack money formatting" item.
- **Batch 23 · motion curves named once (ADR-021).** 22 hand-written easing arrays and four local `ease` copies use
  `lib/motion.ts`. Guard in the build.
- **Batch 24 · cards carry their own Chinese (ADR-022).** One translation path for Ask's cards (the server), not two;
  fixes a card that read English to Chinese readers. `widget-zh.ts` deleted. Contract tests over every card, and over
  every cadence the server can send (each needs its Chinese in `lib/zh.ts`).
- **Batch 25 · facts written in both languages (ADR-023).** Two English-matching translators in rules (with a regex
  that re-parsed dates) replaced by Chinese written beside each fact; subcategory names move to `money`. Answers
  byte-identical on 18 questions; guard on advisor's facts. The sweep also found two Chinese category tables that
  ADR-003 should have removed: `alerts.CAT_ZH` (unused since batch 3) and `review.CATEGORY_ZH` (an identical copy);
  both gone, and the ADR-003 test now fails on any backend module but money.py spelling a category's Chinese.
- **Batch 26 · leftovers.** A backend check now fails on module-level constants nothing reads (ruff can't see them);
  it found `logos.DOMAINS`, an allow-list an older logo route used. `design.ts` (named for the old design switch)
  held only `themeColor`, which moves to `theme.ts`.
- **Batch 27 · frontend edges.** `api.analyze()` (the paycheck engine's endpoint, which no screen calls since the
  paycheck views were retired) and the seven types only it used are deleted (−65 lines). The map's frontend table now
  names every module and corrects "pages fetch nothing" (a panel may load its own small data through api.ts).
  Guards: an export nothing names fails the build; `fetch` outside api.ts / auth.ts / analytics.ts fails the build;
  a top-level or lib/ module missing from the map fails the build.
- **Batch 28 · copy-paste sweep.** A whole-codebase scan for repeated blocks (4+ normalised lines, both stacks; the
  script is in the commit message) found five; four are merged: the passkey checks' shared start (`auth._verify_input`,
  `_passkey_rejected`), the billing webhooks' parsing and member lookup (`billing._event`, `_member`), the fields every
  recurring item records about its charges (`money._seen_in`), and the planner charts' tooltip. The fifth, income
  rhythm (`plan`) against bill cadence (`money`), shares only its first lines and stays two concepts. `App.addGoal`
  now calls `addGoalRaw` instead of repeating it. Guard: `test_no_block_is_copied` fails on any six meaningful lines
  repeated anywhere in either stack.
- **Batch 29 · one set of design tokens (ADR-024).** The `html.design-next` override layer over the old navy-and-green
  tokens is folded into one `:root` and one `.dark` (effective values computed per theme), the class is gone, and dead
  CSS deleted. A 12,824-element computed-style snapshot in light and dark, desktop and phone, is identical before and
  after. Guards: no design class anywhere; no CSS for classes nothing renders.
- **Batch 30 · tests share their helpers.** The copy-paste check now covers `backend/tests` and `frontend/e2e`; the
  repeated `maya` fixture moves to `tests/conftest.py`, the fake model (`script`, `call`) to `tests/fakes.py`, two
  memory tests stop patching the model by hand, and Stripe's signed request is one helper. The fake model now records
  a copy of each request (what was actually sent); one test read the first request for results that only the last
  one carries, and now reads the last.
- **Batch 31 · the strict sweep.** Scans at 4 lines / 100 characters over every directory, tests included: the
  language idiom (`useAppLang()[0] === "zh"` plus a hand-made `L`) in 19 components becomes `useLang()`; the
  recurring-series key and the median day gap get one helper each in `money`; the members' test client,
  `sign_in` and `fake_plaid` move from `test_me.py` to `conftest.py` / `fakes.py` (no more test files importing
  another's fixtures); `no_llm` becomes one autouse fixture; two answer-card tests use the shared fake model; e2e
  specs share `freshVisitor()` and drop a second copy of the base URL. The last two repeats followed: the payment
  webhooks share `billing._verified_event`, the test clients `conftest.use_member_db`. The 4-line scan is now 0.

## Task pool (highest value first)
| # | Area | Entropy found | Plan | Status |
|---|---|---|---|---|
| 1 | UI | ~~`useNext()` is always true: 19 dead `!next` branches, 4 `*Classic` components, a flag API | Fold every branch to the live path, delete the classic components and `useNext`~~ | done (batch 1) |
| 2 | Domain | ~~Cycle money ↔ advisor/plan/review/credit (hidden by in-function imports): `money.py` both computes primitives and assembles the overview | Move overview assembly into its own module that sits above money; money imports nothing above it~~ | done (batch 2) |
| 3 | Ask | ~~Cycle agent ↔ ask ↔ widgets | Find the shared pieces and give them one owner below both~~ | done (batch 3) |
| 4 | HTTP | ~~Cycle app ↔ jobs ↔ me (`me` imports `app`) | Move what `me` borrows from `app` into the service layer~~ | done (batch 4: moved to its only caller) |
| 5 | API | ~~Five error-response helpers (`app.error`, four `_err`) | One `errors.error()`; every route uses it~~ | done (batch 5) |
| 6 | Config | ~~`os.environ` read in six modules beside `config.env` | Every setting read through `config`; guard forbids `os.environ` elsewhere~~ | done (batch 6) |
| 7 | Formatting | ~~Three money formatters (`explain.money`, `digest._m`, `money._m`) | One formatter~~ | done (batch 7) |
| 8 | Guards | ~~Nothing stops cycles or stray env reads from returning~~ | ~~Architecture tests for every rule above~~ | done (batches 1–7: 10 backend checks, 1 frontend script) |
| 9 | Lint | ~~Dead imports and locals after the moves~~ | ~~ruff (pyflakes rules) in CI~~ | done (batch 8) |
| 10 | Clock | ~~Two modules read the system date directly~~ | ~~`clock.today` / `clock.server_today` only~~ | done (batch 9) |
| 11 | Map | ~~Map's layers unenforced and wrong twice~~ | ~~Fix the table, guard upward imports~~ | done (batch 11) |
| 12 | Formatting | ~~Six date helpers, ~20 inline formats~~ | ~~`explain.day` / `explain.month`~~ | done (batch 12) |
| 13 | Interfaces | Seven underscored helpers imported across modules (`advisor._matches`, `_month`, `_essential`, `plan._deposit_label`, `auth._rp`, `money._months_between`, `rules._respond`) | Name them as the public functions they are; guard against importing `_names` across modules | done (batch 13) |
| 14 | Formatting | ~~Six frontend currency rules, Intl "CA$" in two places, mixed minus signs~~ | ~~`format.symbol` / `money` / `compact`~~ | done (batch 14) |
| 15 | Dead code | ~~8 files and 3 exports nothing imports; leftover design-flag checks~~ | ~~Delete; reachability guard~~ | done (batch 15) |
| 16 | Imports | ~~21 in-function imports left from the cycle days; 2 dead functions~~ | ~~Hoist; ruff PLC0415~~ | done (batch 16) |
| 22 | Frontend duplication | ~~review pending~~ | ~~scan both stacks and their tests; merge; guard~~ | done (batches 14, 23, 28, 30) |
| 23 | Cross-stack money text | ~~"-" on the server, "−" on screen~~ | ~~one minus sign~~ | done (batch 22) |
| 24 | Design tokens | ~~`html.design-next` override layer over old tokens~~ | ~~fold into one `:root`/`.dark`~~ | done (batch 29) |
| 17 | Brand | ~~Name hand-written in 24 frontend files and 15 backend modules~~ | ~~`BRAND` from brand.ts / brand.py~~ | done (batch 17) |
| 18 | Infrastructure | ~~Two rate limiters; icon fetching in the HTTP entry; two chat-request copies~~ | ~~`HourlyLimit`, `logos.icon`/`plaid.logo`, `ai._complete`~~ | done (batches 18–20) |
| 19 | State | ~~No state-ownership map; dead browser-held bank source~~ | ~~state.md + guards; remove `"plaid"` source~~ | done (batch 21) |
| 20 | i18n | ~~Two translation paths for Ask's cards; one card English in Chinese~~ | ~~Server writes both languages; contract tests~~ | done (batch 24) |
| 21 | i18n | ~~Facts translated back from English by string matching (rules)~~ | ~~Chinese written beside each fact~~ | done (batch 25) |

## Looked at and left alone
- **Splitting the long modules** (`rules.py` ~1,300 lines). Its parts already share one job (the rules engine) and
  one layer; cutting it into files would move code without lowering coupling.
- **`engine.add_months` vs `money.add_months`.** Same name, different meaning (first of the month vs a clamped day);
  merging would join two concepts.
- **Landing calculator (`FreeTools.safeToSpend`).** It recomputes safe to spend in the browser on numbers the visitor
  types; it is a public demo of the formula and `landing.spec.ts` pins it to the backend's definition.

- **Generating api.ts from the backend.** The ideal single source for the wire contract, but the routes return plain
  dicts, not response models, so OpenAPI can't describe them yet. Until then the contract is held by contract tests on
  the values that drift (category and cadence names, brand, the stored default name, every card's Chinese) and by the
  e2e suite reading real responses. Adding response models is a large change worth its own plan.
- **Logging and observability.** One logger per module, no prints, one handler that logs unhandled errors with the
  path; model and webhook failures are logged and fall back. Nothing to unify.

## Waiting for the owner
- **Merge to `main` and deploy the batches.** They are on `claude/great-meitner-aeeip6` (behaviour-preserving except
  that Ask's Chinese answers now use the screens' category names, and non-USD/CAD amounts read "EUR 12"). `main` has not moved, so it is a fast-forward.
  Another agent works on `main`; merging soon avoids conflicts with this many renamed files.
- **Which language a first visit gets (product decision).** Two rules exist: the landing page follows `?lang=`, the
  `/zh` path, a saved choice, then the browser's language (`copy.initialLang`); the app follows `/zh`, a saved choice,
  else English (`i18n.getAppLang`), ignoring `?lang=` and the browser. One rule would remove a duplicate, but it
  changes what someone sees: a Chinese-language browser opening a demo link would get Chinese. Which do you want?
- **`frontend/e2e/tmp-fresh.spec.ts`.** A screenshot walk-through ("fresh eyes: full journey") committed with the
  memory work: it asserts nothing, writes to `/tmp/plainsight-qa`, and runs in every e2e pass. It looks like a QA
  tool rather than a test; AGENTS.md forbids deleting tests, so it stays until you say: keep, move to `scripts/`, or delete.
- **Three easing curves or one (visual).** Animations use `EASE_OUT` (index.css's `--ease-out`) and two near
  neighbours, `EASE_OUT_QUINT` (safe-to-spend card, page fade, rings) and `EASE_OUT_STRONG` (needs-you rows, account
  sheet). Folding them into one makes motion consistent but changes how those screens feel; a before/after recording
  can be made first. It is then one edit in `frontend/src/lib/motion.ts`.
- **Retire `/api/analyze` (the paycheck engine's endpoint)?** No screen calls it since the paycheck views were retired
  (`ia.spec.ts` asserts "no Paycheck anywhere"); the landing page reads the engine through `/api/demo_snapshot`.
  It is still public and unauthenticated (rate-limited for model use, ADR-017). Removing it would also let
  `service.run`'s explanation path and its tests go. It is an API removal, so it waits for you.
- **Five colours outside the tokens (visual).** The balance chart's falling line is `#e11d48` rather than `--negative`;
  the account sparkline's flat line `#94a3b8` and the debt line `#f59e0b` rather than `--muted-foreground` /
  `--warning`; three cards hand-write their shadow instead of `--shadow-card`. Moving them onto the tokens makes the one
  visual system true everywhere but changes those colours slightly; screenshots first, then a guard against hex in UI
  code (card artwork, the share-card canvas and confetti keep theirs).
- **One payment provider.** `billing.py` carries two complete integrations, Dodo Payments (preferred when configured)
  and Stripe (kept "as an alternative"). Production has neither configured (no `DODO_*` or `STRIPE_*` variables; Plus
  is granted through `PLAINSIGHT_PLUS_USERS`). Choosing one lets the other's checkout, portal, webhook, signature check
  and tests go, and the `stripe_customer` column could be renamed to what it holds.
