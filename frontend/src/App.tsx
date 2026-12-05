import { BRAND } from "@/brand";
import { lazy, startTransition, Suspense, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { bankGroup, morph, paletteEl, pressedBank } from "@/lib/viewTransition";
import { Loader2 } from "lucide-react";
import { getJson, postJson, type ApiError, type Overview, type Persona, type PlaidStatus } from "./api";
import AppShell, { route, type Dest, type MoneyView, type PlanView, type Tab } from "./components/AppShell";
import ErrorBanner, { Notice } from "./components/ErrorBanner";
import { Button } from "./components/ui/button";
import { TooltipProvider } from "./components/ui/tooltip";
import Welcome from "./pages/Welcome";
import AccountDialog from "./components/AccountDialog";
import { getAppLang, useLang } from "./i18n";
import AppSkeleton from "./components/AppSkeleton";
import Onboarding from "./pages/Onboarding";
import NotificationBell from "./components/Notifications";
import { bankTotals, hasBalance, transactionOnly } from "@/lib/balanceCoverage";
import RevealDialog from "./components/RevealDialog";
import ConnectProgress from "./components/ConnectProgress";
import { fetchMe, signOut } from "./auth";
import { applyTheme } from "./theme";
import type { GoalSpec, Member, MemoryFact, SafeSettings } from "./api";
import { DEFAULT_TAX_RATE, localSafeSettings, safeOf, safeSettingsOf, saveLocalSafeSettings } from "./safe";
import { cardProfileOf, localCardProfile, saveLocalCardProfile, type CardProfile } from "./cards";
// Pages beyond the first screen load on demand, so the landing page and Overview arrive first. Once the app is
// showing, the rest are fetched in the background, so switching to any page never waits on the network.
const PAGES = {
  home: () => import("./pages/Home"), money: () => import("./pages/Money"), plan: () => import("./pages/Plan"),
  ask: () => import("./pages/AskPage"), accounts: () => import("./pages/Accounts"), activity: () => import("./pages/Activity"),
  bills: () => import("./pages/Bills"), review: () => import("./pages/Review"), planner: () => import("./pages/Planner"),
  privacy: () => import("./pages/Privacy"), settings: () => import("./pages/Settings"),
};
const preloadPages = () => Object.values(PAGES).reduce((p, load) => p.then(() => load().then(() => undefined, () => undefined)), Promise.resolve());
const Home = lazy(PAGES.home);
const Money = lazy(PAGES.money);
const Plan = lazy(PAGES.plan);
const AskPage = lazy(PAGES.ask);
const Accounts = lazy(PAGES.accounts);
const Activity = lazy(PAGES.activity);
const Bills = lazy(PAGES.bills);
const Review = lazy(PAGES.review);
const Planner = lazy(PAGES.planner);
const Privacy = lazy(PAGES.privacy);
const Settings = lazy(PAGES.settings);
import { PageFade } from "@/components/fx/PageFade";
import { Toaster } from "sonner";
import { notify } from "./notify";
import { goPlus } from "./plus";
import { celebrate } from "@/components/fx/celebrate";
import { catName, money } from "./format";
import { cn } from "@/lib/utils";
import CommandPalette from "./components/CommandPalette";
import { reportErrors, track } from "./analytics";

type Source = { kind: "demo"; persona_id: string } | { kind: "csv"; csv_text: string } | { kind: "account" };
// Banks linked before accounts existed were kept here as sealed connections. Nothing writes it any more; on sign-in
// they move into the account (/api/me/connect), and "forget" revokes them at Plaid (/api/plaid/remove).
const STORE = "plainsight.connections.v1";
const LINK_REASON = "Create your account first. Your bank link is kept sealed with your account, never in this browser.";
const LINK_REASON_ZH = "先创建账户。银行连接会加密保存在你的账户里，不留在这个浏览器。";
function sourceBody(src: Source): Record<string, unknown> {
  // Taxes, the cushion and the card profile ride along as optional fields; a backend that doesn't know them yet ignores them.
  const goals = localGoals(), safe = localSafeSettings(), profile = localCardProfile();
  const extra = { goals, ...(safe.tax ? { tax: safe.tax } : {}), ...(safe.cushion_months !== undefined ? { cushion_months: safe.cushion_months } : {}),
    ...((profile.credit_tier || profile.newcomer) ? { card_profile: profile } : {}) };
  return src.kind === "demo" ? { source: "demo", persona_id: src.persona_id, ...extra }
    : src.kind === "csv" ? { source: "csv", csv_text: src.csv_text, ...extra } : {};
}
const GOALS = "plainsight.goals.v1";
function localGoals(): GoalSpec[] {
  try { return JSON.parse(localStorage.getItem(GOALS) || "[]"); } catch { return []; }
}
const MEMORY = "plainsight.memory.v1";
function localMemory(): MemoryFact[] {
  try { return JSON.parse(localStorage.getItem(MEMORY) || "[]"); } catch { return []; }
}
function saveLocalMemory(items: MemoryFact[]) {
  try { localStorage.setItem(MEMORY, JSON.stringify(items.slice(-50))); } catch { /* storage unavailable */ }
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

type LinkSession = { owner: string; token: string; expires: number; repair?: { id: string; proof: string } };
const LINK_SESSION = "plainsight.link-session.v2";
function clearLinkSession() {
  try { sessionStorage.removeItem(LINK_SESSION); sessionStorage.removeItem("plainsight-link-token"); } catch { /* storage unavailable */ }
}
function resumeSession(): LinkSession | null {
  try {
    const s = JSON.parse(sessionStorage.getItem(LINK_SESSION) || "null");
    if (s && typeof s.owner === "string" && typeof s.token === "string" && s.token && s.expires > Date.now() && s.expires <= Date.now()+1800000 &&
        (!s.repair || (typeof s.repair.id === "string" && typeof s.repair.proof === "string"))) return s;
  } catch { /* malformed, expired or inaccessible */ }
  return null;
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
  const [tab, setDest] = useState<Dest>("home");
  // The nav highlights the destination at once; the page itself switches in a transition, so the old page stays
  // on screen (instead of a spinner) until the new one is ready.
  const [navTab, setNavTab] = useState<Dest>("home");
  const [moneyView, setMoneyView] = useState<MoneyView>("accounts");
  const [planView, setPlanView] = useState<PlanView>("now");
  // Which pane of the Plan view is open (cards, credit, debt, assumptions); null is the view's first pane.
  const [planPane, setPlanPane] = useState<string | null>(null);
  const [askOpened, setAskOpened] = useState(false);
  const [safeLocal, setSafeLocal] = useState<SafeSettings>(localSafeSettings);
  const [profileTick, setProfileTick] = useState(0);  // bump after a card-profile save so the screen re-reads it
  const [hidden, setHidden] = useState<string[]>(hiddenRecurring);
  const [activityTxn, setActivityTxn] = useState<string | null>(null);
  const [activityAccount, setActivityAccount] = useState<string | null>(null);
  const [activityQuery, setActivityQuery] = useState<string | null>(null);
  const [activityKind, setActivityKind] = useState<string | null>(null);
  const [activityCategory, setActivityCategory] = useState<string | null>(null);
  const [openAccount, setOpenAccount] = useState<string | null>(null);
  const [accountsGroup, setAccountsGroup] = useState<"type" | "institution">("type");
  const [focusInstitution, setFocusInstitution] = useState<string | null>(null);
  const [openRecurring, setOpenRecurring] = useState<string | null>(null);
  const [askPrefill, setAskPrefill] = useState<{ q: string; n: number } | null>(null);
  const [palette, setPalette] = useState(false);
  const showPalette = useCallback((open: boolean) => setPalette(open), []);
  const [member, setMemberState] = useState<Member | null>(null);
  // Session-only worksheet bookmark. Drop it on source/member changes; never keep rows, balances, or drafts.
  const closeScope = JSON.stringify([data?.source.kind, data?.source.persona?.id, data?.member?.id, member?.id]);
  const closePlace = useMemo(() => ({ period: null as string | null, step: 0, ledgerMonth: null as string | null }), [closeScope]);
  // Callbacks made before sign-up finishes (Plaid's onSuccess, an OAuth return) must see the member too.
  const memberRef = useRef<Member | null>(null);
  const setMember = useCallback((m: Member | null) => { memberRef.current = m; setMemberState(m); }, []);
  const pendingLink = useRef(false);
  const pricingIntent = useRef<"interest" | "checkout" | null>(null);
  const { zh } = useLang();
  // One-off messages arrive as a toast instead of a banner above the page.
  useEffect(() => { if (banner) { notify(banner); setBanner(null); } }, [banner]);
  /** Go anywhere: a destination, a section inside Money or Plan, or an old tab id from a bookmark or the palette. */
  const setTab = useCallback((target: Tab | string) => {
    // "plan/whatif#debt" opens a view on one of its panes: the pane rides in the hash, which the page reads.
    const [t, pane] = target.split("#");
    const r = route(t);
    if (!r) return;
    if (r.plan) setPlanPane(pane ?? r.pane ?? null);
    setNavTab(r.dest);
    startTransition(() => {
      if (r.money) setMoneyView(r.money);
      if (r.plan) setPlanView(r.plan);
      setDest(r.dest);
    });
  }, []);
  const [accountsOn, setAccountsOn] = useState(false);
  const [authOpen, setAuthOpen] = useState<null | { mode: "signup" | "signin"; reason?: string; reasonZh?: string }>(null);
  const [reveal, setReveal] = useState<string | null>(null);
  const loadSeq = useRef(0);
  const pendingBankSync = useRef(false);
  const [checkingBanks, setCheckingBanks] = useState(false);
  const failedRefresh = useRef<ApiError | null>(null);
  const booted = useRef(false);
  const bootStarted = useRef(false);
  const linkSeq = useRef(0);
  const activeLink = useRef<{destroy: () => void} | null>(null);
  // Someone arriving with a demo link, saved banks or a past sign-in is headed for the app: show its frame while
  // their money loads, instead of flashing the marketing page first.
  const [booting, setBooting] = useState(() => {
    const q = new URLSearchParams(window.location.search);
    let member = false;
    try { member = localStorage.getItem("plainsight.member") === "1"; } catch { /* ignore */ }
    return !!q.get("demo") || member;
  });
  useEffect(() => { applyTheme(!!data); }, [data]);
  useEffect(() => { reportErrors(); }, []);
  // The funnel: who saw the landing page, and which page of the app is on screen. Paths and tab names only.
  useEffect(() => { if (!data && !booting) track("landing_viewed"); }, [data, booting]);
  useEffect(() => { if (data) track("page_viewed", { tab, view: tab === "money" ? moneyView : tab === "plan" ? planView : null, source: data.source.kind }); }, [data?.source.kind, tab, moneyView, planView]); // eslint-disable-line react-hooks/exhaustive-deps
  const hasData = !!data;
  useEffect(() => {
    if (!hasData) return;
    const idle = window.requestIdleCallback ?? ((f: () => void) => window.setTimeout(f, 800));
    const id = idle(() => { void preloadPages(); });
    return () => (window.cancelIdleCallback ?? window.clearTimeout)(id);
  }, [hasData]);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") { e.preventDefault(); showPalette(!paletteEl()); } };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);
  const syncTries = useRef(0);

  useEffect(() => {
    getJson<{ personas: Persona[] }>("/api/personas").then((r) => setPersonas(r.personas)).catch(() => setError({ code: "network", message: `Could not reach ${BRAND}. Refresh to try again.`, details: [] }));
    getJson<PlaidStatus>("/api/plaid/status").then(setPlaid).catch(() => setPlaid({ enabled: false, env: "sandbox", sandbox_banks: [] }));
  }, []);

  const load = useCallback(async (src: Source, label: string | null = getAppLang() === "zh" ? "正在加载你的账户…" : "Loading your accounts…") => {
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

  // Passive polling reads our cache; only a member's deliberate refresh requests new provider data.
  const refreshSource = async () => {
    if (!source || pendingBankSync.current) return;
    if (source.kind !== "account") return load(source, null);
    pendingBankSync.current = true;
    setCheckingBanks(true);
    const seq = ++loadSeq.current;
    setError(null);
    try {
      const next = await postJson<Overview>("/api/me/sync", {});
      if (seq !== loadSeq.current) return;
      setData(next);
      const partial = next.institutions.some(i => i.error || i.stale);
      notify(partial ? (zh ? "部分银行暂未更新，请查看连接状态。" : "Some banks couldn’t update. Check their connection status.") : (zh ? "已检查银行连接" : "Bank connections checked"));
    } catch (err) {
      if (seq === loadSeq.current) { failedRefresh.current = err as ApiError; setError(err as ApiError); }
    } finally {
      pendingBankSync.current = false;
      setCheckingBanks(false);
    }
  };

  const startDemo = useCallback(async (id: string) => {
    const persona = personas.find((p) => p.id === id);
    // The persona's full label carries an English job title ("Maya, freelance product designer"); a loading line
    // needs only the first name, in either language.
    const name = persona?.name.split(",")[0].trim();
    track("demo_opened", { persona: id });
    const o = await load({ kind: "demo", persona_id: id },
      name ? (zh ? `正在打开 ${name} 的演示…` : `Opening ${name}'s demo…`) : (zh ? "正在打开演示…" : "Opening the demo…"));
    if (o) setReveal(persona?.name ?? "Demo household");
  }, [load, personas]);

  useEffect(() => {
    const q = new URLSearchParams(window.location.search);
    if (bootStarted.current) return;
    bootStarted.current = true;
    const t = q.get("tab"), v = q.get("view");
    if (t) setTab((v ? `${t}/${v}` : t) + (t === "plan" || t.startsWith("plan/") ? window.location.hash : ""));
    const demo = q.get("demo");
    const session = resumeSession();
    clearLinkSession();
    // The checkout return URL is public and never a receipt. Only the current server entitlement counts.
    // q.has, not q.get: a bare ?signup arrives with an empty-string value, which is falsy.
    if (q.has("signup") && !memberRef.current) { track("signup_started", { deep_link: true }); setAuthOpen({ mode: "signup" }); window.history.replaceState(null, "", window.location.pathname); }
    if (q.get("oauth_state_id")) {
      const uri = window.location.href;
      window.history.replaceState(null, "", window.location.pathname);
      fetchMe().then(async (r) => {
        setMember(r.user); setAccountsOn(r.accounts_enabled);
        if (r.user) await loadAccount();
        booted.current = true; setBooting(false);
        if (r.user && session?.owner === r.user.id && session.expires > Date.now()) {
          if (session.repair) setTab("money/accounts");
          void openLink(session.repair?.id, { session, uri });
        } else setError({code:"link_session", message:zh ? "银行登录已过期。请从自己的账户重新开始。" : "This bank sign-in has expired. Start again from your own account.", details:[]});
      });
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
      if (r.user) {
        await loadAccount();
        if (q.get("billing") === "success") notify(r.user.plan === "plus" && (!r.user.plan_until || r.user.plan_until * 1000 > Date.now())
          ? (zh ? "Plus 已在你的账户开通。" : "Plus is active on your account.")
          : (zh ? "账户尚未确认 Plus。请稍后查看设置，无需再次付款。" : "Plus hasn’t been confirmed. Check Settings again shortly; don’t pay twice."));
      }
      booted.current = true;
      setBooting(false);
    });
  }, [load, setTab]);

  useEffect(() => {
    if (!booted.current && !data) return;
    const where = `tab=${tab}${tab === "money" ? `&view=${moneyView}` : tab === "plan" ? `&view=${planView}` : ""}`;
    const url = source?.kind === "demo" && data ? `?demo=${source.persona_id}&${where}` : data ? `?${where}` : window.location.pathname;
    // Months keeps its pane (#leaks, #changes, #close) in the hash; Plan's pane is App state written out here.
    const monthsPane = tab === "money" && moneyView === "months" && /^#(leaks|changes|close)$/.test(window.location.hash) ? window.location.hash : "";
    const hash = tab === "plan" && planPane ? `#${planPane}` : monthsPane;
    window.history.replaceState(null, "", url + hash);
  }, [source, data, tab, moneyView, planView, planPane]);

  useEffect(() => { if (data?.prefs?.plus_interest) setPlusInterest(true); }, [data?.prefs?.plus_interest]);

  // A real bank is linked to an account, never kept in the browser (owner decision, 2026-11-28).
  const [connecting, setConnecting] = useState<string | null>(null);
  const [plusInterest, setPlusInterest] = useState(false);
  const addConnection = async (payload: { public_token?: string; institution_id?: string }, name: string) => {
    setConnecting(name);
    setBusy(zh ? `正在连接 ${name}…` : `Connecting ${name}…`);
    setError(null);
    if (!memberRef.current) {
      setBusy(null);
      pendingLink.current = true;
      setAuthOpen({ mode: "signup", reason: LINK_REASON, reasonZh: LINK_REASON_ZH });
      return;
    }
    const owner = memberRef.current.id;
    try {
      const o = await postJson<Overview>("/api/me/connect", {...payload,expected_member_id:owner});
      if (memberRef.current?.id !== owner || o.member?.id !== owner) return;
      setData(o); setSource({ kind: "account" }); setTab("home"); setReveal(name);
      track("bank_linked");
      setConnecting(null);
    } catch (e) {
      const err = e as ApiError;
      setError(err.code === "plan_limit" ? { ...err, message: err.message + " Upgrade in Settings." } : err);
    } finally { setBusy(null); setConnecting(null); }
  };

  /** "Connect my bank": with an account it opens Plaid; without one, the account comes first and Plaid follows. */
  const linkBank = () => {
    track("link_intent", { signed_in: !!memberRef.current });
    if (!memberRef.current) { pendingLink.current = true; setAuthOpen({ mode: "signup", reason: LINK_REASON, reasonZh: LINK_REASON_ZH }); return; }
    void openLink();
  };

  const cancelLink = () => {
    ++linkSeq.current; clearLinkSession(); activeLink.current?.destroy(); activeLink.current = null;
  };
  const openLink = async (repairId?: string, resume?: { session: LinkSession; uri: string }) => {
    const owner = memberRef.current?.id;
    if (!owner || (resume && resume.session.owner !== owner)) return;
    cancelLink();
    const seq = linkSeq.current;
    const current = () => linkSeq.current === seq && memberRef.current?.id === owner;
    setBusy(zh ? "正在打开银行登录…" : "Opening bank sign-in…"); setError(null);
    try {
      const path = repairId ? "/api/me/items/" + encodeURIComponent(repairId) + "/repair" : "/api/plaid/link_token";
      const [s] = await Promise.all([resume ? Promise.resolve(resume.session) : postJson<{link_token:string; proof:string; expires_at:number}>(path, {}).then(r=>({
        token:r.link_token, owner, expires:Math.min(Date.now()+1800000,(r.expires_at || Infinity)*1000),
        ...(repairId ? {repair:{id:repairId,proof:r.proof}} : {})
      })), loadPlaidScript()]);
      if (!current()) return;
      sessionStorage.setItem(LINK_SESSION,JSON.stringify(s));
      setBusy(null);
      let ended = false;
      const h = window.Plaid!.create({token:s.token, ...(resume ? {receivedRedirectUri:resume.uri} : {}),
        onSuccess: async (public_token:string, meta:{institution?:{name?:string}}) => {
          if (!current() || ended) return;
          ended = true; clearLinkSession(); activeLink.current = null; h.destroy();
          if (!s.repair) { void addConnection({public_token}, meta?.institution?.name || "your bank"); return; }
          setBusy(zh ? "正在验证银行更新…" : "Checking the bank for updates…");
          try {
            // Update mode never exchanges a public token or creates a new bank.
            const r = await postJson<{status:string;overview:Overview}>(path + "/verify", {proof:s.repair.proof});
            if (!current() || r.overview.member?.id !== owner) return;
            ++loadSeq.current; setData(r.overview); setSource({kind:"account"});
            if (r.status === "updated") notify(zh ? "已重新授权，银行数据已更新。" : "Bank reauthorized and updated.");
            else if (r.status === "syncing") notify(zh ? "银行已响应，交易记录仍在同步。" : "The bank responded. Transaction history is still syncing.");
            else setError({code:"repair_unconfirmed",message:zh ? "银行尚未确认更新。已保存的记录仍可查看，请稍后再检查。" : "The bank hasn’t confirmed an update. Your saved history is still available. Check again later.", details:[]});
          } catch (e) { if (current()) setError(e as ApiError); }
          finally { if (current()) setBusy(null); }
        },
        onExit: (err: unknown) => {
          if (!current() || ended) return;
          ended = true; clearLinkSession(); activeLink.current = null; h.destroy();
          if (err) setError({code:"plaid_link",message:zh ? "银行登录未完成，请重试。" : "Bank sign-in did not finish. Try again.",details:[]});
        },
      });
      activeLink.current = h; h.open();
    } catch (e) {
      if (current()) { cancelLink(); setBusy(null); setError((e as ApiError)?.code ? e as ApiError : {code:"plaid_link",message:zh ? "无法开始银行登录，请重试。" : "Could not start bank sign-in. Try again.",details:[]}); }
    }
  };

  const disconnect = async (all: boolean) => {
    ++loadSeq.current;
    const conns = savedConnections();
    setBusy(all ? (zh ? "正在断开连接并删除…" : "Disconnecting and deleting…") : null);
    const failed: string[] = [];
    for (const c of conns) {
      try { await postJson("/api/plaid/remove", { connection: c }); } catch { failed.push(c); }
    }
    localStorage.removeItem(STORE);
    setBusy(null);
    setData(null);
    setSource(null);
    setTab("home");
    if (failed.length) setError({ code: "plaid_remove", message: "Removed from this browser, but Plaid didn't confirm the disconnect. Check my.plaid.com or your bank’s connection settings to revoke access.", details: [] });
  };

  useEffect(() => { window.scrollTo({ top: 0 }); if (tab === "ask") setAskOpened(true); }, [tab, moneyView, planView]);
  useEffect(() => { if (!source) setAskOpened(false); }, [source]);

  useEffect(() => {
    if (!data?.source.syncing || !source) { syncTries.current = 0; return; }
    if (syncTries.current >= 6) return;
    const t = setTimeout(() => { if (!pendingBankSync.current) { syncTries.current += 1; load(source, null); } }, 8000);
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

  // Taxes and the cushion: kept on this device for visitors (and sent with each request), saved as prefs for members.
  const updateSafe = async (patch: SafeSettings) => {
    const next = { ...safeSettingsOf(data, safeLocal), ...patch };
    saveLocalSafeSettings(next);
    setSafeLocal(next);
    // Members save to their prefs; a key set to undefined means "back to automatic", which the backend reads as null.
    if (source?.kind === "account") await savePrefs(Object.fromEntries(Object.entries(patch).map(([k, v]) => [k, v ?? null])));
    else if (source) await load(source, null);
  };

  // Their own answers about their credit standing: the same storage split as taxes and the cushion.
  const updateCardProfile = async (patch: CardProfile) => {
    const next = { ...cardProfileOf(data), ...patch };
    saveLocalCardProfile(next);
    setProfileTick((n) => n + 1);
    if (source?.kind === "account") await savePrefs({ card_profile: next.credit_tier || next.newcomer ? next : null });
    else if (source) await load(source, null);
  };

  const addGoalRaw = (g: GoalSpec) => {
    if (source?.kind === "account") { savePrefs({ goals: [...(data?.prefs?.goals ?? []), { ...g, id: crypto.randomUUID() }] }); return; }
    localStorage.setItem(GOALS, JSON.stringify([...localGoals(), { ...g, id: crypto.randomUUID() }]));
    if (source) load(source, null);
  };
  const addGoal = (g: GoalSpec) => {
    void celebrate();
    notify(zh ? "上限已设好" : "Cap set", { description: zh ? `${catName(g.label, zh)}，每月 ${money(g.cents, data?.currency ?? "USD")}` : `${catName(g.label, zh)}, ${money(g.cents, data?.currency ?? "USD")} a month` });
    addGoalRaw(g);
  };
  const removeGoal = (i: number) => {
    const gone = (source?.kind === "account" ? data?.prefs?.goals : localGoals())?.[i];
    if (gone) notify(zh ? "目标已删除" : "Goal removed", { description: catName(gone.label, zh), undo: { label: zh ? "撤销" : "Undo", run: () => addGoalRaw(gone) } });
    if (source?.kind === "account") { savePrefs({ goals: (data?.prefs?.goals ?? []).filter((_, k) => k !== i) }); return; }
    localStorage.setItem(GOALS, JSON.stringify(localGoals().filter((_, k) => k !== i)));
    if (source) load(source, null);
  };

  // What Plainsight remembers: members' lives in their account prefs; visitors keep it on this device.
  // Either way it is exactly what they saved — nothing is ever inferred and added behind their back.
  const [memTick, setMemTick] = useState(0);  // bump to re-read visitor memory after a local save
  void memTick;
  const memory: MemoryFact[] = source?.kind === "account" ? (data?.prefs?.memory ?? []) : localMemory();
  const addMemory = (text: string) => {
    // no toast here: Ask already confirms "Remembered" right where the fact was saved
    const fact = { id: crypto.randomUUID().slice(0, 12), text };
    if (source?.kind === "account") { savePrefs({ memory_add: text }); return; }
    if (!localMemory().some((m) => m.text.toLowerCase() === text.toLowerCase())) saveLocalMemory([...localMemory(), fact]);
    setMemTick((n) => n + 1);
  };
  const removeMemory = (id: string) => {
    if (source?.kind === "account") { savePrefs({ memory_remove: id }); return; }
    saveLocalMemory(localMemory().filter((m) => m.id !== id));
    setMemTick((n) => n + 1);
  };
  const editMemory = (id: string, text: string) => {
    if (source?.kind === "account") { savePrefs({ memory_remove: id }); savePrefs({ memory_add: text }); return; }
    saveLocalMemory(localMemory().map((m) => (m.id === id ? { ...m, text } : m)));
    setMemTick((n) => n + 1);
  };

  const loadAccount = async () => {
    const owner = memberRef.current?.id;
    setBusy(zh ? "正在加载你的账户…" : "Loading your accounts…"); setError(null);
    try {
      const o = await getJson<Overview>("/api/me/overview");
      if (!owner || owner !== memberRef.current?.id || (o.member && o.member.id !== owner)) return;
      setPlusInterest(!!o.prefs?.plus_interest);
      if (o.institutions.length) { setData(o); setSource({ kind: "account" }); } else { setData(null); setSource(null); }
    } catch (e) { setError(e as ApiError); } finally { setBusy(null); }
  };

  // A new member brings the banks and goals they set up before signing up; then the account is the source.
  const onMember = async (m: Member) => {
    // Sign-up was asked for in order to link a bank: Plaid opens as soon as the account exists.
    const intent = pricingIntent.current;
    pricingIntent.current = null;
    const linkNext = pendingLink.current;
    pendingLink.current = false;
    // Keep the loading skeleton up until linked banks finish loading so returning users never flash Onboarding.
    if (!data) setBooting(true);
    memberRef.current = m;
    setMember(m);
    try { localStorage.setItem("plainsight.member", "1"); } catch { /* ignore */ }
    track("signed_up");
    try {
      const saved = savedConnections();
      if (saved.length) {
        setBusy(zh ? "正在把你的银行迁移到账户里…" : "Moving your banks into your account…");
        for (const sealed of saved) { try { await postJson("/api/me/connect", { sealed }); } catch { /* duplicates and plan limits are fine */ } }
        localStorage.removeItem(STORE);
      }
      if (localGoals().length) { try { await postJson("/api/me/prefs", { goals: localGoals() }); localStorage.removeItem(GOALS); } catch { /* keep local */ } }
      if (localMemory().length) {
        for (const mem of localMemory()) { try { await postJson("/api/me/prefs", { memory_add: mem.text }); } catch { /* keep local */ } }
        try { localStorage.removeItem(MEMORY); } catch { /* ignore */ }
      }
      if (intent === "interest") {
        try { await postJson("/api/me/prefs", { plus_interest: true }); setPlusInterest(true); }
        catch { notify(zh ? "未能保存开售提醒，可在账户内重试。" : "Couldn’t save the launch reminder. Try again from your account."); }
      }
      if (intent === "checkout") await goPlus("month");
      if (linkNext) {
        if (source?.kind !== "demo") await loadAccount();
        setBusy(null);
        void openLink();
        return;
      }
      if (source?.kind === "demo") {
        // Signing up from inside a demo: the demo stays the show, but silence would read as "nothing happened".
        // Say what is now true — the account exists — and what the next real step is.
        setBanner(zh ? `${m.name}，账户已创建。连接你自己的银行后，这里就是你的钱了；demo 先看个大概。`
                     : `${m.name}, your account is ready. Link your own bank and this becomes your money. Until then, the demo stays here to browse.`);
        setBusy(null);
        return;
      }
      await loadAccount();
    } finally {
      setBooting(false);
    }
  };
  const doSignOut = async () => { cancelLink(); setPlusInterest(false); ++loadSeq.current; await signOut().catch(() => {}); try { localStorage.removeItem("plainsight.member"); } catch { /* ignore */ } setMember(null); setData(null); setSource(null); setTab("home"); };

  const disconnectOne = async (index: number, name: string) => {
    ++loadSeq.current;
    if (source?.kind === "account") {
      const inst = data?.institutions[index];
      if (!inst) return;
      setBusy(zh ? `正在断开 ${name}…` : `Disconnecting ${name}…`);
      try {
        const o = await postJson<Overview & { plaid_unconfirmed?: string[] }>(`/api/me/items/${encodeURIComponent(inst.id)}`, {}, "DELETE");
        if (o.institutions.length) setData(o); else { setData(null); setSource(null); setTab("home"); }
        if (o.plaid_unconfirmed?.length) setError({ code:"revocation_unconfirmed", details:[],
          message:`${name} was removed from ${BRAND}. Plaid didn’t confirm revocation. Check my.plaid.com or your bank’s connection settings.`,
          message_zh:`${name} 已从 ${BRAND} 移除。Plaid 未确认撤销访问，请在 my.plaid.com 或银行的连接设置中核查。` });
      } catch (e) { setError(e as ApiError); }
      setBusy(null);
      return;
    }
  };

  const importCsv = (text: string) => {
    track("csv_imported");
    return load({ kind: "csv", csv_text: text }, zh ? "正在读取文件…" : "Reading your file…");
  };

  if (!data && booting) return <AppSkeleton />;

  // A signed-in member with no bank yet gets one clear next step, not the marketing page.
  if (!data && member) {
    return (
      <TooltipProvider>
        <Onboarding member={member} canLink={!!plaid?.enabled} busy={busy} connecting={connecting} error={error}
          plusInterested={plusInterest} onPlusInterest={async () => {
            try { await postJson("/api/me/prefs", {plus_interest:true}); setPlusInterest(true); } catch (err) { setError(err as ApiError); }
          }}
          onDismiss={() => setError(null)}
          onCsv={importCsv} onLink={linkBank} onDemo={() => startDemo(personas[0]?.id ?? "maya")} onSignOut={doSignOut} />
      </TooltipProvider>
    );
  }

  if (!data) {
    const saved = savedConnections();
    return (
      <TooltipProvider>
        <Welcome personas={personas} plaid={plaid} busy={busy} error={error} onDismiss={() => setError(null)} onDemo={startDemo}
          linked={member ? 0 : saved.length} onResume={() => setAuthOpen({ mode: "signup", reason: LINK_REASON, reasonZh: LINK_REASON_ZH })} onForget={() => disconnect(true)}
          onLink={linkBank} onSandbox={(id, name) => addConnection({ institution_id: id }, name)} onCsv={importCsv}
          member={member} accountsOn={accountsOn} onPricing={(intent) => { pricingIntent.current = intent; setAuthOpen({ mode: "signup" }); }} onSignIn={() => setAuthOpen({ mode: "signin" })} onSignUp={() => setAuthOpen({ mode: "signup" })} onSignOut={doSignOut} />
        {authOpen && <AccountDialog open onOpenChange={(o) => { if (!o) { setAuthOpen(null); pendingLink.current = false; pricingIntent.current = null; } }} mode={authOpen.mode} reason={authOpen.reason} reasonZh={authOpen.reasonZh} onDone={(m) => onMember(m)} />}
      </TooltipProvider>
    );
  }

  const src = data.source;
  const sourceLabel = src.kind === "account" ? (member?.name ?? "Your account") : src.kind === "demo" ? (zh ? src.persona?.name_zh : undefined) ?? src.persona?.name ?? (zh ? "演示家庭" : "Demo household") : "Imported CSV";
  const sourceNote = src.kind === "account" ? `${data.member?.plan === "plus" ? "Plus" : "Free plan"} · ${data.institutions.length} ${data.institutions.length === 1 ? "bank" : "banks"}` : src.kind === "demo" ? (zh ? "演示家庭 · 模拟数据" : "Demo household · synthetic data") : `${data.counts.transactions} rows`;
  const askEndpoint = src.kind === "account" ? "/api/me/ask" : "/api/ask";
  const askBody = source ? { ...sourceBody(source), currency: data?.currency } : null;
  const signUp = (reason?: string, reasonZh?: string) => { track("signup_started"); setAuthOpen({ mode: "signup", reason, reasonZh }); };
  const hiddenNow = src.kind === "account" ? data.prefs?.hidden ?? [] : hidden;
  const safeSettings = safeSettingsOf(data, safeLocal);
  const safe = safeOf(data, safeSettings);
  // Every "ask about this" button lands on the Ask page with the question already asked.
  const askAbout = (q: string) => { setAskPrefill({ q, n: Date.now() }); setTab("ask"); };
  const showTransactions = (f: { month?: string; txn?: string; account?: string | null; query?: string | null; category?: string | null; kind?: string | null }) => {
    closePlace.ledgerMonth = f.month ?? null;
    setActivityTxn(f.txn ?? null); setActivityAccount(f.account ?? null); setActivityQuery(f.query ?? null); setActivityCategory(f.category ?? null); setActivityKind(f.kind ?? null); setTab("money/transactions");
  };
  const openRecurringKey = (k: string) => { setOpenRecurring(k); setTab("money/bills"); };
  // The bank row's logo and name travel to that bank's heading on the accounts page (continuity pattern a).
  const openInstitution = (id: string) => morph(pressedBank(id),
    () => { setAccountsGroup("institution"); setFocusInstitution(id); setOpenAccount(null); setTab("money/accounts"); },
    () => bankGroup(id), "nav");
  const openAccountId = (id: string) => { setOpenAccount(id); setTab("money/accounts"); };
  // Arriving at a section from the nav starts it clean; arriving from a link keeps the filter that link set.
  const navigate = (t: Tab | string) => {
    const r = route(t);
    if (r?.money === "transactions") { closePlace.ledgerMonth = null; setActivityTxn(null); setActivityAccount(null); setActivityQuery(null); setActivityCategory(null); setActivityKind(null); }
    if (r?.money === "accounts") { setOpenAccount(null); setFocusInstitution(null); }
    if (r?.money === "bills") setOpenRecurring(null);
    setTab(t);
  };
  const bankAction = (i: Overview["institutions"][number]) => src.kind === "account" && i.repair_id
    ? <Button size="sm" variant="outline" disabled={!!busy} onClick={() => void openLink(i.repair_id)}>{zh ? "重新授权" : "Reauthorize bank"}</Button>
    : <Button size="sm" variant="outline" onClick={() => setTab("privacy")}>{zh ? "管理" : "Manage"}</Button>;
  return (
    <TooltipProvider>
      <AppShell tab={navTab} onTab={(t) => navigate(t === "money" ? `money/${moneyView}` : t === "plan" ? `plan/${planView}` : t)}
        currency={data.currency} onSearch={() => showPalette(true)}
        onInstitution={openInstitution}
        institutions={data.institutions.filter(i => !i.duplicate).map(i => {
            const accounts = data.accounts.filter(a => a.institution_id === i.id || (!a.institution_id && data.institutions.length === 1));
            const totals = bankTotals(accounts.filter(a => a.group !== "other"));
            const known = !transactionOnly(data) && totals.size === 1 && accounts.every(hasBalance) && !i.error;
            const [currency, cents] = [...totals][0] ?? [];
            return { id: i.id, name: i.name, logo: i.logo, currency, cents: known ? cents : null, incomplete: accounts.some(a => !hasBalance(a)) };
          })} sourceLabel={sourceLabel} sourceNote={sourceNote} actionLabel={src.kind === "account" ? (zh ? "添加银行" : "Add a bank") : (zh ? "切换" : "Switch")} actionKind={src.kind === "account" ? "add" : "switch"}
        onAction={() => { if (src.kind === "account") { linkBank(); return; } setData(null); setSource(null); setTab("home"); }}
        bell={member ? <NotificationBell /> : null}
        cta={!member && accountsOn ? <Button size="sm" className="rounded-full" onClick={() => signUp()}><span className="lg:hidden">{zh ? "注册" : "Sign up"}</span><span className="hidden lg:inline">{zh ? "免费创建账户" : "Create a free account"}</span></Button> : null}>
        <div className="space-y-3 empty:hidden" aria-live="polite">
          {connecting ? <ConnectProgress bank={connecting} />
            : busy && <p className="flex items-center gap-2 text-sm text-muted-foreground" role="status"><Loader2 className="size-4 animate-spin" />{busy}</p>}
          
          {error && <ErrorBanner error={error} onDismiss={() => setError(null)} onRetry={["sync_rate_limited", "revocation_unconfirmed"].includes(error.code) ? undefined : failedRefresh.current === error ? refreshSource : source ? () => load(source) : undefined} />}
          {data.institutions.some(i => i.possible_overlap) && <Notice tone="warn" action={<Button size="sm" variant="outline" onClick={() => setTab("money/accounts")}>{zh ? "核查账户" : "Check accounts"}</Button>}>
            {zh ? "同一家银行的两个连接可能包含相同账户。两份余额和流水均已保留，合计可能偏高。请核查账户后再使用月结。" : "Two connections at one bank may include the same account. Both are shown, so balances and activity may be double-counted. Check the accounts before using the month close."}
          </Notice>}
          {data.institutions.filter((i) => i.duplicate).map((i) => (
            <Notice key={i.id} tone="warn" action={<Button size="sm" variant="outline" onClick={() => setTab("privacy")}>{zh ? "移除" : "Remove it"}</Button>}>
              {zh ? <><b>{i.name}</b> 连接了两次。第二次连接不计入，避免重复计算。</> : <><b>{i.name}</b> is linked twice. The second link is left out so nothing is counted twice.</>}
            </Notice>
          ))}
          {src.kind === "account" && data.institutions.filter(i => i.repair_id && !i.error && !i.stale).map(i => <Notice key={i.id} tone="warn" action={bankAction(i)}>
            <b>{i.name}</b>{zh ? " 的只读授权即将到期。请重新授权，保留现有银行连接。" : " needs renewed read-only consent soon. Reauthorize to keep the existing connection."}
          </Notice>)}
          {data.institutions.filter((i) => i.error).map((i) => (
            <Notice key={i.id} tone="warn" action={bankAction(i)}>
              {zh
                ? <><b>{i.name}</b> 没能刷新{i.error!.code === "ITEM_LOGIN_REQUIRED" ? "：银行需要你重新登录" : ""}。其他银行照常显示。</>
                : <><b>{i.name}</b> couldn't be refreshed{i.error!.code === "ITEM_LOGIN_REQUIRED" ? ": the bank needs you to sign in again" : `: ${i.error!.message}`}. Your other banks are shown.</>}
            </Notice>
          ))}
          {/* A bank that has stopped answering still shows its last known balances: say how old they are. */}
          {data.institutions.filter((i) => i.stale && !i.error).map((i) => {
            const since = i.synced_at ? new Date(i.synced_at * 1000).toLocaleDateString(zh ? "zh-CN" : "en-US", { month: "short", day: "numeric" }) : null;
            const login = i.stale!.code === "ITEM_LOGIN_REQUIRED";
            return (
              <Notice key={i.id} tone="warn" action={bankAction(i)}>
                {zh
                  ? <><b>{i.name}</b> {since ? `从 ${since} 起就没有更新过` : "没能更新"}{login ? "：银行需要你重新登录" : ""}。这家银行的余额和交易停在那一天，能放心花的数字也可能因此不准。</>
                  : <><b>{i.name}</b> {since ? `hasn't updated since ${since}` : "couldn't be updated"}{login ? ": the bank needs you to sign in again" : ""}. Its balances and transactions are from then, so what's safe to spend may be off.</>}
              </Notice>
            );
          })}
          {(data.other_currencies?.length ?? 0) > 0 && (tab === "home" || (tab === "money" && moneyView === "accounts")) && (
            <Notice>{zh
              ? `${data.other_currencies!.join("、")} 的账户列在“账户”里，但不计入 ${data.currency} 合计，因为 ${BRAND} 不做货币换算。`
              : `Accounts in ${data.other_currencies!.join(", ")} are listed under Accounts but left out of ${data.currency} totals, because ${BRAND} doesn't convert currencies.`}</Notice>
          )}
          {src.syncing && <Notice action={<Button size="sm" variant="outline" disabled={checkingBanks} onClick={refreshSource}>{zh ? "立即刷新" : "Refresh now"}</Button>}>
            {zh ? "Plaid 还在拉取这家银行的历史记录。余额是最新的；账单和消费会随着交易到达逐步补齐。" : "Plaid is still pulling this bank's history. Balances are current; bills and spending fill in as transactions arrive."}</Notice>}
        </div>
        <div className={busy ? "pointer-events-none opacity-60 transition-opacity" : "transition-opacity"} aria-busy={!!busy}>
          {(error || busy || src.syncing || data.institutions.some((i) => i.error || i.duplicate || i.stale) || (data.other_currencies?.length ?? 0) > 0) && <div className="h-6" />}
          <Suspense fallback={<div className="flex h-64 items-center justify-center text-muted-foreground"><Loader2 className="size-5 animate-spin" /></div>}>
          <PageFade k={`${tab}/${tab === "money" ? moneyView : tab === "plan" ? planView : ""}`}>
          {tab === "home" && <Home onInstitution={openInstitution} onTransaction={(txn, account) => showTransactions({ txn, account })} d={data} safe={safe} onTab={navigate} hidden={hiddenNow} onAsk={askAbout} checkingBanks={checkingBanks} onRefresh={source ? refreshSource : undefined}
            onSyncDismissed={src.kind === "account" ? (keys) => savePrefs({ dismissed_attention: keys }) : undefined}
            onRecurring={openRecurringKey} onMoneyIn={() => showTransactions({ kind: "income" })} />}
          {tab === "money" && <Money d={data} view={moneyView} onView={(v) => navigate(`money/${v}`)}
            accounts={<Accounts d={data} initialOpen={openAccount} onCloseOpen={() => setOpenAccount(null)} initialGroup={accountsGroup} focusInstitution={focusInstitution}
              onShowTransactions={(id) => showTransactions({ account: id })} onSearchTxn={(q) => showTransactions({ query: q })} />}
            transactions={<Activity initialMonth={closePlace.ledgerMonth} key={`${closeScope}|${closePlace.ledgerMonth ?? "all"}|${activityAccount ?? "all"}|${activityQuery ?? ""}|${activityCategory ?? "all"}|${activityKind ?? "all"}`} d={data} onReview={src.kind === "account" ? async (key, reviewed) => {
              const seq = ++loadSeq.current;
              const next = await postJson<Overview>("/api/me/transaction-review", {key, reviewed});
              if (seq === loadSeq.current) setData(next);
            } : undefined} initialAccount={activityAccount} initialQuery={activityQuery} initialCategory={activityCategory} initialKind={activityKind as never} initialTxnId={activityTxn} onCloseTxn={() => setActivityTxn(null)}
              onEdit={src.kind === "account" ? (edit) => savePrefs({ edit }) : undefined} onRule={src.kind === "account" ? (rule) => savePrefs({ rule }) : undefined}
              onSignUp={() => signUp(accountsOn ? "Create a free account to rename, re-file and annotate transactions. Your banks come with you." : undefined, accountsOn ? "创建免费账户，给交易改名、重新分类、加备注。你的银行数据会跟过来。" : undefined)}
              onAsk={askAbout} />}
            bills={<Bills d={data} hidden={hiddenNow} onToggle={toggleHidden} initialOpenKey={openRecurring} onCloseOpen={() => setOpenRecurring(null)} />}
            months={<Review key={closeScope} place={closePlace} d={data} onLedger={(month) => showTransactions({ month })} onAsk={askAbout} onAccount={openAccountId} onRecurring={openRecurringKey} onCategory={(cat) => showTransactions({ category: cat })}
              onSearchTxn={(q) => showTransactions({ query: q })} />} />}
          {tab === "plan" && <Plan pane={planPane} onPane={(p) => startTransition(() => setPlanPane(p))} d={data} safe={safe} settings={safeSettings} onSettings={updateSafe} view={planView} onView={(v) => navigate(`plan/${v}`)}
            onGoal={addGoal} onRemoveGoal={removeGoal} onAsk={askAbout} onTab={navigate} onRecurring={openRecurringKey}
            cardProfile={cardProfileOf(data)} profileKey={profileTick} onCardProfile={updateCardProfile}
            planner={<Planner d={data} onAsk={askAbout} />} />}
          {askOpened && askBody && (
            <div hidden={tab !== "ask"}>
              <AskPage key={src.kind + (src.persona?.id ?? "") + data.counts.accounts} body={askBody} endpoint={askEndpoint} hidden={hiddenNow} prefill={askPrefill}
                onPrefillConsumed={() => setAskPrefill(null)} onGoal={addGoal} memory={memory} onMemory={addMemory} onForgetMemory={removeMemory} onEditMemory={editMemory} />
            </div>
          )}
          {tab === "privacy" && <Privacy d={data} onDisconnectOne={disconnectOne} onDisconnect={() => disconnect(true)} onForget={() => { setData(null); setSource(null); }} onSettings={() => setTab("settings")} />}
          {tab === "settings" && <Settings d={data} member={member} onSignUp={() => signUp()} onSignOut={doSignOut} onLoadOverview={(ov) => {
              setData(ov); setSource({ kind: "csv", csv_text: "" }); setTab("home");
              notify(zh ? "已载入完整交互式账本" : "Loaded bill into the interactive ledger");
            }} onDeleted={(unconfirmed) => {
              ++loadSeq.current;
              // Deleting means deleting: nothing about the account or its money stays in this browser either.
              // Only the interface language and the light/dark choice are kept.
              try { for (const k of Object.keys(localStorage)) if ((k.startsWith("plainsight.") || k.startsWith("plainsight-")) && k !== "plainsight.lang" && k !== "plainsight.theme") localStorage.removeItem(k); sessionStorage.clear(); } catch { /* ignore */ }
              cancelLink(); setMember(null); setData(null); setSource(null); setTab("home");
              setBanner(unconfirmed.length
                ? (zh ? `账户和账本已删除。Plaid 没有确认断开 ${unconfirmed.join("、")}；请在 my.plaid.com 或银行连接设置中核查并撤销。` : `Your account and ledger are deleted. Plaid didn't confirm disconnecting ${unconfirmed.join(", ")}. Check my.plaid.com or your bank’s connection settings.`)
                : (zh ? "账户、账本和银行连接已删除。" : "Your account, ledger and bank links are deleted."));
            }}
            onPrefs={savePrefs} setError={setError} onPrivacy={() => setTab("privacy")} onPaycheck={() => setTab("plan/whatif#assumptions")} onPlanner={() => setTab("plan/whatif#debt")}
            memory={memory} onForgetMemory={removeMemory} onEditMemory={editMemory} />}
          </PageFade>
          </Suspense>
        </div>
        <RevealDialog d={data} safe={safe} bank={reveal ?? ""} open={!!reveal} onClose={() => setReveal(null)}
          selfEmployed={safeSettings.tax ? safeSettings.tax.self_employed : null}
          onTaxes={(yes) => updateSafe({ tax: { self_employed: yes, rate_pct: safeSettings.tax?.rate_pct ?? DEFAULT_TAX_RATE } })}
          onActivity={() => { setReveal(null); showTransactions({}); }}
          onDetails={() => { setReveal(null); setTab("plan/whatif#assumptions"); }}
          onSignUp={member ? undefined : () => { pendingLink.current = true; track("link_intent", { signed_in: false, from: "reveal" }); signUp("Link your bank and this number becomes yours, with bills, taxes and a cushion already set aside. It keeps itself up to date.", "连接你的银行，这个数字就变成你自己的：账单、税和安全垫都已留好，之后自动更新。"); }} />
        {authOpen && <AccountDialog open onOpenChange={(o) => { if (!o) { setAuthOpen(null); pendingLink.current = false; pricingIntent.current = null; } }} mode={authOpen.mode} reason={authOpen.reason} reasonZh={authOpen.reasonZh} onDone={(m) => onMember(m)} />}
        <CommandPalette open={palette} onOpenChange={showPalette} d={data} onTab={navigate}
          onAsk={askAbout}
          onSearchTransactions={(q) => showTransactions({ query: q })}
          onAccount={openAccountId} />
        <footer className={cn("mt-12 border-t pt-6 text-xs text-muted-foreground", tab === "ask" && "hidden")}>{zh ? `${BRAND} 只读取数据，不构成理财或税务建议，也永远不会动你的钱。` : `${BRAND} is a read-only money overview, not financial or tax advice. It never moves money.`}</footer>
      </AppShell>
      {<Toaster position="bottom-center" theme={document.documentElement.classList.contains("dark") ? "dark" : "light"} mobileOffset={{ bottom: 92 }} offset={{ bottom: 24 }} gap={8} />}
    </TooltipProvider>
  );
}
