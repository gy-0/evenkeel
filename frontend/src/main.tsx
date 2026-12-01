import { lazy, StrictMode, Suspense } from "react";
import { getJson } from "./api";
import { createRoot } from "react-dom/client";
import App from "./App";
import { rememberLinkLang } from "./i18n";
import "./index.css";

rememberLinkLang();

/* A deploy retires every hashed chunk; a tab open since before it then fails its next lazy import with a 404
   and the page would hang on a half-loaded shell forever. Vite signals exactly this on window — reloading
   picks up the fresh manifest and the new chunks with it. */
window.addEventListener("vite:preloadError", () => window.location.reload());

const Legal = lazy(() => import("./pages/Legal"));
const NotFound = lazy(() => import("./pages/NotFound"));
// The matcher is the front door every shared link walks through — a 14KB chunk behind a lazy boundary costs
// a full serial round trip on the coldest, highest-stakes visit. On card routes it loads eagerly with boot.
const CardMatch = lazy(() => import("./pages/CardMatch"));
if (/^\/cards/.test(window.location.pathname)) import("./pages/CardMatch");
const CardDetail = lazy(() => import("./pages/CardDetail"));
const CardVersus = lazy(() => import("./pages/CardVersus"));
const CardBest = lazy(() => import("./pages/CardBest"));
const Pulse = lazy(() => import("./pages/Pulse"));
// Scene engine preview: development only. The import graph checker sees the module,
// while production replaces import.meta.env.DEV with false and drops the branch.
const MotionLab = import.meta.env.DEV ? lazy(() => import("./components/scene/MotionLab")) : null;

/** The few public addresses outside the app: the two legal pages, the card matcher anyone can use
 *  without an account, and an honest 404 for everything unknown. */
function Root() {
  const path = window.location.pathname.replace(/\/+$/, "") || "/";
  if (import.meta.env.DEV && MotionLab && path === "/motion-lab-preview") return <Suspense fallback={null}><MotionLab /></Suspense>;
  const legal = /^(\/zh)?\/(privacy|terms)$/.exec(path);
  if (legal) return <Suspense fallback={null}><Legal kind={legal[2] as "privacy" | "terms"} lang={legal[1] ? "zh" : "en"} /></Suspense>;
  const pulse = /^(\/zh)?\/pulse$/.exec(path);
  if (pulse) return <Suspense fallback={null}><Pulse lang={pulse[1] ? "zh" : "en"} /></Suspense>;
  const best = /^(\/zh)?\/cards\/best(?:\/([a-z]+))?$/.exec(path);
  if (best) return <Suspense fallback={null}><CardBest lang={best[1] ? "zh" : "en"} bucket={best[2] ?? null} /></Suspense>;
  const cards = /^(\/zh)?\/cards$/.exec(path);
  if (cards) return <Suspense fallback={null}><CardMatch lang={cards[1] ? "zh" : "en"} /></Suspense>;
  const versus = /^(\/zh)?\/cards\/([a-z0-9-]+)\/vs\/([a-z0-9-]+)$/.exec(path);
  if (versus) return <Suspense fallback={null}><CardVersus lang={versus[1] ? "zh" : "en"} pair={[versus[2], versus[3]]} /></Suspense>;
  const cardDetail = /^(\/zh)?\/cards\/([a-z0-9-]+)$/.exec(path);
  if (cardDetail) return <Suspense fallback={null}><CardDetail lang={cardDetail[1] ? "zh" : "en"} cardId={cardDetail[2]} /></Suspense>;
  if (path === "/" || path === "/zh") return <App />;
  return <Suspense fallback={null}><NotFound /></Suspense>;
}

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <Root />
  </StrictMode>,
);

// Overlap the serverless cold start with script evaluation: the probe costs nothing when warm,
// and a cold function wakes during parse instead of during the user's first real call.
if (import.meta.env.PROD) {
  getJson("/api/health").catch(() => {});
}

if (import.meta.env.PROD && "serviceWorker" in navigator) {
  window.addEventListener("load", () => {
    navigator.serviceWorker.register("/sw.js").catch(() => { /* installability is progressive enhancement */ });
  });
}
