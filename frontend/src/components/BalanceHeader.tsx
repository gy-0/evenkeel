import { useMemo, useState } from "react";
import NumberFlow from "@number-flow/react";
import { motion } from "motion/react";
import { Area, AreaChart, ReferenceLine, YAxis } from "recharts";
import { ChevronDown } from "lucide-react";
import { ChartContainer, ChartTooltip, type ChartConfig } from "@/components/ui/chart";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { Sheet, SheetContent, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { day, money } from "@/format";
import { useAppLang } from "@/i18n";
import { cn } from "@/lib/utils";
import { themeColor, useNext } from "@/design";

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
  const inline = useNext();
  const [open, setOpen] = useState(false);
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
  const next = useNext();
  // In the preview the line is ink; only a fall keeps its red.
  const stroke = up ? (next ? themeColor("--foreground", "#10b981") : "#10b981") : "#e11d48";
  const config = { cents: { label, color: stroke } } satisfies ChartConfig;
  const fmt = { style: "currency", currency, maximumFractionDigits: 0 } as const;
  const lo = Math.min(...points.map((p) => p.cents)), hi = Math.max(...points.map((p) => p.cents));
  const pad = Math.max((hi - lo) * 0.12, 100);
  const figure = (big: boolean) => (
    <p className={cn("figure leading-none tracking-[-0.02em]", big ? "mt-1 text-[44px] sm:text-[56px]" : "mt-1 text-[40px] sm:text-[52px]")} data-testid={`${id}-figure`} data-value={shown}>
      {/* the animated digits live in a shadow root that screen readers can't read, so the value is also given as text */}
      <span className="sr-only">{money(shown, currency)}</span>
      <NumberFlow value={shown / 100} format={fmt} locales="en-US" willChange aria-hidden="true" />
    </p>
  );
  const delta = enough && (
    <span className={cn("tnum inline-flex items-center gap-1 font-medium", tone)}>
      <span aria-hidden="true">{up ? "▲" : "▼"}</span>
      <NumberFlow value={Math.abs(change) / 100} format={fmt} locales="en-US" />
      <span>({(pct * 100).toFixed(1)}%)</span>
    </span>
  );
  const chart = enough ? (
    <div className="mt-4" onMouseLeave={() => setScrub(null)} onTouchEnd={() => setScrub(null)}>
      <ChartContainer config={config} className="aspect-auto h-44 w-full touch-pan-y sm:h-56">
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
  );
  const ranges = series.length > 7 && (
    <div className="mt-3 inline-flex gap-0.5 rounded-full bg-muted p-1" role="group" aria-label={zh ? "时间范围" : "Range"}>
      {RANGES.map((r) => (
        <button key={r} type="button" aria-pressed={range === r} onClick={() => { setRange(r); setScrub(null); }}
          className={cn("relative h-7 rounded-full px-3 text-xs font-medium transition-colors", range === r ? "text-foreground" : "text-muted-foreground hover:text-foreground")}>
          {range === r && <motion.span layoutId={`${id}-range`} className="absolute inset-0 rounded-full bg-background shadow-sm ring-1 ring-black/5 dark:bg-white/10" transition={{ type: "spring", stiffness: 500, damping: 40 }} />}
          <span className="relative">{r}</span>
        </button>
      ))}
    </div>
  );

  if (!inline) {
    return (
      <section aria-label={label} className="mb-6">
        <p className="text-sm font-medium text-muted-foreground">{label}</p>
        {figure(true)}
        <p className="mt-2 flex min-h-5 flex-wrap items-center gap-x-2 text-sm">
          {delta}
          <span className="text-muted-foreground">{at ? day(at.date) : enough ? RANGE_LABEL[range][zh ? 1 : 0] : ""}</span>
        </p>
        {chart}
        {ranges}
        {after}
      </section>
    );
  }

  // Proposal under review (?design=next): the trend sits beside the number as a small sparkline. Tapping it opens the
  // full chart (to scrub a day or change the range); the period is a small menu on the change line.
  return (
    <section aria-label={label} className="mb-6">
      <p className="text-sm font-medium text-muted-foreground">{label}</p>
      <div className="flex items-center justify-between gap-4">
        <div className="min-w-0">
          {figure(false)}
          <p className="mt-2 flex min-h-5 flex-wrap items-center gap-x-2 text-sm">
            {delta}
            {series.length > 7 && (
              <DropdownMenu>
                <DropdownMenuTrigger className="inline-flex items-center gap-0.5 rounded-md text-muted-foreground hover:text-foreground" aria-label={zh ? "换个时间段" : "Change the period"}>
                  {RANGE_LABEL[range][zh ? 1 : 0]}<ChevronDown className="size-3.5" />
                </DropdownMenuTrigger>
                <DropdownMenuContent align="start">
                  {RANGES.map((r) => <DropdownMenuItem key={r} onSelect={() => { setRange(r); setScrub(null); }}>{RANGE_LABEL[r][zh ? 1 : 0]}</DropdownMenuItem>)}
                </DropdownMenuContent>
              </DropdownMenu>
            )}
          </p>
        </div>
        {enough && (
          <button type="button" onClick={() => setOpen(true)} data-testid={`${id}-spark`}
            className="group shrink-0 rounded-xl p-1 transition-colors hover:bg-muted/60" aria-label={zh ? `打开${label}走势图` : `Open the ${label.toLowerCase()} chart`}>
            <Spark points={points.map((p) => p.cents)} stroke={stroke} className="h-[52px] w-[128px] sm:h-20 sm:w-[260px]" />
          </button>
        )}
      </div>
      <Sheet open={open} onOpenChange={(o) => { setOpen(o); if (!o) setScrub(null); }}>
        <SheetContent side="bottom" className="mx-auto max-w-3xl rounded-t-2xl px-5 pb-[calc(1.5rem+env(safe-area-inset-bottom))]">
          <SheetHeader className="px-0 pb-0"><SheetTitle className="text-sm font-medium text-muted-foreground">{label}</SheetTitle></SheetHeader>
          {figure(true)}
          <p className="mt-2 flex min-h-5 flex-wrap items-center gap-x-2 text-sm">
            {delta}
            <span className="text-muted-foreground">{at ? day(at.date) : RANGE_LABEL[range][zh ? 1 : 0]}</span>
          </p>
          {chart}
          {ranges}
        </SheetContent>
      </Sheet>
      {after}
    </section>
  );
}

