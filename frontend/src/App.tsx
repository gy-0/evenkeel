import { lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Loader2 } from "lucide-react";
import { getJson, postJson, type AnalyzeRequest, type ApiError, type Overview, type Persona, type PlaidStatus } from "./api";
import AppShell, { NAV, type Tab } from "./components/AppShell";
import ErrorBanner, { Notice } from "./components/ErrorBanner";
import { Button } from "./components/ui/button";
import { TooltipProvider } from "./components/ui/tooltip";
import Welcome from "./pages/Welcome";
import AccountDialog from "./components/AccountDialog";
import { useAppLang } from "./i18n";
import AppSkeleton from "./components/AppSkeleton";
import Onboarding from "./pages/Onboarding";
import NotificationBell from "./components/Notifications";
import RevealDialog from "./components/RevealDialog";
import MobileAsk from "./components/MobileAsk";
import { fetchMe, signOut } from "./auth";
import { applyTheme } from "./theme";
import type { GoalSpec, Member } from "./api";
// Pages beyond the first screen load on demand, so the landing page and Overview arrive first.
const Home = lazy(() => import("./pages/Home"));
const Review = lazy(() => import("./pages/Review"));
const Planner = lazy(() => import("./pages/Planner"));
const Smoothing = lazy(() => import("./Smoothing"));
const Accounts = lazy(() => import("./pages/Accounts"));
const Activity = lazy(() => import("./pages/Activity"));
const Bills = lazy(() => import("./pages/Bills"));
const Privacy = lazy(() => import("./pages/Privacy"));
const Settings = lazy(() => import("./pages/Settings"));
import CommandPalette from "./components/CommandPalette";

