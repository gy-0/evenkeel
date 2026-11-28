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
