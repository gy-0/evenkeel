# Architecture decisions

Short records: the context, the decision, what it replaces. Newest last.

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
