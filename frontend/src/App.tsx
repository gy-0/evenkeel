import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { analyze, getJson, type Analysis, type AnalyzeRequest, type ApiError, type Explanation, type Persona, type Settings } from "./api";
import { BacktestChart, RunwayChart } from "./charts";
import { day, money, month, scheduleName } from "./format";

type Tab = "paycheck" | "backtest" | "income" | "taxes" | "privacy";
const TABS: { id: Tab; label: string }[] = [
  { id: "paycheck", label: "Paycheck" },
  { id: "backtest", label: "Last 12 months" },
  { id: "income", label: "Income inbox" },
  { id: "taxes", label: "Taxes" },
  { id: "privacy", label: "Privacy & method" },
];


export default function App() {
  const [personas, setPersonas] = useState<Persona[]>([]);
  const [aiEnabled, setAiEnabled] = useState(false);
  const [base, setBase] = useState<AnalyzeRequest | null>(null);
  const [overrides, setOverrides] = useState<Record<string, string>>({});
  const [settings, setSettings] = useState<Partial<Settings> | undefined>(undefined);
  const [data, setData] = useState<Analysis | null>(null);
  const [error, setError] = useState<ApiError | null>(null);
  const [loading, setLoading] = useState(false);
  const [tab, setTab] = useState<Tab>("paycheck");
  const [showSettings, setShowSettings] = useState(false);

  useEffect(() => {
    getJson<{ personas: Persona[]; ai_enabled: boolean }>("/api/personas")
      .then((r) => {
        setPersonas(r.personas);
        setAiEnabled(r.ai_enabled);
      })
      .catch(() => setError({ code: "network", message: "Could not reach Evenkeel. Refresh to try again.", details: [] }));
  }, []);

  const run = useCallback(async (req: AnalyzeRequest, ov: Record<string, string>, st?: Partial<Settings>) => {
    setLoading(true);
    setError(null);
    try {
      const r = await analyze({ ...req, overrides: ov, settings: st });
      setData(r);
      setBase(req);
      window.scrollTo(0, 0);
    } catch (e) {
      setError(e as ApiError);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    const q = new URLSearchParams(window.location.search);
    const demo = q.get("demo");
    if (demo) {
      const t = q.get("tab") as Tab | null;
      if (t && TABS.some((x) => x.id === t)) setTab(t);
      run({ source: "demo", persona_id: demo }, {}, undefined);
    }
  }, [run]);

  useEffect(() => {
    const url = base?.source === "demo" && data ? `?demo=${base.persona_id}&tab=${tab}` : window.location.pathname;
    window.history.replaceState(null, "", url);
  }, [base, data, tab]);

  const start = (req: AnalyzeRequest) => {
    setOverrides({});
    setSettings(undefined);
    setTab("paycheck");
    setData(null);
    run(req, {}, undefined);
  };

  const relabel = (id: string, label: string) => {
    if (!base) return;
    const ov = { ...overrides, [id]: label };
    setOverrides(ov);
    run(base, ov, settings);
  };

  const applySettings = (st: Partial<Settings>) => {
    if (!base) return;
    setSettings(st);
    setShowSettings(false);
    run(base, overrides, st);
  };

  const reset = () => {
    setBase(null);
    setData(null);
    setError(null);
    setOverrides({});
    setSettings(undefined);
  };

  if (!data) {
    return <Start personas={personas} onStart={start} loading={loading} error={error} onDismiss={() => setError(null)} />;
  }

  const cur = data.source.currency;
  return (
    <div className="shell">
      <header className="top">
        <button className="brand" onClick={reset} aria-label="Evenkeel home">
          <Logo /> Evenkeel
        </button>
        <div className="source">
          {data.source.kind === "demo" ? (
            <span className="chip demo">Demo data · {data.source.persona?.name}</span>
          ) : (
            <span className="chip">Your CSV · {data.counts.transactions} transactions</span>
          )}
          <button className="ghost" onClick={() => setShowSettings(true)}>Settings</button>
          <button className="ghost" onClick={reset}>Switch data</button>
        </div>
      </header>

      <nav className="tabs" aria-label="Sections">
        {TABS.map((t) => (
          <button key={t.id} className={tab === t.id ? "tab on" : "tab"} onClick={() => setTab(t.id)}>
            {t.label}
            {t.id === "income" && data.counts.needs_review > 0 && <span className="count">{data.counts.needs_review}</span>}
          </button>
        ))}
      </nav>

      <main className={loading ? "main busy" : "main"} aria-busy={loading}>
        {error && <ErrorBox error={error} onDismiss={() => setError(null)} onRetry={base ? () => run(base, overrides, settings) : undefined} />}
        {data.warnings.filter((w) => w.code !== "needs_review" || tab !== "income").map((w) => (
          <div key={w.code} className={"notice " + w.code}>
            <span>{w.message}</span>
            {w.code === "needs_review" && <button className="link" onClick={() => setTab("income")}>Review now</button>}
            {(w.code === "estimated_balance" || w.code === "zero_paycheck") && <button className="link" onClick={() => setShowSettings(true)}>Open settings</button>}
          </div>
        ))}
        {tab === "paycheck" && <PaycheckView d={data} cur={cur} onTab={setTab} />}
        {tab === "backtest" && <BacktestView d={data} cur={cur} />}
        {tab === "income" && <IncomeView d={data} cur={cur} onRelabel={relabel} overrides={overrides} />}
        {tab === "taxes" && <TaxView d={data} cur={cur} />}
        {tab === "privacy" && <PrivacyView aiEnabled={aiEnabled} onForget={reset} />}
      </main>

      <footer className="foot">
        <span>Evenkeel is an estimate tool, not financial or tax advice. It never moves money.</span>
      </footer>

      {showSettings && <SettingsPanel s={data.settings} cur={cur} onClose={() => setShowSettings(false)} onApply={applySettings} />}
    </div>
  );
}

function Logo() {
  return (
    <svg width="26" height="26" viewBox="0 0 64 64" aria-hidden="true">
      <rect width="64" height="64" rx="14" fill="var(--accent)" />
      <path d="M10 38c6-10 10-10 14 0s8 10 14 0 10-10 16 0" fill="none" stroke="#9FD9C2" strokeWidth="4" strokeLinecap="round" />
      <path d="M12 24h40" stroke="#FFF6E5" strokeWidth="5" strokeLinecap="round" />
    </svg>
  );
}

function ErrorBox({ error, onDismiss, onRetry }: { error: ApiError; onDismiss: () => void; onRetry?: () => void }) {
  const title: Record<string, string> = {
    csv_invalid: "We couldn't read that file",
    insufficient_history: "Not enough history yet",
    network: "Connection problem",
    bad_request: "That request didn't work",
    internal: "Something broke on our side",
  };
  return (
    <div className="error" role="alert">
      <div>
        <b>{title[error.code] ?? "Something went wrong"}</b>
        <p>{error.message}</p>
        {error.details.length > 0 && (
          <ul>
            {error.details.slice(0, 6).map((d) => <li key={d}>{d}</li>)}
          </ul>
        )}
      </div>
      <div className="error-actions">
        {onRetry && (error.code === "internal" || error.code === "network") && <button className="ghost" onClick={onRetry}>Try again</button>}
        <button className="ghost" onClick={onDismiss} aria-label="Dismiss">Dismiss</button>
      </div>
    </div>
  );
}

function Start({ personas, onStart, loading, error, onDismiss }: { personas: Persona[]; onStart: (r: AnalyzeRequest) => void; loading: boolean; error: ApiError | null; onDismiss: () => void }) {
  const fileRef = useRef<HTMLInputElement>(null);
  const [drag, setDrag] = useState(false);
  const [fileError, setFileError] = useState<string | null>(null);

  const readFile = (f: File | undefined) => {
    setFileError(null);
    if (!f) return;
    if (f.size === 0) return setFileError("That file is empty.");
    if (f.size > 2_000_000) return setFileError("That file is over 2 MB. Export at most two years of transactions and try again.");
    if (!/\.(csv|txt|tsv)$/i.test(f.name) && !f.type.includes("csv") && !f.type.includes("text")) return setFileError("Please choose a .csv export from your bank.");
    f.text().then((t) => onStart({ source: "csv", csv_text: t }));
  };

  return (
    <div className="start">
      <header className="top">
        <span className="brand"><Logo /> Evenkeel</span>
        <span className="chip">No signup · no bank login</span>
      </header>
      <section className="hero">
        <h1>A steady paycheck from irregular income.</h1>
        <p className="lede">
          Evenkeel looks at what came in over the last year, keeps your taxes aside, and tells you the fixed amount you can safely pay yourself every payday,
          plus how long your buffer lasts if work dries up.
        </p>
      </section>

      {error && <ErrorBox error={error} onDismiss={onDismiss} />}

      <section className="choose">
        <h2>Try it with a demo household</h2>
        <div className="personas">
          {personas.length === 0 && !error && [0, 1, 2].map((i) => <div key={i} className="card persona skeleton" />)}
          {personas.map((p) => (
            <button key={p.id} className="card persona" disabled={loading} onClick={() => onStart({ source: "demo", persona_id: p.id })}>
              <span className="pname">{p.name}</span>
              <span className="ptag">{p.tagline}</span>
              <span className="pmeta">{p.country === "CA" ? "Canada · CAD" : "United States · USD"} · {p.tax_rate_pct}% set aside</span>
              <span className="go">{loading ? "Working…" : "See their paycheck →"}</span>
            </button>
          ))}
        </div>

        <h2>Or use your own transactions</h2>
        <div
          className={drag ? "card drop on" : "card drop"}
          onDragOver={(e) => { e.preventDefault(); setDrag(true); }}
          onDragLeave={() => setDrag(false)}
          onDrop={(e) => { e.preventDefault(); setDrag(false); readFile(e.dataTransfer.files[0]); }}
        >
          <div>
            <b>Drop a bank CSV export here</b>
            <p className="muted">Needs a date, a description, and an amount (or debit and credit) column. A balance column makes the runway exact. At least 12 weeks; a full year works best.</p>
            {fileError && <p className="inline-error" role="alert">{fileError}</p>}
          </div>
          <div className="drop-actions">
            <button className="primary" disabled={loading} onClick={() => fileRef.current?.click()}>{loading ? "Reading…" : "Choose CSV"}</button>
            <a className="link" href="/api/sample.csv" download>Download a sample file</a>
          </div>
          <input ref={fileRef} type="file" accept=".csv,.tsv,.txt,text/csv" hidden onChange={(e) => { readFile(e.target.files?.[0]); e.target.value = ""; }} />
        </div>
        <p className="privacy-line">
          Your file is read in memory to compute the result and is never saved. Account and card numbers are not used. Nothing moves money.
        </p>
      </section>
    </div>
  );
}

function Why({ e }: { e: Explanation }) {
  return (
    <div className="why">
      <p>{e.text}</p>
      <span className="src">{e.source === "ai" ? "Worded by AI from the numbers above; every figure was checked against the calculation" : "Every number here comes from the deterministic calculation"}</span>
    </div>
  );
}

function PaycheckView({ d, cur, onTab }: { d: Analysis; cur: string; onTab: (t: Tab) => void }) {
  const p = d.paycheck;
  const rw = d.runway;
  return (
    <>
      <section className="band">
        <div className="hero-num">
          <span className="label">Your next paycheck</span>
          <span className="big">{money(p.amount_cents, cur)}</span>
          <span className="sub">on {day(p.next_date)} · then every {p.schedule === "monthly" ? "month" : "1st and 15th"}</span>
        </div>
        <div className="stats">
          <Stat label="Left until payday" value={money(p.left_cents, cur)} sub={`${money(Math.max(0, p.per_day_cents), cur)} a day for ${p.days_left} days`} tone={p.left_cents < 0 ? "bad" : undefined} />
          <Stat label="Buffer after taxes" value={money(d.balance.buffer_cents, cur)} sub={`${money(d.balance.current_cents, cur)} balance${d.balance.source === "estimated" ? " (estimated)" : ""} − ${money(d.balance.tax_reserve_cents, cur)} tax`} tone={d.balance.buffer_cents < 0 ? "bad" : undefined} />
          {rw.no_income ? (
            <Stat label="Runway with no new income" value={`${rw.no_income.paychecks_covered} ${rw.no_income.paychecks_covered === 1 ? "paycheck" : "paychecks"}`} sub={rw.no_income.covered_through ? `through ${day(rw.no_income.covered_through)}` : "not one is covered yet"} tone={rw.no_income.paychecks_covered < 2 ? "warn" : undefined} />
          ) : (
            <Stat label="Runway with no new income" value="—" sub="no paycheck to fund yet" tone="warn" />
          )}
        </div>
      </section>

      <div className="grid2">
        <section className="card">
          <h3>Why {money(p.amount_cents, cur)}</h3>
          <Why e={d.explanations.paycheck} />
          <button className="link" onClick={() => onTab("backtest")}>See how it would have worked over the last year →</button>
        </section>
        <section className="card">
          <h3>Spending this pay period</h3>
          <Meter used={p.spent_since_cents} total={p.amount_cents} cur={cur} />
          <p className="muted small">Spending since your {day(p.last_date, false)} paycheck. Transfers, refunds and tax payments don't count.</p>
        </section>
      </div>

      <section className="card">
        <div className="card-head">
          <h3>Runway</h3>
          <span className="muted small">Buffer left after each paycheck, next 12 months</span>
        </div>
        {rw.no_income && rw.conservative ? (
          <RunwayChart a={rw.no_income} b={rw.conservative} currency={cur} pay={p.amount_cents} />
        ) : (
          <div className="empty">No runway yet: there is no safe paycheck to forecast. Add a starting buffer in Settings or import more history.</div>
        )}
        <Why e={d.explanations.runway} />
      </section>
    </>
  );
}

function Meter({ used, total, cur }: { used: number; total: number; cur: string }) {
  const pct = total > 0 ? Math.min(100, (used / total) * 100) : 100;
  const over = used > total;
  return (
    <div className="meter-wrap">
      <div className="meter"><div className={over ? "fill over" : "fill"} style={{ width: pct + "%" }} /></div>
      <div className="meter-row">
        <span>{money(used, cur)} spent</span>
        <span className={over ? "bad" : ""}>{over ? `${money(used - total, cur)} over` : `${money(total - used, cur)} left`}</span>
      </div>
    </div>
  );
}

function Stat({ label, value, sub, tone }: { label: string; value: string; sub: string; tone?: "bad" | "warn" }) {
  return (
    <div className={"stat " + (tone ?? "")}>
      <span className="label">{label}</span>
      <span className="val">{value}</span>
      <span className="sub">{sub}</span>
    </div>
  );
}

function BacktestView({ d, cur }: { d: Analysis; cur: string }) {
  const b = d.backtest;
  const months = b.months.filter((m) => m.paychecks > 0 || m.net_cents > 0);
  return (
    <>
      <section className="band compact">
        <Stat label="Months below the paycheck, living on what came in" value={`${b.lean_months_without.length} of ${b.full_months}`} sub="each one a scramble" tone={b.lean_months_without.length ? "warn" : undefined} />
        <Stat label="Paychecks missed with Evenkeel" value={String(b.missed_paychecks)} sub={`${b.paydays} paydays of ${money(d.paycheck.amount_cents, cur)}`} />
        <Stat label="Tightest point" value={money(b.lowest_buffer_cents, cur)} sub={b.lowest_buffer_date ? `buffer on ${day(b.lowest_buffer_date)}` : "—"} />
      </section>
      <section className="card">
        <div className="card-head">
          <h3>What a fixed paycheck would have done</h3>
          <span className="muted small">{day(d.window.start)} – {day(d.window.end)}</span>
        </div>
        <BacktestChart months={b.months} paycheckMonthly={d.paycheck.monthly_cents} currency={cur} />
        <Why e={d.explanations.backtest} />
      </section>
      <section className="card">
        <h3>Month by month</h3>
        <div className="table-wrap">
          <table>
            <thead>
              <tr><th>Month</th><th className="num">Came in</th><th className="num">Set aside for tax</th><th className="num">After tax</th><th className="num">Paid yourself</th><th className="num">Buffer at month end</th></tr>
            </thead>
            <tbody>
              {months.map((m) => (
                <tr key={m.month} className={m.net_cents < d.paycheck.monthly_cents ? "lean" : ""}>
                  <td>{month(m.month, false)}</td>
                  <td className="num">{money(m.gross_cents, cur)}</td>
                  <td className="num">{money(m.tax_cents, cur)}</td>
                  <td className="num">{money(m.net_cents, cur)}</td>
                  <td className="num">{money(m.paid_cents, cur)}</td>
                  <td className="num">{money(m.buffer_end_cents, cur)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <p className="muted small">The buffer starts at {d.starting_buffer.source === "statement" ? `your statement balance on ${day(d.starting_buffer.date)}` : "your starting buffer"} ({money(d.starting_buffer.cents, cur)}) and only counts income after tax minus your paychecks, so it shows the smoothing on its own, not your real account balance.</p>
      </section>
    </>
  );
}

function IncomeView({ d, cur, onRelabel, overrides }: { d: Analysis; cur: string; onRelabel: (id: string, l: string) => void; overrides: Record<string, string> }) {
  const [filter, setFilter] = useState<"review" | "all">(d.counts.needs_review > 0 ? "review" : "all");
  const items = useMemo(() => {
    const list = filter === "review" ? d.inbox.filter((i) => i.needs_review) : d.inbox;
    return [...list].sort((a, b) => Number(b.needs_review) - Number(a.needs_review) || b.date.localeCompare(a.date));
  }, [d.inbox, filter]);
  const income = d.inbox.filter((i) => i.tax_cents > 0 || i.buffer_cents > 0);
  const tax = income.reduce((s, i) => s + i.tax_cents, 0);
  const buf = income.reduce((s, i) => s + i.buffer_cents, 0);
  const labelName = Object.fromEntries(d.labels.map((l) => [l.id, l.name]));
  const inflowLabels = d.labels.filter((l) => l.id !== "expense" && l.id !== "tax_payment");
  return (
    <>
      <section className="band compact">
        <Stat label="Income in the last 12 months" value={money(tax + buf, cur)} sub={`${income.length} payments`} />
        <Stat label="Kept for taxes" value={money(tax, cur)} sub={`${d.settings.tax_rate_pct}% of self-employment income`} />
        <Stat label="To your paycheck buffer" value={money(buf, cur)} sub="salary is already taxed" />
      </section>
      <section className="card">
        <div className="card-head">
          <h3>Every inflow, sorted</h3>
          <div className="seg">
            <button className={filter === "review" ? "on" : ""} onClick={() => setFilter("review")}>Needs review ({d.counts.needs_review})</button>
            <button className={filter === "all" ? "on" : ""} onClick={() => setFilter("all")}>All ({d.inbox.length})</button>
          </div>
        </div>
        <p className="muted small">Not everything that lands in your account is income. Transfers, refunds and reimbursements are left out of the paycheck and tax math. Change a label and it applies to every payment from that payer.</p>
        {items.length === 0 && <div className="empty">{filter === "review" ? "Nothing left to review. Every inflow has a confident label." : "No inflows found in this file."}</div>}
        <ul className="inbox">
          {items.map((i) => (
            <li key={i.id} className={i.needs_review ? "row review" : "row"}>
              <div className="who">
                <span className="payer">{i.payer}</span>
                <span className="desc">{day(i.date)} · {i.description}</span>
                <span className="reason">
                  {i.source === "user" ? "You set this" : i.source === "user_rule" ? "From your rule for this payer" : `${i.reason} · ${Math.round(i.confidence * 100)}% sure${i.source === "ai" ? " (AI)" : ""}`}
                </span>
              </div>
              <div className="amt">
                <span className="val">{money(i.amount_cents, cur, true)}</span>
                {i.tax_cents > 0 ? <span className="split">{money(i.tax_cents, cur, true)} tax · {money(i.buffer_cents, cur, true)} buffer</span> : i.buffer_cents > 0 ? <span className="split">all to buffer</span> : <span className="split">not income</span>}
              </div>
              <label className="pick">
                <span className="sr">Label for {i.description}</span>
                <select value={overrides[i.id] ?? i.label} onChange={(e) => onRelabel(i.id, e.target.value)}>
                  {inflowLabels.map((l) => <option key={l.id} value={l.id}>{labelName[l.id]}</option>)}
                </select>
              </label>
              {i.needs_review && <button className="confirm" onClick={() => onRelabel(i.id, i.label)}>Looks right</button>}
            </li>
          ))}
        </ul>
      </section>
    </>
  );
}

function TaxView({ d, cur }: { d: Analysis; cur: string }) {
  const t = d.taxes;
  const ca = d.settings.country === "CA";
  const nd = t.next_due;
  return (
    <>
      <section className="band compact">
        <Stat label="Hold for taxes now" value={money(t.reserve_cents, cur)} sub={t.due_by_next_cents > t.accrued_cents ? `covers what's still owed by ${day(t.next_due?.due ?? "")}: ${t.next_due?.quarter ?? 4} × ${money(t.installment_cents, cur)} − ${money(t.paid_ytd_cents, cur)} paid` : `set aside ${money(t.set_aside_ytd_cents, cur)} − paid ${money(t.paid_ytd_cents, cur)} this year`} />
        <Stat label={nd ? `Next ${ca ? "instalment" : "estimated payment"}` : "Next payment"} value={nd ? money(Math.max(nd.target_cents, t.due_by_next_cents), cur) : "—"} sub={nd ? (t.due_by_next_cents > nd.target_cents ? `due ${day(nd.due)}: this ${ca ? "instalment" : "quarter"}'s ${money(nd.target_cents, cur)} plus ${money(t.due_by_next_cents - nd.target_cents, cur)} to catch up` : `due ${day(nd.due)}`) : "none scheduled"} />
        <Stat label={ca ? "Instalment target for the year" : "Payment target for the year"} value={money(t.annual_target_cents, cur)} sub={t.basis === "prior_year" ? (ca ? "last year's tax (the prior-year option)" : "last year's tax, paid as four quarterly estimates, avoids IRS underpayment penalties (the \"safe harbor\")") : `${ca ? "100%" : "90%"} of the ${money(t.projected_annual_tax_cents, cur)} projected tax (${(t.rate_bp / 100).toFixed(0)}% of projected self-employment income)`} />
      </section>
      <section className="card">
        {ca && <p className="muted small">The set-aside rate should cover federal and provincial income tax plus both halves of CPP on self-employment income. GST/HST you collect isn't income: if it lands in this account, mark those deposits as Reimbursement in the Income inbox so the full amount stays aside.</p>}
        <h3>{t.year} {ca ? "instalments" : "quarterly estimates"}</h3>
        <div className="quarters">
          {t.periods.map((p) => (
            <div key={p.quarter} className={"q " + p.status}>
              <span className="qn">{ca ? "Instalment" : "Q"}{ca ? " " : ""}{p.quarter}</span>
              <span className="qd">Due {day(p.due)}</span>
              <span className="qv">{money(p.target_cents, cur)}</span>
              <span className="qs">{money(p.income_cents, cur)} earned · {money(p.set_aside_cents, cur)} set aside · {money(p.paid_cents, cur)} paid</span>
              <span className="qtag">{p.status === "past" ? "Past" : p.status === "current" ? "Current" : "Upcoming"}</span>
            </div>
          ))}
        </div>
        <p className="muted small">
          {ca
            ? "Canada: quarterly instalments are due Mar 15, Jun 15, Sep 15 and Dec 15 when you owe more than $3,000 at filing. Evenkeel uses the prior-year option when you enter last year's tax."
            : "US: estimated payments are due Apr 15, Jun 15, Sep 15 and Jan 15. Paying 100% of last year's tax (110% above $150k AGI) avoids the underpayment penalty."}{" "}
          This is an estimate to plan cash, not tax advice.
        </p>
      </section>
    </>
  );
}

type Evals = { classification: { mode: string; inflow_accuracy: number; inflow_n: number; all_accuracy: number; all_n: number; target: number }; explanations: { consistent: number; total: number; rate: number; mutations_caught: number; mutations_total: number } };

function PrivacyView({ aiEnabled, onForget }: { aiEnabled: boolean; onForget: () => void }) {
  const [ev, setEv] = useState<Evals | null>(null);
  const [err, setErr] = useState(false);
  useEffect(() => {
    getJson<Evals>("/api/evals").then(setEv).catch(() => setErr(true));
  }, []);
  return (
    <div className="grid2">
      <section className="card">
        <h3>What happens to your data</h3>
        <ul className="checks">
          <li><b>No bank login.</b> This version works from demo data or a CSV you export yourself. A future bank connection would be read-only, through Plaid.</li>
          <li><b>Nothing is stored.</b> Your CSV is read in memory to compute the result and dropped. Labels you change live only in this browser tab.</li>
          <li><b>No account or card numbers.</b> Only date, description, amount and balance are read.</li>
          <li><b>AI sees as little as possible.</b> {aiEnabled ? "When a payment is ambiguous, only its date, description and amount are sent to Claude to suggest a label." : "AI labelling is off in this deployment; rules label everything."} No names, balances or account details.</li>
          <li><b>Never sold, never used for ads, never used to train models.</b></li>
          <li><b>Never moves money.</b> No transfers, advances or credit, so nothing can be pulled from your account. You decide what to pay yourself.</li>
        </ul>
        <h4>Leaving is one click</h4>
        <ul className="checks">
          <li><b>No subscription, no fees, nothing to cancel.</b> If pricing ever comes, it will be shown before any charge and cancellable in the app.</li>
          <li><b>Nothing to unlink.</b> There is no account, card or bank connection to close first.</li>
        </ul>
        <button className="ghost forget" onClick={onForget}>Forget everything and start over</button>
      </section>
      <section className="card">
        <h3>How the numbers are made</h3>
        <ul className="checks">
          <li><b>Plain arithmetic in whole cents.</b> The paycheck, taxes, buffer and runway come from a deterministic calculation you can reproduce. AI never produces a number.</li>
          <li><b>The paycheck is backtested.</b> It's the largest amount (rounded down to $10) that would have been paid on every payday of the last year without your buffer going below zero, after tax.</li>
          <li><b>AI only labels and explains.</b> Labels under 80% confidence ask you to confirm. AI-worded explanations are rejected if they contain a number the calculation didn't produce.</li>
        </ul>
        <details>
        <summary>How we test the labelling</summary>
        {err && <p className="inline-error">Couldn't load the checks right now.</p>}
        {!ev && !err && <div className="skeleton line" />}
        {ev && (() => { const c = ev.classification; return (
          <dl className="evals">
            <div><dt>Inflow labelling accuracy</dt><dd>{(c.inflow_accuracy * 100).toFixed(1)}% <span>of {c.inflow_n} demo inflows · target {(c.target * 100).toFixed(0)}%</span></dd></div>
            <div><dt>All transactions</dt><dd>{(c.all_accuracy * 100).toFixed(1)}% <span>of {c.all_n}</span></dd></div>
            <div><dt>Explanations matching the math</dt><dd>{ev.explanations.consistent}/{ev.explanations.total} <span>· {ev.explanations.mutations_caught}/{ev.explanations.mutations_total} altered numbers caught</span></dd></div>
            <div><dt>Labelling mode</dt><dd>{c.mode === "ai" ? "Rules + Claude" : "Rules only"}</dd></div>
          </dl>
        ); })()}
        </details>
      </section>
    </div>
  );
}

function SettingsPanel({ s, cur, onClose, onApply }: { s: Settings; cur: string; onClose: () => void; onApply: (s: Partial<Settings>) => void }) {
  const [f, setF] = useState({
    country: s.country,
    tax_rate_pct: String(s.tax_rate_pct),
    schedule: s.schedule,
    starting_buffer: s.starting_buffer === null ? "" : String(s.starting_buffer),
    floor: String(s.floor),
    current_balance: s.current_balance === null ? "" : String(s.current_balance),
    prior_year_tax: s.prior_year_tax === null ? "" : String(s.prior_year_tax),
    high_income: s.high_income,
  });
  const [err, setErr] = useState<string | null>(null);
  const num = (v: string) => (v.trim() === "" ? null : Number(v.replace(/[$,\s]/g, "")));
  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    const rate = num(f.tax_rate_pct);
    if (rate === null || isNaN(rate) || rate < 0 || rate > 60) return setErr("Tax set-aside must be between 0% and 60%.");
    for (const [k, label] of [["starting_buffer", "Starting buffer"], ["floor", "Never go below"], ["current_balance", "Current balance"], ["prior_year_tax", "Last year's tax"]] as const) {
      const v = num(f[k]);
      if (v !== null && (isNaN(v) || v < -1e7 || v > 1e8)) return setErr(`${label} must be a number.`);
    }
    onApply({
      country: f.country,
      tax_rate_pct: rate,
      schedule: f.schedule,
      starting_buffer: num(f.starting_buffer),
      floor: num(f.floor) ?? 0,
      current_balance: num(f.current_balance),
      prior_year_tax: num(f.prior_year_tax),
      high_income: f.high_income,
    });
  };
  const sym = cur === "CAD" ? "C$" : "$";
  const formRef = useRef<HTMLFormElement>(null);
  useEffect(() => {
    const prev = document.activeElement as HTMLElement | null;
    formRef.current?.querySelector<HTMLElement>("select, input")?.focus();
    const key = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    document.addEventListener("keydown", key);
    document.body.style.overflow = "hidden";
    return () => { document.removeEventListener("keydown", key); document.body.style.overflow = ""; prev?.focus(); };
  }, [onClose]);
  return (
    <div className="overlay" onClick={onClose}>
      <form ref={formRef} className="sheet" role="dialog" aria-modal="true" aria-labelledby="settings-title" onClick={(e) => e.stopPropagation()} onSubmit={submit}>
        <div className="card-head"><h3 id="settings-title">Settings</h3><button type="button" className="ghost" onClick={onClose}>Close</button></div>
        <label>Country
          <select value={f.country} onChange={(e) => setF({ ...f, country: e.target.value, tax_rate_pct: f.tax_rate_pct === (f.country === "CA" ? "25" : "28") ? (e.target.value === "CA" ? "25" : "28") : f.tax_rate_pct })}>
            <option value="US">United States</option><option value="CA">Canada</option>
          </select>
        </label>
        <label>Pay me
          <select value={f.schedule} onChange={(e) => setF({ ...f, schedule: e.target.value })}>
            <option value="semimonthly">Twice a month ({scheduleName("semimonthly")})</option>
            <option value="monthly">Once a month ({scheduleName("monthly")})</option>
          </select>
        </label>
        <label>Set aside for tax (%)<input inputMode="decimal" value={f.tax_rate_pct} onChange={(e) => setF({ ...f, tax_rate_pct: e.target.value })} /></label>
        <label>Starting buffer a year ago ({sym}) <span className="muted">blank uses your statement balance</span><input inputMode="decimal" placeholder="from statement" value={f.starting_buffer} onChange={(e) => setF({ ...f, starting_buffer: e.target.value })} /></label>
        <label>Never let the buffer go below ({sym})<input inputMode="decimal" value={f.floor} onChange={(e) => setF({ ...f, floor: e.target.value })} /></label>
        <label>Current balance ({sym}) <span className="muted">optional, overrides the file</span><input inputMode="decimal" value={f.current_balance} onChange={(e) => setF({ ...f, current_balance: e.target.value })} /></label>
        <label>Last year's total tax ({sym}) <span className="muted">optional, {f.country === "CA" ? "for the prior-year instalment option" : "for the safe-harbor target"}</span><input inputMode="decimal" value={f.prior_year_tax} onChange={(e) => setF({ ...f, prior_year_tax: e.target.value })} /></label>
        {f.country === "US" && (
          <label className="check"><input type="checkbox" checked={f.high_income} onChange={(e) => setF({ ...f, high_income: e.target.checked })} /> Last year's AGI was over $150k (110% safe harbor)</label>
        )}
        {err && <p className="inline-error" role="alert">{err}</p>}
        <button className="primary" type="submit">Recalculate</button>
      </form>
    </div>
  );
}
