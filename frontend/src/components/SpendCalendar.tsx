import { useMemo, useState } from "react";
import NumberFlow from "@number-flow/react";
import { AnimatePresence, motion } from "motion/react";
import { ChevronLeft, ChevronRight, Flame, Sparkles } from "lucide-react";
import type { Overview, Txn } from "@/api";
import MerchantLogo from "@/components/MerchantLogo";
import { txnCurrency } from "@/lib/balanceCoverage";
import { compact, day, money, month as fmtMonth, symbol } from "@/format";
import { txnName } from "@/lib/zh";
import { cn } from "@/lib/utils";

/**
 * Tactile interactive spending calendar:
 * - Default view shows the rolling 5-week horizon ending at d.as_of (every cell <= as_of), with 1st-of-month badges.
 * - Step backward/forward across full calendar months with smooth NumberFlow total roll-ups.
 * - Hovering or tapping any active day reveals a frosted day-breakdown strip with top merchants.
 */
const WEEKS = 5;
const DAY_MS = 864e5;
const iso = (t: number) => new Date(t).toISOString().slice(0, 10);

function dayMap(txns: Txn[], d: Overview, neutral: (t: Txn) => boolean) {
  const spend = new Map<string, number>();
  const list = new Map<string, Txn[]>();
  for (const t of txns) {
    if (neutral(t) || t.amount_cents >= 0 || txnCurrency(t, d) !== d.currency) continue;
    spend.set(t.date, (spend.get(t.date) ?? 0) - t.amount_cents);
    const arr = list.get(t.date);
    if (arr) arr.push(t);
    else list.set(t.date, [t]);
  }
  return { spend, list };
}

