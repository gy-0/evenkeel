import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { getJson, postJson, type AnalyzeRequest, type ApiError, type Overview, type Persona, type PlaidStatus, type Recurring, type Txn } from "./api";
import { day, money, month, pretty } from "./format";
import Smoothing, { ErrorBox, Logo } from "./Smoothing";
import Ask from "./Ask";

type Tab = "home" | "accounts" | "activity" | "recurring" | "smoothing" | "privacy";
const TABS: { id: Tab; label: string; icon: string }[] = [
  { id: "home", label: "Home", icon: "M3 11l9-7 9 7v9a1 1 0 0 1-1 1h-5v-6H9v6H4a1 1 0 0 1-1-1z" },
  { id: "accounts", label: "Accounts", icon: "M3 9l9-5 9 5M5 10v8M10 10v8M14 10v8M19 10v8M3 20h18" },
  { id: "activity", label: "Activity", icon: "M4 6h16M4 12h16M4 18h10" },
  { id: "recurring", label: "Bills", icon: "M17 3l3 3-3 3M20 6H8a4 4 0 0 0-4 4M7 21l-3-3 3-3M4 18h12a4 4 0 0 0 4-4" },
  { id: "smoothing", label: "Paycheck", icon: "M3 17c3-6 6-6 9 0s6 6 9 0M3 8h18" },
  { id: "privacy", label: "Privacy", icon: "M12 3l8 3v6c0 5-3.5 8-8 9-4.5-1-8-4-8-9V6z" },
];
type Source = { kind: "demo"; persona_id: string } | { kind: "plaid"; connections: string[] } | { kind: "csv"; csv_text: string };
const STORE = "plainsight.connections.v1";
function sourceBody(src: Source): Record<string, unknown> {
  return src.kind === "demo" ? { source: "demo", persona_id: src.persona_id } : src.kind === "plaid" ? { source: "plaid", connections: src.connections } : { source: "csv", csv_text: src.csv_text };
}
const HIDDEN = "plainsight.hidden-recurring.v1";
const recurringKey = (r: Recurring) => `${r.account_id}|${r.merchant}`;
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

  const openLink = async () => {
    setBusy("Opening Plaid…");
    setError(null);
    try {
      const [{ link_token }] = await Promise.all([postJson<{ link_token: string }>("/api/plaid/link_token", {}), loadPlaidScript()]);
      setBusy(null);
      const h = window.Plaid!.create({
        token: link_token,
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

  useEffect(() => { window.scrollTo(0, 0); if (tab === "smoothing") setSmoothingOpened(true); }, [tab]);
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
    return <Welcome personas={personas} plaid={plaid} busy={busy} error={error} onDismiss={() => setError(null)} onDemo={(id) => load({ kind: "demo", persona_id: id })}
      linked={saved.length} onResume={() => load({ kind: "plaid", connections: saved }, "Refreshing your accounts…")}
      onLink={openLink} onSandbox={(id, name) => addConnection({ institution_id: id }, name)} onCsv={(t) => load({ kind: "csv", csv_text: t }, "Reading your file…")} />;
  }

  const cur = data.currency;
  return (
    <div className="app">
      <header className="appbar">
        <button className="brand" onClick={() => setTab("home")} aria-label="Plainsight home"><Logo /> Plainsight</button>
        <nav className="toptabs" aria-label="Sections">
          {TABS.map((t) => <button key={t.id} className={tab === t.id ? "toptab on" : "toptab"} onClick={() => setTab(t.id)}>{t.label}</button>)}
        </nav>
        <div className="source">
          {data.source.kind === "demo" && <span className="chip demo">Demo · {data.source.persona?.name}</span>}
          {data.source.kind === "plaid" && <span className="chip sandbox">{data.source.env === "sandbox" ? "Plaid Sandbox" : "Linked"} · {data.institutions.length} {data.institutions.length === 1 ? "bank" : "banks"}{data.institutions.some((i) => i.synthetic) ? " · demo data" : ""}</span>}
          {data.source.kind === "csv" && <span className="chip">CSV · {data.counts.transactions} rows</span>}
          <button className="ghost" onClick={() => { setData(null); setSource(null); setTab("home"); }}>{data.source.kind === "plaid" ? "Add bank" : "Switch"}</button>
        </div>
      </header>

      <main className={busy ? "page busy" : "page"} aria-busy={!!busy}>
        {busy && <div className="toast" role="status">{busy}</div>}
        {error && <ErrorBox error={error} onDismiss={() => setError(null)} onRetry={source ? () => load(source) : undefined} />}
        {data.institutions.filter((i) => i.duplicate).map((i) => (
          <div key={i.id} className="notice">
            <span><b>{i.name}</b> is linked twice. The second link is left out so nothing is counted twice.</span>
            <button className="link" onClick={() => setTab("privacy")}>Remove it</button>
          </div>
        ))}
        {data.institutions.filter((i) => i.error).map((i) => (
          <div key={i.id} className="notice zero_paycheck">
            <span><b>{i.name}</b> couldn't be refreshed{i.error!.code === "ITEM_LOGIN_REQUIRED" ? ": the bank needs you to sign in again" : `: ${i.error!.message}`}. Your other banks are shown; its accounts are left out until it's fixed.</span>
            <button className="link" onClick={() => setTab("privacy")}>Disconnect it</button>
          </div>
        ))}
        {(data.other_currencies?.length ?? 0) > 0 && (tab === "home" || tab === "accounts") && (
          <div className="notice"><span>Accounts in {data.other_currencies!.join(", ")} are listed under Accounts but left out of every total, because Plainsight doesn't convert currencies.</span></div>
        )}
        {data.source.syncing && <div className="notice"><span>Plaid is still pulling this bank's history. Balances are current; bills and spending fill in automatically as transactions arrive.</span><button className="link" onClick={() => source && load(source)}>Refresh now</button></div>}
        {tab === "home" && <Home d={data} cur={cur} onTab={setTab} hidden={hidden} source={source} />}
        {tab === "accounts" && <Accounts d={data} cur={cur} />}
        {tab === "activity" && <Activity d={data} cur={cur} />}
        {tab === "recurring" && <Bills d={data} cur={cur} hidden={hidden} onToggle={toggleHidden} />}
        {smoothingOpened && (
          <div hidden={tab !== "smoothing"}>
            {smoothingRequest ? <Smoothing request={smoothingRequest} cur={data.smoothing_currency || cur} /> : <div className="card empty">Income smoothing needs at least 12 weeks of checking-account history.</div>}
          </div>
        )}
        {tab === "privacy" && <Privacy d={data} onDisconnectOne={disconnectOne} onDisconnect={() => disconnect(true)} onForget={() => { setData(null); setSource(null); }} />}
        <footer className="foot">Plainsight is a read-only money overview, not financial or tax advice. It never moves money.</footer>
      </main>

      <nav className="bottombar" aria-label="Sections">
        {TABS.map((t) => (
          <button key={t.id} className={tab === t.id ? "btab on" : "btab"} onClick={() => setTab(t.id)} aria-current={tab === t.id ? "page" : undefined}>
            <svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true"><path d={t.icon} fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" /></svg>
            <span>{t.label}</span>
          </button>
        ))}
      </nav>
    </div>
  );
}

function Welcome(p: { linked: number; onResume: () => void; personas: Persona[]; plaid: PlaidStatus | null; busy: string | null; error: ApiError | null; onDismiss: () => void; onDemo: (id: string) => void; onLink: () => void; onSandbox: (id: string, name: string) => void; onCsv: (t: string) => void }) {
  const fileRef = useRef<HTMLInputElement>(null);
  const [fileError, setFileError] = useState<string | null>(null);
  const readFile = (f: File | undefined) => {
    setFileError(null);
    if (!f) return;
    if (f.size === 0) return setFileError("That file is empty.");
    if (f.size > 2_000_000) return setFileError("That file is over 2 MB. Export at most two years of transactions and try again.");
    f.text().then(p.onCsv);
  };
  const sandbox = p.plaid?.env === "sandbox";
  return (
    <div className="welcome">
      <header className="appbar plain">
        <span className="brand"><Logo /> Plainsight</span>
        <span className="chip">Read-only · never moves money</span>
      </header>
      <section className="hero">
        <h1>All your money, in one calm place.</h1>
        <p className="lede">Link your bank accounts and cards once. Plainsight shows your net worth, what you spent, the bills coming up, and, if your income is irregular, a steady paycheck you can safely pay yourself.</p>
      </section>
      {p.busy && <div className="toast" role="status">{p.busy}</div>}
      {p.error && <ErrorBox error={p.error} onDismiss={p.onDismiss} />}
      {p.linked > 0 && (
        <div className="notice resume">
          <span>You have {p.linked} linked {p.linked === 1 ? "bank" : "banks"}. A bank you connect below is added to {p.linked === 1 ? "it" : "them"}.</span>
          <button className="link" disabled={!!p.busy} onClick={p.onResume}>Back to my accounts</button>
        </div>
      )}

      <section className="card connect">
        <div className="connect-main">
          <h2>Connect a bank with Plaid</h2>
          {p.plaid === null && <div className="skeleton line" />}
          {p.plaid && !p.plaid.enabled && <p className="muted">Bank linking is being switched on for this deployment. Try a demo household below in the meantime; it uses the same screens.</p>}
          {p.plaid?.enabled && (
            <>
              <p className="muted">{sandbox ? "This is a Plaid Sandbox build: every bank is a test bank and no real credentials are needed or accepted." : "Read-only access through Plaid. Plainsight never sees your bank password."}</p>
              <div className="connect-actions">
                <button className="primary" disabled={!!p.busy} onClick={p.onLink}>Connect with Plaid</button>
                {sandbox && <span className="muted small">In Plaid, pick any bank and sign in with <code>user_good</code> / <code>pass_good</code>.</span>}
              </div>
              {sandbox && p.plaid.sandbox_banks.length > 0 && (
                <div className="quick">
                  <span className="small muted">Or skip the Plaid window and link a demo-data test bank in one tap:</span>
                  <div className="quick-row">
                    {p.plaid.sandbox_banks.map((b) => <button key={b.id} className="pill" disabled={!!p.busy} onClick={() => p.onSandbox(b.id, b.name)}>{b.name}</button>)}
                  </div>
                  <span className="small muted">These test banks are filled with Plainsight's synthetic demo households, served through Plaid Sandbox. They are not data Plaid returns for a real bank.</span>
                </div>
              )}
            </>
          )}
        </div>
        <ul className="checks compact">
          <li>Balances, transactions and bills from every account</li>
          <li>Read-only: no transfers, no advances, nothing pulled</li>
          <li>Disconnect and delete in one tap, any time</li>
        </ul>
      </section>

      <h2>Or look around a demo household</h2>
      <div className="personas">
        {p.personas.length === 0 && [0, 1, 2].map((i) => <div key={i} className="card persona skeleton" />)}
        {p.personas.map((x) => (
          <button key={x.id} className="card persona" disabled={!!p.busy} onClick={() => p.onDemo(x.id)}>
            <span className="pname">{x.name}</span>
            <span className="ptag">{x.tagline}</span>
            <span className="pmeta">{x.country === "CA" ? "Canada · CAD" : "United States · USD"}</span>
            <span className="go">Open their money →</span>
          </button>
        ))}
      </div>

      <div className="card drop slim">
        <div>
          <b>No bank you want to link? Import a CSV.</b>
          <p className="muted">One account's export: date, description and amount columns. Read in memory and never saved.</p>
          {fileError && <p className="inline-error" role="alert">{fileError}</p>}
        </div>
        <div className="drop-actions">
          <button className="ghost" disabled={!!p.busy} onClick={() => fileRef.current?.click()}>Choose CSV</button>
          <a className="link" href="/api/sample.csv" download>Sample file</a>
        </div>
        <input ref={fileRef} type="file" accept=".csv,.tsv,.txt,text/csv" hidden onChange={(e) => { readFile(e.target.files?.[0]); e.target.value = ""; }} />
      </div>
    </div>
  );
}

function Delta({ cents, cur, invert = false }: { cents: number; cur: string; invert?: boolean }) {
  if (cents === 0) return <span className="delta">no change</span>;
  const good = invert ? cents < 0 : cents > 0;
  return <span className={good ? "delta up" : "delta down"}>{cents > 0 ? "▲" : "▼"} {money(Math.abs(cents), cur)}</span>;
}

function Home({ d, cur, onTab, hidden, source }: { d: Overview; cur: string; onTab: (t: Tab) => void; hidden: string[]; source: Source | null }) {
  const all = d.spending.categories;
  const rest = all.slice(5);
  const cats = rest.length > 1 ? [...all.slice(0, 5), { id: "_rest", name: `Everything else (${rest.length})`, cents: rest.reduce((s, c) => s + c.cents, 0), prior_avg_cents: rest.reduce((s, c) => s + c.prior_avg_cents, 0) }] : all;
  const maxCat = Math.max(1, ...cats.map((c) => Math.max(c.cents, c.prior_avg_cents)));
  const upcoming = d.upcoming.filter((r) => !hidden.includes(recurringKey(r)));
  const due = upcoming.reduce((s, r) => s + r.amount_cents, 0);
  const missing = d.source.missing ?? [];
  const unknown = (d.source.kind === "csv" && !d.source.balance_known) || (missing.length > 0 && d.counts.accounts === 0);
  const short = !unknown && due > d.cash.available_cents;
  return (
    <div className="stack">
      <section className="hero-card">
        <div className="nw">
          <span className="label">Net worth</span>
          <span className="big">{unknown ? "—" : money(d.net_worth.net_cents, cur)}</span>
          <span className="sub">{unknown ? (d.source.kind === "csv" ? "Your file has no balance column, so balances are unknown." : "Your bank isn't answering right now, so balances are unavailable. Reconnect or remove it in Privacy.") : <><Delta cents={d.net_worth.change_cents} cur={cur} /> since last month</>}</span>
          {!unknown && missing.length > 0 && <span className="sub">Not included: {missing.join(", ")} (needs attention)</span>}
        </div>
        {!unknown && <Spark points={d.net_worth.history.map((h) => h.net_cents)} />}
        <div className="nw-split">
          <div><span className="label">Assets</span><b>{unknown ? "—" : money(d.net_worth.assets_cents, cur)}</b></div>
          <div><span className="label">Debts</span><b>{unknown ? "—" : money(d.net_worth.liabilities_cents, cur)}</b></div>
          <div><span className="label">Accounts</span><b>{d.counts.accounts}</b></div>
        </div>
      </section>

      {source && !unknown && <Ask key={`${source.kind}-${source.kind === "demo" ? source.persona_id : ""}-${d.as_of}-${d.counts.transactions}`} body={sourceBody(source)} hidden={hidden} />}

      <div className="grid2">
        <section className="card">
          <div className="card-head"><h3>Cash</h3><button className="link" onClick={() => onTab("accounts")}>Accounts</button></div>
          <div className="kpis">
            <div><span className="label">Available now</span><b className="kv">{unknown ? "—" : money(d.cash.available_cents, cur)}</b></div>
            <div><span className="label">Expected bills, 30 days</span><b className={short ? "kv bad" : "kv"}>{unknown && d.source.kind !== "csv" ? "—" : money(due, cur)}</b></div>
          </div>
          {!unknown && <Meter used={due} total={Math.max(d.cash.available_cents, 1)} />}
          <p className="small muted">{unknown ? (d.source.kind === "csv" ? "Add a CSV with a balance column to see what's left after bills." : "Balances return when your bank does.") : short ? "Expected bills are more than your spendable cash." : `${money(d.cash.available_cents - due, cur)} left after the bills Plainsight expects.`}</p>
          {d.cash.reserved_cents > 0 && <p className="small muted">Not counted: {money(d.cash.reserved_cents, cur)} in CDs, HSAs and tax savings.</p>}
        </section>

        <section className="card">
          <div className="card-head"><h3>For you</h3></div>
          {d.insights.length === 0 && <p className="muted small">Nothing unusual. Plainsight will flag price hikes, spending spikes and bills that outrun your cash.</p>}
          <ul className="insights">
            {d.insights.slice(0, 4).map((i) => (
              <li key={i.title + i.body} className={"insight " + i.tone}>
                <b>{i.title}</b>
                <span>{i.body}</span>
                {i.action === "smoothing" && <button className="link" onClick={() => onTab("smoothing")}>Set up a steady paycheck →</button>}
              </li>
            ))}
          </ul>
        </section>
      </div>

      <div className="grid2">
        <section className="card">
          <div className="card-head"><h3>Spending in {month(d.spending.month, false)}</h3><span className="muted small">{money(d.spending.total_cents, cur)} so far</span></div>
          {cats.length === 0 && <p className="muted small">No spending yet this month.</p>}
          <ul className="catbars">
            {cats.map((c) => (
              <li key={c.id}>
                <div className="catrow"><span>{c.name}</span><b>{money(c.cents, cur)}</b></div>
                <div className="catbar"><div className="catfill" style={{ width: `${(c.cents / maxCat) * 100}%` }} /><div className="catavg" style={{ left: `${(c.prior_avg_cents / maxCat) * 100}%` }} title="3-month average" /></div>
              </li>
            ))}
          </ul>
          {cats.length > 0 && <p className="small muted legend"><span className="tick" /> your 3-month average</p>}
        </section>

        <section className="card">
          <div className="card-head"><h3>Expected soon</h3><button className="link" onClick={() => onTab("recurring")}>All bills</button></div>
          {upcoming.length === 0 && <p className="muted small">{d.source.syncing ? "Still reading your transaction history…" : "No repeating payments expected in the next 30 days."}</p>}
          <ul className="list">
            {upcoming.slice(0, 6).map((r) => (
              <li key={recurringKey(r) + r.next_date}>
                <Avatar name={r.merchant} />
                <div className="li-main"><b>{pretty(r.merchant)}</b><span className="muted small">Expected {day(r.next_date, false)} · {r.cadence}</span></div>
                <span className="li-amt">{r.variable ? "~" : ""}{money(r.amount_cents, cur)}</span>
              </li>
            ))}
          </ul>
        </section>
      </div>

      <section className="card">
        <div className="card-head"><h3>Money in vs. money out</h3><span className="muted small">last 12 months · transfers between your accounts excluded</span></div>
        <FlowChart rows={d.cash_flow} cur={cur} />
      </section>

      <section className={d.income.irregular ? "card promo" : "card promo quiet"}>
        <div>
          <b>Income smoothing</b>
          <p className="small">{d.income.irregular ? `Your monthly income moves around by about ${Math.round(d.income.variability * 100)}%. Turn it into one fixed paycheck, with taxes held back.` : "Optional: if you freelance or work on commission, Plainsight can turn uneven income into a fixed paycheck."}</p>
        </div>
        <button className={d.income.irregular ? "primary" : "ghost"} onClick={() => onTab("smoothing")}>Open</button>
      </section>
    </div>
  );
}

function Meter({ used, total }: { used: number; total: number }) {
  const pct = Math.min(100, (used / total) * 100);
  return <div className="meter"><div className={used > total ? "fill over" : "fill"} style={{ width: `${pct}%` }} /></div>;
}

function Spark({ points }: { points: number[] }) {
  if (points.length < 2) return null;
  const w = 320, h = 70, min = Math.min(...points), max = Math.max(...points), span = max - min || 1;
  const xy = points.map((v, i) => [(i / (points.length - 1)) * w, h - 6 - ((v - min) / span) * (h - 12)]);
  const line = xy.map(([x, y], i) => `${i ? "L" : "M"}${x.toFixed(1)},${y.toFixed(1)}`).join(" ");
  return (
    <svg className="spark" viewBox={`0 0 ${w} ${h}`} preserveAspectRatio="none" role="img" aria-label="Net worth over the last 12 months">
      <path d={`${line} L${w},${h} L0,${h} Z`} className="spark-area" />
      <path d={line} className="spark-line" />
    </svg>
  );
}

function FlowChart({ rows, cur }: { rows: Overview["cash_flow"]; cur: string }) {
  const [hover, setHover] = useState<number | null>(null);
  const w = 720, h = 200, pad = 26, max = Math.max(1, ...rows.map((r) => Math.max(r.income_cents, r.spending_cents)));
  const bw = (w - pad) / rows.length;
  const sel = hover ?? rows.length - 1;
  const r = rows[sel];
  return (
    <figure className="chart flow">
      <svg viewBox={`0 0 ${w} ${h + 22}`} role="img" aria-label="Monthly income and spending">
        {rows.map((m, i) => {
          const x = pad + i * bw, hi = (m.income_cents / max) * h, hs = (m.spending_cents / max) * h;
          return (
            <g key={m.month} onMouseEnter={() => setHover(i)} onClick={() => setHover(i)} className={i === sel ? "sel" : ""}>
              <rect x={x} y={0} width={bw} height={h + 22} fill="transparent" />
              <rect x={x + bw * 0.14} y={h - hi} width={bw * 0.34} height={hi} rx={3} className={m.partial ? "bar-in partial" : "bar-in"} />
              <rect x={x + bw * 0.52} y={h - hs} width={bw * 0.34} height={hs} rx={3} className={m.partial ? "bar-out partial" : "bar-out"} />
              <text x={x + bw / 2} y={h + 16} textAnchor="middle" className="axis">{month(m.month)}</text>
            </g>
          );
        })}
      </svg>
      {r && (
        <figcaption>
          <b>{month(r.month, false)}{r.partial ? " (so far)" : ""}</b>: <span className="swatch in" />in {money(r.income_cents, cur)} · <span className="swatch out" />out {money(r.spending_cents, cur)} · <span className={r.net_cents < 0 ? "bad" : ""}>net {money(r.net_cents, cur)}</span>
        </figcaption>
      )}
    </figure>
  );
}

const GROUPS: { id: string; name: string }[] = [
  { id: "cash", name: "Cash" }, { id: "credit", name: "Credit cards" }, { id: "investments", name: "Investments" }, { id: "loans", name: "Loans" }, { id: "other", name: "Other" },
];

function Accounts({ d, cur }: { d: Overview; cur: string }) {
  return (
    <div className="stack">
      <div className="card-head"><h2 className="page-title">Accounts</h2><span className="muted small">{d.institutions.map((i) => i.name).join(" · ")}</span></div>
      {d.institutions.some((i) => i.synthetic) && <div className="notice"><span>{d.institutions.filter((i) => i.synthetic).map((i) => i.name).join(", ")}: Plaid Sandbox test {d.institutions.filter((i) => i.synthetic).length === 1 ? "bank" : "banks"} filled with Plainsight's synthetic demo data.</span></div>}
      {GROUPS.map((g) => {
        const accts = d.accounts.filter((a) => a.group === g.id);
        if (!accts.length) return null;
        const total = accts.filter((a) => a.currency === cur).reduce((s, a) => s + a.balance_cents, 0);
        return (
          <section key={g.id} className="card">
            <div className="card-head"><h3>{g.name}</h3><b className={g.id === "credit" || g.id === "loans" ? "neg" : ""}>{money(total, cur)}</b></div>
            <ul className="list">
              {accts.map((a) => (
                <li key={a.id}>
                  <Avatar name={a.name} />
                  <div className="li-main">
                    <b>{a.name}{a.mask ? ` ··${a.mask}` : ""}</b>
                    <span className="muted small">{a.subtype || a.type}{a.reserved ? " · not counted as spendable" : ""}{a.available_cents !== null && a.group === "cash" && a.available_cents !== a.balance_cents ? ` · ${money(a.available_cents, a.currency || cur)} available` : ""}</span>
                    {a.limit_cents ? <Meter used={a.balance_cents} total={a.limit_cents} /> : null}
                    {a.limit_cents ? <span className="muted small">{Math.round((a.balance_cents / a.limit_cents) * 100)}% of {money(a.limit_cents, a.currency || cur)} limit</span> : null}
                  </div>
                  <span className={g.id === "credit" || g.id === "loans" ? "li-amt neg" : "li-amt"}>{money(a.balance_cents, a.currency || cur, true)}</span>
                </li>
              ))}
            </ul>
          </section>
        );
      })}
    </div>
  );
}

function Activity({ d, cur }: { d: Overview; cur: string }) {
  const [q, setQ] = useState("");
  const [cat, setCat] = useState("");
  const [acct, setAcct] = useState("");
  const [limit, setLimit] = useState(60);
  const cats = useMemo(() => Array.from(new Set(d.transactions.map((t) => t.category_name))).sort(), [d]);
  const rows = useMemo(() => {
    const needle = q.trim().toLowerCase();
    return d.transactions.filter((t) => (!cat || t.category_name === cat) && (!acct || t.account_id === acct) && (!needle || (t.merchant || t.name).toLowerCase().includes(needle) || t.name.toLowerCase().includes(needle)));
  }, [d, q, cat, acct]);
  const groups: [string, Txn[]][] = [];
  for (const t of rows.slice(0, limit)) {
    const last = groups[groups.length - 1];
    if (last && last[0] === t.date) last[1].push(t); else groups.push([t.date, [t]]);
  }
  const netCur = acct ? d.accounts.find((a) => a.id === acct)?.currency || cur : cur;
  const mixed = !acct && rows.some((t) => (t.currency || cur) !== cur);
  const total = rows.filter((t) => (t.currency || cur) === netCur).reduce((s, t) => s + t.amount_cents, 0);
  return (
    <div className="stack">
      <div className="card-head"><h2 className="page-title">Activity</h2><span className="muted small">{rows.length} transactions{q || cat || acct ? ` · net ${money(total, netCur)}${mixed ? ` (${cur} only)` : ""}` : ""}</span></div>
      <div className="filters">
        <input type="search" placeholder="Search merchants" value={q} onChange={(e) => { setQ(e.target.value); setLimit(60); }} aria-label="Search transactions" />
        <select value={cat} onChange={(e) => setCat(e.target.value)} aria-label="Category"><option value="">All categories</option>{cats.map((c) => <option key={c}>{c}</option>)}</select>
        <select value={acct} onChange={(e) => setAcct(e.target.value)} aria-label="Account"><option value="">All accounts</option>{d.accounts.map((a) => <option key={a.id} value={a.id}>{a.name}{a.mask ? ` ··${a.mask}` : ""}</option>)}</select>
      </div>
      <section className="card flush">
        {groups.length === 0 && <div className="empty">No transactions match.</div>}
        {groups.map(([date, ts]) => (
          <div key={date}>
            <div className="dayhead">{day(date)}</div>
            <ul className="list">
              {ts.map((t) => (
                <li key={t.id}>
                  <Avatar name={t.merchant || t.name} logo={t.logo} />
                  <div className="li-main"><b>{pretty(t.merchant || t.name)}</b><span className="muted small">{t.category_name} · {t.account_name}{t.pending ? " · pending" : ""}</span></div>
                  <span className={t.amount_cents > 0 ? "li-amt pos" : "li-amt"}>{t.amount_cents > 0 ? "+" : ""}{money(t.amount_cents, t.currency || cur, true)}</span>
                </li>
              ))}
            </ul>
          </div>
        ))}
        {rows.length > limit && <button className="ghost more" onClick={() => setLimit(limit + 100)}>Show more</button>}
      </section>
    </div>
  );
}

function Bills({ d, cur, hidden, onToggle }: { d: Overview; cur: string; hidden: string[]; onToggle: (k: string) => void }) {
  const shown = d.recurring.filter((r) => !hidden.includes(recurringKey(r)));
  const ignored = d.recurring.filter((r) => hidden.includes(recurringKey(r)));
  const bills = shown.filter((r) => r.kind === "bill");
  const subs = shown.filter((r) => r.kind === "subscription");
  const total = shown.reduce((s, r) => s + r.monthly_cents, 0);
  const List = ({ rows }: { rows: Recurring[] }) => (
    <ul className="list">
      {rows.map((r) => (
        <li key={recurringKey(r)}>
          <Avatar name={r.merchant} />
          <div className="li-main">
            <b>{pretty(r.merchant)}</b>
            <span className="muted small">{r.cadence} · next expected {day(r.next_date, false)} · seen {r.count} times, last {day(r.last_date, false)}</span>
            {r.price_change && <span className="tag warn">Up from {money(r.price_change.from_cents, cur, true)} on {day(r.price_change.date, false)}</span>}
          </div>
          <div className="li-side">
            <span className="li-amt">{r.variable ? "~" : ""}{money(r.amount_cents, cur, true)}</span>
            <button className="link small" onClick={() => onToggle(recurringKey(r))}>Not a bill</button>
          </div>
        </li>
      ))}
    </ul>
  );
  return (
    <div className="stack">
      <div className="card-head"><h2 className="page-title">Bills & subscriptions</h2><span className="muted small">about {money(total, cur)} a month</span></div>
      {d.recurring.length === 0 && <div className="card empty">No repeating payments found yet. Plainsight needs three or more charges at a steady interval.</div>}
      {bills.length > 0 && <section className="card"><div className="card-head"><h3>Bills</h3><b>{money(bills.reduce((s, r) => s + r.monthly_cents, 0), cur)}/mo</b></div><List rows={bills} /></section>}
      {subs.length > 0 && <section className="card"><div className="card-head"><h3>Subscriptions</h3><b>{money(subs.reduce((s, r) => s + r.monthly_cents, 0), cur)}/mo</b></div><List rows={subs} /><p className="small muted">Plainsight can't cancel these for you; it shows where to look. It never moves money.</p></section>}
      <p className="small muted">Plainsight predicts these from repeating charges (three or more at a steady interval). Dates and amounts are estimates, not bills from the provider.</p>
      {ignored.length > 0 && (
        <section className="card">
          <div className="card-head"><h3>Ignored</h3><span className="muted small">not counted in bills</span></div>
          <ul className="list">
            {ignored.map((r) => (
              <li key={recurringKey(r)}>
                <Avatar name={r.merchant} />
                <div className="li-main"><b>{pretty(r.merchant)}</b><span className="muted small">{r.cadence} · {money(r.amount_cents, cur, true)}</span></div>
                <button className="link small" onClick={() => onToggle(recurringKey(r))}>Restore</button>
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}

function Privacy({ d, onDisconnect, onDisconnectOne, onForget }: { d: Overview; onDisconnect: () => void; onDisconnectOne: (index: number, name: string) => void; onForget: () => void }) {
  const [confirm, setConfirm] = useState(false);
  const [confirmOne, setConfirmOne] = useState<number | null>(null);
  const linked = d.source.kind === "plaid";
  return (
    <div className="grid2">
      <section className="card">
        <h3>What happens to your data</h3>
        <ul className="checks">
          <li><b>Read-only through Plaid.</b> Plainsight asks Plaid for balances and transactions only. It never sees your bank password and can't move money: no transfers, advances or payments.</li>
          <li><b>No database.</b> Your bank connection is an encrypted token kept in this browser. Plainsight's server uses it to fetch your data when you open the app and keeps nothing afterwards.</li>
          <li><b>No account or card numbers.</b> Only names, the last four digits Plaid shows, balances and transactions are read.</li>
          <li><b>AI sees as little as possible.</b> Only a transaction's date, description and amount are ever sent to label it. Every number on screen is plain arithmetic.</li>
          <li><b>Never sold, never used for ads, never used to train models.</b></li>
        </ul>
      </section>
      <section className="card">
        <h3>Leaving is one tap</h3>
        <ul className="checks">
          <li><b>No subscription and nothing to cancel.</b></li>
          <li><b>Disconnect deletes the link.</b> Plainsight calls Plaid's item removal for every bank, so the access stops at Plaid too, and clears this browser.</li>
        </ul>
        {linked && (
          <>
            <h4>Linked banks</h4>
            <ul className="list">
              {d.institutions.map((inst) => {
                const idx = inst.connection_index ?? -1;
                return (
                  <li key={inst.id}>
                    <Avatar name={inst.name} />
                    <div className="li-main"><b>{inst.name}</b><span className={inst.error ? "small bad" : "muted small"}>{inst.duplicate ? "Duplicate link, not counted" : inst.error ? "Needs attention: couldn't be refreshed" : `${inst.accounts} ${inst.accounts === 1 ? "account" : "accounts"}`}{inst.synthetic ? " · demo data" : ""}</span></div>
                    {confirmOne === idx ? (
                      <div className="confirm-inline">
                        <button className="danger" onClick={() => { setConfirmOne(null); onDisconnectOne(idx, inst.name); }}>Disconnect</button>
                        <button className="ghost" onClick={() => setConfirmOne(null)}>Cancel</button>
                      </div>
                    ) : <button className="ghost" disabled={idx < 0} onClick={() => setConfirmOne(idx)}>Disconnect</button>}
                  </li>
                );
              })}
            </ul>
            <p className="small muted">Disconnecting one bank removes its Plaid access and drops its accounts from every total; your other banks stay linked.</p>
          </>
        )}
        {linked ? (
          confirm ? (
            <div className="confirm-row">
              <span>Disconnect {d.institutions.length === 1 ? d.institutions[0].name : `all ${d.institutions.length} banks`} and delete everything?</span>
              <button className="danger" onClick={onDisconnect}>Disconnect</button>
              <button className="ghost" onClick={() => setConfirm(false)}>Cancel</button>
            </div>
          ) : <button className="ghost forget" onClick={() => setConfirm(true)}>Disconnect all banks and delete my data</button>
        ) : <button className="ghost forget" onClick={onForget}>Close this {d.source.kind === "demo" ? "demo" : "file"} and start over</button>}
      </section>
    </div>
  );
}

const PALETTE = ["#1f5c4a", "#3b6ea8", "#a8653b", "#7a4ea8", "#3b8a8a", "#a83b5a", "#5a7a2e"];
function Avatar({ name, logo }: { name: string; logo?: string | null }) {
  const [bad, setBad] = useState(false);
  if (logo && !bad) return <img className="avatar" src={logo} alt="" onError={() => setBad(true)} />;
  const clean = pretty(name).replace(/[^A-Za-z]/g, "");
  const color = PALETTE[[...name].reduce((s, c) => s + c.charCodeAt(0), 0) % PALETTE.length];
  return <span className="avatar" style={{ background: color }} aria-hidden="true">{(clean[0] || "?").toUpperCase()}</span>;
}

