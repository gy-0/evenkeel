# Architecture decisions

Short records: the context, the decision, what it replaces. Newest last.

**2026-11-30 constraint update.** References in older ADRs to an owner-chosen ink-and-paper/data-colour visual direction are implementation history, not final visual authority: the visual direction is undecided until the owner selects from new direction drafts. References to Chinese-language completeness are likewise historical architecture context; English is now the product's first language, existing Simplified Chinese support is maintained, and Spanish may be a higher future localization priority.

## ADR-001 · One implementation per concept, no design flags (2026-11-28)
**Context.** The ink-and-paper redesign was built behind `?design=next` beside the old screens (`*Classic`
components, `useNext()` branches, `*Next` files). The owner then chose one design for everyone, which left the flag
always true: 19 dead branches, four classic components and a flag API that new code kept calling.
**Decision.** A concept has one implementation. A redesign replaces the old screen in the same change; it is not
added next to it. There are no design flags.
**Done.** Folded every branch to the live path with a type-checked codemod (symbol-aware, so a local variable that
happened to be named `next` was left alone), deleted the classic components and `useNext`, renamed
`CreditHealthNext/SafeHeroNext/NeedsYouNext/GoalsNext` to their plain names, corrected comments that still said
"preview". −245 lines.
**Guard.** `frontend/scripts/check-architecture.mjs`, run by `npm run build` (so on every deploy): fails on file names
or components marked as parallel variants (`Next`, `Classic`, `Old`, `Legacy`, `V2`) and on a design flag.

