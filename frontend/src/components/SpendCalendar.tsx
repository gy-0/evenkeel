import { useMemo } from "react";
import { motion } from "motion/react";
import { Flame, Sparkles } from "lucide-react";
import type { Overview, Txn } from "@/api";
import { txnCurrency } from "@/lib/balanceCoverage";
import { compact, day, money } from "@/format";
import { cn } from "@/lib/utils";

/**
 * Tactile 5-week spending heat calendar: sculpted elevated day tiles with sky-to-cobalt intensity,
 * zero-spend streak counter, peak day highlight, and spring tap physics.
 */
const WEEKS = 5;
const DAY_MS = 864e5;
const iso = (t: number) => new Date(t).toISOString().slice(0, 10);

function daySpend(txns: Txn[], d: Overview, neutral: (t: Txn) => boolean) {
  const by = new Map<string, number>();
  for (const t of txns) {
    if (neutral(t) || t.amount_cents >= 0 || txnCurrency(t, d) !== d.currency) continue;
    by.set(t.date, (by.get(t.date) ?? 0) - t.amount_cents);
  }
  return by;
}

export default function SpendCalendar({ d, zh, neutral, onPick, picked }: {
  d: Overview; zh: boolean; neutral: (t: Txn) => boolean; onPick: (date: string) => void; picked?: string | null;
}) {
  const { cells, max, total, zeroDays, avgDay, peakDate } = useMemo(() => {
    const spend = daySpend(d.transactions, d, neutral);
    const end = Date.parse(d.as_of + "T00:00:00Z");
    const weekday = (new Date(end).getUTCDay() + 6) % 7; // Monday = 0
    const start = end - (weekday + 7 * (WEEKS - 1)) * DAY_MS;
    const cells = Array.from({ length: WEEKS * 7 }, (_, i) => {
      const date = iso(start + i * DAY_MS);
      return { date, cents: spend.get(date) ?? 0, future: date > d.as_of };
    });
    const past = cells.filter(c => !c.future);
    const values = past.map(c => c.cents);
    const total = values.reduce((s, v) => s + v, 0);
    const max = Math.max(1, ...values);
    const zeroDays = past.filter(c => c.cents === 0).length;
    const peak = past.reduce((best, c) => (c.cents > best.cents ? c : best), past[0]);
    return { cells, max, total, zeroDays, avgDay: past.length ? Math.round(total / past.length) : 0, peakDate: peak?.cents ? peak.date : null };
  }, [d, neutral]);

  const heads = zh ? ["一", "二", "三", "四", "五", "六", "日"] : ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];

  const tileClass = (cents: number, isPeak: boolean) => {
    if (cents === 0) return "cal-heat-0";
    const ratio = Math.sqrt(cents / max);
    if (isPeak && cents > avgDay * 2) return "cal-heat-peak";
    if (ratio > 0.72) return "cal-heat-4";
    if (ratio > 0.45) return "cal-heat-3";
    if (ratio > 0.22) return "cal-heat-2";
    return "cal-heat-1";
  };

  return (
    <section className="mb-5 overflow-hidden rounded-[24px] border border-white/80 bg-card/95 shadow-[var(--shadow-card)] backdrop-blur-xl" aria-labelledby="spend-calendar-title" data-testid="spend-calendar">
      <div className="cal-head-sky flex flex-wrap items-center justify-between gap-2 border-b border-border/60 px-4 py-2.5 sm:px-5 sm:py-3.5">
        <div>
          <h2 id="spend-calendar-title" className="text-sm font-semibold tracking-[-0.01em]">{zh ? "每天花了多少" : "Spending each day"}</h2>
          <p className="tnum mt-0.5 text-xs text-muted-foreground">
            {zh ? `近 5 周共 ${money(total, d.currency, true)} · 日均 ${money(avgDay, d.currency)}` : `${money(total, d.currency, true)} over 5 weeks · ${money(avgDay, d.currency)}/day avg`}
          </p>
        </div>
        <div className="flex items-center gap-2">
          <span className="inline-flex items-center gap-1 rounded-full bg-emerald-500/10 px-2.5 py-1 text-[11px] font-medium text-emerald-700 dark:text-emerald-300">
            <Sparkles className="size-3" aria-hidden="true" />
            {zh ? `${zeroDays} 天零消费` : `${zeroDays} zero-spend days`}
          </span>
        </div>
      </div>

      <div className="p-3 sm:p-4">
        <div className="mb-1.5 grid grid-cols-7 gap-1 sm:mb-2 sm:gap-2">
          {heads.map((h, i) => (
            <span key={i} aria-hidden="true" className="text-center text-[10.5px] font-medium text-muted-foreground/80">{h}</span>
          ))}
        </div>
        <div className="grid grid-cols-7 gap-1 sm:gap-2" role="group" aria-label={zh ? "每日支出日历" : "Daily spending calendar"}>
          {cells.map(c => {
            if (c.future) return <span key={c.date} aria-hidden="true" className="h-9 rounded-xl border border-dashed border-border/60 bg-transparent sm:h-12" />;
            const isPeak = c.date === peakDate;
            const heat = tileClass(c.cents, isPeak);
            const label = zh ? `${day(c.date, false)}：花了 ${money(c.cents, d.currency)}` : `${day(c.date, false)}: ${money(c.cents, d.currency)} spent`;
            const isToday = c.date === d.as_of;
            return (
              <motion.button
                key={c.date}
                type="button"
                data-day={c.date}
                data-cents={c.cents}
                aria-label={label}
                title={label}
                aria-pressed={picked === c.date}
                disabled={c.cents === 0}
                onClick={() => onPick(c.date)}
                whileHover={c.cents > 0 ? { y: -2, scale: 1.04 } : undefined}
                whileTap={c.cents > 0 ? { scale: 0.95 } : undefined}
                transition={{ type: "spring", stiffness: 460, damping: 26 }}
                className={cn(
                  "relative flex h-9 flex-col items-center justify-center rounded-xl transition-shadow focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring sm:h-12",
                  heat,
                  c.cents > 0 ? "cursor-pointer" : "cursor-default",
                  picked === c.date && "ring-2 ring-foreground ring-offset-2 ring-offset-card",
                  isToday && "ring-2 ring-[var(--acc)]/60 ring-offset-1 ring-offset-card",
                )}
              >
                <span aria-hidden="true" className="tnum flex items-center gap-0.5 text-[11px] font-semibold leading-none">
                  {Number(c.date.slice(8))}
                  {isPeak && c.cents > avgDay * 2 && <Flame className="size-2.5 fill-current" />}
                </span>
                {c.cents > 0 && (
                  <span aria-hidden="true" className="tnum mt-1 hidden text-[9.5px] font-medium leading-none opacity-85 sm:block">
                    {compact(c.cents, d.currency)}
                  </span>
                )}
              </motion.button>
            );
          })}
        </div>

        {/* Compact intensity legend */}
        <div className="mt-3 flex items-center justify-between text-[10.5px] text-muted-foreground">
          <span>{zh ? "点击任意消费日跳转明细" : "Tap any active day to jump to its transactions"}</span>
          <span className="flex items-center gap-1" aria-hidden="true">
            <span>{zh ? "少" : "Low"}</span>
            <span className="cal-heat-0 size-2.5 rounded-[3px]" />
            <span className="cal-heat-2 size-2.5 rounded-[3px]" />
            <span className="cal-heat-3 size-2.5 rounded-[3px]" />
            <span className="cal-heat-4 size-2.5 rounded-[3px]" />
            <span className="cal-heat-peak size-2.5 rounded-[3px]" />
            <span>{zh ? "峰值" : "Peak"}</span>
          </span>
        </div>
      </div>
    </section>
  );
}
