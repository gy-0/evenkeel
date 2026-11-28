# Governance audit: every area, how it was checked, what guards it

The convergence check for the architecture work (progress.md). Each area of the brief is listed with the evidence that
it was examined end to end, what was found and changed, and the automated check that keeps it that way. "Owner" marks
what is waiting for a product or business decision (progress.md, "Waiting for the owner").

## Exhaustive scans (run 2026-11-28, all directories: backend/plainsight, backend/tests, frontend/src, frontend/e2e, frontend/scripts)
| Scan | Threshold | Result | Standing check |
|---|---|---|---|
| Repeated code blocks (normalised lines) | 6 lines / 200 chars | 0 | `test_no_block_is_copied` (all five directories) |
| Repeated code blocks | 4 lines / 100 chars | 0 (the payment webhooks share `_verified_event`; the test clients share `use_member_db`) | (below the standing threshold) |
| Files nothing imports (frontend) | any | 0 | `check-architecture.mjs` ADR-014 |
| Exports nothing names (frontend) | any | 0 | `check-architecture.mjs` ADR-014 |
| Functions nothing calls (backend, tests counted as callers) | any | 0 | ruff F (imports, locals) + this scan |
| Module-level constants nothing reads (backend) | any | 0 | `test_no_constant_is_left_unused` |
| CSS rules for classes nothing renders | any | 0 | `check-architecture.mjs` ADR-024 |
| Import cycles, upward imports, private names across modules | any | 0 | `test_architecture.py` |

## Areas
| Area | Checked | Found and changed | Guard |
|---|---|---|---|
| UI components and design system | every component file; index.css token blocks; motion curves; colours | one design (ADR-001), one token set with no override layer (ADR-024), named easing (ADR-021), one money/date formatter (ADR-013), one language idiom (`useLang`), dead primitives and CSS removed, one easing curve (owner), data drawn in the `--chart-1..5` palette with the catch-all row in the neutral 'other' grey (owner) | design-flag, dead-CSS, easing, money, i18n rules in the build, and UI colour on the tokens (ADR-025); e2e palette tests |
| Business logic and domain model | money, safe, plan, advisor, review, credit, rules, agent | safe to spend in one module (ADR-002), layered domain, one fact per language at its source (ADR-023), one Chinese category table (ADR-003), recurring-series key and day-gap primitives | `test_safe_to_spend_has_one_home`, layer map, bilingual-facts and category guards |
| API and data contracts | every route; api.ts types | one error shape (ADR-005), dead client helper and 7 types removed, browser-held bank source retired (ADR-019); contract tests on the values that drift (categories, cadences, brand, default member name, card Chinese) | error-shape test, contract tests; `/api/analyze` retired (ADR-026). Generating api.ts from the backend needs response models first (progress.md) |
| State management and data flow | tables, caches, limits, request scope, browser keys | state.md (ADR-019) | table and browser-key state-map checks |
| Data access and caching | store, logos, plaid, app caches | icon fetching and caches moved to their owners (ADR-018) | state map lists every cache |
| Configuration and environment | every environment read, backend and frontend | one settings list (ADR-006); frontend reads only analytics' two build variables | `test_settings_are_read_in_one_place` |
| Error handling and retries | every broad `except`; every outbound call | silent handlers are deliberate fail-closed checks; every call has a timeout and a fallback; one chat request (`ai._complete`) | ruff F; error-shape test |
| Logging and observability | every logger and print | one logger per module, no prints, one unhandled-error log | (nothing to unify) |
| Permissions and authentication | how a member is resolved; passkey routes | one resolver (`auth.current_user`); passkey checks share their start (`_verify_input`) | copy-paste check |
| Naming, directories, module boundaries | backend map, frontend map | maps corrected and complete (ADR-010), private-means-private (ADR-012), misnamed modules folded (`design.ts`, `Planning.tsx`, `widget-zh.ts`) | module-on-map checks both sides, layer check |
| Utilities and shared infrastructure | formatters, limits, clock, brand | one money and one date formatter per stack, one clock (ADR-009), one hourly cap (ADR-017), one brand (ADR-016) | formatter, clock, limiter, brand checks |
| Tests, build and toolchain | CI, lint, test helpers, e2e helpers | ruff in CI (ADR-008, ADR-015), shared test fixtures (`conftest.py`, `fakes.py`, `e2e/fresh.ts`) | CI steps; copy-paste check covers tests |

## Waiting for the owner
Nothing. Decided by the owner on 2026-11-28 and done: one payment provider (Dodo), `/api/analyze` retired, UI colour
on the tokens (ADR-025, ADR-026), merging and deploying, the first-visit language follows the browser (ADR-027), the QA
walk-through moved out of the suite, one easing curve, and data drawn in colour (ADR-028).