/** A small, axis-free trend line: where the range started (dashed), where it is now (a dot). */
function Spark({ points, stroke, className }: { points: number[]; stroke: string; className?: string }) {
  const w = 260, h = 80, pad = 6;
  const lo = Math.min(...points), hi = Math.max(...points), span = hi - lo || 1;
  const xy = points.map((v, i) => [pad + (i / Math.max(1, points.length - 1)) * (w - pad * 2), pad + (1 - (v - lo) / span) * (h - pad * 2)] as const);
  const line = xy.map(([x, y], i) => `${i ? "L" : "M"}${x.toFixed(1)},${y.toFixed(1)}`).join(" ");
  const base = pad + (1 - (points[0] - lo) / span) * (h - pad * 2);
  const [ex, ey] = xy[xy.length - 1];
  return (
    <svg viewBox={`0 0 ${w} ${h}`} preserveAspectRatio="none" className={className} aria-hidden="true">
      <defs>
        <linearGradient id="spark-fill" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor={stroke} stopOpacity={0.16} />
          <stop offset="100%" stopColor={stroke} stopOpacity={0} />
        </linearGradient>
      </defs>
      <line x1={pad} x2={w - pad} y1={base} y2={base} stroke="currentColor" strokeOpacity={0.22} strokeDasharray="2 4" vectorEffect="non-scaling-stroke" />
      <path d={`${line} L${ex.toFixed(1)},${h} L${pad},${h} Z`} fill="url(#spark-fill)" />
      <path d={line} fill="none" stroke={stroke} strokeWidth={2} strokeLinejoin="round" strokeLinecap="round" vectorEffect="non-scaling-stroke" />
      <circle cx={ex} cy={ey} r={3.5} fill={stroke} />
    </svg>
  );
}
