import { useMemo, useState } from "react";
import NumberFlow from "@number-flow/react";
import { Area, AreaChart, YAxis } from "recharts";
import { ChevronDown } from "lucide-react";
import { ChartContainer, ChartTooltip, type ChartConfig } from "@/components/ui/chart";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { Sheet, SheetContent, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { day, money, symbol } from "@/format";
import { useLang } from "@/i18n";
import { cn } from "@/lib/utils";
import SlidingIndicator from "@/components/fx/SlidingIndicator";
import { themeColor } from "@/theme";
import { FramelessVisualCanvas } from "@/components/kit";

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
  const { zh } = useLang();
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
  // A percentage on a small or negative base is misleading bragging — climbing out of the red by $1,300 reads
  // "+1,240%" while meaning "we're barely above zero". The absolute change always shows; the percentage only
  // joins it when the base is solidly positive and at least a fifth of where things stand now.
  const pctMeaningful = first > 0 && shown > 0 && first >= shown * 0.2;
  const tone = up ? "text-positive" : "text-negative";
  // In the preview the line is ink; only a fall keeps its red.
  // Splines are the one accent blue (frameless canvas, 2026-12-03); the change line carries up or down.
  const stroke = themeColor("--acc", "#4A84E8");
  const config = { cents: { label, color: stroke } } satisfies ChartConfig;
  // the digits animate; the symbol and the minus come from format.ts, so C$ and − read as on every other screen
  const fmt = { maximumFractionDigits: 0, signDisplay: "never" } as const;
  const cents2 = /(\.\d\d)$/.exec(money(shown, currency, true))?.[1] ?? "";
  const lo = Math.min(...points.map((p) => p.cents)), hi = Math.max(...points.map((p) => p.cents));
  const pad = Math.max((hi - lo) * 0.12, 100);
  const figure = (big: boolean) => (
    <p className={cn("hero-metric", big ? "mt-1" : "mt-1.5")} data-testid={`${id}-figure`} data-value={shown}>
      {/* the animated digits live in a shadow root that screen readers can't read, so the value is also given as text */}
      <span className="sr-only">{money(shown, currency, true)}</span>
      <span aria-hidden="true">{shown < 0 ? "−" : ""}<span className="mr-[0.04em] align-[0.42em] text-[0.46em] text-[var(--ink-2)]">{symbol(currency)}</span></span>
      <NumberFlow value={Math.trunc(Math.abs(shown) / 100)} format={fmt} locales="en-US" willChange aria-hidden="true" />
      {/* the cents, small and grey as on Today, so the two screens show the same figure to the cent */}
      {cents2 && <small aria-hidden="true" data-testid={`${id}-cents`} className="text-[0.5em] tracking-[-0.01em] text-[var(--ink-3)]">{cents2}</small>}
    </p>
  );
  const delta = enough && (
    <span className={cn("tnum inline-flex items-center gap-1 font-medium", tone)}>
      <span aria-hidden="true">{up ? "▲" : "▼"}</span>
      <NumberFlow value={Math.abs(change) / 100} format={fmt} prefix={symbol(currency)} locales="en-US" />
      {pctMeaningful && <span>({(pct * 100).toFixed(1)}%)</span>}
    </span>
  );
  const chart = enough ? (
    <FramelessVisualCanvas className="mt-4"><div onMouseLeave={() => setScrub(null)} onTouchEnd={() => setScrub(null)}>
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
          <ChartTooltip cursor={{ stroke: "currentColor", strokeOpacity: 0.3 }} content={() => null} />
          <Area dataKey="cents" type="monotone" stroke={stroke} strokeWidth={1.5} fill={`url(#${id}-fill)`} isAnimationActive={false}
            activeDot={{ r: 5, strokeWidth: 2, stroke: "var(--background)", fill: stroke }} />
        </AreaChart>
      </ChartContainer>
      <div className="mt-1 flex justify-between text-[11px] text-muted-foreground"><span>{day(points[0].date, false)}</span><span>{zh ? "今天" : "Today"}</span></div>
    </div></FramelessVisualCanvas>
  ) : (
    <p className="recessed mt-4 px-4 py-6 text-center text-sm text-muted-foreground">{zh ? "有一周的记录后，这里会出现走势线。" : "Your trend line appears after a week of history."}</p>
  );
  const ranges = series.length > 7 && (
    <div className="seg relative mt-3 inline-flex" role="group" aria-label={zh ? "时间范围" : "Range"}>
      <SlidingIndicator active={range} className="seg-thumb" />
      {RANGES.map((r) => (
        <button key={r} type="button" data-indicator={r} aria-pressed={range === r} onClick={() => { setRange(r); setScrub(null); }}
          data-on={range === r || undefined} className="seg-item flex-none px-3 py-1 text-xs hover:text-foreground">
          <span className="relative">{r}</span>
        </button>
      ))}
    </div>
  );

  

  // The trend sits beside the number as a small sparkline. Tapping it opens the
  // full chart (to scrub a day or change the range); the period is a small menu on the change line.
  return (
    <section aria-label={label} className="mb-6">
      <p className="micro">{label}</p>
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
