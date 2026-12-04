import { EASE_OUT } from "@/lib/motion";
import { motion } from "motion/react";
import { useMemo, useState } from "react";
import { ChevronDown, Lightbulb } from "lucide-react";
import MerchantLogo from "./MerchantLogo";
import { compact, day, money, month, pretty } from "@/format";
import { cn } from "@/lib/utils";
import { getAppLang } from "@/i18n";

/** The fixed visual templates Ask can answer with. The server fills the numbers; the model only picks which to show. */
// Each card carries its words in both languages from the server (ADR-022); names (merchants, accounts) have no _zh.
type Zh = { title_zh?: string; note_zh?: string };
export type TxnRow = { id: string; date: string; label: string; statement: string; category: string; category_zh?: string; account: string; cents: number; logo?: string | null };
export type Card = (
  | { id: string; type: "bars"; title: string; note?: string; rows: { label: string; label_zh?: string; cents: number; highlight?: boolean; muted?: boolean; mark_cents?: number | null; logo?: string | null }[] }
  | { id: string; type: "meter"; title: string; before: number; after: number | null; max: number; marks: number[]; unit: string; unit_zh?: string }
  | { id: string; type: "split"; title: string; total: number; note?: string; parts: { label: string; label_zh?: string; cents: number }[] }
  | { id: string; type: "timeline"; title: string; rows: { date: string; label: string; cents: number; logo?: string | null }[] }
  | { id: string; type: "trend"; title: string; rows: { label: string; cents: number; partial?: boolean }[] }
  | { id: string; type: "txns"; title: string; rows: TxnRow[]; count: number }
  | { id: string; type: "projection"; title: string; baseline: { month: number; cash_cents: number }[]; scenario: { month: number; cash_cents: number }[] }
  | { id: string; type: "metrics"; title: string; items: { label: string; value: string; tone?: "positive" | "negative" | "warning" | "neutral"; sub?: string }[] }
  | { id: string; type: "table"; title: string; columns: string[]; rows: string[][] }
  | { id: string; type: "steps"; title: string; steps: { title: string; detail: string; impact?: string }[] }
) & Zh;

const grow = (i: number, live: boolean) => ({ initial: live ? { scaleX: 0 } : false, animate: { scaleX: 1 }, transition: { delay: live ? 0.15 + i * 0.07 : 0, duration: 0.7, ease: EASE_OUT } });

export default function AnswerCards({ cards, cur, live, zh: zhProp }: { cards: Card[]; cur: string; live: boolean; zh?: boolean }) {
  const zh = zhProp ?? getAppLang() === "zh";
  if (!cards.length) return null;
  const pick = (en: string, zhText?: string) => (zh && zhText ? zhText : en);
  return (
    <div className={cn("mt-4 grid gap-3", cards.length > 1 && "sm:grid-cols-2")}>
      {cards.map((c, i) => (
        <motion.section key={c.id} initial={live ? { opacity: 0, y: 10 } : false} animate={{ opacity: 1, y: 0 }} transition={{ delay: live ? 0.35 + i * 0.12 : 0, duration: 0.45, ease: EASE_OUT }}
          className={cn("answer-card rounded-[20px] bg-card p-4 shadow-[var(--shadow-card)] ring-1 ring-border", ((cards.length % 2 === 1 && i === cards.length - 1 && cards.length > 1) || c.type === "table" || c.type === "steps" || cards.some((x) => x.type === "txns")) && "sm:col-span-2")}>
          <h4 className="mb-3 text-xs font-semibold text-muted-foreground">{pick(c.title, c.title_zh)}</h4>
          {c.type === "bars" && <Bars c={c} cur={cur} live={live} zh={zh} />}
          {c.type === "meter" && <Meter c={c} live={live} zh={zh} />}
          {c.type === "split" && <Split c={c} cur={cur} live={live} zh={zh} />}
          {c.type === "timeline" && <Timeline c={c} cur={cur} />}
          {c.type === "trend" && <Trend c={c} cur={cur} live={live} />}
          {c.type === "txns" && <Txns c={c} cur={cur} zh={zh} />}
          {c.type === "projection" && <Projection c={c} cur={cur} zh={zh} live={live} />}
          {c.type === "metrics" && <Metrics c={c} />}
          {c.type === "table" && <DataTable c={c} />}
          {c.type === "steps" && <ActionSteps c={c} />}
        </motion.section>
      ))}
    </div>
  );
}

