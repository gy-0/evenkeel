# Product funnel access and counting rules

The [operator dashboard](https://plainsight.gaoyuan.work/pulse) shows **site-wide** daily event counts. It is not a personal member report. No operator is authorized by default. To grant access in a chosen deployment:

1. Verify the operator and have them sign in with their normal passkey. Read their exact member ID from the signed-in response to `GET /api/me` (`user.id`). Do not copy session cookies or bank identifiers.
2. A deployment administrator sets the server-only `PLAINSIGHT_OPERATOR_IDS` to a comma-separated list of those IDs. Do not use display names, email addresses, Plus status, a wildcard or a client-side setting. Restart/redeploy to load the setting. Never commit the real list.
3. Open `/pulse` signed in as an operator. Verify `/api/me/funnel` returns 401 when signed out and 403 for another signed-in member. Remove an ID and restart/redeploy to revoke future reads. This setting grants no referral-ledger or billing privileges. No production settings were changed to ship this gate.

| Counter | What the UI observed |
| --- | --- |
| `sample_open` | A synthetic sample close was shown. |
| `sample_download` | The sample ZIP response reached the browser and the UI handed it to the download flow. |
| `member_close_open` | A member close was shown. |
| `member_close_download` | The member ZIP response reached the browser and the UI handed it to the download flow. |
| `plus_intent` | Someone requested Plus checkout. This is not a successful checkout or payment. |

These are best-effort client events, not distinct people or a verified conversion series. Reloads and retries can count again, anonymous submissions can be forged, and opted-out or offline visitors may not count. A ZIP delivery does not prove a file was saved, read, or shared. Verify purchases and revenue separately with billing records.

The first-party event request carries a closed event name and normalized language only, without cookies or a Referer. Storage aggregates by server date, event and language. Browser DNT/GPC disables first-party product telemetry and optional external analytics; incoming DNT/Sec-GPC headers suppress server funnel ticks. The separate operational affiliate click ledger is not this funnel. If an external analytics key is configured, it receives event-level counts with a fresh random ID per event, no stable visitor ID, no page address, no caller properties or financial data, and only generic error/rejection events. The transport still exposes the connecting IP to its receiving server.
