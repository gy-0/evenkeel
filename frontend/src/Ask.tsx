import { useEffect, useRef, useState } from "react";
import { postJson, type ApiError } from "./api";
import Avatar from "./Avatar";
import { day, money, pretty } from "./format";

export type AskAnswer = {
  question: string; intent: string; router: "rules" | "llm"; currency: string; as_of: string;
  headline: string | null; answer: string; verdict?: "yes" | "tight" | "no";
  facts: { label: string; value: string }[]; method: string[];
  transactions: { id: string; date: string; name: string; merchant: string | null; amount_cents: number; category_name: string; account_name: string; logo?: string | null }[];
  items: { merchant: string; date?: string; amount_cents: number; prior_avg_cents?: number; variable?: boolean; logo?: string | null }[];
  suggestions: string[];
  followups: string[];
};

type Turn = { id: number; question: string; state: "loading" | "done" | "error"; res?: AskAnswer; err?: ApiError };

const EXAMPLES = [
  "Can I afford $400 this week?",
  "How much did I spend on groceries this month?",
  "What bills are due in the next 2 weeks?",
  "What am I paying for subscriptions?",
  "Where is my money going this month?",
  "Did I save money last month?",
];
const reduceMotion = () => typeof window !== "undefined" && window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;

/** Counts a money headline like "$1,234.56" up from zero once, so a new answer reads as fresh. */
function useCountUp(text: string | null): string | null {
  const [shown, setShown] = useState(text);
  useEffect(() => {
    const m = text?.match(/^([−+-]?)(C?\$)([\d,]+)(\.\d+)?(.*)$/);
    if (!text || !m || reduceMotion()) { setShown(text); return; }
    const [, sign, cur, whole, frac = "", rest] = m;
    const target = Number(whole.replace(/,/g, "") + frac);
    const digits = frac ? frac.length - 1 : 0;
    const start = performance.now();
    let raf = 0;
    const tick = (now: number) => {
      const k = Math.min(1, (now - start) / 600);
      const v = target * (1 - (1 - k) ** 3);
      setShown(sign + cur + v.toLocaleString("en-US", { minimumFractionDigits: digits, maximumFractionDigits: digits }) + rest);
      if (k < 1) raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [text]);
  return shown;
}

export default function Ask({ body, hidden }: { body: Record<string, unknown>; hidden: string[] }) {
  const [q, setQ] = useState("");
  const [turns, setTurns] = useState<Turn[]>([]);
  const [open, setOpen] = useState<Set<number>>(new Set());
  const [hint, setHint] = useState(0);
  const [focused, setFocused] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  const thread = useRef<HTMLOListElement>(null);
  const nextId = useRef(1);
  const busy = turns.some((t) => t.state === "loading");

  // Rotate the example in the empty box so people see what they can ask.
  useEffect(() => {
    if (q || reduceMotion()) return;
    const t = setInterval(() => setHint((h) => (h + 1) % EXAMPLES.length), 3200);
    return () => clearInterval(t);
  }, [q]);

  // Bring the newest turn into view as it arrives and as its answer fills in.
  const last = turns[turns.length - 1];
  useEffect(() => {
    const el = thread.current?.lastElementChild as HTMLElement | null;
    el?.scrollIntoView({ behavior: reduceMotion() ? "auto" : "smooth", block: "nearest" });
  }, [turns.length, last?.state]);

  async function ask(question: string) {
    const text = question.trim();
    if (!text || busy) return;
    const id = nextId.current++;
    setQ("");
    setTurns((ts) => [...ts.slice(-19), { id, question: text, state: "loading" }]);
    try {
      const res = await postJson<AskAnswer>("/api/ask", { ...body, question: text, hidden });
      setTurns((ts) => ts.map((t) => (t.id === id ? { ...t, state: "done", res } : t)));
    } catch (e) {
      setTurns((ts) => ts.map((t) => (t.id === id ? { ...t, state: "error", err: e as ApiError } : t)));
    }
    input.current?.focus({ preventScroll: true });
  }

  function onKey(e: React.KeyboardEvent<HTMLInputElement>) {
    if (e.key === "ArrowUp" && !q && turns.length) {
      e.preventDefault();
      setQ(turns[turns.length - 1].question);
    } else if (e.key === "Escape") {
      setQ("");
    }
  }

  const follow = last?.state === "done" ? (last.res!.followups.length ? last.res!.followups : last.res!.suggestions) : [];
  const chips = turns.length === 0 ? EXAMPLES.slice(0, 4) : busy ? [] : follow;

  return (
    <section className="card ask" aria-label="Ask about your money">
      <div className="ask-top">
        <div>
          <h3>Ask Plainsight</h3>
          <span className="muted small">Answers come from your own numbers, with the working shown.</span>
        </div>
        {turns.length > 0 && <button className="link" onClick={() => { setTurns([]); setOpen(new Set()); input.current?.focus(); }}>New conversation</button>}
      </div>

      {turns.length > 0 && (
        <ol className="ask-thread" ref={thread}>
          {turns.map((t, i) => {
            const latest = i === turns.length - 1;
            const expanded = latest || open.has(t.id);
            return (
              <li key={t.id} className={"ask-turn" + (latest ? " latest" : "")}>
                <div className="ask-q"><span>{t.question}</span></div>
                {t.state === "loading" && <div className="ask-a"><span className="typing" aria-label="Working it out"><i /><i /><i /></span></div>}
                {t.state === "error" && (
                  <div className="ask-a">
                    <p className="bad small" role="alert">{t.err?.message ?? "Something went wrong."}</p>
                    <button className="link" onClick={() => { setTurns((ts) => ts.filter((x) => x.id !== t.id)); ask(t.question); }}>Try again</button>
                  </div>
                )}
                {t.state === "done" && t.res && (
                  expanded
                    ? <Answer res={t.res} latest={latest} onCollapse={latest ? undefined : () => setOpen((s) => { const n = new Set(s); n.delete(t.id); return n; })} />
                    : (
                      <button className="ask-a ask-collapsed" onClick={() => setOpen((s) => new Set(s).add(t.id))} aria-expanded="false">
                        {t.res.headline && <b className={t.res.verdict ? "v-" + t.res.verdict : ""}>{t.res.headline}</b>}
                        <span>{t.res.answer}</span>
                      </button>
                    )
                )}
              </li>
            );
          })}
        </ol>
      )}

      {chips.length > 0 && (
        <div className="chips" aria-label={turns.length ? "Ask next" : "Try asking"}>
          {turns.length > 0 && <span className="chips-label">Ask next</span>}
          {chips.map((s) => <button key={s} className="chip" onClick={() => ask(s)}>{s}</button>)}
        </div>
      )}

      <form className={"ask-bar" + (focused ? " focus" : "")} onSubmit={(e) => { e.preventDefault(); ask(q); }}>
        <svg className="ask-icon" viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><path d="M12 3l1.8 4.7L18.5 9.5l-4.7 1.8L12 16l-1.8-4.7L5.5 9.5l4.7-1.8z" fill="currentColor" /><path d="M18.5 15l.8 2 2 .8-2 .8-.8 2-.8-2-2-.8 2-.8z" fill="currentColor" opacity=".6" /></svg>
        <div className="ask-field">
          <input ref={input} value={q} onChange={(e) => setQ(e.target.value)} onKeyDown={onKey} onFocus={() => setFocused(true)} onBlur={() => setFocused(false)}
            maxLength={300} aria-label="Your question" autoComplete="off" enterKeyHint="send" />
          {!q && <span key={hint} className="ask-hint" aria-hidden="true">{turns.length ? "Ask a follow-up…" : `Try “${EXAMPLES[hint]}”`}</span>}
        </div>
        <button className="ask-send" disabled={busy || !q.trim()} aria-label="Ask">
          <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><path d="M5 12h13M13 6l6 6-6 6" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" /></svg>
        </button>
      </form>
    </section>
  );
}

function Answer({ res, latest, onCollapse }: { res: AskAnswer; latest: boolean; onCollapse?: () => void }) {
  const cur = res.currency;
  const headline = useCountUp(latest ? res.headline : null) ?? res.headline;
  const [all, setAll] = useState(false);
  const rows = [...res.items.map((i, n) => ({ key: i.merchant + n, kind: "item" as const, i })), ...res.transactions.map((t) => ({ key: t.id, kind: "txn" as const, t }))];
  const shown = all ? rows : rows.slice(0, 4);
  return (
    <div className="ask-a" aria-live={latest ? "polite" : undefined}>
      {res.headline && <div className={"ask-head" + (res.verdict ? " v-" + res.verdict : "")}>{headline}</div>}
      <p>{res.answer}</p>
      {res.facts.length > 0 && (
        <dl className="ask-facts">{res.facts.map((f) => <div key={f.label}><dt>{f.label}</dt><dd>{f.value}</dd></div>)}</dl>
      )}
      {rows.length > 0 && (
        <ul className="list compact">
          {shown.map((r) => r.kind === "item" ? (
            <li key={r.key}>
              <Avatar name={r.i.merchant} logo={r.i.logo} />
              <div className="li-main"><b>{pretty(r.i.merchant)}</b>{r.i.date && <span className="muted small">{day(r.i.date, false)}</span>}</div>
              <span className="li-amt">{r.i.variable ? "~" : ""}{money(r.i.amount_cents, cur, true)}</span>
            </li>
          ) : (
            <li key={r.key}>
              <Avatar name={r.t.merchant || r.t.name} logo={r.t.logo} />
              <div className="li-main"><b>{pretty(r.t.merchant || r.t.name)}</b><span className="muted small">{day(r.t.date, false)} · {r.t.account_name}</span></div>
              <span className="li-amt">{money(-r.t.amount_cents, cur, true)}</span>
            </li>
          ))}
        </ul>
      )}
      {rows.length > 4 && <button className="link small show-all" onClick={() => setAll((v) => !v)}>{all ? "Show fewer" : `Show all ${rows.length}`}</button>}
      {res.suggestions.length > 0 && !latest && <p className="muted small">{res.suggestions.join(" · ")}</p>}
      <div className="ask-foot">
        {res.method.length > 0 && (
          <details className="ask-method">
            <summary>How this was worked out</summary>
            <ul>{res.method.map((m) => <li key={m}>{m}</li>)}</ul>
            <p className="muted small">
              {res.router === "llm" ? "A language model read your question and picked the calculation; it saw no balances or amounts." : "Your question was matched by rules; no AI was used."}
              {" "}Every number comes from the same calculation as the rest of the app.
            </p>
          </details>
        )}
        {onCollapse && <button className="link small" onClick={onCollapse}>Collapse</button>}
      </div>
    </div>
  );
}
