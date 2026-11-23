import { lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Loader2 } from "lucide-react";
import { getJson, postJson, type AnalyzeRequest, type ApiError, type Overview, type Persona, type PlaidStatus } from "./api";
import AppShell, { NAV, type Tab } from "./components/AppShell";
import ErrorBanner, { Notice } from "./components/ErrorBanner";
import { Button } from "./components/ui/button";
import { TooltipProvider } from "./components/ui/tooltip";
import Welcome from "./pages/Welcome";
// Pages beyond the first screen load on demand, so the landing page and Overview arrive first.
const Home = lazy(() => import("./pages/Home"));
const Smoothing = lazy(() => import("./Smoothing"));
const Accounts = lazy(() => import("./pages/Accounts"));
const Activity = lazy(() => import("./pages/Activity"));
const Bills = lazy(() => import("./pages/Bills"));
const Privacy = lazy(() => import("./pages/Privacy"));
import CommandPalette from "./components/CommandPalette";

const TABS = NAV;
type Source = { kind: "demo"; persona_id: string } | { kind: "plaid"; connections: string[] } | { kind: "csv"; csv_text: string };
const STORE = "plainsight.connections.v1";
function sourceBody(src: Source): Record<string, unknown> {
  return src.kind === "demo" ? { source: "demo", persona_id: src.persona_id } : src.kind === "plaid" ? { source: "plaid", connections: src.connections } : { source: "csv", csv_text: src.csv_text };
}
const HIDDEN = "plainsight.hidden-recurring.v1";
// The app was called Evenkeel; carry its saved browser state over once.
for (const k of ["connections.v1", "hidden-recurring.v1"]) {
  try {
    const old = localStorage.getItem("evenkeel." + k);
    if (old !== null && localStorage.getItem("plainsight." + k) === null) localStorage.setItem("plainsight." + k, old);
    localStorage.removeItem("evenkeel." + k);
  } catch { /* storage unavailable */ }
}
function hiddenRecurring(): string[] {
  try { return JSON.parse(localStorage.getItem(HIDDEN) || "[]"); } catch { return []; }
}

declare global {
  interface Window { Plaid?: { create: (o: Record<string, unknown>) => { open: () => void; destroy: () => void } } }
}

function loadPlaidScript(): Promise<void> {
  if (window.Plaid) return Promise.resolve();
  return new Promise((ok, fail) => {
    const s = document.createElement("script");
    s.src = "https://cdn.plaid.com/link/v2/stable/link-initialize.js";
    s.onload = () => ok();
    s.onerror = () => fail({ code: "plaid_unreachable", message: "Could not load Plaid Link. Check your connection or an ad blocker, then try again.", details: [] });
    document.head.appendChild(s);
  });
}

function savedConnections(): string[] {
  try { return JSON.parse(localStorage.getItem(STORE) || "[]"); } catch { return []; }
}

