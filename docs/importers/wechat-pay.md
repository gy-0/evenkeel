# WeChat Pay statement import

Status: parser + API landed on `feat/wechat-import`; not merged, not deployed. The real bill was only parsed
locally for verification and was never written to the repo, a log, a fixture or a model request.

## Existing CSV path (unchanged)

1. `Welcome.tsx` / `Onboarding.tsx` read the chosen file with `file.text()` and call `onCsv(text)`.
2. `App.tsx` (`importCsv`, line ~579) sends `POST /api/overview` with `{source: "csv", csv_text, ...}`.
3. `app.build_overview` calls `csvimport.parse`, which returns `Txn(id, date, description, amount_cents,
   balance_cents, true_label)` rows. `amount_cents` is signed (>0 in, <0 out).
4. The route wraps the rows into one `"csv"` account and calls `overview.build`.

That model has no currency field and the CSV route only chooses `USD` or `CAD`; a CNY statement cannot be pushed
through it without conversion or a separate home-currency assumption. The WeChat path therefore produces a
currency-carrying ledger first, and product integration is a separate decision.

## New path

`POST /api/import/wechat` with JSON:

```json
{
  "content_base64": "<the .xlsx bytes, standard base64; a data: URL prefix is accepted>",
  "existing_ids": ["wx-...", "..."]
}
```

`existing_ids` is optional and makes re-imports idempotent. The route decodes in memory, calls
`wechatimport.parse`, and returns a `ledger.Statement`:

```json
{
  "format": "wechat_pay",
  "currency": "CNY",
  "period": {"start": "2025-11-30", "end": "2026-11-30"},
  "summary": {
    "rows": 0,
    "income": {"count": 0, "cents": 0},
    "expense": {"count": 0, "cents": 0},
    "refund_in": {"count": 0, "cents": 0},
    "refund_out": {"count": 0, "cents": 0},
    "neutral": {"count": 0, "cents": 0, "kinds": {}, "internal": {}, "own_account": {}, "reversals": {}},
    "net_spending_cents": 0,
    "net_income_cents": 0
  },
  "declared": {},
  "checks": {},
  "raw_rows": 0,
  "skipped": 0,
  "duplicates": 0,
  "existing_skipped": 0,
  "notes": [],
  "notes_zh": [],
  "entries": []
}
```

Example values above are placeholders, not a real statement.

Every entry carries `id`, `at`, `date`, `amount_cents` (absolute), `signed_cents`, `currency`, `direction`
(`in` / `out` / `internal`), `flow` (`income` / `expense` / `refund` / `neutral`), `neutral_kind`, merchant text,
method, status, category, category source, `book_direction` and `own_account`. `flow` is cash direction, not a tax
or earnings ruling: a WeChat `转账` inflow is an inflow here and still needs the product's own income
classification. Raw `交易单号` / `商户单号`, the WeChat nickname and the metadata nickname line are never returned.

### Detection

No filename or MIME type is trusted. The parser requires a zip whose worksheet header row contains WeChat's
columns (`交易时间`, `交易对方`, `收/支`, `金额`, `交易单号`) and reads `xl/sharedStrings.xml` when present.
The header may move and columns may be reordered. Excel serial dates are converted with the 1899-12-30 epoch and
fixed UTC+08:00; string dates are accepted as a fallback. DTD/entity declarations are rejected, and both the
compressed and uncompressed size are capped.

### Neutral rows

Rows with `收/支 = /` become `flow = neutral` and `signed_cents = 0`. Their absolute amount stays on the row and in
`summary.neutral`; they never enter `income`, `expense` or `net_spending_cents`.

| WeChat type | neutral_kind |
|---|---|
| 信用卡还款 | `card_payment` |
| 购买理财通 / 零钱通 / 日利加 / 基金 / 证券 | `investment` |
| 零钱提现 / 经营账户提现 / 经营账户充值 / other internal moves | `transfer` |

P2P reversals (`转账-退款`, `微信红包-退款`) are also neutral: the original transfer was a move, so its reversal is
not spending or income. They appear in `summary.neutral.reversals`; own-account rows whose file value was not `/`
appear in `summary.neutral.own_account`; `summary.neutral.internal` is exactly the rows the file marked `/`.

### Own-account rows

The owner's second WeChat account `哆啦A豆` is in `OWN_ACCOUNT_NAMES`. Any row whose `交易对方` or `商品` contains that
name is forced to `direction = internal`, `flow = neutral`, `neutral_kind = transfer` — including rows WeChat labels
as a refund or a credit-card payment. The row keeps `own_account = true`, `category_source = "own_account"` and the
file's original `收/支` in `book_direction`. `checks` still compare the file's own totals against `book_direction`, so
moving an own-account inflow out of income does not make the file's reconciliation look broken.

### Refunds

Rows whose type contains `退款` or `退还` become `flow = refund`, never income. Incoming purchase refunds land in
`refund_in`; outgoing business refunds (`经营收款-退还`) land in `refund_out`. `net_spending_cents =
expense - refund_in` and `net_income_cents = income - refund_out`. The original charge stays an expense, so a fully
refunded purchase nets to zero instead of disappearing or inflating both sides.

### Dedup

