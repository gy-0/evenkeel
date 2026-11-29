import { useEffect, useRef, useState } from "react";
import { motion } from "motion/react";
import type { Copy } from "@/copy";
import { cn } from "@/lib/utils";

/**
 * The one "safe to spend" formula, in integer cents:
 *   safe = cash − bills before next income − tax set aside − cushion
 * Tax is only set aside for people who pay their own (income since the last payment × rate).
 * The landing hero and the calculator both call this, so the page can never show two answers.
 */
export type SafeInput = { cashCents: number; billsCents: number; essentialsCents: number; cushionMonths: number; taxRatePct: number; incomeSinceCents: number; days: number };
export type SafeResult = { taxCents: number; cushionCents: number; rawCents: number; safeCents: number; shortCents: number; perDayCents: number };

export function safeToSpend(x: SafeInput): SafeResult {
  const int = (n: number) => Math.max(0, Math.trunc(n));
  const cash = int(x.cashCents), bills = int(x.billsCents), essentials = int(x.essentialsCents);
  const rate = Math.min(100, int(x.taxRatePct)), months = Math.min(6, int(x.cushionMonths)), days = Math.max(1, int(x.days));
  // Integer half-up rounding of income × rate / 100, so the tax line is always whole cents.
  const taxCents = Math.floor((int(x.incomeSinceCents) * rate + 50) / 100);
  const cushionCents = essentials * months;
  const rawCents = cash - bills - taxCents - cushionCents;
  const safeCents = Math.max(0, rawCents);
  return { taxCents, cushionCents, rawCents, safeCents, shortCents: Math.max(0, -rawCents), perDayCents: Math.floor(safeCents / days) };
}

/** Whole dollars for headlines, dollars and cents for the ledger lines. */
export const dollars = (cents: number) => (cents < 0 ? "−" : "") + "$" + Math.floor(Math.abs(cents) / 100).toLocaleString("en-US");
export const exact = (cents: number) => (cents < 0 ? "−" : "") + "$" + (Math.abs(cents) / 100).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });

const grouped = (n: number) => Math.round(n).toLocaleString("en-US");

/** Money inputs are formatted when resting; while editing, punctuation is ignored and the text is never rewritten underneath the caret. */
function NumberField({ label, value, onChange, prefix = "$", suffix, max = 999_999_999, className }: {
  label: string; value: number; onChange: (n: number) => void; prefix?: string; suffix?: string; max?: number; className?: string;
}) {
  const input = useRef<HTMLInputElement>(null);
  useEffect(() => {
    if (input.current && document.activeElement !== input.current) input.current.value = grouped(value);
  }, [value]);
  return (
    <label className={cn("block text-sm", className)}>
      {/* two lines reserved whether or not the label wraps: side-by-side fields with unequal labels used
          to push their inputs out of alignment, and the grid read as broken rather than dense */}
      <span className="block min-h-10 text-muted-foreground">{label}</span>
      <div className="mt-1 flex items-center rounded-xl border border-input bg-card px-3 shadow-[0_1px_2px_oklch(0.2_0.006_70/0.05)] transition-[border-color,box-shadow] focus-within:border-foreground focus-within:ring-[3px] focus-within:ring-foreground/10">
        {prefix && <span className="text-muted-foreground/70">{prefix}</span>}
        <input ref={input} aria-label={label} type="text" inputMode="numeric" autoComplete="off" defaultValue={grouped(value)}
          onChange={(e) => onChange(Math.min(max, Number(e.target.value.replace(/[^0-9]/g, "").slice(0, 9) || 0)))}
          onBlur={(e) => { e.currentTarget.value = grouped(value); }}
          className="tnum h-10 w-full min-w-0 bg-transparent px-1.5 text-base outline-none sm:text-[15px]" />
        {suffix && <span className="shrink-0 text-muted-foreground/70">{suffix}</span>}
      </div>
    </label>
  );
}

