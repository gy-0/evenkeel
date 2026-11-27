import { useMemo, useState } from "react";
import NumberFlow from "@number-flow/react";
import { motion } from "motion/react";
import { Area, AreaChart, ReferenceLine, YAxis } from "recharts";
import { ChartContainer, ChartTooltip, type ChartConfig } from "@/components/ui/chart";
import { day, money } from "@/format";
import { useAppLang } from "@/i18n";
import { cn } from "@/lib/utils";
import { useNext } from "@/design";

export const RANGES = ["1M", "3M", "6M", "YTD", "1Y", "All"] as const;
export type Range = (typeof RANGES)[number];
const RANGE_LABEL: Record<Range, [string, string]> = {
  "1M": ["past month", "近 1 个月"], "3M": ["past 3 months", "近 3 个月"], "6M": ["past 6 months", "近 6 个月"],
  YTD: ["this year", "今年以来"], "1Y": ["past year", "近 1 年"], All: ["all time", "全部"],
};
function rangeStart(range: Range, asOf: string): string | null {
  const d = new Date(asOf + "T00:00:00");
  if (range === "All") return null;
  if (range === "YTD") return `${d.getFullYear()}-01-01`;
  d.setMonth(d.getMonth() - { "1M": 1, "3M": 3, "6M": 6, "1Y": 12 }[range]);
  return d.toISOString().slice(0, 10);
}

/**
 * The balance header every money screen shares, in the order people read it: what it is, the number, how it moved
 * over a stated period, then the chart and its range. Scrubbing the chart turns the number into that day's value and
 * the change line into the date; letting go returns to today.
 */
export default function BalanceHeader({ label, cents, series, currency, asOf, id, after }: {
  label: string; cents: number; series: { date: string; cents: number }[]; currency: string; asOf: string; id: string; after?: React.ReactNode;
}) {
  const zh = useAppLang()[0] === "zh";
  const compact = useNext();
  const [range, setRange] = useState<Range>("3M");
  const [scrub, setScrub] = useState<number | null>(null);
  const points = useMemo(() => {
    const start = rangeStart(range, asOf);
    return series.filter((p) => !start || p.date >= start);
  }, [series, range, asOf]);
  const enough = points.length >= 7;
  const first = points[0]?.cents ?? cents;
  const at = scrub !== null ? points[scrub] : null;
  const shown = at ? at.cents : cents;
  const change = shown - first;
  const up = change >= 0;
  const pct = first !== 0 ? Math.abs(change / first) : 0;
  const tone = up ? "text-emerald-700 dark:text-emerald-400" : "text-rose-600 dark:text-rose-400";
  const stroke = up ? "#10b981" : "#e11d48";
  const config = { cents: { label, color: stroke } } satisfies ChartConfig;
  const fmt = { style: "currency", currency, maximumFractionDigits: 0 } as const;
  const lo = Math.min(...points.map((p) => p.cents)), hi = Math.max(...points.map((p) => p.cents));
  const pad = Math.max((hi - lo) * 0.12, 100);
  return (
    <section aria-label={label} className="mb-6">
      <p className="text-sm font-medium text-muted-foreground">{label}</p>
      <p className="figure mt-1 text-[44px] leading-none tracking-[-0.02em] sm:text-[56px]" data-testid={`${id}-figure`} data-value={shown}>
        {/* the animated digits live in a shadow root that screen readers can't read, so the value is also given as text */}
        <span className="sr-only">{money(shown, currency)}</span>
        <NumberFlow value={shown / 100} format={fmt} locales="en-US" willChange aria-hidden="true" />
      </p>
      <p className="mt-2 flex min-h-5 flex-wrap items-center gap-x-2 text-sm">
        {enough && (
          <span className={cn("tnum inline-flex items-center gap-1 font-medium", tone)}>
            <span aria-hidden="true">{up ? "▲" : "▼"}</span>
            <NumberFlow value={Math.abs(change) / 100} format={fmt} locales="en-US" />
            <span>({(pct * 100).toFixed(1)}%)</span>
          </span>
        )}
        <span className="text-muted-foreground">{at ? day(at.date) : enough ? RANGE_LABEL[range][zh ? 1 : 0] : ""}</span>
      </p>
      {enough ? (
        <div className="mt-4" onMouseLeave={() => setScrub(null)} onTouchEnd={() => setScrub(null)}>
          {/* Proposal under review (?design=next): a trend band instead of a large chart — the number is the point. */}
          <ChartContainer config={config} className={cn("aspect-auto w-full touch-pan-y", compact ? "h-24 sm:h-36" : "h-44 sm:h-56")}>
            <AreaChart data={points} margin={{ top: 6, right: 0, bottom: 0, left: 0 }}
              onMouseMove={(e) => { const i = Number(e?.activeTooltipIndex); if (Number.isFinite(i)) setScrub(i); }}>
              <defs>
                <linearGradient id={`${id}-fill`} x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor={stroke} stopOpacity={0.18} />
                  <stop offset="100%" stopColor={stroke} stopOpacity={0} />
                </linearGradient>
              </defs>
              <YAxis hide domain={[lo - pad, hi + pad]} />
              <ReferenceLine y={first} stroke="currentColor" strokeOpacity={0.25} strokeDasharray="2 4" />
              <ChartTooltip cursor={{ stroke: "currentColor", strokeOpacity: 0.3 }} content={() => null} />
              <Area dataKey="cents" type="monotone" stroke={stroke} strokeWidth={2} fill={`url(#${id}-fill)`} isAnimationActive={false}
                activeDot={{ r: 5, strokeWidth: 2, stroke: "var(--background)", fill: stroke }} />
            </AreaChart>
          </ChartContainer>
          <div className="mt-1 flex justify-between text-[11px] text-muted-foreground"><span>{day(points[0].date, false)}</span><span>{zh ? "今天" : "Today"}</span></div>
        </div>
      ) : (
        <p className="mt-4 rounded-lg border border-dashed px-4 py-6 text-center text-sm text-muted-foreground">{zh ? "有一周的记录后，这里会出现走势线。" : "Your trend line appears after a week of history."}</p>
      )}
      {series.length > 7 && (
        <div className="mt-3 inline-flex gap-0.5 rounded-full bg-muted p-1" role="group" aria-label={zh ? "时间范围" : "Range"}>
          {RANGES.map((r) => (
            <button key={r} type="button" aria-pressed={range === r} onClick={() => { setRange(r); setScrub(null); }}
              className={cn("relative h-7 rounded-full px-3 text-xs font-medium transition-colors", range === r ? "text-foreground" : "text-muted-foreground hover:text-foreground")}>
              {range === r && <motion.span layoutId={`${id}-range`} className="absolute inset-0 rounded-full bg-background shadow-sm ring-1 ring-black/5 dark:bg-white/10" transition={{ type: "spring", stiffness: 500, damping: 40 }} />}
              <span className="relative">{r}</span>
            </button>
          ))}
        </div>
      )}
      {after}
    </section>
  );
}
