import { lazy, StrictMode, Suspense } from "react";
import { createRoot } from "react-dom/client";
import App from "./App";
import { rememberLinkLang } from "./i18n";
import "./index.css";

rememberLinkLang();

const Legal = lazy(() => import("./pages/Legal"));
const NotFound = lazy(() => import("./pages/NotFound"));

/** The few public addresses outside the app: the two legal pages, and an honest 404 for everything unknown. */
function Root() {
  const path = window.location.pathname.replace(/\/+$/, "") || "/";
  const legal = /^(\/zh)?\/(privacy|terms)$/.exec(path);
  if (legal) return <Suspense fallback={null}><Legal kind={legal[2] as "privacy" | "terms"} lang={legal[1] ? "zh" : "en"} /></Suspense>;
  if (path === "/" || path === "/zh") return <App />;
  return <Suspense fallback={null}><NotFound /></Suspense>;
}

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <Root />
  </StrictMode>,
);

if (import.meta.env.PROD && "serviceWorker" in navigator) {
  window.addEventListener("load", () => {
    navigator.serviceWorker.register("/sw.js").catch(() => { /* installability is progressive enhancement */ });
  });
}
