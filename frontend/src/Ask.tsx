import { useState } from "react";
import { postJson, type ApiError } from "./api";
import { day, money, pretty } from "./format";

export type AskAnswer = {
  question: string; intent: string; router: "rules" | "llm"; currency: string; as_of: string;
  headline: string | null; answer: string; verdict?: "yes" | "tight" | "no";
  facts: { label: string; value: string }[]; method: string[];
  transactions: { id: string; date: string; name: string; merchant: string | null; amount_cents: number; category_name: string; account_name: string }[];
  items: { merchant: string; date?: string; amount_cents: number; prior_avg_cents?: number; variable?: boolean }[];
  suggestions: string[];
};

const STARTERS = [
  "Can I afford $400 this week?",
  "How much did I spend on groceries this month?",
  "What bills are due in the next 2 weeks?",
  "What am I paying for subscriptions?",
];

export default function Ask({ body, hidden }: { body: Record<string, unknown>; hidden: string[] }) {
  const [q, setQ] = useState("");
  const [busy, setBusy] = useState(false);
  const [res, setRes] = useState<AskAnswer | null>(null);
  const [err, setErr] = useState<ApiError | null>(null);

  async function run(question: string) {
    const text = question.trim();
    if (!text || busy) return;
    setQ(text);
    setBusy(true);
    setErr(null);
    try {
      setRes(await postJson<AskAnswer>("/api/ask", { ...body, question: text, hidden }));
    } catch (e) {
      setErr(e as ApiError);
    } finally {
      setBusy(false);
    }
  }

  const cur = res?.currency ?? "USD";
  return (
    <section className="card ask" aria-label="Ask about your money">
      <form className="ask-form" onSubmit={(e) => { e.preventDefault(); run(q); }}>
        <input value={q} onChange={(e) => setQ(e.target.value)} maxLength={300} placeholder="Ask about your money, e.g. “Can I afford $400 this week?”" aria-label="Your question" />
        <button className="primary" disabled={busy || !q.trim()}>{busy ? "…" : "Ask"}</button>
      </form>
      {!res && !err && (
        <div className="chips">{STARTERS.map((s) => <button key={s} className="chip" onClick={() => run(s)}>{s}</button>)}</div>
      )}
      {err && <p className="small bad" role="alert">{err.message}</p>}
      {res && (
        <div className="ask-answer" aria-live="polite">
          {res.headline && <div className={"ask-head" + (res.verdict ? " v-" + res.verdict : "")}>{res.headline}</div>}
          <p>{res.answer}</p>
          {res.facts.length > 0 && (
            <dl className="ask-facts">{res.facts.map((f) => <div key={f.label}><dt>{f.label}</dt><dd>{f.value}</dd></div>)}</dl>
          )}
          {res.items.length > 0 && (
            <ul className="list compact">
              {res.items.map((i, n) => (
                <li key={i.merchant + n}>
                  <div className="li-main"><b>{pretty(i.merchant)}</b>{i.date && <span className="muted small">{day(i.date, false)}</span>}</div>
                  <span className="li-amt">{i.variable ? "~" : ""}{money(i.amount_cents, cur, true)}</span>
                </li>
              ))}
            </ul>
          )}
          {res.transactions.length > 0 && (
            <ul className="list compact">
              {res.transactions.map((t) => (
                <li key={t.id}>
                  <div className="li-main"><b>{pretty(t.merchant || t.name)}</b><span className="muted small">{day(t.date, false)} · {t.account_name}</span></div>
                  <span className="li-amt">{money(-t.amount_cents, cur, true)}</span>
                </li>
              ))}
            </ul>
          )}
          {res.suggestions.length > 0 && (
            <div className="chips">{res.suggestions.map((s) => <button key={s} className="chip" onClick={() => run(s)}>{s}</button>)}</div>
          )}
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
        </div>
      )}
    </section>
  );
}
