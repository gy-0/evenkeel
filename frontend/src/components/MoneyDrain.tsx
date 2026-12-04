import { useMemo } from "react";
import { motion } from "motion/react";
import { Landmark, Percent, Repeat2 } from "lucide-react";
import type { SilentLeak } from "@/api";
import { money } from "@/format";
import { useAppLang } from "@/i18n";
import { EASE_OUT } from "@/lib/motion";

// Semantic airy-FinTech tones so each leak type is immediately distinguishable without monochrome bar fatigue.
const KIND_META = {
  interest: { icon: Percent, color: "var(--warning)" },
  price_up: { icon: Repeat2, color: "var(--acc)" },
  fees: { icon: Landmark, color: "var(--destructive)" },
} as const;

type Kind = keyof typeof KIND_META;
const KIND_ORDER: Kind[] = ["interest", "price_up", "fees"];

// Below a dollar a day, say it in cents: "$0/day" would erase a real leak.
const dailyRate = (yearly: number, yearLen: number, currency: string, zh: boolean) => {
  const cents = yearly / yearLen;
  if (cents >= 100) return money(Math.round(cents), currency) + (zh ? "/天" : "/day");
  const c = Math.max(1, Math.round(cents));
  return (currency === "USD" ? `${c}¢` : money(c, currency)) + (zh ? "/天" : "/day");
};

// Real-world equivalences as fixed reference prices (cents), not data: the unit price is a
// cultural constant chosen once, the count is computed from the leak's cents. No LLM numbers.
const EQUIVALENTS: Record<Kind, { cents: number; en: (n: number) => string; zh: (n: number) => string }> = {
  interest: { cents: 5500, en: n => n === 1 ? "= about 1 tank of gas" : `= about ${n} tanks of gas`, zh: n => `= 约 ${n} 箱油` },
  price_up: { cents: 1550, en: n => n === 1 ? "= about 1 streaming month" : `= about ${n} months of streaming`, zh: n => `= 约 ${n} 个月流媒体` },
  fees: { cents: 525, en: n => n === 1 ? "= about 1 coffee" : `= about ${n} coffees`, zh: n => `= 约 ${n} 杯咖啡` },
};

function daysInYearOf(d: Date) {
  const y = d.getUTCFullYear();
  return Math.round((Date.UTC(y + 1, 0, 1) - Date.UTC(y, 0, 1)) / 864e5);
}