function Metrics({ c }: { c: Extract<Card, { type: "metrics" }> }) {
  return (
    <dl className={cn("grid gap-2.5", c.items.length >= 3 ? "grid-cols-2 sm:grid-cols-3" : "grid-cols-2")}>
      {c.items.map((it, i) => (
        <div
          key={it.label + i}
          className={cn(
            "rounded-2xl border px-3.5 py-3",
            it.tone === "positive"
              ? "border-emerald-500/20 bg-emerald-500/[0.05]"
              : it.tone === "negative"
                ? "border-rose-500/20 bg-rose-500/[0.05]"
                : it.tone === "warning"
                  ? "border-amber-500/25 bg-amber-500/[0.06]"
                  : "border-border/60 bg-[var(--recessed)]/50",
          )}
        >
          <dt className="text-[11px] font-medium leading-snug text-muted-foreground">{it.label}</dt>
          <dd className={cn(
            "tnum mt-1.5 text-[20px] font-medium leading-tight tracking-[-0.025em]",
            it.tone === "positive" && "text-emerald-600 dark:text-emerald-400",
            it.tone === "negative" && "text-rose-600 dark:text-rose-400",
            it.tone === "warning" && "text-amber-600 dark:text-amber-400",
          )}>{it.value}</dd>
          {it.sub && <p className="mt-1 text-[11px] text-muted-foreground">{it.sub}</p>}
        </div>
      ))}
    </dl>
  );
}

