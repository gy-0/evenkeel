# Overnight goal: make Plainsight a product people are amazed by

> 2026-11-30 约束修正：这是一次通宵运行的历史任务书，不是当前权威约束。视觉方向、语言优先级、数字溯源、佣金排序和只读边界以 AGENTS.md 与 HANDOFF.md 顶部为准。

You have the whole night. Work continuously, in small verified steps, and leave the product clearly, visibly better than you found it in every area below. Do not stop after one improvement and do not stop to ask questions: when something is ambiguous, pick the option a world-class product team would pick, write one line about why in `docs/overnight-log.md`, and keep going.

## What Plainsight is

Every bank, card, loan and investment in one app (like China's 云闪付 for all your money), plus **Ask**, an AI financial planner that answers "should I?" from the person's own transactions, with every number verifiable and traceable to underlying transactions or holdings. Freemium: Free (2 banks, 90 days, 10 AI answers a month) and Plus ($7.99 a month or $79.99 a year). Live at https://plainsight.gaoyuan.work (demo: `/?demo=maya`, `/?demo=diego`, `/?demo=priya`; Chinese landing at `/zh`).

The aim is a product that could launch to real paying users tomorrow and that a design-led fintech team (Stripe, Plaid, Linear, Arc, Copilot Money, Mercury) would be proud of. "Good" is not the bar. The bar is: someone opens it and says "wow", then trusts it with their money.

Read `HANDOFF.md` first. It explains the architecture and what already exists, so do not rebuild existing features.

## Quality bar (apply to everything you touch)

- **Craft.** Every screen at 1440×900, 390×844 (iPhone) and 768×1024 looks intentional: alignment on a grid, consistent spacing scale, no orphan words in headlines, no truncation that hides meaning, no layout shift, no element touching a screen edge on phones.
- **Typography.** Instrument Serif for headlines and every important amount (the `figure` utility), Instrument Sans for UI, Geist tabular figures for numbers in tables. Keep the type scale consistent; do not introduce new fonts.
- **Motion.** Purposeful and fast: 150–350 ms, `cubic-bezier(.25,1,.5,1)`; numbers roll, lists stagger, charts tween their domain instead of redrawing. Nothing decorative that delays the user.
- **Trust.** Every number is correct, labelled and explained ("How this was worked out"). No fake data presented as real; no claims the product can't back up.
- **No AI slop.** No generic gradients-with-emoji cards, no filler copy, no "Unlock your financial potential". Plain, specific, confident language, like a great editor wrote it. Study real sources (Stripe, Plaid, Linear, Mercury, Copilot Money, the redesigned US government sites, USWDS) by reading their actual CSS and markup, not by guessing.
- **Accessibility basics** come free with good craft: real buttons and links, labels, focus rings, contrast, keyboard use. Do not spend the night on reduced-motion variants.
- **Performance.** Landing page fast on a phone; keep the initial JS small (charts stay lazy).

## Work plan, in priority order

Work top to bottom. After each item: run tests, look at screenshots, commit, push. Deploy to production after each meaningful batch (see "Shipping").

1. **First five minutes of a new user.** Landing → connect a bank (or demo) → the reveal → the Overview. Make this flow flawless and memorable on desktop and phone: copy, pacing, empty and loading states, errors, the "here's what we found" reveal.
2. **Overview.** Make it the best money home screen in any app. Clear hierarchy: what needs attention today, net worth, safe to spend, what's coming in the next 30 days, goals, Ask. Remove anything that doesn't earn its place.
3. **Ask.** The answer cards (bars, meter, split, timeline, trend) and tips should feel like a beautifully designed report every time. Add new card types where they help (e.g. a "before/after" comparison, a calendar). Test real questions in English first, and in Chinese where existing Chinese support is touched; tune the prompt, tools and cards until answers are specific, personal and never generic. Every number must remain traceable to a tool or underlying data (the guard in `agent.py` stays).
4. **Transactions and Recurring.** Fast search and filters, grouping by day, the transaction detail sheet, subscription management links (extend `merchants.py` with more verified merchants), price-rise and unrecognized-charge flows.
5. **Accounts.** Calm, informative, not a trading app. Per-account details, credit utilisation, interest rates, what each account is costing or earning.
6. **Mobile.** Treat the phone as the main device: bottom tab bar, the Ask orb, sheets, thumb reach, safe areas, installable web app (manifest, icons, splash).
7. **Dark mode** for the app, designed (not inverted): navy, not grey.
8. **Landing page** (`/` and `/zh`): every section earns its place; show the real product; pricing, FAQ, comparison, free tools. English is primary; keep existing Chinese support natural when touched.
9. **Polish pass across everything:** consistency of radii, borders, shadows, icon sizes, empty states, error messages, toasts, hover and pressed states.

Ideas are welcome beyond this list (for example: a monthly "money review" page, a subscription check-up, a shareable year-in-review, smarter insights). Build them only if they are genuinely valuable and finished to the same bar.

## How to work

- **Local or cloud.** On the owner's Mac, clone `gy-0/evenkeel`, check out `claude/confident-galileo-xt0z91`, then:
  ```bash
  cd backend && python3 -m venv .venv && . .venv/bin/activate && pip install -r requirements.txt && cd ..
  cd frontend && npm ci && cd ..
  ```
  Run the API with `cd backend && PLAINSIGHT_SEAL_KEY=dev python -m uvicorn plainsight.app:app --port 8000` and the UI with `cd frontend && npx vite --port 5173`, then open http://localhost:5173/?demo=maya. To try Ask with the real model locally, set `DEEPSEEK_API_KEY` in your shell (never commit it).
- **See what you build.** After every UI change take Playwright screenshots at desktop and phone sizes and actually look at them. Compare against the references. Iterate until it is right, not until it compiles.
- **Tests stay green.** `cd backend && python -m pytest -q` (95+ tests) and `cd frontend && npx tsc -b && npm run build && npx playwright test --trace off` (13+ end-to-end tests). Add tests for every new behaviour. Never skip, delete or weaken a test to get green.
- **Small commits** with clear messages, pushed to `claude/confident-galileo-xt0z91`. Keep `HANDOFF.md` current.
- **Log** each batch in `docs/overnight-log.md`: what changed, why, before/after screenshot paths, anything left undone.

## Shipping

Production is Vercel project `plainsight` (team `team_KRfTts3bP4MhtyRY1vIkSlgm`), domain plainsight.gaoyuan.work, built from the repo root (`vercel.json`). Deploy only from a commit where all tests pass, then check the live site (landing, `/zh`, the three demos, `/api/health`). If a deploy breaks something, redeploy the previous good commit first, then fix.

## Hard rules

- Never commit, print or log secrets. Keys live only in Vercel environment variables. The DeepSeek key must never reach the browser.
- Do not set or change `PLAINSIGHT_SEAL_KEY` or `PLAID_SECRET` in production; that would invalidate every saved bank connection.
- Do not switch Plaid to production, change billing prices, or turn on Dodo/Stripe live mode. Those are the owner's decisions.
- Do not push to `main` or rewrite history. Do not open pull requests unless asked.
- The app's current access boundary is read-only: do not move money in this run. This is a capability/licensing boundary, not a permanent product ideology.
- Keep the demo data clearly synthetic; never present it as real people.

## Definition of done for the night

By morning: the live site is better in every area of the work plan; all tests pass; `docs/overnight-log.md` tells the owner, in a few minutes of reading, what changed with screenshots; and you would be comfortable showing the product to a design lead at Stripe and to a first paying customer.
