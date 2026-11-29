import { useState } from "react";
import type { Copy, Lang } from "@/copy";
import { money } from "@/format";

// Illustrations only. Each posting inherits its account's currency; there is no FX or combined total.
const banks = {
  Chase: { account: "checking", currency: "USD", cents: 428650, dot: "bg-chart-1" },
  Ally: { account: "savings", currency: "USD", cents: 810420, dot: "bg-chart-2" },
  TD: { account: "card", currency: "CAD", cents: 38275, dot: "bg-chart-3" },
} as const;
const entries = [
  { bank: "TD", label: "market", day: 18, cents: -6425 },
  { bank: "Chase", label: "pay", day: 18, cents: 185000 },
  { bank: "Chase", label: "coffee", day: 17, cents: -475 },
  { bank: "Ally", label: "interest", day: 16, cents: 1120 },
] as const;

export default function BankStatementPreview({ c, lang }: { c: Copy["preview"]; lang: Lang }) {
  const [filter, setFilter] = useState("");
  return <figure data-testid="bank-preview" className="overflow-hidden rounded-xl border border-border bg-card shadow-sm">
    <figcaption className="flex justify-between gap-4 bg-foreground px-5 py-2.5 text-sm text-background sm:px-7">
      <span className="font-medium">{c.label}</span><span>{c.date}</span>
    </figcaption>
    <div className="grid md:grid-cols-[0.92fr_1.2fr]">
      <section className="border-b border-border p-5 sm:p-7 md:border-b-0 md:border-r">
        <h2 className="font-display text-3xl">{c.accounts}</h2>
        <dl className="mt-4 divide-y divide-border">{Object.entries(banks).map(([name, b]) => <div key={name} className="flex items-center justify-between gap-4 py-3">
          <dt className="flex items-center gap-3"><i aria-hidden="true" className={`size-2.5 shrink-0 rounded-sm ${b.dot}`}/><span className="font-medium">{name}<small className="block text-xs font-normal text-muted-foreground">{c[b.account]}</small></span></dt>
          <dd className="text-right"><span className="tnum text-xl font-medium">{money(b.cents,b.currency,true)}</span><small className="block text-xs text-muted-foreground">{b.currency}</small></dd>
        </div>)}</dl>
      </section>
      <section className="p-5 sm:p-7">
        <div className="flex flex-wrap items-center justify-between gap-2"><h2 className="font-display text-3xl">{c.ledger}</h2><select aria-label={c.filter} className="min-h-9 rounded-md border border-border bg-card px-2 text-sm" value={filter} onChange={e=>setFilter(e.target.value)}><option value="">{c.all}</option>{Object.keys(banks).map(name=><option key={name}>{name}</option>)}</select></div>
        <ul aria-live="polite" className="mt-4 divide-y divide-border">{entries.filter(e=>!filter || e.bank === filter).map(e=> <li key={e.label} className="grid grid-cols-[auto_1fr_auto] items-center gap-x-3 py-2.5 sm:gap-x-5">
          <span className="tnum text-xs text-muted-foreground">{lang === "zh" ? `11/${e.day}` : `Nov ${e.day}`}</span>
          <span className="text-sm font-medium">{c[e.label]}<small className="block text-xs font-normal text-muted-foreground">{e.bank} · {banks[e.bank].currency}</small></span>
          <span className={`tnum text-sm font-medium ${e.cents > 0 ? "text-positive" : ""}`}>{e.cents > 0 ? "+" : ""}{money(e.cents,banks[e.bank].currency,true)}</span>
        </li>)}</ul>
      </section>
    </div>
    <p className="border-t border-border bg-muted/30 px-5 py-3 text-xs text-muted-foreground sm:px-7">{c.foot}</p>
  </figure>;
}