export default function SpendCalendar({ d, zh, neutral, onPick, picked }: {
  d: Overview; zh: boolean; neutral: (t: Txn) => boolean; onPick: (date: string) => void; picked?: string | null;
}) {
  // 0 = rolling 5-week horizon up to d.as_of; negative = step back full calendar months (-1, -2, ...)
  const [monthOffset, setMonthOffset] = useState(0);
  const [hovered, setHovered] = useState<string | null>(null);

  const { spend, list } = useMemo(() => dayMap(d.transactions, d, neutral), [d, neutral]);

  const { cells, max, total, zeroDays, avgDay, peakDate, periodLabel } = useMemo(() => {
    const end = Date.parse(d.as_of + "T00:00:00Z");
    let built: { date: string; cents: number; future: boolean; outOfMonth?: boolean }[];
    let periodLabel: string;

    if (monthOffset === 0) {
      const weekday = (new Date(end).getUTCDay() + 6) % 7; // Monday = 0
      const start = end - (weekday + 7 * (WEEKS - 1)) * DAY_MS;
      built = Array.from({ length: WEEKS * 7 }, (_, i) => {
        const date = iso(start + i * DAY_MS);
        return { date, cents: spend.get(date) ?? 0, future: date > d.as_of };
      });
      const firstM = built[0].date.slice(0, 7);
      const lastM = d.as_of.slice(0, 7);
      periodLabel = firstM === lastM
        ? fmtMonth(lastM, false)
        : `${fmtMonth(firstM, false).replace(/\s*\d{4}$/, "")} – ${fmtMonth(lastM, false)}`;
    } else {
      const [ay, am] = d.as_of.split("-").map(Number);
      const target = new Date(Date.UTC(ay, am - 1 + monthOffset, 1));
      const y = target.getUTCFullYear();
      const m = target.getUTCMonth();
      const firstDow = (target.getUTCDay() + 6) % 7;
      const daysInMonth = new Date(Date.UTC(y, m + 1, 0)).getUTCDate();
      const totalSlots = Math.ceil((firstDow + daysInMonth) / 7) * 7;
      const gridStart = Date.UTC(y, m, 1) - firstDow * DAY_MS;
      const targetYm = `${y}-${String(m + 1).padStart(2, "0")}`;
      built = Array.from({ length: totalSlots }, (_, i) => {
        const date = iso(gridStart + i * DAY_MS);
        const outOfMonth = !date.startsWith(targetYm);
        return { date, cents: spend.get(date) ?? 0, future: date > d.as_of, outOfMonth };
      });
      periodLabel = fmtMonth(targetYm, false);
    }

    const activeCells = built.filter(c => !c.future && !c.outOfMonth);
    const values = activeCells.map(c => c.cents);
    const total = values.reduce((s, v) => s + v, 0);
    const max = Math.max(1, ...values);
    const zeroDays = activeCells.filter(c => c.cents === 0).length;
    const peak = activeCells.reduce((best, c) => (c.cents > (best?.cents ?? -1) ? c : best), activeCells[0]);
    return {
      cells: built,
      max,
      total,
      zeroDays,
      avgDay: activeCells.length ? Math.round(total / activeCells.length) : 0,
      peakDate: peak?.cents ? peak.date : null,
      periodLabel,
    };
  }, [d.as_of, spend, monthOffset]);

  const heads = zh ? ["一", "二", "三", "四", "五", "六", "日"] : ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
  const inspectDate = hovered ?? picked ?? null;
  const inspectTxns = inspectDate ? (list.get(inspectDate) ?? []) : [];
  const inspectTotal = inspectDate ? (spend.get(inspectDate) ?? 0) : 0;

  const tileClass = (cents: number, isPeak: boolean) => {
    if (cents === 0) return "cal-heat-0";
    const ratio = Math.sqrt(cents / max);
    if (isPeak && cents > avgDay * 2) return "cal-heat-peak";
    if (ratio > 0.72) return "cal-heat-4";
    if (ratio > 0.45) return "cal-heat-3";
    if (ratio > 0.22) return "cal-heat-2";
    return "cal-heat-1";
  };

  const sym = symbol(d.currency);

  return (
    <section className="mb-5 overflow-hidden rounded-[24px] border border-white/80 bg-card/95 shadow-[var(--shadow-card)] backdrop-blur-xl" aria-labelledby="spend-calendar-title" data-testid="spend-calendar">
      <div className="cal-head-sky flex flex-wrap items-center justify-between gap-2 border-b border-border/60 px-4 py-2.5 sm:px-5 sm:py-3.5">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <h2 id="spend-calendar-title" className="text-sm font-semibold tracking-[-0.01em]">{zh ? "每天花了多少" : "Spending each day"}</h2>
            <span className="rounded-full bg-card/85 px-2 py-0.5 text-[11px] font-medium text-[var(--acc)] ring-1 ring-[var(--acc)]/20">
              {periodLabel}
            </span>
          </div>
          <p className="tnum mt-0.5 flex flex-wrap items-center gap-1.5 text-xs text-muted-foreground">
            <span>{zh ? "共" : "Total"}</span>
            <span className="font-semibold text-foreground">
              <NumberFlow value={total / 100} format={{ minimumFractionDigits: 2, maximumFractionDigits: 2 }} prefix={sym} locales="en-US" />
            </span>
            <span aria-hidden="true">·</span>
            <span>{zh ? "日均" : "Avg"}</span>
            <span className="font-medium text-foreground/85">
              <NumberFlow value={Math.round(avgDay / 100)} format={{ maximumFractionDigits: 0 }} prefix={sym} locales="en-US" />
              {zh ? "/天" : "/day"}
            </span>
          </p>
        </div>

        <div className="flex items-center gap-1.5">
          <span className="hidden items-center gap-1 rounded-full bg-emerald-500/10 px-2.5 py-1 text-[11px] font-medium text-emerald-700 sm:inline-flex dark:text-emerald-300">
            <Sparkles className="size-3" aria-hidden="true" />
            {zh ? `${zeroDays} 天零消费` : `${zeroDays} zero-spend`}
          </span>
          <div className="inline-flex items-center rounded-full bg-card/90 p-0.5 shadow-xs ring-1 ring-border/70">
            <button type="button" onClick={() => setMonthOffset((o) => Math.max(-11, o - 1))} aria-label={zh ? "上个月" : "Previous month"}
              className="grid size-7 place-items-center rounded-full text-muted-foreground transition-colors hover:bg-[var(--recessed)] hover:text-foreground">
              <ChevronLeft className="size-3.5" aria-hidden="true" />
            </button>
            {monthOffset < 0 && (
              <button type="button" onClick={() => setMonthOffset(0)}
                className="px-2 text-[11px] font-medium text-[var(--acc)] hover:underline">
                {zh ? "近5周" : "Now"}
              </button>
            )}
            <button type="button" disabled={monthOffset >= 0} onClick={() => setMonthOffset((o) => Math.min(0, o + 1))} aria-label={zh ? "下个月" : "Next month"}
              className="grid size-7 place-items-center rounded-full text-muted-foreground transition-colors hover:bg-[var(--recessed)] hover:text-foreground disabled:opacity-30">
              <ChevronRight className="size-3.5" aria-hidden="true" />
            </button>
          </div>
        </div>
      </div>

      <div className="p-3 sm:p-4" onMouseLeave={() => setHovered(null)}>
        <div className="mb-1.5 grid grid-cols-7 gap-1 sm:mb-2 sm:gap-2">
          {heads.map((h, i) => (
            <span key={i} aria-hidden="true" className="text-center text-[10.5px] font-medium text-muted-foreground/80">{h}</span>
          ))}
        </div>
        <div className="grid grid-cols-7 gap-1 sm:gap-2" role="group" aria-label={zh ? "每日支出日历" : "Daily spending calendar"}>
          {cells.map(c => {
            if (c.future || c.outOfMonth) {
              return <span key={c.date} aria-hidden="true" className="h-9 rounded-xl border border-dashed border-border/50 bg-transparent sm:h-12" />;
            }
            const isPeak = c.date === peakDate;
            const heat = tileClass(c.cents, isPeak);
            const label = zh ? `${day(c.date, false)}：花了 ${money(c.cents, d.currency)}` : `${day(c.date, false)}: ${money(c.cents, d.currency)} spent`;
            const isToday = c.date === d.as_of;
            const dayNum = Number(c.date.slice(8));
            const monthNum = Number(c.date.slice(5, 7));
            const isFirst = dayNum === 1;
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
                onMouseEnter={() => c.cents > 0 && setHovered(c.date)}
                onClick={() => onPick(c.date)}
                whileHover={c.cents > 0 ? { y: -2, scale: 1.04 } : undefined}
                whileTap={c.cents > 0 ? { scale: 0.95 } : undefined}
                transition={{ type: "spring", stiffness: 460, damping: 26 }}
                className={cn(
                  "relative flex h-9 flex-col items-center justify-center rounded-xl transition-shadow focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring sm:h-12",
                  heat,
                  c.cents > 0 ? "cursor-pointer" : "cursor-default",
                  picked === c.date && "ring-2 ring-foreground ring-offset-2 ring-offset-card",
                  isToday && "ring-2 ring-[var(--acc)]/70 ring-offset-1 ring-offset-card",
                )}
              >
                <span aria-hidden="true" className="tnum flex items-center gap-0.5 text-[11px] font-semibold leading-none">
                  {isFirst ? (zh ? `${monthNum}月1` : `${new Date(c.date + "T00:00:00Z").toLocaleDateString("en-US", { month: "short", timeZone: "UTC" })} 1`) : dayNum}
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

        {/* Desktop interactive day breakdown strip */}
        <AnimatePresence mode="wait">
          {inspectDate && inspectTxns.length > 0 && (
            <motion.div
              key={inspectDate}
              initial={{ opacity: 0, y: 4 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -4 }}
              transition={{ duration: 0.16 }}
              className="mt-3 hidden items-center justify-between gap-3 rounded-2xl bg-[var(--recessed)]/85 px-3.5 py-2.5 ring-1 ring-border/60 sm:flex"
            >
              <div className="flex min-w-0 items-center gap-2.5">
                <span className="shrink-0 rounded-lg bg-card px-2 py-1 text-xs font-semibold shadow-xs ring-1 ring-border/60">
                  {day(inspectDate, false)}
                </span>
                <div className="flex min-w-0 items-center gap-1.5 overflow-hidden">
                  {inspectTxns.slice(0, 3).map((t) => (
                    <span key={t.id} className="inline-flex shrink-0 items-center gap-1.5 rounded-full bg-card py-0.5 pl-1 pr-2 text-[11.5px] font-medium shadow-xs ring-1 ring-border/50">
                      <MerchantLogo name={t.display_name || t.merchant || t.name} logo={t.logo} size="sm" className="size-4" />
                      <span className="max-w-[110px] truncate">{txnName(t, zh)}</span>
                    </span>
                  ))}
                  {inspectTxns.length > 3 && (
                    <span className="text-[11px] text-muted-foreground">+{inspectTxns.length - 3}</span>
                  )}
                </div>
              </div>
              <span className="figure tnum shrink-0 text-sm font-semibold">
                {money(inspectTotal, d.currency, true)}
              </span>
            </motion.div>
          )}
        </AnimatePresence>

        {/* Compact intensity legend */}
        <div className="mt-2.5 flex items-center justify-between text-[10.5px] text-muted-foreground">
          <span>{zh ? "悬停预览当天商户 · 点击跳转明细" : "Hover to preview · tap any active day to jump"}</span>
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
