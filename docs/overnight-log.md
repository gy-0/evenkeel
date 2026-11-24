# Overnight product log

This log is written for the owner: what changed, why, and where to look. Newest batches first.

## Batch 1 — first-run reveal and attention that actually appears

**Why.** The first run ended too abruptly: a demo or bank simply appeared as a dashboard. The product already had the ingredients for a memorable “here's what we found” moment, but it did not use them. Separately, the Overview had an attention surface that was almost always empty because price rises disappeared after five weeks and spending-pace insights never became alerts.

**Changed.**

- Reworked the post-connect/demo reveal into a concise readout: institutions, account count, transaction history, recurring monthly cost, next 30 days of bills, safe-to-spend and net worth. Demo households are explicitly labelled synthetic.
- Demo household cards now show an immediate “Opening…” state instead of feeling unresponsive.
- Price-rise alerts remain relevant for 90 days, and month-to-date category pace can become an attention item. Added a regression test covering Maya, Diego and Priya.
- The attention area is now part of the Overview editorial hierarchy instead of a small floating card rail.
- Replaced the fragile digit-column odometer with a count-up implementation; the old version clipped and misaligned serif digits at large sizes.
- Made the Vite API proxy configurable with `PLAINSIGHT_API_ORIGIN` so a local occupied port does not require editing source.
- Made Playwright use the backend virtualenv when present; system Python on this machine does not have uvicorn.
- Added an end-to-end test for the demo reveal flow.

**Look at.**

- Before: `docs/screenshots/overnight/baseline/-demo-maya-desktop.png`, `docs/screenshots/overnight/baseline/-demo-maya-phone.png`
- Reveal after: `docs/screenshots/overnight/first-run-after/reveal-desktop.png`, `docs/screenshots/overnight/first-run-after/reveal-phone.png`
- Overview after: `docs/screenshots/overnight/first-run-after/overview-final-desktop.png`, `docs/screenshots/overnight/first-run-after/overview-final-phone.png`

**Verification.** Backend 96 passed. Frontend typecheck/build passed. New reveal end-to-end test passed; full end-to-end run passed: 14/14.

**Left undone.** The reveal copy is English-only like the app shell. The desktop Overview still needs a deeper hierarchy pass beyond the attention rail.

## Baseline captured

Before making product changes, the current landing, `/zh`, demo Overview, Accounts, Activity and Recurring screens were captured at desktop, phone and tablet sizes in `docs/screenshots/overnight/baseline/`. Backend baseline: 95 passed. Frontend baseline: typecheck/build passed and 13 end-to-end tests passed.
