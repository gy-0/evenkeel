import { motion } from "motion/react";
import { useMemo, useState } from "react";
import { ChevronDown, Lightbulb } from "lucide-react";
import MerchantLogo from "./MerchantLogo";
import { day, money, month, pretty } from "@/format";
import { cn } from "@/lib/utils";
import { getAppLang } from "@/i18n";
import { zhMeterMark, zhWidget } from "@/widget-zh";

/** The fixed visual templates Ask can answer with. The server fills the numbers; the model only picks which to show. */
type Zh = { title_zh?: string; note_zh?: string };
export type TxnRow = { id: string; date: string; label: string; statement: string; category: string; category_zh?: string; account: string; cents: number; logo?: string | null };
export type Card = (
  | { id: string; type: "bars"; title: string; note?: string; rows: { label: string; label_zh?: string; cents: number; highlight?: boolean; muted?: boolean; mark_cents?: number | null; logo?: string | null }[] }
  | { id: string; type: "meter"; title: string; before: number; after: number | null; max: number; marks: number[]; unit: string }
  | { id: string; type: "split"; title: string; total: number; note?: string; parts: { label: string; cents: number }[] }
  | { id: string; type: "timeline"; title: string; rows: { date: string; label: string; cents: number; logo?: string | null }[] }
  | { id: string; type: "trend"; title: string; rows: { label: string; cents: number; partial?: boolean }[] }
  | { id: string; type: "txns"; title: string; rows: TxnRow[]; count: number }
) & Zh;

const ease = [0.25, 1, 0.5, 1] as const;
const grow = (i: number, live: boolean) => ({ initial: live ? { scaleX: 0 } : false, animate: { scaleX: 1 }, transition: { delay: live ? 0.15 + i * 0.07 : 0, duration: 0.7, ease } });

export default function AnswerCards({ cards, cur, live }: { cards: Card[]; cur: string; live: boolean }) {
  const zh = getAppLang() === "zh";
  if (!cards.length) return null;
  const t = (x: string) => (zh ? zhWidget(x) : x);
  return (
    <div className={cn("mt-4 grid gap-3", cards.length > 1 && "sm:grid-cols-2")}>
      {cards.map((c, i) => (
        <motion.section key={c.id} initial={live ? { opacity: 0, y: 10 } : false} animate={{ opacity: 1, y: 0 }} transition={{ delay: live ? 0.35 + i * 0.12 : 0, duration: 0.45, ease }}
          className={cn("answer-card rounded-xl border bg-card p-4 shadow-[0_1px_2px_rgba(10,37,64,0.04)]", ((cards.length % 2 === 1 && i === cards.length - 1 && cards.length > 1) || cards.some((x) => x.type === "txns")) && "sm:col-span-2")}>
          <h4 className="mb-3 text-xs font-semibold text-muted-foreground">{zh && c.title_zh ? c.title_zh : t(c.title)}</h4>
          {c.type === "bars" && <Bars c={c} cur={cur} live={live} t={t} zh={zh} />}
          {c.type === "meter" && <Meter c={c} live={live} zh={zh} />}
          {c.type === "split" && <Split c={c} cur={cur} live={live} t={t} />}
          {c.type === "timeline" && <Timeline c={c} cur={cur} />}
          {c.type === "trend" && <Trend c={c} cur={cur} live={live} />}
          {c.type === "txns" && <Txns c={c} cur={cur} zh={zh} />}
        </motion.section>
      ))}
    </div>
  );
}

export function Tip({ text }: { text: string }) {
  return (
    <div className="mt-3 flex gap-3 rounded-xl border border-emerald-200/70 bg-emerald-50/60 px-4 py-3 text-sm text-emerald-950 dark:border-emerald-400/20 dark:bg-emerald-400/10 dark:text-emerald-100">
      <Lightbulb className="mt-0.5 size-4 shrink-0 text-emerald-600 dark:text-emerald-400" />
      <p>{text}</p>
    </div>
  );
}