## ADR-002 · Layered domain: primitives, then safe to spend, then the overview; no import cycles (2026-11-28)
**Context.** `money.py` held three layers at once: primitives (categories, accounts, recurring bills, Plaid
conversion), the safe-to-spend calculation (which needs `plan`'s paychecks and `advisor`'s spending profile), and
the overview assembly (which needs `plan`, `review`, `credit`, `merchants`). It could only import upward by hiding
imports inside functions, so `money ↔ advisor/plan/review/credit` was one cycle, invisible to a reader of the file
header. `advisor.purchase` closed a second loop by computing safe to spend itself when not given it.
**Decision.** Dependencies point down: `money` (primitives) ← `advisor`, `plan`, `review`, `credit` ← `safe`
(the one definition of safe to spend, as AGENTS.md requires) ← `overview` (assembles the screen) ← HTTP/Ask.
Imports sit at the top of the file; an import inside a function to dodge a cycle is still a cycle.
**Done.** `safe.py` (17 functions and constants moved verbatim), `overview.py` (`overview.build`, was
`money.overview`); every caller and test moved; `advisor.purchase(..., *, safe=...)` now takes the number from its
caller (both production callers already passed it). The route function `app.overview` became `overview_route`
(path unchanged).
**Guard.** `backend/tests/test_architecture.py`: no new import cycles (in-function imports included); the list of
known cycles may only shrink; `money` imports nothing above it; only `safe.py` defines safe to spend.
**Remaining.** Two known cycles: `agent ↔ ask ↔ widgets`, `app ↔ jobs ↔ me` (task pool #3, #4).

## ADR-003 · Ask has one entry; the rules engine and the agent sit below it (2026-11-28)
**Context.** `ask.py` was both the entry point (`answer`: memory proposals, choosing the model or the rules) and the
deterministic rules engine the agent's tools call, so `agent ↔ ask` was a cycle; `widgets` closed a third edge by
importing a Chinese category table from `ask`. That table also existed a second time in `alerts.py` (keyed by
English name, with five different spellings) and a third time in the frontend.
**Decision.** `ask.answer` is the one entry and only picks the route. The engines sit below it: `rules.py` (was
`ask.py`, moved with `git mv`) and `agent.py`. Category names in Chinese have one table, `money.CATEGORY_NAMES_ZH`,
in the frontend's wording (the words people already see on screen).
**Done.** `answer` lifted into a 60-line `ask.py`; agent, widgets and tests import the helpers from `rules`;
`alerts.CAT_ZH` and `ask.ZH_CATEGORIES` deleted. Visible effect: Ask's Chinese answers now use the screen's names
(e.g. 医疗健康, 服务与订阅, 房租水电) instead of a second spelling.
**Guard.** `test_architecture.py`: `ask` is imported by none of agent/rules/widgets; the backend table and the
frontend `catName()` table must match key for key.

## ADR-004 · The HTTP entry is the top of the graph (2026-11-28)
**Context.** `me.py` (member routes) borrowed `plaid_overview` from `app.py` through an in-function import, making
`app ↔ jobs ↔ me` a cycle. `plaid_overview` had no caller in `app.py` at all.
**Decision.** `app.py` mounts routers and serves the SPA; nothing imports it. Logic lives with its only caller unless
a second caller appears.
**Done.** `plaid_overview` moved to `me.py`; `BANK_ID` (the shape of a Plaid institution id) moved to `plaid.py`;
three unused imports deleted. The backend import graph now has no cycles at all.
**Guard.** `test_architecture.py`: no import cycles (in-function imports counted), and no module imports `app`.

## ADR-005 · One error-response shape, built in one place (2026-11-28)
**Context.** Five helpers built the same `{"error": {"code", "message", "details"}}` response (`app.error` and a
private `_err` in auth, billing, jobs and me), and me.py built two more by hand, one of them with a Chinese message
the helpers couldn't carry.
**Decision.** `errors.error(status, code, message, details=None, zh=None)` is the only way to build an error response;
it matches `ApiError` in `frontend/src/api.ts`.
**Done.** Five definitions → one; 74 call sites and the two hand-built responses migrated (same JSON).
**Guard.** `test_architecture.py`: no module other than errors.py passes `{"error": …}` to `JSONResponse`.

## ADR-006 · One list of settings, read in one place (2026-11-28)
**Context.** Eleven modules read `os.environ` directly; `config.env()` covered only some names and still read the
pre-rename `EVENKEEL_*` names. No page listed all 31 settings (the README named four).
**Decision.** `config.SETTINGS` lists every environment variable with what it does; `config.get(NAME)` is the only
read, and an unlisted name raises. The `EVENKEEL_*` fallback is removed: production sets none of them (checked by
name on Vercel; `PLAINSIGHT_SEAL_KEY` is unset there, so the sealing key still derives from `PLAID_SECRET` and no
saved connection is affected).
**Done.** Every read migrated (auth, ai, agent, app, billing, jobs, plaid, store, vault, webpush); six unused `os`
imports deleted; README points at the list instead of copying part of it.
**Guard.** `test_architecture.py`: no `os.environ`/`os.getenv` outside config.py, and every `config.get("…")`
literal is in SETTINGS. `test_api.py` covers the contract (listed names only, typos raise, old names ignored).

## ADR-007 · One money formatter (2026-11-28)
**Context.** Three formatters turned cents into text: `explain.money` (cents only when there are some),
`money._m` (whole dollars, sign dropped, imported privately by overview) and `digest._m` (always two places, its own
currency rule and minus sign). Currencies other than USD/CAD printed as "$" in one and as their code in another.
**Decision.** `explain.money(cents, currency, places="auto"|"cents"|"whole")` is the formatter. Precision is a
parameter, not a separate implementation. The default output is unchanged, because Ask's number guard reads it.
**Done.** `money._m` deleted (overview's insights use `places="whole"`, rounding half up); the digest formats through
it with `places="cents"` (its minus sign is now the same "-" as everywhere else; the email isn't sent yet);
non-USD/CAD amounts read "EUR 12" instead of "$12".
**Guard.** `test_architecture.py`: no module other than explain.py formats `cents / 100` with a thousands separator.

## ADR-008 · Lint the backend in CI (2026-11-28)
**Context.** Nothing checked for dead code, so the refactors left it behind: 35 findings, among them 14 tests still
importing `money` for helpers that moved, a `from plainsight import safe` that a codemod added to `test_logos.py`
because a string said "safe.example", four unused locals in rules/agent (one, `salvage`, under a comment describing
work it no longer did), and an annotation in `models.py` naming `date` without importing it.
**Decision.** ruff with the pyflakes rules only (`backend/ruff.toml`, `select = ["F"]`), pinned in CI. ruff rather
than pyflakes because it honours `# noqa` (test_jobs imports its fixtures on purpose) and reads class-body
annotations correctly. No style rules: they would churn every file for no change in behaviour.
**Done.** All 35 fixed. Unused locals were read before deleting; none hid a missing step. One test kept its check
as an assertion (`inc_txn` asserted the fixture has an income row; now `assert any(...)`).
**Guard.** CI step "Lint backend" (`ruff check` in backend/).

## ADR-009 · Today comes from the clock (2026-11-28)
**Context.** AGENTS.md says "today" is the visitor's calendar day (`clock.today()`), but nothing enforced it. Two
modules read the system date directly: `overview.build` fell back to `date.today()` when there were no transactions
(a user-facing date, so the visitor's should win), and `me._month` used it for the month an Ask counts against.
**Decision.** Two named readings of the date, both in clock.py: `clock.today()` for anything a person sees, and
`clock.server_today()` for accounting that a visitor's date must not move. The Ask allowance stays on the server's
month on purpose: with the visitor's date, someone could reopen a used-up month on the last evening of it.
**Done.** overview's fallback uses `clock.today()`; `me._month` uses `clock.server_today()` (same value as before).
**Guard.** `test_architecture.py::test_today_comes_from_the_clock`: no `date.today()` or `datetime.now/today/utcnow`
outside clock.py.

## ADR-010 · The map's layers are enforced (2026-11-28)
**Context.** `map.md` said "dependencies only point down this list", but only cycles were checked, and the table was
wrong in two places: `households` (Sources) imports `money` (Primitives) to categorise demo transactions, and `evals`
(Analyses) imports `service`, listed under Members and HTTP although it is the demo/CSV paycheck pipeline and
imports only low modules.
**Decision.** Fix the table to match what the code does, then make it the rule. Primitives now sit below Sources
(no primitive imports a source; demo households are built from primitives), and `service` moves to Analyses.
**Guard.** `test_architecture.py::test_dependencies_point_down_the_map` parses the table and fails on any import from
a module to a higher row; `test_every_module_is_on_the_map` reads the same table and forbids a module on two rows.

## ADR-011 · One date formatter (2026-11-28)
**Context.** "Nov 3" was defined four times (`advisor.day`, `money._d`, `rules._day`, `explain.nice_date` with the
year) and "11月3日" twice (`rules.zh_day`, `alerts.zd`), plus inline `%b %-d` specs, `strftime("%B %Y")` and
hand-written `f"{d.month}月{d.day}日"` in alerts, csvimport, rules, service and widgets: about 20 places.
**Decision.** `explain.day(d, zh=False, year=False)` and `explain.month(d, zh=False, short=False)`, next to
`explain.money`. Both take a `date` or an ISO string. Output is unchanged everywhere.
**Done.** Six helper definitions deleted; every caller moved. One local variable in `rules._calc` named `day` was
renamed `on_day` so it no longer hides the formatter (found by the tests, then checked for in every module).
**Guard.** `test_architecture.py::test_dates_are_formatted_in_one_place`: outside explain.py, no `strftime`, no
`%`-format spec in an f-string, no `f"{d.month}月{d.day}日"`. `tests/test_explain.py` pins the output.

## ADR-012 · Private means private (2026-11-28)
**Context.** Seven underscored helpers were other modules' interface: `advisor._matches`, `_month`, `_essential`
(used by plan, widgets, review, safe), `plan._deposit_label` (safe), `auth._rp` (billing, app), `money._months_between`
(overview) and `rules._respond` (agent, ask). A reader changing one couldn't tell it had callers elsewhere.
**Decision.** A leading underscore means only its own module uses it. These become `in_category`, `month_bounds`,
`is_essential`, `deposit_label`, `relying_party`, `months_between` and `respond`. No behaviour change.
`me._month` keeps its name: it is a different function, used only in me.py.
**Guard.** `test_architecture.py::test_modules_use_each_others_public_names`: no `from .x import _name` and no
`module._name` across modules.

## ADR-013 · One money formatter in the frontend (2026-11-28)
**Context.** The currency-symbol rule (`cur === "CAD" ? "C$" : "$"`) was written in six files, and two screens let the
browser format currency instead: Ask's goal button and the animated net-worth figure printed "CA$" for a Canadian
household where every other screen printed "C$". `money()` used a hyphen for negatives while the screens wrote the
typographic "−" by hand around `money(Math.abs(x))`; the UI tests already expected "−". `AnswerCards` kept its own
copy of `compact()`.
**Decision.** `format.ts` owns it: `symbol(currency)` (C$, ¥, $, else the code, as the backend's `explain.money`),
`money()` and `compact()` print "−" for negatives. The animated digits keep NumberFlow (it needs Intl options) but
take the symbol and sign from `symbol()` as a prefix.
**Done.** Six symbol rules and one `compact` copy removed; three `(x < 0 ? "−" : "") + money(Math.abs(x))` sites
became `money(x)`. Visible changes: "C$" instead of "CA$" in two places; negative amounts passed straight to
`money()` now read "−$5" like the rest of the app; answer-card bars read "$1k" where they read "$1.0k".
**Guard.** `frontend/scripts/check-architecture.mjs`: outside format.ts no hand-written `"C$"` and no
`style: "currency"`. `e2e/money-text.spec.ts`: a CAD household shows no "CA$", animated digits included.

## ADR-014 · Nothing unused stays (2026-11-28)
**Context.** With one design, code for the other stayed behind where batch 1's codemod couldn't see it: two
`classList.contains("design-next")` branches in Accounts, `notify()` checking the same always-present class and an
inline-banner fallback that could never run, and `data-design="next"` markers on four components. Separately,
nothing imported `fx/BorderBeam`, six shadcn primitives (alert, avatar, progress, scroll-area, separator, skeleton),
`ForecastCard`, `useThemeTick` or `scheduleName`; `Planning.tsx` held only the "needs you" item type.
**Decision.** Delete what nothing uses; a shadcn primitive is re-added with its CLI when a screen needs it.
`NeedItem` and `attentionItems` move into `NeedsYou.tsx`, their one consumer, and `Planning.tsx` is deleted.
**Guard.** `check-architecture.mjs`: every `.ts`/`.tsx` file must be reached by imports from `main.tsx` (ADR-014), and
the design-flag rule now also rejects `design-next` and `data-design=` in code (ADR-001).

## ADR-015 · Imports at the top (2026-11-28)
**Context.** 21 imports sat inside functions. They were how cycles used to hide (ADR-002), and some still said so
("late import: plan builds on this module") though the cycle was gone; one in safe.py re-imported a name the module
already imported at the top. None deferred anything costly: `cryptography`, the one heavy package, is imported at the
top of webpush.py anyway. Two functions nothing called remained (`auth.b64`, `safe._profile_essentials`).
**Decision.** A module's dependencies are listed once, at its top. With no cycles left (ADR-003/004, guarded), every
in-function import in `plainsight/` moves up; the two dead functions are deleted. Tests may still import inside a
test (fixtures, settings patched before import).
**Guard.** ruff rule PLC0415 for `plainsight/` (`backend/ruff.toml`), run in CI with the pyflakes rules.

## ADR-016 · The name is written once (2026-11-28)
**Context.** `brand.ts` said a rename is that file plus a few static assets, and `docs/naming.md` says a rename is
coming. In fact "Plainsight" was written by hand in 90 places across 24 frontend files and 17 backend strings (Ask's
system prompt and answers, errors, CSV notes, the Stripe product, Plaid Link's app name), and the share card and the
privacy page hard-coded the domain and support address. Two screens compared a member's name with "Plainsight
member": the default the server *stores* on accounts, which must not follow a rename.
**Decision.** Frontend text uses `BRAND` / `SITE` / `SUPPORT_EMAIL` from `brand.ts`; backend text uses
`brand.BRAND` / `brand.SITE` from a new `brand.py` (Foundation). The stored default name is a named constant on both
sides (`brand.DEFAULT_MEMBER_NAME`, `auth.DEFAULT_NAME`), documented as fixed. Rendered text is unchanged.
**Done.** A TypeScript-AST codemod rewrote the frontend (string → template, property key → computed key, JSX
attribute → expression, JSX text → `{BRAND}`); the backend was edited by hand.
**Guard.** `check-architecture.mjs` (ADR-016) parses every file and rejects the name or domain in strings, templates or
JSX text outside brand.ts; `test_architecture.py::test_the_name_is_written_once` does the same for backend string
constants (docstrings and `DEFAULT_NAME` allowed). Contract tests keep `brand.py` = `brand.ts` and
`auth.DEFAULT_NAME` = `DEFAULT_MEMBER_NAME`.

## ADR-017 · One hourly cap (2026-11-28)
**Context.** `app.py` held two copies of a sliding-hour limiter (Plaid Link sessions, model calls): the same pruning
loop over a `dict[str, list[float]]`, one checking and recording in one call, the other checking here and recording
two lines later at its call site. Tests reached into the dicts (`_llm_calls.clear()`, `LLM_PER_IP_HOUR`).
**Decision.** `limits.HourlyLimit(per_key, total)` with `allow(key)` (check and count in one step), `count()` and
`clear()`. It lives in Foundation; `app.py` keeps two instances, `CONNECT_LIMIT` and `LLM_LIMIT`, with their numbers.
Behaviour is unchanged (refused uses still aren't counted). Durable quotas (a member's monthly Asks) stay in the database.
**Guard.** `test_architecture.py::test_hourly_caps_have_one_implementation`; `tests/test_limits.py` pins the caps.

## ADR-018 · Icons are fetched by the module that knows them (2026-11-28)
**Context.** `app.py`, the HTTP entry, fetched merchant icons from two icon services, filtered unsafe image types,
decoded Plaid's base64 bank logos and kept two LRU caches, while `logos.py` only knew names and domains. The image
security headers were written out twice. Tests patched `app.httpx` and cleared `app._LOGOS`.
**Decision.** `logos.icon(domain)` owns the icon services, the safe-type list and its cache; `plaid.logo(id)` owns the
bank-logo lookup (Plaid's PNG, else the bank site's domain) and its cache, since only plaid can ask Plaid and logos
sits below it. The two routes validate, call one function and answer with `IMAGE_HEADERS` / `NO_IMAGE`.
**Done.** Responses are unchanged; tests now patch `logos.httpx` and clear `logos._ICONS` / `plaid._LOGOS`.
In the same pass `ai.py`'s two copies of the chat-API request (`_chat`, `chat`) became one `_complete(body, timeout)`.

## ADR-019 · State has a map, and the browser holds no bank (2026-11-28)
**Context.** No document said where state lives. Building one showed a leftover: the frontend still modelled a
`"plaid"` source (bank connections held by the browser), with request, label, disconnect and privacy branches for it,
though the server stopped accepting that source when accounts became required (2026-11-28) and always reports linked
banks as `"account"`. `me.plaid_overview` still labelled its result `"plaid"` before `me.build` overwrote it.
**Decision.** `docs/architecture/state.md` lists every table (what it holds, who writes and reads it), every
per-instance cache and limit, the request-scoped clock, and every browser storage key with its owner. The `"plaid"`
source is removed from the frontend types and branches; the server labels linked banks `"account"` from the start.
What old browsers still need stays: on sign-in their saved connections move into the account (`/api/me/connect`),
"forget" revokes them at Plaid (`/api/plaid/remove`), and the retired `/api/plaid/connect` keeps answering
`account_required` for stale pages.
**Guard.** `check-architecture.mjs` (state-map rule) fails on a browser storage key state.md doesn't list;
`test_architecture.py::test_every_table_is_on_the_state_map` does the same for database tables.

## ADR-020 · One minus sign across the stack (2026-11-28)
**Context.** After ADR-013 every screen printed negative money with the typographic "−", but the backend's
`explain.money` printed "-", so Ask's answers, alerts and the digest read "-$50" beside a screen reading "−$50", and
two places in `advisor` added "−" by hand around `m(abs(x))` to get the screen's look.
**Decision.** `explain.money` prints "−", like `format.money`. Ask's number guard (`explain.NUM`) reads digits only,
so it is unaffected, and nothing parses the sign back out of text. Signed figures that also show "+" keep writing
their sign explicitly.
**Guard.** `tests/test_explain.py` pins "−C$50"; ADR-007's guard keeps formatting in explain.py.

## ADR-021 · Motion curves are named once (2026-11-28)
**Context.** 22 animations wrote their easing as a cubic-bezier array by hand, four files declared the same local
`ease`, and three near-identical ease-out curves were in use ([0.25,1,0.5,1] = index.css `--ease-out`,
[0.22,1,0.36,1], [0.23,1,0.32,1]) with no name saying which to pick.
**Decision.** `lib/motion.ts` names them `EASE_OUT`, `EASE_OUT_QUINT`, `EASE_OUT_STRONG`; every animation uses a name.
Values are unchanged, so nothing moves differently. Folding the two neighbours into `EASE_OUT` would change how
those screens feel, so it waits for the owner (progress.md); it would then be this one file.
**Guard.** `check-architecture.mjs` (ADR-021): no hand-written easing array outside lib/motion.ts.

## ADR-022 · Answer cards carry their own Chinese (2026-11-28)
**Context.** Ask's cards were translated two ways at once. Some carried `title_zh`/`label_zh` from the server; the rest
were translated in the browser by `widget-zh.ts`, an English-to-Chinese lookup keyed on the server's exact wording,
which nothing tied to the server: a reworded template silently fell back to English. It had already happened:
"This month by category, against a usual month", its note and its category names showed in English to Chinese
readers, because neither mechanism covered them.
**Decision.** The server writes each card's words in both languages, beside each other, in `widgets.py` (`bars()`
takes the Chinese title and note; `_row()` takes the Chinese label; names of merchants and accounts have none and read
the same in both). The Chinese for a purchase's kind comes from `rules` (`what_zh`), which already words the answer.
The browser only picks; `widget-zh.ts` is deleted, and the two strings the browser writes itself ("total income",
the meter's "min"/"solid") are inline in both languages.
**Guard.** `test_answer_cards.py::test_every_card_carries_its_words_in_both_languages` builds every card the demo
households produce, for every intent, and fails on a title, note, unit or split label without Chinese.

## ADR-023 · Facts are written in both languages where they are made (2026-11-28)
**Context.** `advisor` wrote purchase and health facts in English; `rules` turned them into Chinese by matching the
English: `_zh_fact_label` (a chain of equality checks plus a regex that parsed "Safe to spend until Nov 3" back into a
date through a month-name table), a `labelmap` dict with regexes for "Average monthly income (N mo)" and
"X balance at N% APR", and `value.replace("usual", "通常")`. Rewording any English fact silently left it untranslated.
Two different tables were both called `SUB_NAMES` (a display name in rules, an in-sentence phrase in advisor), and the
subcategories' Chinese lived in rules, above the analyses that needed it.
**Decision.** Each fact is written with its `label_zh` (and `value_zh` when the value has words) where it is made;
`advisor` returns `facts` and `facts_zh` as plain `{label, value}` lists, so the API's shape is unchanged, and `rules`
picks one. The translators and `ZH_MONTHS` are deleted. `SUB_NAMES` / `SUB_NAMES_ZH` move to `money` beside the
category names; advisor's phrase table is renamed `SUB_PHRASES`.
**Done.** Chinese and English answers for 18 questions across three households are byte-identical before and after.
**Guard.** `test_architecture.py::test_advisor_facts_are_written_in_both_languages`: every fact dict in advisor.py has
`label_zh`.

## ADR-024 · One set of design tokens, no design class (2026-11-28)
**Context.** The design lived as an override layer: `:root` and `.dark` still held the old navy-and-green theme's
values (`--brand: #10b981`, `--ring` green, navy dark mode), and `html.design-next`, a class `index.html` always set,
re-declared them in five blocks. Which value won depended on specificity as much as order: in dark mode, tokens the
dark layer didn't repeat (`--warning`, `--chart-2..5`) took the *light* design-next value, because `html.design-next`
(0,1,1) outranks `.dark` (0,1,0). 38 rules carried the class as a prefix; two patch rules recoloured emerald links
no markup used any more; `.odo*` and `.no-rule` styled nothing.
**Decision.** The tokens' effective values were computed by specificity and order, per theme, and written once: one
`:root` (64 tokens) and one `.dark` (34, only what differs). The prefix is gone from every rule (`html.design-next
.dark` became `html .dark`, which keeps "a dark panel inside the page" distinct from dark mode); the class is gone
from index.html. Dead rules are deleted.
**Done.** A computed-style snapshot of 12,824 elements x 28 properties, plus every custom property, on 9 pages in
light and dark at desktop and phone width is identical before and after (the snapshot is itself stable: two baseline
runs, 0 differences, animations paused). Pseudo-state rules were checked by specificity: each pair kept its winner.
**Guard.** `check-architecture.mjs`: `design-next` anywhere (code, CSS, index.html) fails the build (ADR-001), and a
class `index.css` styles that no component uses fails it (ADR-024).

## ADR-025 · UI colour comes from the tokens (owner, 2026-11-28)
**Context.** Five spots wrote colours by hand after the one-system decision: the falling net-worth line (`#e11d48`),
the falling account sparkline (`#94a3b8`), the credit-card balance line (`#f59e0b`), and three shadows, two of them
still tinted with the old theme's green (`rgba(16,80,60,0.18)`). The owner saw before/after screenshots in light and
dark and chose to move them onto the tokens.
**Decision.** They read `--negative`, `--muted-foreground`, `--warning` and `--shadow-card`; the "Other" account group
gets `--grp-other` (same value as before). A literal colour may appear only as a token's fallback or in files whose
colours are the thing itself (card finishes, the share-card canvas, confetti, an alpha mask, logo plates), each
listed with its reason.
**Guard.** `check-architecture.mjs` ADR-025. Noted, not changed: the browser bar colour in dark mode (`theme.ts`) is
still the old navy `#0b1526`; it needs a concrete value and a preview.

## ADR-026 · One payment provider; the paycheck endpoint retired (owner, 2026-11-28)
**Context.** `billing.py` carried two complete integrations, Dodo Payments and Stripe, neither configured in
production. `/api/analyze`, the paycheck engine's endpoint, had no caller since the paycheck views were retired but was
public and unauthenticated.
**Decision.** Dodo is the provider: Stripe's checkout, portal, webhook, signature check, settings and tests are gone,
and `/api/billing/status` no longer reports a provider. The `users.stripe_customer` column keeps its name (it holds the
Dodo customer id; renaming a production column is a migration of its own). `/api/analyze`, its request model, the
`linked` source in `service.run` and their tests are gone; the CSV error tests now run against `/api/overview`, which
answers the same way. `service.run` keeps its demo path (landing snapshot, evals) and its CSV path (engine tests).
**Kept.** The security property the Stripe test held, that an event naming neither a member nor a customer never
matches a member who never paid, is now tested on Dodo's webhook.

## ADR-027 · One rule for the language (owner, 2026-11-28)
**Context.** The landing page chose its language by `?lang=`, the `/zh` path, the saved choice, then the browser's
language (`copy.initialLang`); the app by `/zh` and the saved choice, else English (`i18n.getAppLang`). A Chinese
browser opening a demo link got a Chinese landing page and an English app.
**Decision.** `i18n.getAppLang` is the one rule, the landing page's order: `?lang=`, `/zh`, saved choice, browser
language. `copy.initialLang` is deleted; the landing page reads and saves through `getAppLang` / `setAppLang`.
`rememberLinkLang()` (main.tsx) saves a `?lang=` at start, so the choice holds after the app tidies the address bar.
**Guard.** `e2e/language.spec.ts`: a Chinese browser gets Chinese, `?lang=` wins either way and survives navigation.
**Amended (owner, 2026-11-28).** After a side-by-side recording at full and half speed, the owner chose one curve:
`EASE_OUT_QUINT` and `EASE_OUT_STRONG` are gone, every animation and every CSS transition uses `EASE_OUT` /
`var(--ease-out)`, and the unused `--ease-spring` (same value) and `--ease-in-out` are deleted. The build also
rejects a hand-written `cubic-bezier` in index.css outside the token.

## ADR-028 · Data is drawn in colour (owner, 2026-11-28)
**Context.** The owner found the product too black and white ("有点压抑"). Four directions were previewed (as is;
softer charcoal; one blue accent; colour in the data); the owner chose colour in the data, "a bit more colourful",
and approved a light-and-dark before/after of it.
**Decision.** Actions, text and the selected state stay ink. Data uses the existing chart tokens, now a calm multi-hue
palette (`--chart-1..5`: blue, teal, violet, pink, sky; lighter in dark mode): the safe-to-spend split (safe, bills,
tax, cushion), asset groups (cash, investments, credit cards; loans stay `--negative`), category bars (one
colour per named category, the catch-all row in the neutral `--grp-other` grey, over-usual still `--warning`), the two-week line and rising sparklines. Green still means money in; the rainbow is
still Ask's. The phone browser bar now matches the paper in both modes (it was white and the old navy).
**Guard.** `design-next-round2.spec.ts`: the split's parts are distinct colours (chroma > 0.05) while `--primary`
stays ink; no two named categories share a colour and the catch-all row never borrows one;
ADR-025 keeps colours on tokens.