function DataTable({ c }: { c: Extract<Card, { type: "table" }> }) {
  return (
    <div className="overflow-x-auto">
      <table className="w-full border-collapse text-left text-[13px]">
        <thead>
          <tr className="border-b border-border text-[11px] font-medium text-muted-foreground">
            {c.columns.map((col, i) => (
              <th key={col + i} className={cn("pb-2 pr-3 font-medium", i > 0 && "text-right")}>{col}</th>
            ))}
          </tr>
        </thead>
        <tbody className="divide-y divide-border/70">
          {c.rows.map((row, ri) => (
            <tr key={ri} className="hover:bg-[var(--recessed)]/50">
              {row.map((cell, ci) => (
                <td key={ci} className={cn("py-2 pr-3", ci === 0 ? "font-medium text-foreground" : "tnum text-right text-muted-foreground")}>{cell}</td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function ActionSteps({ c }: { c: Extract<Card, { type: "steps" }> }) {
  return (
    <ol className="space-y-2.5">
      {c.steps.map((st, i) => (
        <li key={st.title + i} className="flex items-start gap-3 rounded-2xl border border-border/60 bg-[var(--recessed)]/45 px-3.5 py-3">
          <span className="tnum mt-0.5 grid size-5 shrink-0 place-items-center rounded-full bg-[var(--tab-active)] text-[11px] font-semibold text-[var(--acc)]">{i + 1}</span>
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="text-[13.5px] font-semibold text-foreground">{st.title}</p>
              {st.impact && <span className="tnum rounded-full bg-emerald-500/12 px-2.5 py-0.5 text-[11px] font-semibold text-emerald-700 dark:text-emerald-300">{st.impact}</span>}
            </div>
            <p className="mt-0.5 text-[12.5px] leading-snug text-muted-foreground">{st.detail}</p>
          </div>
        </li>
      ))}
    </ol>
  );
}

export function Tip({ text }: { text: string }) {
  return (
    <div className="mt-3 flex gap-3 rounded-2xl border border-[var(--acc)]/20 bg-[var(--acc-soft)]/50 px-4 py-3 text-sm text-foreground">
      <Lightbulb className="mt-0.5 size-4 shrink-0 text-[var(--acc)]" />
      <p>{text}</p>
    </div>
  );
}

function Bars({ c, cur, live, zh }: { c: Extract<Card, { type: "bars" }>; cur: string; live: boolean; zh: boolean }) {
  const max = Math.max(...c.rows.map((r) => Math.max(Math.abs(r.cents), r.mark_cents ?? 0)), 1);
  return (
    <div className="space-y-2.5">
      {c.rows.map((r, i) => (
        <div key={r.label + i}>
          <div className="mb-1 flex items-center justify-between gap-3 text-[13px]">
            <span className={cn("flex min-w-0 items-center gap-2 truncate", r.highlight ? "font-medium" : "text-muted-foreground")}>
              {r.logo !== undefined && <MerchantLogo name={r.label} logo={r.logo} size="sm" className="size-5" />}{zh && r.label_zh ? r.label_zh : pretty(r.label)}
            </span>
            <span className={cn("tnum shrink-0", r.highlight ? "font-medium" : "text-muted-foreground")}>{money(r.cents, cur, true)}</span>
          </div>
          <div className="relative h-2 rounded-full bg-muted/80 dark:bg-white/10">
            <motion.div {...grow(i, live)} style={{ width: `${(Math.abs(r.cents) / max) * 100}%`, transformOrigin: "left" }}
              className={cn("h-full rounded-full", r.highlight ? "bg-[var(--acc)]" : r.muted ? "bg-foreground/15" : "bg-[var(--acc)]/55")} />
            {r.mark_cents ? <span className="absolute -top-0.5 h-3 w-0.5 rounded bg-ink dark:bg-white/50" style={{ left: `${(r.mark_cents / max) * 100}%` }} title="A usual month" /> : null}
          </div>
        </div>
      ))}
      {c.note && <p className="pt-1 text-[11px] text-muted-foreground">{zh && c.note_zh ? c.note_zh : c.note}</p>}
    </div>
  );
}

/** Every transaction behind a spending total: sort it, filter it by category, open a row for the statement line. */
function Txns({ c, cur, zh }: { c: Extract<Card, { type: "txns" }>; cur: string; zh: boolean }) {
  const [sort, setSort] = useState<"amount" | "date">("amount");
  const [cat, setCat] = useState<string | null>(null);
  const [all, setAll] = useState(false);
  const [open, setOpen] = useState<string | null>(null);
  const catName = (r: TxnRow) => (zh && r.category_zh ? r.category_zh : r.category);
  const cats = useMemo(() => {
    const by = new Map<string, number>();
    for (const r of c.rows) by.set(catName(r), (by.get(catName(r)) ?? 0) - r.cents);
    return [...by.entries()].sort((a, b) => b[1] - a[1]);
  }, [c.rows, zh]); // eslint-disable-line react-hooks/exhaustive-deps
  const rows = useMemo(() => {
    const f = cat ? c.rows.filter((r) => catName(r) === cat) : c.rows;
    return [...f].sort((a, b) => (sort === "amount" ? a.cents - b.cents : b.date.localeCompare(a.date)));
  }, [c.rows, cat, sort, zh]); // eslint-disable-line react-hooks/exhaustive-deps
  const shown = all ? rows : rows.slice(0, 8);
  const total = -rows.reduce((s, r) => s + r.cents, 0);
  const chip = (on: boolean) => cn("shrink-0 whitespace-nowrap rounded-full px-3 py-1.5 text-xs font-medium transition-colors", on ? "bg-[var(--tab-active)] text-[var(--acc)]" : "bg-[var(--recessed)] text-[var(--ink-2)] hover:text-foreground");
  return (
    <div data-testid="txns-card">
      <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
        <div className="flex gap-1.5 overflow-x-auto pb-1" role="group" aria-label={zh ? "按类别筛选" : "Filter by category"}>
          <button type="button" className={chip(cat === null)} aria-pressed={cat === null} onClick={() => setCat(null)}>{zh ? "全部" : "All"} · {c.rows.length}</button>
          {cats.map(([name]) => (
            <button key={name} type="button" className={chip(cat === name)} aria-pressed={cat === name} onClick={() => { setCat(cat === name ? null : name); setOpen(null); }}>{name}</button>
          ))}
        </div>
        <div className="flex shrink-0 gap-1 text-xs" role="group" aria-label={zh ? "排序" : "Sort"}>
          {(["amount", "date"] as const).map((k) => (
            <button key={k} type="button" aria-pressed={sort === k} onClick={() => setSort(k)}
              className={cn("rounded-md px-2 py-1", sort === k ? "bg-muted font-medium text-foreground" : "text-muted-foreground hover:text-foreground")}>
              {k === "amount" ? (zh ? "按金额" : "Largest") : (zh ? "按日期" : "Newest")}
            </button>
          ))}
        </div>
      </div>
      <ul className="divide-y">
        {shown.map((r) => (
          <li key={r.id}>
            <button type="button" aria-expanded={open === r.id} onClick={() => setOpen(open === r.id ? null : r.id)}
              className="flex w-full items-center gap-3 py-2 text-left text-[13px] hover:bg-muted/40">
              <MerchantLogo name={r.label} logo={r.logo ?? null} size="sm" className="size-6 shrink-0" />
              <span className="min-w-0 flex-1">
                <span className="block truncate font-medium">{pretty(r.label)}</span>
                <span className="block truncate text-[11px] text-muted-foreground">{day(r.date, false)} · {catName(r)}</span>
              </span>
              <span className={cn("tnum shrink-0 whitespace-nowrap", r.cents > 0 ? "text-positive" : "")}>{r.cents > 0 ? "+" : ""}{money(Math.abs(r.cents), cur, true)}</span>
              <ChevronDown className={cn("size-3.5 shrink-0 text-muted-foreground transition-transform", open === r.id && "rotate-180")} />
            </button>
            {open === r.id && (
              <dl className="mb-2 ml-9 grid grid-cols-[auto_1fr] gap-x-3 gap-y-1 rounded-lg bg-muted/40 px-3 py-2 text-[12px]">
                <dt className="text-muted-foreground">{zh ? "流水原文" : "Statement"}</dt><dd className="break-all">{r.statement}</dd>
                <dt className="text-muted-foreground">{zh ? "账户" : "Account"}</dt><dd>{r.account}</dd>
                <dt className="text-muted-foreground">{zh ? "日期" : "Date"}</dt><dd>{day(r.date)}</dd>
                <dt className="text-muted-foreground">{zh ? "类别" : "Category"}</dt><dd>{catName(r)}</dd>
                {r.cents > 0 && <><dt className="text-muted-foreground">{zh ? "说明" : "Note"}</dt><dd>{zh ? "退款，已从总额里扣掉" : "A refund, netted against the total"}</dd></>}
              </dl>
            )}
          </li>
        ))}
      </ul>
      <div className="mt-2 flex items-center justify-between text-xs text-muted-foreground">
        <span>{cat ? `${cat} · ` : ""}{zh ? `${rows.length} 笔，合计 ` : `${rows.length} transactions, `}<b className="tnum font-medium text-foreground">{money(total, cur, true)}</b>{c.count > c.rows.length ? (zh ? `（只显示最大的 ${c.rows.length} 笔）` : ` (largest ${c.rows.length} shown)`) : ""}</span>
        {rows.length > 8 && <button type="button" className="font-medium text-positive hover:underline" onClick={() => setAll(!all)}>{all ? (zh ? "收起" : "Show fewer") : (zh ? `显示全部 ${rows.length} 笔` : `Show all ${rows.length}`)}</button>}
      </div>
    </div>
  );
}

function Meter({ c, live, zh }: { c: Extract<Card, { type: "meter" }>; live: boolean; zh: boolean }) {
  const pct = (v: number) => `${Math.max(0, Math.min(1, v / c.max)) * 100}%`;
  const now = c.after ?? c.before;
  const tone = now < c.marks[0] ? "bg-warning" : now < c.marks[1] ? "bg-foreground/60" : "bg-positive";
  return (
    <div>
      <p className="tnum text-[30px] font-light leading-none tracking-[-0.03em]">
        {c.after !== null && c.after !== c.before ? <><span className="text-muted-foreground">{c.before}</span> → {c.after}</> : c.before}
        <span className="ml-1.5 font-sans text-sm text-muted-foreground">{zh && c.unit_zh ? c.unit_zh : c.unit}</span>
      </p>
      <div className="relative mt-4 h-2.5 rounded-full bg-muted dark:bg-white/10">
        <motion.div initial={live ? { width: 0 } : false} animate={{ width: pct(now) }} transition={{ delay: live ? 0.3 : 0, duration: 0.9, ease: EASE_OUT }}
          className={cn("h-full rounded-full", tone)} />
        {c.after !== null && c.after !== c.before && <span className="absolute top-0 h-full rounded-r-full bg-foreground/10 dark:bg-white/10" style={{ left: pct(c.after), width: `calc(${pct(c.before)} - ${pct(c.after)})` }} />}
        {c.marks.map((m) => <span key={m} className="absolute -top-1 h-4.5 w-px bg-foreground/30 dark:bg-white/30" style={{ left: pct(m) }} />)}
      </div>
      <div className="relative mt-1.5 h-4 text-[10.5px] text-muted-foreground">
        {c.marks.map((m, i) => <span key={m} className="absolute -translate-x-1/2" style={{ left: pct(m) }}>{i === 0 ? (zh ? `${m} 至少` : `${m} min`) : (zh ? `${m} 稳` : `${m} solid`)}</span>)}
        <span className="absolute right-0">{c.max}+</span>
      </div>
    </div>
  );
}

/* The income split reads like Months' "where every dollar went" (2026-12-03): slate for what had to be spent,
   lighter slate for the rest, the one blue for what was kept, so the same three parts look the same everywhere
   and nothing is green (owner: the green text "不太符合"). A fourth part, if any, takes the data cyan. */
const SPLIT = ["bg-[var(--ink-2)]", "bg-[var(--ink-3)]", "bg-[var(--acc)]", "bg-[var(--chart-2)]"];
function Split({ c, cur, live, zh }: { c: Extract<Card, { type: "split" }>; cur: string; live: boolean; zh: boolean }) {
  const sum = Math.max(c.parts.reduce((s, p) => s + Math.max(0, p.cents), 0), c.total, 1);
  return (
    <div>
      <p className="tnum text-[30px] font-light leading-none tracking-[-0.03em]">{money(c.total, cur)}<span className="ml-1.5 font-sans text-sm text-muted-foreground">{zh ? "总收入" : "total income"}</span></p>
      <div className="mt-4 flex h-3 overflow-hidden rounded-full bg-[var(--recessed)]">
        {c.parts.map((p, i) => (
          <motion.div key={p.label} initial={live ? { width: 0 } : false} animate={{ width: `${(Math.max(0, p.cents) / sum) * 100}%` }}
            transition={{ delay: live ? 0.3 + i * 0.12 : 0, duration: 0.7, ease: EASE_OUT }} className={cn("h-full border-r-2 border-card last:border-r-0", SPLIT[i])} />
        ))}
      </div>
      <ul className="mt-3 space-y-1.5 text-[13px]">
        {c.parts.map((p, i) => (
          <li key={p.label} className="flex items-center gap-2">
            <span className={cn("size-2 rounded-full", SPLIT[i])} /><span className="text-muted-foreground">{zh && p.label_zh ? p.label_zh : p.label}</span>
            <span className="tnum ml-auto font-medium">{money(p.cents, cur)}</span>
            <span className="tnum w-10 text-right text-muted-foreground">{c.total > 0 ? Math.round((p.cents / c.total) * 100) : 0}%</span>
          </li>
        ))}
      </ul>
      {c.note && <p className="mt-2 text-[11px] text-warning">{zh && c.note_zh ? c.note_zh : c.note}</p>}
    </div>
  );
}

function Timeline({ c, cur }: { c: Extract<Card, { type: "timeline" }>; cur: string }) {
  return (
    <ol className="relative space-y-3 before:absolute before:bottom-2 before:left-[9px] before:top-2 before:w-px before:bg-foreground/15 dark:before:bg-white/10">
      {c.rows.map((r, i) => (
        <li key={r.label + r.date + i} className="relative flex items-center gap-3 pl-0">
          <MerchantLogo name={r.label} logo={r.logo} size="sm" className="relative z-10 size-5 ring-2 ring-card" />
          <span className="w-14 shrink-0 text-xs text-muted-foreground">{day(r.date, false)}</span>
          <span className="min-w-0 flex-1 truncate text-[13px]">{pretty(r.label)}</span>
          <span className="tnum text-[13px] font-medium">{money(r.cents, cur, true)}</span>
        </li>
      ))}
    </ol>
  );
}

function Trend({ c, cur, live }: { c: Extract<Card, { type: "trend" }>; cur: string; live: boolean }) {
  const max = Math.max(...c.rows.map((r) => Math.abs(r.cents)), 1);
  const neg = c.rows.some((r) => r.cents < 0);
  return (
    <div>
      <div className="flex h-28 gap-2">
        {c.rows.map((r, i) => {
          const h = Math.max(3, (Math.abs(r.cents) / max) * 100);
          const last = i === c.rows.length - 1;
          return neg ? (
            <div key={r.label} className="flex h-full flex-1 flex-col">
              <div className="flex flex-1 items-end">{r.cents >= 0 && <Bar i={i} h={h} live={live} partial={r.partial} last={last} up />}</div>
              <div className="flex flex-1 items-start border-t border-border dark:border-white/15">{r.cents < 0 && <Bar i={i} h={h} live={live} partial={r.partial} last={false} up={false} />}</div>
            </div>
          ) : (
            <div key={r.label} className="flex h-full flex-1 items-end"><Bar i={i} h={h} live={live} partial={r.partial} last={last} up /></div>
          );
        })}
      </div>
      <div className="mt-2 flex gap-2">
        {c.rows.map((r) => (
          <div key={r.label} className="flex-1 text-center">
            <p className="text-[10.5px] text-muted-foreground">{/^\d{4}-\d{2}$/.test(r.label) ? month(r.label) : r.label}{r.partial ? "*" : ""}</p>
            <p className={cn("tnum text-[11px] font-medium", r.cents < 0 && "text-destructive")}>{compact(r.cents, cur)}</p>
          </div>
        ))}
      </div>
      {c.rows.some((r) => r.partial) && <p className="mt-1.5 text-[10.5px] text-muted-foreground">* so far this month</p>}
    </div>
  );
}

function Bar({ i, h, live, partial, last, up }: { i: number; h: number; live: boolean; partial?: boolean; last: boolean; up: boolean }) {
  return (
    <motion.div initial={live ? { scaleY: 0 } : false} animate={{ scaleY: 1 }} transition={{ delay: live ? 0.2 + i * 0.06 : 0, duration: 0.6, ease: EASE_OUT }}
      style={{ height: `${h}%`, transformOrigin: up ? "bottom" : "top" }}
      className={cn("w-full", up ? "rounded-t-md" : "rounded-b-md", !up ? "bg-negative/70" : last ? "bg-[var(--acc)]" : "bg-[var(--acc)]/30", partial && "hatch-partial")} />
  );
}

/** The what-if chart: two lines on the same axes — today's rhythm versus the change — over 24 months. */
function Projection({ c, cur, zh, live }: { c: Extract<Card, { type: "projection" }>; cur: string; zh: boolean; live: boolean }) {
  const zhWords = { base: "保持现状", scen: "改变之后", now: "现在" };
  const enWords = { base: "as things are", scen: "with the change", now: "now" };
  const w = zh ? zhWords : enWords;
  const all = [...c.baseline, ...c.scenario].map((r) => r.cash_cents);
  const max = Math.max(...all, 1);
  const min = Math.min(...all, 0);
  const span = Math.max(max - min, 1);
  const W = 560, H = 150, pad = 6;
  const x = (m: number) => pad + ((m - 1) / 23) * (W - pad * 2);
  const y = (v: number) => H - pad - ((v - min) / span) * (H - pad * 2);
  const path = (rows: { month: number; cash_cents: number }[]) =>
    rows.map((r, i) => `${i === 0 ? "M" : "L"}${x(r.month).toFixed(1)},${y(r.cash_cents).toFixed(1)}`).join(" ");
  const endBase = c.baseline[c.baseline.length - 1];
  const endScen = c.scenario[c.scenario.length - 1];
  const zero = y(0);
  return (
    <div>
      <svg viewBox={`0 0 ${W} ${H}`} className="w-full" role="img" aria-label={c.title}>
        {min < 0 && <line x1={pad} x2={W - pad} y1={zero} y2={zero} stroke="var(--destructive)" strokeOpacity="0.4" strokeDasharray="4 4" />}
        <motion.path d={path(c.baseline)} fill="none" stroke="var(--muted-foreground)" strokeWidth="1.6" strokeDasharray="5 4" strokeOpacity="0.75"
          initial={live ? { pathLength: 0 } : false} animate={{ pathLength: 1 }} transition={{ duration: 1.1, ease: "easeOut" }} />
        <motion.path d={path(c.scenario)} fill="none" stroke="var(--foreground)" strokeWidth="2.4" strokeLinecap="round"
          initial={live ? { pathLength: 0 } : false} animate={{ pathLength: 1 }} transition={{ duration: 1.1, ease: "easeOut", delay: 0.15 }} />
      </svg>
      <div className="mt-2 flex flex-wrap items-center gap-x-5 gap-y-1 text-[11.5px]">
        <span className="inline-flex items-center gap-1.5 text-muted-foreground">
          <span className="inline-block h-0 w-5 border-t-2 border-dashed border-muted-foreground/70" />{w.base}
          <span className="tnum font-medium text-foreground">{compact(endBase.cash_cents, cur)}</span>
        </span>
        <span className="inline-flex items-center gap-1.5 text-muted-foreground">
          <span className="inline-block h-0.5 w-5 rounded bg-foreground" />{w.scen}
          <span className="tnum font-medium text-foreground">{compact(endScen.cash_cents, cur)}</span>
        </span>
        <span className="ml-auto text-muted-foreground">24 {zh ? "个月" : "months"}</span>
      </div>
    </div>
  );
}