function Bars({ c, cur, live, t, zh }: { c: Extract<Card, { type: "bars" }>; cur: string; live: boolean; t: (x: string) => string; zh: boolean }) {
  const max = Math.max(...c.rows.map((r) => Math.max(Math.abs(r.cents), r.mark_cents ?? 0)), 1);
  return (
    <div className="space-y-2.5">
      {c.rows.map((r, i) => (
        <div key={r.label + i}>
          <div className="mb-1 flex items-center justify-between gap-3 text-[13px]">
            <span className={cn("flex min-w-0 items-center gap-2 truncate", r.highlight ? "font-medium" : "text-muted-foreground")}>
              {r.logo !== undefined && <MerchantLogo name={r.label} logo={r.logo} size="sm" className="size-5" />}{zh && r.label_zh ? r.label_zh : pretty(t(r.label))}
            </span>
            <span className={cn("tnum shrink-0", r.highlight ? "font-semibold" : "text-muted-foreground")}>{money(r.cents, cur, true)}</span>
          </div>
          <div className="relative h-2 rounded-full bg-[#eef2f6] dark:bg-white/10">
            <motion.div {...grow(i, live)} style={{ width: `${(Math.abs(r.cents) / max) * 100}%`, transformOrigin: "left" }}
              className={cn("h-full rounded-full", r.highlight ? "bg-emerald-500" : r.muted ? "bg-[#cfd8e3] dark:bg-white/20" : "bg-[#0a2540]/70 dark:bg-slate-300/45")} />
            {r.mark_cents ? <span className="absolute -top-0.5 h-3 w-0.5 rounded bg-[#0a2540] dark:bg-white/50" style={{ left: `${(r.mark_cents / max) * 100}%` }} title="A usual month" /> : null}
          </div>
        </div>
      ))}
      {c.note && <p className="pt-1 text-[11px] text-muted-foreground">{zh && c.note_zh ? c.note_zh : t(c.note)}</p>}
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
  const chip = (on: boolean) => cn("shrink-0 whitespace-nowrap rounded-full border px-2.5 py-1 text-xs transition-colors", on ? "border-[#0a2540] bg-[#0a2540] text-white dark:border-white dark:bg-white dark:text-[#0a2540]" : "text-muted-foreground hover:text-foreground");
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
              <span className={cn("tnum shrink-0 whitespace-nowrap", r.cents > 0 ? "text-emerald-600" : "")}>{r.cents > 0 ? "+" : ""}{money(Math.abs(r.cents), cur, true)}</span>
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
        {rows.length > 8 && <button type="button" className="font-medium text-emerald-700 hover:underline dark:text-emerald-400" onClick={() => setAll(!all)}>{all ? (zh ? "收起" : "Show fewer") : (zh ? `显示全部 ${rows.length} 笔` : `Show all ${rows.length}`)}</button>}
      </div>
    </div>
  );
}

function Meter({ c, live, zh }: { c: Extract<Card, { type: "meter" }>; live: boolean; zh: boolean }) {
  const pct = (v: number) => `${Math.max(0, Math.min(1, v / c.max)) * 100}%`;
  const now = c.after ?? c.before;
  const tone = now < c.marks[0] ? "bg-amber-400" : now < c.marks[1] ? "bg-sky-400" : "bg-emerald-500";
  return (
    <div>
      <p className="font-display text-3xl leading-none">
        {c.after !== null && c.after !== c.before ? <><span className="text-muted-foreground">{c.before}</span> → {c.after}</> : c.before}
        <span className="ml-1.5 font-sans text-sm text-muted-foreground">{zh ? zhWidget(c.unit) : c.unit}</span>
      </p>
      <div className="relative mt-4 h-2.5 rounded-full bg-[#eef2f6] dark:bg-white/10">
        <motion.div initial={live ? { width: 0 } : false} animate={{ width: pct(now) }} transition={{ delay: live ? 0.3 : 0, duration: 0.9, ease }}
          className={cn("h-full rounded-full", tone)} />
        {c.after !== null && c.after !== c.before && <span className="absolute top-0 h-full rounded-r-full bg-[#0a2540]/10 dark:bg-white/10" style={{ left: pct(c.after), width: `calc(${pct(c.before)} - ${pct(c.after)})` }} />}
        {c.marks.map((m) => <span key={m} className="absolute -top-1 h-4.5 w-px bg-[#0a2540]/30 dark:bg-white/30" style={{ left: pct(m) }} />)}
      </div>
      <div className="relative mt-1.5 h-4 text-[10.5px] text-muted-foreground">
        {c.marks.map((m, i) => <span key={m} className="absolute -translate-x-1/2" style={{ left: pct(m) }}>{zh ? zhMeterMark(m, i === 0) : i === 0 ? `${m} min` : `${m} solid`}</span>)}
        <span className="absolute right-0">{c.max}+</span>
      </div>
    </div>
  );
}