export default function MoneyDrain({ leaks, currency, asOf }: { leaks: { total_yearly_cents: number; items: SilentLeak[] }; currency: string; asOf: string }) {
  const [lang] = useAppLang();
  const zh = lang === "zh";
  const today = useMemo(() => new Date(asOf + "T12:00:00Z"), [asOf]);
  const yearLen = useMemo(() => daysInYearOf(today), [today]);
  // Day-of-year is 1-based (Jan 1 = 1). Leak totals are annualised estimates, so the daily
  // drip is derived here by uniform distribution — the same simplification the estimate itself makes.
  const dayOfYear = useMemo(() => {
    const start = Date.UTC(today.getUTCFullYear(), 0, 1);
    return Math.min(yearLen, Math.round((today.getTime() - start) / 864e5) + 1);
  }, [today, yearLen]);
  const elapsedRatio = dayOfYear / yearLen;

  const rows = useMemo(() => {
    const byKind = new Map<Kind, number>();
    for (const item of leaks.items) byKind.set(item.kind, (byKind.get(item.kind) ?? 0) + item.yearly_cents);
    return KIND_ORDER.map(kind => ({ kind, yearly: byKind.get(kind) ?? 0 })).filter(r => r.yearly > 0);
  }, [leaks.items]);

  const monthEnds = useMemo(() => {
    const y = today.getUTCFullYear();
    const out: { at: number; label: string }[] = [];
    for (let m = 0; m < 12; m++) {
      const endDay = Math.round((Date.UTC(y, m + 1, 1) - Date.UTC(y, 0, 1)) / 864e5);
      const label = new Date(Date.UTC(y, m, 1)).toLocaleDateString(zh ? "zh-CN" : "en-US", { month: "short", timeZone: "UTC" });
      out.push({ at: endDay / yearLen, label });
    }
    return out;
  }, [today, yearLen, zh]);

  if (!rows.length) return null;
  const totalDaily = leaks.total_yearly_cents / yearLen;
  const leakedToDate = Math.round(totalDaily * dayOfYear);

  return (
    <section aria-label={zh ? "渗漏的时间线" : "The leak over the year"} className="border-t px-5 py-5 sm:px-6" data-testid="money-drain">
      {/* Combined bar: the three kinds summed, solid for the part of the year already gone. */}
      <div className="flex items-baseline justify-between gap-3">
        <p className="text-[13px] font-medium">{zh ? "每天漏" : "Each day"} <span className="tnum">{money(Math.round(totalDaily), currency)}</span>
          <span className="ml-2 text-muted-foreground font-normal">{zh ? `今年至今已漏 ${money(leakedToDate, currency)}` : `${money(leakedToDate, currency)} gone so far this year`}</span></p>
        <p className="tnum text-[12px] text-muted-foreground">{zh ? "全年" : "Full year"}</p>
      </div>
      <div className="mt-2 flex h-3 gap-0.5 overflow-hidden rounded-full" role="img" aria-label={zh ? `三种渗漏合计，实心是今年已经漏掉的` : "All three leaks combined; solid is what has already leaked"}>
        {(() => {
          // The top bar divides elapsed-vs-to-come inside each kind's share; kinds share the bar by yearly weight.
          const total = rows.reduce((s, r) => s + r.yearly, 0);
          return rows.map(r => {
            const w = (r.yearly / total) * 100;
            return (
              <span key={r.kind} className="relative h-full" style={{ width: `${w}%` }}>
                <span className="absolute inset-0 block opacity-[0.16]" style={{ background: KIND_META[r.kind].color }} />
                <motion.span className="absolute inset-y-0 left-0 block" initial={{ scaleX: 0 }} whileInView={{ scaleX: 1 }} viewport={{ once: true }}
                  transition={{ duration: 0.8, ease: EASE_OUT }} style={{ width: `${elapsedRatio * 100}%`, transformOrigin: "left", background: KIND_META[r.kind].color }} />
              </span>
            );
          });
        })()}
      </div>

      {/* One airy stat card per leak kind instead of repetitive monochrome bars. */}
      <ul className="mt-4 grid gap-2.5 sm:grid-cols-3">
        {rows.map((r) => {
          const daily = r.yearly / yearLen;
          const gone = Math.round(daily * dayOfYear);
          const eq = EQUIVALENTS[r.kind];
          const units = Math.max(1, Math.round(r.yearly / eq.cents));
          const Icon = KIND_META[r.kind].icon;
          const label = r.kind === "interest" ? (zh ? "利息" : "Interest") : r.kind === "price_up" ? (zh ? "订阅涨价" : "Price rises") : (zh ? "银行手续费" : "Bank fees");
          return (
            <li key={r.kind} data-testid={`drain-row-${r.kind}`}
              className="rounded-2xl border border-border/70 bg-card/90 p-3.5 shadow-[var(--shadow-card)]"
              aria-label={zh ? `${label}：今年已漏 ${money(gone, currency)}，全年约 ${money(r.yearly, currency)}` : `${label}: ${money(gone, currency)} leaked so far, about ${money(r.yearly, currency)} for the year`}>
              <div className="flex items-center justify-between gap-2">
                <span className="flex items-center gap-2 text-[13px] font-medium">
                  <span className="grid size-7 place-items-center rounded-xl" style={{ background: `color-mix(in oklab, ${KIND_META[r.kind].color} 14%, transparent)`, color: KIND_META[r.kind].color }}>
                    <Icon className="size-3.5" strokeWidth={2} aria-hidden="true" />
                  </span>
                  {label}
                </span>
                <span className="tnum text-xs font-medium text-muted-foreground">{dailyRate(r.yearly, yearLen, currency, zh)}</span>
              </div>
              <p className="figure tnum mt-2.5 text-[24px] leading-none">{money(r.yearly, currency)}<span className="ml-1 font-sans text-xs font-normal tracking-normal text-muted-foreground">{zh ? "/年" : "/yr"}</span></p>
              <p className="tnum mt-1.5 text-[11.5px] text-muted-foreground">{zh ? eq.zh(units) : eq.en(units)}</p>
            </li>
          );
        })}
      </ul>

      {/* Sparse month-end axis: 365 days compressed to one line, tick at each month's end. */}
      <div className="relative mt-3 h-4" aria-hidden="true">
        <div className="absolute inset-x-0 top-0 border-t border-dashed border-foreground/20" />
        <div className="absolute top-[-3px] h-[7px] w-px bg-foreground" style={{ left: `${elapsedRatio * 100}%` }} />
        {monthEnds.map((m, i) => (
          <span key={m.label + i} className="absolute top-0 flex -translate-x-1/2 flex-col items-center" style={{ left: `${m.at * 100}%` }}>
            <span className="h-1.5 w-px bg-foreground/25" />
            {(i % 2 === 0) && <span className="mt-0.5 text-[9px] leading-none text-muted-foreground">{m.label}</span>}
          </span>
        ))}
      </div>
      <p className="mt-1 text-[11px] text-muted-foreground">{zh ? "竖线是今天；实心是今年已经漏掉的，浅色是这一年剩下的。" : "The tick is today; solid is what has already leaked, the faint part is the rest of the year."}</p>
    </section>
  );
}
