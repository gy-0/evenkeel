# Merchant enrichment (shipped 2026-11-29)

Goal: a statement line with no clean name or logo (mostly CSV imports, sometimes Plaid rows without `merchant_name`)
gets a readable name and its site icon, from one model lookup per descriptor, cached.

## Design (shipped)
- New module `backend/plainsight/enrich.py`; add it to the backend layer map and `docs/architecture/map.md`.
- Candidates: outflows only, no `logo`, no `logos.merchant_domain` hit, category not in `NEUTRAL`, not a card payment,
  no P2P words (`classify.P2P_WORDS`). Never income, never person-to-person.
- What is sent: the raw statement descriptor (lowercased & whitespace-collapsed for caching; owner decision 2026-11-29:
  do not strip brand tokens like T&T, A&W, H Mart, 99 Ranch, 7-Eleven), never amounts, dates, income or P2P. At most 40
  keys per call, one `ai.chat_json` call, short timeout.
- Model reply `{key: {name, domain|null}}`; keep `name` only if it shares a word with the key, `domain` only if
  `logos.valid_domain`. Cache misses too (negative cache), so each key is asked once.
- Cache: a global table `ps_merchant_names` (key, name, domain, checked_at) plus a bounded in-memory map; list both in
  `docs/architecture/state.md` (the state-map tests fail otherwise). Own hourly cap (`limits.HourlyLimit`).
- Apply: set `logo`/`domain` when missing. **Do not change `merchant`**: recurring-bill keys (`money._series_key`),
  hidden bills and edits key on `merchant or name`, so a new merchant would un-hide bills. Put the clean name in a new
  display-only field (`display_name`) and have the frontend prefer it for display only (TxnSheet, lists).
- Call sites: CSV branch of `app.build_overview`, and `me.plaid_overview` rows.
- Privacy page (EN + ZH): say that unrecognised merchant names (never amounts or people) are looked up by the AI.
- Tests: stubbed model (`fakes.script`); P2P and income never sent; digits never sent; cache hit makes no call;
  hidden-bill keys unchanged; bad domain rejected. Frontend e2e: a CSV row shows the enriched name and logo.