const SPLIT = ["bg-[#0a2540] dark:bg-slate-300/75", "bg-teal-400 dark:bg-teal-300/75", "bg-emerald-500 dark:bg-emerald-400", "bg-slate-400 dark:bg-slate-500"];
function Split({ c, cur, live, t }: { c: Extract<Card, { type: "split" }>; cur: string; live: boolean; t: (x: string) => string }) {
  const sum = Math.max(c.parts.reduce((s, p) => s + Math.max(0, p.cents), 0), c.total, 1);
  return (
    <div>
      <p className="tnum font-display text-3xl leading-none">{money(c.total, cur)}<span className="ml-1.5 font-sans text-sm text-muted-foreground">{t("total income")}</span></p>
      <div className="mt-4 flex h-3 overflow-hidden rounded-full bg-[#eef2f6] dark:bg-white/10">
        {c.parts.map((p, i) => (
          <motion.div key={p.label} initial={live ? { width: 0 } : false} animate={{ width: `${(Math.max(0, p.cents) / sum) * 100}%` }}
            transition={{ delay: live ? 0.3 + i * 0.12 : 0, duration: 0.7, ease }} className={cn("h-full border-r-2 border-card last:border-r-0", SPLIT[i])} />
        ))}
      </div>
      <ul className="mt-3 space-y-1.5 text-[13px]">
        {c.parts.map((p, i) => (
          <li key={p.label} className="flex items-center gap-2">
            <span className={cn("size-2 rounded-full", SPLIT[i])} /><span className="text-muted-foreground">{t(p.label)}</span>
            <span className="tnum ml-auto font-medium">{money(p.cents, cur)}</span>
            <span className="tnum w-10 text-right text-muted-foreground">{c.total > 0 ? Math.round((p.cents / c.total) * 100) : 0}%</span>
          </li>
        ))}
      </ul>
      {c.note && <p className="mt-2 text-[11px] text-amber-700 dark:text-amber-300">{t(c.note)}</p>}
    </div>
  );
}

function Timeline({ c, cur }: { c: Extract<Card, { type: "timeline" }>; cur: string }) {
  return (
    <ol className="relative space-y-3 before:absolute before:bottom-2 before:left-[9px] before:top-2 before:w-px before:bg-[#e3e8ee] dark:before:bg-white/10">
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
              <div className="flex flex-1 items-start border-t border-[#cfd8e3] dark:border-white/15">{r.cents < 0 && <Bar i={i} h={h} live={live} partial={r.partial} last={false} up={false} />}</div>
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
            <p className={cn("tnum text-[11px] font-medium", r.cents < 0 && "text-destructive")}>{compactMoney(r.cents, cur)}</p>
          </div>
        ))}
      </div>
      {c.rows.some((r) => r.partial) && <p className="mt-1.5 text-[10.5px] text-muted-foreground">* so far this month</p>}
    </div>
  );
}

function Bar({ i, h, live, partial, last, up }: { i: number; h: number; live: boolean; partial?: boolean; last: boolean; up: boolean }) {
  return (
    <motion.div initial={live ? { scaleY: 0 } : false} animate={{ scaleY: 1 }} transition={{ delay: live ? 0.2 + i * 0.06 : 0, duration: 0.6, ease }}
      style={{ height: `${h}%`, transformOrigin: up ? "bottom" : "top" }}
      className={cn("w-full", up ? "rounded-t-md" : "rounded-b-md", !up ? "bg-rose-400/80" : last ? "bg-emerald-500" : "bg-[#0a2540]/70 dark:bg-slate-300/45", partial && "opacity-60")} />
  );
}

function compactMoney(cents: number, cur: string) {
  const v = Math.abs(cents) / 100, sign = cents < 0 ? "−" : "";
  const sym = cur === "CAD" ? "C$" : "$";
  return sign + sym + (v >= 1000 ? `${(v / 1000).toFixed(v >= 10000 ? 0 : 1)}k` : Math.round(v).toString());
}
