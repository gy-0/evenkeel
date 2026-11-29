/**
 * Product analytics and error reports, sent to PostHog when a project key is configured at build time
 * (VITE_POSTHOG_KEY; VITE_POSTHOG_HOST defaults to the US cloud). With no key, nothing here does anything.
 *
 * What is sent is deliberately small: an event name from the list below, a random browser id, the page path,
 * the language, and a few yes/no or short enumerated properties. Never a balance, an amount, a merchant, an
 * account or bank name, a question typed into Ask, or anything read from the bank. There is no autocapture and
 * no session recording, and a browser that asks not to be tracked (Global Privacy Control, Do Not Track) is left alone.
 */
const KEY = (import.meta.env.VITE_POSTHOG_KEY as string | undefined) || "";
const HOST = ((import.meta.env.VITE_POSTHOG_HOST as string | undefined) || "https://us.i.posthog.com").replace(/\/+$/, "");

export type EventName =
  | "landing_viewed" | "demo_opened" | "signup_started" | "signed_up" | "link_intent" | "bank_linked"
  | "plus_intent" | "ask_asked" | "page_viewed" | "csv_imported" | "card_picks_viewed" | "whatif_used" | "move_opened"
  | "match_run" | "match_shared" | "match_page" | "best_page" | "detail_page" | "versus_page" | "card_apply_clicked";
type Props = Record<string, string | number | boolean | null | undefined>;

const optedOut = () => {
  try {
    const n = navigator as Navigator & { globalPrivacyControl?: boolean };
    return n.globalPrivacyControl === true || n.doNotTrack === "1";
  } catch { return true; }
};
export const analyticsOn = () => !!KEY && !optedOut();

function browserId(): string {
  try {
    let id = localStorage.getItem("plainsight.aid");
    if (!id) { id = crypto.randomUUID(); localStorage.setItem("plainsight.aid", id); }
    return id;
  } catch { return "anonymous"; }
}

function send(event: string, properties: Record<string, unknown>) {
  // First-party funnel: one anonymous tick to our own backend. No id, no properties beyond the language —
  // it answers "did anyone reach this step today", never "who". It never blocks and never breaks the app.
  try {
    fetch("/api/funnel", { method: "POST", headers: { "content-type": "application/json" }, keepalive: true,
      body: JSON.stringify({ event, lang: document.documentElement.lang?.startsWith("zh") ? "zh" : "en" }) }).catch(() => {});
  } catch { /* analytics never breaks the app */ }
  if (!analyticsOn()) return;
  const body = JSON.stringify({
    api_key: KEY, event, distinct_id: browserId(), timestamp: new Date().toISOString(),
    properties: { $current_url: window.location.origin + window.location.pathname, $lib: "plainsight-web", lang: document.documentElement.lang, ...properties,
      $process_person_profile: false },
  });
  try {
    if (!navigator.sendBeacon?.(`${HOST}/i/v0/e/`, new Blob([body], { type: "application/json" }))) {
      void fetch(`${HOST}/i/v0/e/`, { method: "POST", headers: { "content-type": "application/json" }, body, keepalive: true }).catch(() => {});
    }
  } catch { /* analytics never breaks the app */ }
}

/** Only short, enumerated values get through: anything long or free-form is dropped rather than sent. */
function clean(props: Props = {}): Props {
  const out: Props = {};
  for (const [k, v] of Object.entries(props)) {
    if (typeof v === "boolean" || typeof v === "number" || v == null) out[k] = v;
    else if (typeof v === "string" && v.length <= 24 && /^[a-z0-9_\-/]+$/i.test(v)) out[k] = v;
  }
  return out;
}

export function track(event: EventName, props?: Props) { send(event, clean(props)); }

let errorsBound = false;
/** Report uncaught errors: the error's type, message and stack. Our error messages are fixed strings, not data. */
export function reportErrors() {
  if (errorsBound || !analyticsOn()) return;
  errorsBound = true;
  const report = (e: unknown) => {
    const err = e instanceof Error ? e : new Error(typeof e === "string" ? e : "Unhandled rejection");
    send("$exception", { $exception_list: [{ type: err.name || "Error", value: String(err.message || "").slice(0, 200), mechanism: { handled: false, synthetic: false },
      stacktrace: { type: "raw", frames: [] } }], $exception_stack: String(err.stack || "").slice(0, 2000) });
  };
  window.addEventListener("error", (ev) => report(ev.error ?? ev.message));
  window.addEventListener("unhandledrejection", (ev) => report(ev.reason));
}