The stable id is `wx-` plus a hash of `交易单号` (or, when that is empty, the row's time/type/merchant/amount/status).
Within one file the first copy of an id wins and later copies are counted in `duplicates`. On a later import, pass the
previous ids in `existing_ids`; matches are counted in `existing_skipped` and omitted from `entries`. The same file
therefore produces the same ids every time.

### Merchant categories

1. Chinese/English merchant rules run first (food, transport, shopping, subscriptions, medical, etc.). A rule hit
   never calls a model.
2. The in-process LRU cache (`CACHE_MAX = 2048`) is checked next. It is not persistent: a cold start asks again.
3. Up to 40 remaining unique merchants are sent to `ai.chat_json`. The payload contains only `key`, `merchant` and
   `item`; no amounts, dates, order numbers, methods or account names.
4. Invalid categories are ignored. A model error or `None` leaves the rows in `OTHER` with
   `category_source = "unclassified"` and a bilingual note; the import still succeeds.
5. `category` values are the product's own ids (`FOOD_AND_DRINK`, `TRANSPORTATION`, ...), so display names come from
   `money.CATEGORY_NAMES` / `CATEGORY_NAMES_ZH`.

This is a real external-model path in production. It needs a user-facing disclosure that merchant and item text
(not amounts) is sent to the model provider.

## Settings preview

Settings → Imports contains `frontend/src/components/WechatImport.tsx`. It reads the chosen `.xlsx` as a data URL,
POSTs it to `/api/import/wechat`, and renders the parsed period, row count, income / spending / refund / neutral
totals, the file's own check result, neutral kinds, spending categories and the latest transactions. It does not
write localStorage, sessionStorage, IndexedDB or the member database; a refresh clears the preview. The file input
and the result panel are covered by `frontend/e2e/wechat-import.spec.ts` with a mocked API response, so the suite
never reads a real bill.

## Where imported rows should be stored (proposal, not implemented)

The recommended shape is a member-scoped pair of tables, added only after the schema decision:

- `ps_wechat_imports`: `id`, `user_id`, `currency`, `period_start`, `period_end`, `created_at`,
  `raw_rows`, `summary` (JSON), `checks` (JSON).
- `ps_wechat_entries`: `id`, `import_id`, `user_id`, `occurred_at`, `amount_cents`, `currency`, `direction`, `flow`,
  `neutral_kind`, `counterparty`, `item`, `category`, `category_source`, `own_account`, `order_hash`, `created_at`.
  Unique `(user_id, order_hash)` makes re-imports idempotent; `ON DELETE CASCADE` from the import makes deletion
  complete.

Suggested routes: `POST /api/me/imports/wechat` (parse + persist), `GET /api/me/imports` (list),
`GET /api/me/imports/{id}` (entries), `DELETE /api/me/imports/{id}`. Every route is signed-in and scoped to the
member. A retention policy (for example, keep until deleted) belongs in the same decision.

A faster alternative is one `ps_imports` row with the whole statement JSON. It is less code but makes cross-import
queries, category totals and deletion less precise. Storing entries in `localStorage` or the existing `ps_prefs`
JSON is rejected: financial rows would live in a browser or in a preference blob that two devices can overwrite.

## Tests

```sh
cd backend
.venv/bin/python -m pytest tests/test_wechat_import.py -q
.venv/bin/python -m pytest -q

cd ../frontend
npm run build
npx playwright test e2e/wechat-import.spec.ts
```

The backend fixtures are built in the test file as synthetic xlsx bytes. They cover neutral rows, card payoff,
investment, refund in/out, P2P reversal, the own-account `哆啦A豆` rule (counterparty, item, refund and card-payment
variants), Excel serial conversion, string dates, inline strings, reordered/moved headers, duplicate order numbers,
existing-id idempotency, model success/cache/failure/invalid category, malformed files and the HTTP route.

## What is still needed to put this in the product

1. **Frontend entry.** Done as the Settings → Imports preview. It is intentionally not persisted; the storage
   proposal above needs a schema decision before rows survive a refresh.
2. **Persistence and account scope.** The route is currently stateless and public like the CSV route. If imported
   rows are stored, require sign-in, scope them to the member, and define retention/delete behavior.
3. **CNY in the product ledger.** `overview` and the paycheck engine assume one home currency (USD/CAD). Do not feed
   CNY entries into `engine.analyze` unchanged. Either add an FX policy/conversion or show a separate CNY ledger.
4. **Refund netting in the product.** The existing engine labels refunds but does not subtract them from spending.
   Use `net_spending_cents` or teach the screen to show refunds as offsets; do not count them as income.
5. **Persistent category cache.** The LRU dies with the process. A database cache needs a schema decision (the table
   would join `ps_merchant_names`); that is deliberately not in this branch.
6. **Disclosure/consent for the model path.** State that merchant and item names may go to the model provider, never
   amounts or order numbers, and offer a rules-only path where needed.
7. **UI wording for the three pools.** Show income, spending and neutral moves separately; a card payoff or wallet
   withdrawal must not read as spending. Use `neutral_kind` for the row label and `summary.neutral.internal` for the
   file's own `/` total.
8. **Old `.xls` / CSV WeChat exports.** Only the modern `.xlsx` is accepted. The error tells the user to export
   `.xlsx`; a CSV export can go through the existing CSV path.
9. **Real-data testing stays local.** No real bill, merchant list or order number may become a fixture, log line or
   model request in CI.

## Rollout

Branch `feat/wechat-import` only: no merge, no deploy, no production configuration. The route is additive and the
existing CSV/demo paths are untouched.