export default function App() {
  const [personas, setPersonas] = useState<Persona[]>([]);
  const [plaid, setPlaid] = useState<PlaidStatus | null>(null);
  const [source, setSource] = useState<Source | null>(null);
  const [data, setData] = useState<Overview | null>(null);
  const [error, setError] = useState<ApiError | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [tab, setTab] = useState<Tab>("home");
  const [hidden, setHidden] = useState<string[]>(hiddenRecurring);
  const [smoothingOpened, setSmoothingOpened] = useState(false);
  const [activityAccount, setActivityAccount] = useState<string | null>(null);
  const [activityQuery, setActivityQuery] = useState<string | null>(null);
  const [openAccount, setOpenAccount] = useState<string | null>(null);
  const [askPrefill, setAskPrefill] = useState<{ q: string; n: number } | null>(null);
  const [palette, setPalette] = useState(false);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") { e.preventDefault(); setPalette((v) => !v); } };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);
  const syncTries = useRef(0);

  useEffect(() => {
    getJson<{ personas: Persona[] }>("/api/personas").then((r) => setPersonas(r.personas)).catch(() => setError({ code: "network", message: "Could not reach Plainsight. Refresh to try again.", details: [] }));
    getJson<PlaidStatus>("/api/plaid/status").then(setPlaid).catch(() => setPlaid({ enabled: false, env: "sandbox", sandbox_banks: [] }));
  }, []);

  const load = useCallback(async (src: Source, label: string | null = "Loading your money…") => {
    setBusy(label);
    setError(null);
    try {
      const o = await postJson<Overview>("/api/overview", sourceBody(src));
      setData(o);
      setSource(src);
      if (label) window.scrollTo(0, 0);
    } catch (e) {
      const err = e as ApiError;
      setError(err);
    } finally {
      setBusy(null);
    }
  }, []);

  useEffect(() => {
    const q = new URLSearchParams(window.location.search);
    const t = q.get("tab") as Tab | null;
    if (t && TABS.some((x) => x.id === t)) setTab(t);
    const demo = q.get("demo");
    const saved = savedConnections();
    const token = sessionStorage.getItem("plainsight-link-token");
    if (q.get("oauth_state_id") && token) {
      const uri = window.location.href;
      window.history.replaceState(null, "", window.location.pathname);
      openLink({ token, uri });
      return;
    }
    if (demo) load({ kind: "demo", persona_id: demo });
    else if (saved.length) load({ kind: "plaid", connections: saved }, "Refreshing your accounts…");
  }, [load]);

  useEffect(() => {
    const url = source?.kind === "demo" && data ? `?demo=${source.persona_id}&tab=${tab}` : data ? `?tab=${tab}` : window.location.pathname;
    window.history.replaceState(null, "", url);
  }, [source, data, tab]);

  const addConnection = async (payload: { public_token?: string; institution_id?: string }, name: string) => {
    setBusy(`Connecting ${name}…`);
    setError(null);
    try {
      const existing = source?.kind === "plaid" ? source.connections : savedConnections();
      const r = await postJson<{ connection: string; institution: string }>("/api/plaid/connect", { ...payload, existing });
      const list = [...existing.filter((c) => c !== r.connection), r.connection];
      localStorage.setItem(STORE, JSON.stringify(list));
      setTab("home");
      await load({ kind: "plaid", connections: list }, `Pulling accounts and transactions from ${r.institution}…`);
    } catch (e) {
      setError(e as ApiError);
      setBusy(null);
    }
  };

  const openLink = async (resume?: { token: string; uri: string }) => {
    setBusy(resume ? "Finishing your bank sign-in…" : "Opening Plaid…");
    setError(null);
    try {
      const [{ link_token }] = resume ? [{ link_token: resume.token }, await loadPlaidScript()] : await Promise.all([postJson<{ link_token: string }>("/api/plaid/link_token", {}), loadPlaidScript()]);
      // OAuth banks leave this page for their own sign-in and come back; Link resumes with the same token.
      sessionStorage.setItem("plainsight-link-token", link_token);
      setBusy(null);
      const h = window.Plaid!.create({
        token: link_token,
        ...(resume ? { receivedRedirectUri: resume.uri } : {}),
        onSuccess: (public_token: string, meta: { institution?: { name?: string } }) => { h.destroy(); addConnection({ public_token }, meta?.institution?.name || "your bank"); },
        onExit: (err: { display_message?: string; error_message?: string } | null) => {
          h.destroy();
          if (err) setError({ code: "plaid_link", message: err.display_message || err.error_message || "The bank connection didn't finish. Try again.", details: [] });
        },
      });
      h.open();
    } catch (e) {
      setError(e as ApiError);
      setBusy(null);
    }
  };

  const disconnect = async (all: boolean) => {
    const conns = source?.kind === "plaid" ? source.connections : savedConnections();
    setBusy(all ? "Disconnecting and deleting…" : null);
    const failed: string[] = [];
    for (const c of conns) {
      try { await postJson("/api/plaid/remove", { connection: c }); } catch { failed.push(c); }
    }
    localStorage.removeItem(STORE);
    setBusy(null);
    setData(null);
    setSource(null);
    setTab("home");
    if (failed.length) setError({ code: "plaid_remove", message: "Removed from this browser, but Plaid didn't confirm the disconnect. It will expire on its own; you can also revoke it at my.plaid.com.", details: [] });
  };

  useEffect(() => { window.scrollTo({ top: 0 }); if (tab === "smoothing") setSmoothingOpened(true); }, [tab]);
  useEffect(() => { if (!source) setSmoothingOpened(false); }, [source]);

  useEffect(() => {
    if (!data?.source.syncing || !source) { syncTries.current = 0; return; }
    if (syncTries.current >= 6) return;
    const t = setTimeout(() => { syncTries.current += 1; load(source, null); }, 8000);
    return () => clearTimeout(t);
  }, [data, source, load]);

  const toggleHidden = (key: string) => {
    const next = hidden.includes(key) ? hidden.filter((k) => k !== key) : [...hidden, key];
    setHidden(next);
    localStorage.setItem(HIDDEN, JSON.stringify(next));
  };

  const disconnectOne = async (index: number, name: string) => {
    if (source?.kind !== "plaid") return;
    const target = source.connections[index];
    if (!target) return;
    setBusy(`Disconnecting ${name}…`);
    setError(null);
    let failed = false;
    try { await postJson("/api/plaid/remove", { connection: target }); } catch { failed = true; }
    const rest = source.connections.filter((_, i) => i !== index);
    if (rest.length) localStorage.setItem(STORE, JSON.stringify(rest)); else localStorage.removeItem(STORE);
    if (rest.length) {
      await load({ kind: "plaid", connections: rest }, null);
    } else {
      setBusy(null);
      setData(null);
      setSource(null);
      setTab("home");
    }
    if (failed) setError({ code: "plaid_remove", message: `${name} was removed here, but Plaid didn't confirm the disconnect. It will expire on its own; you can also revoke it at my.plaid.com.`, details: [] });
  };

  const smoothingRequest = useMemo<AnalyzeRequest | null>(() => {
    if (!data || !source) return null;
    if (source.kind === "demo") return { source: "demo", persona_id: source.persona_id };
    if (source.kind === "csv") return { source: "csv", csv_text: source.csv_text };
    return data.smoothing_rows?.length ? { source: "linked", transactions: data.smoothing_rows, currency: data.smoothing_currency || data.currency } : null;
  }, [data, source]);

  if (!data) {
    const saved = savedConnections();
    return (
      <TooltipProvider>
        <Welcome personas={personas} plaid={plaid} busy={busy} error={error} onDismiss={() => setError(null)} onDemo={(id) => load({ kind: "demo", persona_id: id })}
          linked={saved.length} onResume={() => load({ kind: "plaid", connections: saved }, "Refreshing your accounts…")}
          onLink={() => openLink()} onSandbox={(id, name) => addConnection({ institution_id: id }, name)} onCsv={(t) => load({ kind: "csv", csv_text: t }, "Reading your file…")} />
      </TooltipProvider>
    );
  }

  const src = data.source;
  const sourceLabel = src.kind === "demo" ? src.persona?.name ?? "Demo household" : src.kind === "plaid" ? `${data.institutions.length} linked ${data.institutions.length === 1 ? "bank" : "banks"}` : "Imported CSV";
  const sourceNote = src.kind === "demo" ? "Demo household · synthetic data" : src.kind === "plaid" ? (src.env === "sandbox" ? "Plaid Sandbox" : "Plaid") + (data.institutions.some((i) => i.synthetic) ? " · demo data" : "") : `${data.counts.transactions} rows`;
  return (
    <TooltipProvider>
      <AppShell tab={tab} onTab={(t) => { if (t === "activity") { setActivityAccount(null); setActivityQuery(null); } if (t === "accounts") setOpenAccount(null); setTab(t); }}
        currency={data.currency} onSearch={() => setPalette(true)}
        institutions={data.institutions.filter((i) => !i.duplicate).map((i) => ({ id: i.id, name: i.name, logo: i.logo, cents: data.accounts.filter((a) => a.institution_id === i.id && a.currency === data.currency).reduce((t, a) => t + (a.group === "credit" || a.group === "loans" ? -a.balance_cents : a.balance_cents), 0) }))} sourceLabel={sourceLabel} sourceNote={sourceNote} actionLabel={src.kind === "plaid" ? "Add account" : "Switch"}
        onAction={() => { setData(null); setSource(null); setTab("home"); }}>
        <div className="space-y-3 empty:hidden" aria-live="polite">
          {busy && <p className="flex items-center gap-2 text-sm text-muted-foreground" role="status"><Loader2 className="size-4 animate-spin" />{busy}</p>}
          {error && <ErrorBanner error={error} onDismiss={() => setError(null)} onRetry={source ? () => load(source) : undefined} />}
          {data.institutions.filter((i) => i.duplicate).map((i) => (
            <Notice key={i.id} tone="warn" action={<Button size="sm" variant="outline" onClick={() => setTab("privacy")}>Remove it</Button>}><b>{i.name}</b> is linked twice. The second link is left out so nothing is counted twice.</Notice>
          ))}
          {data.institutions.filter((i) => i.error).map((i) => (
            <Notice key={i.id} tone="warn" action={<Button size="sm" variant="outline" onClick={() => setTab("privacy")}>Manage</Button>}>
              <b>{i.name}</b> couldn't be refreshed{i.error!.code === "ITEM_LOGIN_REQUIRED" ? ": the bank needs you to sign in again" : `: ${i.error!.message}`}. Your other banks are shown.
            </Notice>
          ))}
          {(data.other_currencies?.length ?? 0) > 0 && (tab === "home" || tab === "accounts") && (
            <Notice>Accounts in {data.other_currencies!.join(", ")} are listed under Accounts but left out of every total, because Plainsight doesn't convert currencies.</Notice>
          )}
          {src.syncing && <Notice action={<Button size="sm" variant="outline" onClick={() => source && load(source)}>Refresh now</Button>}>Plaid is still pulling this bank's history. Balances are current; bills and spending fill in as transactions arrive.</Notice>}
        </div>
        <div className={busy ? "pointer-events-none opacity-60 transition-opacity" : "transition-opacity"} aria-busy={!!busy}>
          {(error || busy || src.syncing || data.institutions.some((i) => i.error || i.duplicate) || (data.other_currencies?.length ?? 0) > 0) && <div className="h-6" />}
          <Suspense fallback={<div className="flex h-64 items-center justify-center text-muted-foreground"><Loader2 className="size-5 animate-spin" /></div>}>
          {tab === "home" && <Home d={data} onTab={setTab} hidden={hidden} askBody={source ? sourceBody(source) : null} askPrefill={askPrefill} />}
          {tab === "accounts" && <Accounts d={data} initialOpen={openAccount} onShowTransactions={(id) => { setActivityAccount(id); setActivityQuery(null); setTab("activity"); }} />}
          {tab === "activity" && <Activity key={`${activityAccount ?? "all"}|${activityQuery ?? ""}`} d={data} initialAccount={activityAccount} initialQuery={activityQuery} />}
          {tab === "recurring" && <Bills d={data} hidden={hidden} onToggle={toggleHidden} />}
          {smoothingOpened && (
            <div hidden={tab !== "smoothing"}>
              {smoothingRequest ? <Smoothing request={smoothingRequest} cur={data.smoothing_currency || data.currency} /> : <Notice>Income smoothing needs at least 12 weeks of checking-account history.</Notice>}
            </div>
          )}
          {tab === "privacy" && <Privacy d={data} onDisconnectOne={disconnectOne} onDisconnect={() => disconnect(true)} onForget={() => { setData(null); setSource(null); }} />}
          </Suspense>
        </div>
        <CommandPalette open={palette} onOpenChange={setPalette} d={data} onTab={setTab}
          onAsk={(q) => { setTab("home"); setAskPrefill({ q, n: Date.now() }); }}
          onSearchTransactions={(q) => { setActivityAccount(null); setActivityQuery(q); setTab("activity"); }}
          onAccount={(id) => { setOpenAccount(id); setTab("accounts"); }} />
        <footer className="mt-12 border-t pt-6 text-xs text-muted-foreground">Plainsight is a read-only money overview, not financial or tax advice. It never moves money.</footer>
      </AppShell>
    </TooltipProvider>
  );
}