const TABS = NAV;
type Source = { kind: "demo"; persona_id: string } | { kind: "plaid"; connections: string[] } | { kind: "csv"; csv_text: string } | { kind: "account" };
const STORE = "plainsight.connections.v1";
function sourceBody(src: Source): Record<string, unknown> {
  const goals = localGoals();
  return src.kind === "demo" ? { source: "demo", persona_id: src.persona_id, goals } : src.kind === "plaid" ? { source: "plaid", connections: src.connections, goals }
    : src.kind === "csv" ? { source: "csv", csv_text: src.csv_text, goals } : {};
}
const GOALS = "plainsight.goals.v1";
function localGoals(): GoalSpec[] {
  try { return JSON.parse(localStorage.getItem(GOALS) || "[]"); } catch { return []; }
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
  const [banner, setBanner] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [tab, setTab] = useState<Tab>("home");
  const [hidden, setHidden] = useState<string[]>(hiddenRecurring);
  const [smoothingOpened, setSmoothingOpened] = useState(false);
  const [activityAccount, setActivityAccount] = useState<string | null>(null);
  const [activityQuery, setActivityQuery] = useState<string | null>(null);
  const [activityCategory, setActivityCategory] = useState<string | null>(null);
  const [openAccount, setOpenAccount] = useState<string | null>(null);
  const [accountsGroup, setAccountsGroup] = useState<"type" | "institution">("type");
  const [focusInstitution, setFocusInstitution] = useState<string | null>(null);
  const [openRecurring, setOpenRecurring] = useState<string | null>(null);
  const [askPrefill, setAskPrefill] = useState<{ q: string; n: number } | null>(null);
  const [palette, setPalette] = useState(false);
  const [member, setMember] = useState<Member | null>(null);
  const zh = useAppLang()[0] === "zh";
  const [accountsOn, setAccountsOn] = useState(false);
  const [authOpen, setAuthOpen] = useState<null | { mode: "signup" | "signin"; reason?: string }>(null);
  const [reveal, setReveal] = useState<string | null>(null);
  const loadSeq = useRef(0);
  const booted = useRef(false);
  // Someone arriving with a demo link, saved banks or a past sign-in is headed for the app: show its frame while
  // their money loads, instead of flashing the marketing page first.
  const [booting, setBooting] = useState(() => {
    const q = new URLSearchParams(window.location.search);
    let member = false;
    try { member = localStorage.getItem("plainsight.member") === "1"; } catch { /* ignore */ }
    return !!q.get("demo") || savedConnections().length > 0 || member;
  });
  useEffect(() => { applyTheme(!!data); }, [data]);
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
    const seq = ++loadSeq.current;
    setBusy(label);
    setError(null);
    try {
      const o = src.kind === "account" ? await getJson<Overview>("/api/me/overview") : await postJson<Overview>("/api/overview", { ...sourceBody(src), hidden: hiddenRecurring() });
      if (seq !== loadSeq.current) return null;
      setData(o);
      setSource(src);
      if (label) window.scrollTo(0, 0);
      return o;
    } catch (e) {
      if (seq !== loadSeq.current) return null;
      const err = e as ApiError;
      setError(err);
      return null;
    } finally {
      if (seq === loadSeq.current) setBusy(null);
    }
  }, []);

  const startDemo = useCallback(async (id: string) => {
    const persona = personas.find((p) => p.id === id);
    const name = persona?.name ?? "the demo household";
    const o = await load({ kind: "demo", persona_id: id }, `Reading ${name}'s money…`);
    if (o) setReveal(persona?.name ?? "Demo household");
  }, [load, personas]);

  useEffect(() => {
    const q = new URLSearchParams(window.location.search);
    const t = q.get("tab") as Tab | null;
    if (t && TABS.some((x) => x.id === t)) setTab(t);
    const demo = q.get("demo");
    const saved = savedConnections();
    const token = sessionStorage.getItem("plainsight-link-token");
    if (q.get("billing") === "success") setBanner("Welcome to Plus. Every bank, your full history and unlimited Ask are unlocked.");
    if (q.get("oauth_state_id") && token) {
      const uri = window.location.href;
      window.history.replaceState(null, "", window.location.pathname);
      booted.current = true;
      setBooting(false);
      openLink({ token, uri });
      return;
    }
    if (demo) {
      load({ kind: "demo", persona_id: demo }).finally(() => { booted.current = true; setBooting(false); });
      fetchMe().then((r) => { setMember(r.user); setAccountsOn(r.accounts_enabled); });
      return;
    }
    fetchMe().then(async (r) => {
      setMember(r.user); setAccountsOn(r.accounts_enabled);
      try { if (r.user) localStorage.setItem("plainsight.member", "1"); else localStorage.removeItem("plainsight.member"); } catch { /* ignore */ }
      if (r.user) await loadAccount();
      else if (saved.length) await load({ kind: "plaid", connections: saved }, "Refreshing your accounts…");
      booted.current = true;
      setBooting(false);
    });
  }, [load]);

  useEffect(() => {
    if (!booted.current && !data) return;
    const url = source?.kind === "demo" && data ? `?demo=${source.persona_id}&tab=${tab}` : data ? `?tab=${tab}` : window.location.pathname;
    window.history.replaceState(null, "", url);
  }, [source, data, tab]);

  const addConnection = async (payload: { public_token?: string; institution_id?: string }, name: string) => {
    setBusy(`Connecting ${name}…`);
    setError(null);
    if (member) {
      try {
        const o = await postJson<Overview>("/api/me/connect", payload);
        setData(o); setSource({ kind: "account" }); setTab("home"); setReveal(name);
      } catch (e) {
        const err = e as ApiError;
        setError(err.code === "plan_limit" ? { ...err, message: err.message + " Upgrade in Settings." } : err);
      } finally { setBusy(null); }
      return;
    }
    try {
      const existing = source?.kind === "plaid" ? source.connections : savedConnections();
      const r = await postJson<{ connection: string; institution: string }>("/api/plaid/connect", { ...payload, existing });
      const list = [...existing.filter((c) => c !== r.connection), r.connection];
      localStorage.setItem(STORE, JSON.stringify(list));
      setTab("home");
      const o = await load({ kind: "plaid", connections: list }, `Pulling accounts and transactions from ${r.institution}…`);
      if (o) setReveal(r.institution);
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
    const current = source?.kind === "account" ? data?.prefs?.hidden ?? [] : hidden;
    const next = current.includes(key) ? current.filter((k) => k !== key) : [...current, key];
    setHidden(next);
    localStorage.setItem(HIDDEN, JSON.stringify(next));
    if (source?.kind === "account") savePrefs({ hidden: next });
    else if (source) load(source, null);
  };

  const savePrefs = async (body: Record<string, unknown>) => {
    try { setData(await postJson<Overview>("/api/me/prefs", body)); } catch (e) { setError(e as ApiError); }
  };

  const addGoal = (g: GoalSpec) => {
    if (source?.kind === "account") { savePrefs({ goals: [...(data?.prefs?.goals ?? []), { ...g, id: crypto.randomUUID() }] }); return; }
    localStorage.setItem(GOALS, JSON.stringify([...localGoals(), { ...g, id: crypto.randomUUID() }]));
    if (source) load(source, null);
  };
  const removeGoal = (i: number) => {
    if (source?.kind === "account") { savePrefs({ goals: (data?.prefs?.goals ?? []).filter((_, k) => k !== i) }); return; }
    localStorage.setItem(GOALS, JSON.stringify(localGoals().filter((_, k) => k !== i)));
    if (source) load(source, null);
  };

  const loadAccount = async () => {
    setBusy("Loading your money…"); setError(null);
    try {
      const o = await getJson<Overview>("/api/me/overview");
      if (o.institutions.length) { setData(o); setSource({ kind: "account" }); } else { setData(null); setSource(null); }
    } catch (e) { setError(e as ApiError); } finally { setBusy(null); }
  };

  // A new member brings the banks and goals they set up before signing up; then the account is the source.
  const onMember = async (m: Member) => {
    setMember(m);
    try { localStorage.setItem("plainsight.member", "1"); } catch { /* ignore */ }
    const saved = savedConnections();
    if (saved.length) {
      setBusy("Moving your banks into your account…");
      for (const sealed of saved) { try { await postJson("/api/me/connect", { sealed }); } catch { /* duplicates and plan limits are fine */ } }
      localStorage.removeItem(STORE);
    }
    if (localGoals().length) { try { await postJson("/api/me/prefs", { goals: localGoals() }); localStorage.removeItem(GOALS); } catch { /* keep local */ } }
    if (source?.kind === "demo") { setBusy(null); return; }
    await loadAccount();
  };
  const doSignOut = async () => { await signOut().catch(() => {}); try { localStorage.removeItem("plainsight.member"); } catch { /* ignore */ } setMember(null); setData(null); setSource(null); setTab("home"); };

  const disconnectOne = async (index: number, name: string) => {
    if (source?.kind === "account") {
      const inst = data?.institutions[index];
      if (!inst) return;
      setBusy(`Disconnecting ${name}…`);
      try {
        const o = await postJson<Overview>(`/api/me/items/${encodeURIComponent(inst.id)}`, {}, "DELETE");
        if (o.institutions.length) setData(o); else { setData(null); setSource(null); setTab("home"); }
      } catch (e) { setError(e as ApiError); }
      setBusy(null);
      return;
    }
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

  if (!data && booting) return <AppSkeleton />;

  // A signed-in member with no bank yet gets one clear next step, not the marketing page.
  if (!data && member) {
    return (
      <TooltipProvider>
        <Onboarding member={member} canLink={!!plaid?.enabled} busy={busy} error={error} onDismiss={() => setError(null)}
          onLink={() => openLink()} onDemo={() => startDemo(personas[0]?.id ?? "maya")} onSignOut={doSignOut} />
      </TooltipProvider>
    );
  }

  if (!data) {
    const saved = savedConnections();
    return (
      <TooltipProvider>
        <Welcome personas={personas} plaid={plaid} busy={busy} error={error} onDismiss={() => setError(null)} onDemo={startDemo}
          linked={saved.length} onResume={() => load({ kind: "plaid", connections: saved }, "Refreshing your accounts…")}
          onLink={() => openLink()} onSandbox={(id, name) => addConnection({ institution_id: id }, name)} onCsv={(t) => load({ kind: "csv", csv_text: t }, "Reading your file…")}
          member={member} accountsOn={accountsOn} onSignIn={() => setAuthOpen({ mode: "signin" })} onSignUp={() => setAuthOpen({ mode: "signup" })} onSignOut={doSignOut} />
        {authOpen && <AccountDialog open onOpenChange={(o) => !o && setAuthOpen(null)} mode={authOpen.mode} reason={authOpen.reason} onDone={(m) => onMember(m)} />}
      </TooltipProvider>
    );
  }

  const src = data.source;
  const sourceLabel = src.kind === "account" ? (member?.name ?? "Your account") : src.kind === "demo" ? src.persona?.name ?? "Demo household" : src.kind === "plaid" ? `${data.institutions.length} linked ${data.institutions.length === 1 ? "bank" : "banks"}` : "Imported CSV";
  const sourceNote = src.kind === "account" ? `${data.member?.plan === "plus" ? "Plus" : "Free plan"} · ${data.institutions.length} ${data.institutions.length === 1 ? "bank" : "banks"}` : src.kind === "demo" ? (zh ? "演示家庭 · 模拟数据" : "Demo household · synthetic data") : src.kind === "plaid" ? (src.env === "sandbox" ? "Plaid Sandbox" : "Plaid") + (data.institutions.some((i) => i.synthetic) ? " · demo data" : "") : `${data.counts.transactions} rows`;
  const askEndpoint = src.kind === "account" ? "/api/me/ask" : "/api/ask";
  const askBody = source ? sourceBody(source) : null;
  const signUp = (reason?: string) => setAuthOpen({ mode: "signup", reason });
  return (
    <TooltipProvider>
      <AppShell tab={tab} onTab={(t) => { if (t === "activity") { setActivityAccount(null); setActivityQuery(null); setActivityCategory(null); } if (t === "accounts") { setOpenAccount(null); setFocusInstitution(null); } if (t === "recurring") setOpenRecurring(null); setTab(t); }}
        currency={data.currency} onSearch={() => setPalette(true)}
        onInstitution={(instId) => { setAccountsGroup("institution"); setFocusInstitution(instId); setOpenAccount(null); setTab("accounts"); }}
        institutions={data.institutions.filter((i) => !i.duplicate).map((i) => ({ id: i.id, name: i.name, logo: i.logo, cents: data.accounts.filter((a) => a.institution_id === i.id && a.currency === data.currency).reduce((t, a) => t + (a.group === "credit" || a.group === "loans" ? -a.balance_cents : a.balance_cents), 0) }))} sourceLabel={sourceLabel} sourceNote={sourceNote} actionLabel={src.kind === "plaid" || src.kind === "account" ? (zh ? "添加银行" : "Add a bank") : (zh ? "切换" : "Switch")} actionKind={src.kind === "plaid" || src.kind === "account" ? "add" : "switch"}
        onAction={() => { if (src.kind === "account") { openLink(); return; } setData(null); setSource(null); setTab("home"); }}
        bell={member ? <NotificationBell /> : null}
        cta={!member && accountsOn ? <Button size="sm" className="rounded-full dark:bg-emerald-400 dark:text-[#0a2540] dark:hover:bg-emerald-300" onClick={() => signUp()}><span className="lg:hidden">{zh ? "注册" : "Sign up"}</span><span className="hidden lg:inline">{src.kind === "plaid" ? (zh ? "保存到账户" : "Save to an account") : (zh ? "免费创建账户" : "Create a free account")}</span></Button> : null}>
        <div className="space-y-3 empty:hidden" aria-live="polite">
          {busy && <p className="flex items-center gap-2 text-sm text-muted-foreground" role="status"><Loader2 className="size-4 animate-spin" />{busy}</p>}
          {banner && <Notice tone="good" action={<Button size="sm" variant="ghost" onClick={() => setBanner(null)}>Dismiss</Button>}>{banner}</Notice>}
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
          {(error || banner || busy || src.syncing || data.institutions.some((i) => i.error || i.duplicate) || (data.other_currencies?.length ?? 0) > 0) && <div className="h-6" />}
          <Suspense fallback={<div className="flex h-64 items-center justify-center text-muted-foreground"><Loader2 className="size-5 animate-spin" /></div>}>
          {tab === "home" && <Home d={data} onTab={setTab} hidden={src.kind === "account" ? data.prefs?.hidden ?? [] : hidden} askBody={askBody} askEndpoint={askEndpoint} askPrefill={askPrefill}
            onAsk={(q) => setAskPrefill({ q, n: Date.now() })} onPrefillConsumed={() => setAskPrefill(null)} onGoal={addGoal} onRemoveGoal={removeGoal}
            onCategory={(cat) => { setActivityAccount(null); setActivityQuery(null); setActivityCategory(cat); setTab("activity"); }}
            onRecurring={(k) => { setOpenRecurring(k); setTab("recurring"); }} />}
          {tab === "review" && <Review d={data}
            onAsk={(q) => { setTab("home"); setAskPrefill({ q, n: Date.now() }); }}
            onAccount={(id) => { setOpenAccount(id); setTab("accounts"); }}
            onRecurring={(k) => { setOpenRecurring(k); setTab("recurring"); }}
            onCategory={(cat) => { setActivityAccount(null); setActivityQuery(null); setActivityCategory(cat); setTab("activity"); }}
            onSearchTxn={(q) => { setActivityAccount(null); setActivityCategory(null); setActivityQuery(q); setTab("activity"); }} />}
          {tab === "planner" && <Planner d={data} onAsk={(q) => { setTab("home"); setAskPrefill({ q, n: Date.now() }); }} />}
          {tab === "accounts" && <Accounts d={data} initialOpen={openAccount} onCloseOpen={() => setOpenAccount(null)} initialGroup={accountsGroup} focusInstitution={focusInstitution}
            onShowTransactions={(id) => { setActivityAccount(id); setActivityQuery(null); setActivityCategory(null); setTab("activity"); }} />}
          {tab === "activity" && <Activity key={`${activityAccount ?? "all"}|${activityQuery ?? ""}|${activityCategory ?? "all"}`} d={data} initialAccount={activityAccount} initialQuery={activityQuery} initialCategory={activityCategory}
            onEdit={src.kind === "account" ? (edit) => savePrefs({ edit }) : undefined} onRule={src.kind === "account" ? (rule) => savePrefs({ rule }) : undefined}
            onSignUp={() => signUp(accountsOn ? "Create a free account to rename, re-file and annotate transactions. Your banks come with you." : undefined)}
            onAsk={(q) => { setTab("home"); setAskPrefill({ q, n: Date.now() }); }} />}
          {tab === "recurring" && <Bills d={data} hidden={src.kind === "account" ? data.prefs?.hidden ?? [] : hidden} onToggle={toggleHidden} initialOpenKey={openRecurring} onCloseOpen={() => setOpenRecurring(null)} />}
          {smoothingOpened && (
            <div hidden={tab !== "smoothing"}>
              {smoothingRequest ? <Smoothing request={smoothingRequest} cur={data.smoothing_currency || data.currency} /> : <Notice>Income smoothing needs at least 12 weeks of checking-account history.</Notice>}
            </div>
          )}
          {tab === "privacy" && <Privacy d={data} onDisconnectOne={disconnectOne} onDisconnect={() => disconnect(true)} onForget={() => { setData(null); setSource(null); }} onSettings={() => setTab("settings")} />}
          {tab === "settings" && <Settings d={data} onSignUp={() => signUp()} onSignOut={doSignOut} onDeleted={() => { setMember(null); setData(null); setSource(null); setTab("home"); }}
            onPrefs={savePrefs} setError={setError} onPrivacy={() => setTab("privacy")} onPaycheck={() => setTab("smoothing")} onPlanner={() => setTab("planner")} />}
          </Suspense>
        </div>
        {askBody && <MobileAsk body={askBody} endpoint={askEndpoint} hidden={src.kind === "account" ? data.prefs?.hidden ?? [] : hidden} onGoal={addGoal} />}
        <RevealDialog d={data} bank={reveal ?? ""} open={!!reveal} onClose={() => setReveal(null)} />
        {authOpen && <AccountDialog open onOpenChange={(o) => !o && setAuthOpen(null)} mode={authOpen.mode} reason={authOpen.reason} onDone={(m) => onMember(m)} />}
        <CommandPalette open={palette} onOpenChange={setPalette} d={data} onTab={setTab}
          onAsk={(q) => { setTab("home"); setAskPrefill({ q, n: Date.now() }); }}
          onSearchTransactions={(q) => { setActivityAccount(null); setActivityCategory(null); setActivityQuery(q); setTab("activity"); }}
          onAccount={(id) => { setOpenAccount(id); setTab("accounts"); }} />
        <footer className="mt-12 border-t pt-6 text-xs text-muted-foreground">{zh ? "Plainsight 只读取数据，不构成理财或税务建议，也永远不会动你的钱。" : "Plainsight is a read-only money overview, not financial or tax advice. It never moves money."}</footer>
      </AppShell>
    </TooltipProvider>
  );
}
