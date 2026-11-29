/** Anonymous product counters. Neither sink receives caller properties, page URLs, stable visitor IDs or error text. */
const KEY = (import.meta.env.VITE_POSTHOG_KEY as string | undefined) || "";
const HOST = ((import.meta.env.VITE_POSTHOG_HOST as string | undefined) || "https://us.i.posthog.com").replace(/\/+$/, "");

const EVENTS = [
  "landing_viewed", "demo_opened", "signup_started", "signed_up", "link_intent", "bank_linked",
  "plus_intent", "ask_asked", "page_viewed", "csv_imported", "card_picks_viewed", "whatif_used", "move_opened",
  "match_run", "match_shared", "match_page", "match_signup_clicked", "best_page", "detail_page", "versus_page", "card_apply_clicked",
  "sample_open", "sample_download", "member_close_open", "member_close_download",
] as const;
export type EventName = typeof EVENTS[number];

function optedOut() {
  try {
    const n = navigator as Navigator & { globalPrivacyControl?: boolean };
    return n.globalPrivacyControl === true || n.doNotTrack === "1" || n.doNotTrack === "yes";
  } catch { return true; }
}
export const analyticsOn = () => !!KEY && !optedOut();

function post(url: string, payload: unknown) {
  try {
    void fetch(url, { method: "POST", headers: { "content-type": "application/json" }, keepalive: true,
      credentials: "omit", referrerPolicy: "no-referrer", redirect: "error", body: JSON.stringify(payload) }).catch(() => {});
  } catch { /* analytics must never interrupt the app */ }
}

const language = () => document.documentElement.lang.startsWith("zh") ? "zh" : "en";
function external(event: EventName | "client_error" | "client_rejection") {
  if (!analyticsOn()) return;
  // PostHog requires distinct_id. A fresh value per event cannot identify a returning visitor.
  try {
    post(HOST + "/i/v0/e/", { api_key: KEY, event, distinct_id: crypto.randomUUID(),
      properties: { $lib: "plainsight-web", lang: language(), $process_person_profile: false, $geoip_disable: true } });
  } catch { /* unavailable crypto */ }
}

export function track(event: EventName, _ignoredLegacyProps?: Record<string, unknown>) {
  if (optedOut() || !EVENTS.includes(event)) return;
  // The application redirect records its own tick; do not double-count it from the button.
  if (event !== "card_apply_clicked") post("/api/funnel", { event, lang: language() });
  external(event);
}

let errorsBound = false;
export function reportErrors() {
  if (errorsBound || !analyticsOn()) return;
  errorsBound = true;
  window.addEventListener("error", () => external("client_error"));
  window.addEventListener("unhandledrejection", () => external("client_rejection"));
}