/** "How much is safe to spend?" — the product's own formula on numbers you type in. Nothing is sent anywhere. */
export default function SafeCalculator({ c, onCta, ctaLabel, heading }: { c: Copy["calc"]; onCta: () => void; ctaLabel: string; heading?: React.ReactNode }) {
  const [cash, setCash] = useState(9400);
  const [bills, setBills] = useState(1850);
  const [essentials, setEssentials] = useState(2600);
  const [months, setMonths] = useState(1);
  const [days, setDays] = useState(14);
  const [ownTax, setOwnTax] = useState(false);
  const [rate, setRate] = useState(25);
  const [income, setIncome] = useState(12000);
  const r = safeToSpend({
    cashCents: cash * 100, billsCents: bills * 100, essentialsCents: essentials * 100, cushionMonths: months,
    taxRatePct: ownTax ? rate : 0, incomeSinceCents: ownTax ? income * 100 : 0, days,
  });
  const lines: [string, number, string][] = [
    [c.lCash, cash * 100, "bg-foreground"],
    [c.lBills, -bills * 100, "bg-foreground/50"],
    ...(ownTax ? [[c.lTax, -r.taxCents, "bg-foreground/30"] as [string, number, string]] : []),
    [c.lCushion(months), -r.cushionCents, "bg-foreground/15"],
  ];
  return (
    <div className="grid gap-6 lg:grid-cols-[1fr_1.05fr] lg:items-end lg:gap-10">
      <div>
      {heading}
      <div className="grid grid-cols-2 items-end gap-x-3 gap-y-3">
        <NumberField className="col-span-2" label={c.cash} value={cash} onChange={setCash} />
        <NumberField label={c.bills} value={bills} onChange={setBills} />
        <NumberField label={c.essentials} value={essentials} onChange={setEssentials} />
        <div className="text-sm">
          <span id="cushion-label" className="text-muted-foreground">{c.cushion}</span>
          <div role="radiogroup" aria-labelledby="cushion-label" className="mt-1 grid h-10 grid-cols-3 rounded-xl bg-muted p-1">
            {[1, 2, 3].map((m) => (
              <button key={m} type="button" role="radio" aria-checked={months === m} onClick={() => setMonths(m)}
                className={cn("rounded-lg text-[13px] font-medium transition-colors", months === m ? "bg-card text-foreground shadow-[0_0_0_1px_var(--border),0_1px_2px_oklch(0.2_0.006_70/0.08)]" : "text-muted-foreground hover:text-foreground")}>
                {m}
              </button>
            ))}
          </div>
        </div>
        <NumberField label={c.days} value={days} onChange={(n) => setDays(n)} prefix="" suffix={c.daysUnit} max={365} />
        <label className="col-span-2 mt-1 flex cursor-pointer items-center gap-2.5 text-sm">
          <input type="checkbox" className="size-4 shrink-0 accent-[oklch(0.2_0.006_70)]" checked={ownTax} onChange={(e) => setOwnTax(e.target.checked)} />
          <span className="font-medium text-foreground">{c.ownTax}</span>
          <span className="truncate text-muted-foreground/70">{c.ownTaxHint}</span>
        </label>
        {ownTax && (
          <>
            <NumberField label={c.rate} value={rate} onChange={setRate} prefix="" suffix="%" max={100} />
            <NumberField label={c.income} value={income} onChange={setIncome} />
          </>
        )}
      </div>
      </div>

      <div className="surface flex flex-col p-6 sm:p-7" aria-live="polite" data-testid="calc-result">
        <p className="text-sm text-muted-foreground">{c.result}</p>
        <motion.p key={r.safeCents} initial={{ opacity: 0.4, y: 4 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.3 }}
          className={cn("figure mt-1 text-[56px]", r.safeCents > 0 ? "text-foreground" : "text-muted-foreground")} data-cents={r.safeCents}>{dollars(r.safeCents)}</motion.p>
        <p className="mt-2 text-[15px] text-muted-foreground">
          {r.shortCents > 0 ? c.short(dollars(r.shortCents)) : c.perDay(dollars(r.perDayCents), days)}
        </p>
        <dl className="mt-5 space-y-2 border-t border-border pt-4 text-sm">
          {lines.map(([label, cents, dot]) => (
            <div key={label} className="flex items-center gap-2.5">
              <span className={cn("size-2 shrink-0 rounded-full", dot)} />
              <dt className="flex-1 text-muted-foreground">{label}</dt>
              <dd className="tnum font-medium" data-cents={cents}>{cents < 0 ? "− " + exact(-cents) : exact(cents)}</dd>
            </div>
          ))}
          <div className="flex items-center gap-2.5 border-t border-border pt-2">
            <span className="size-2 shrink-0 rounded-full bg-foreground" />
            <dt className="flex-1 font-medium">{c.lSafe}</dt>
            <dd className="tnum font-semibold text-foreground" data-testid="calc-exact" data-cents={r.rawCents}>{r.rawCents < 0 ? "− " + exact(-r.rawCents) : exact(r.rawCents)}</dd>
          </div>
        </dl>
        <div className="mt-auto flex flex-wrap items-center justify-between gap-3 pt-5">
          <p className="text-xs leading-relaxed text-muted-foreground">{c.private}</p>
          <button type="button" onClick={onCta} className="press ink-btn shrink-0 rounded-full px-4 py-2 text-sm font-medium">{ctaLabel}</button>
        </div>
      </div>
    </div>
  );
}
