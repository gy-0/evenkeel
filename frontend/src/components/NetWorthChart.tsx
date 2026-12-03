import { useEffect, useId, useMemo, useRef, useState } from "react";
import { ArrowDownRight, ArrowUpRight, Maximize2 } from "lucide-react";
import { Odometer } from "@/components/motion";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { day, money } from "@/format";
import { cn } from "@/lib/utils";

export type NetPoint = { date: string; net_cents: number };

const RANGES = [
  { key: "1m", days: 31, en: "1M", zh: "1个月", long: { en: "past month", zh: "近一个月" } },
  { key: "3m", days: 92, en: "3M", zh: "3个月", long: { en: "past 3 months", zh: "近三个月" } },
  { key: "6m", days: 183, en: "6M", zh: "6个月", long: { en: "past 6 months", zh: "近半年" } },
  { key: "1y", days: 366, en: "1Y", zh: "1年", long: { en: "past year", zh: "近一年" } },
] as const;
export type RangeKey = (typeof RANGES)[number]["key"];

/** The last `days` points of the backend's daily series. Every value is a row the backend computed; nothing is interpolated. */
export function sliceRange(points: NetPoint[], key: RangeKey): NetPoint[] {
  const r = RANGES.find((x) => x.key === key)!;
  return points.slice(-r.days);
}
export const rangeLabel = (key: RangeKey, zh: boolean) => RANGES.find((x) => x.key === key)!.long[zh ? "zh" : "en"];

/**
 * Net worth as a line you can run a finger along. The figure above it follows the finger (onScrub),
 * the way a brokerage chart does. Arrow keys move the same cursor; Escape lets go.
 */
export default function NetWorthChart({ points, cur, zh, range, onRange, onScrub }: {
  points: NetPoint[]; cur: string; zh: boolean; range: RangeKey; onRange: (r: RangeKey) => void; onScrub: (p: NetPoint | null) => void;
}) {
  const shown = useMemo(() => sliceRange(points, range), [points, range]);
  const [at, setAt] = useState<number | null>(null);
  const box = useRef<HTMLDivElement>(null);
  const grad = useId().replace(/:/g, "");
  useEffect(() => { setAt(null); onScrub(null); }, [range, onScrub]);

  const W = 1000, H = 240, PAD = 14;
  const { path, area, base, xs, ys } = useMemo(() => {
    const vals = shown.map((p) => p.net_cents);
    const lo = Math.min(...vals), hi = Math.max(...vals), span = hi - lo || 1;
    const xs = shown.map((_, i) => (shown.length === 1 ? W / 2 : (i / (shown.length - 1)) * W));
    const ys = vals.map((v) => PAD + (1 - (v - lo) / span) * (H - PAD * 2));
    const path = xs.map((x, i) => `${i ? "L" : "M"}${x.toFixed(1)},${ys[i].toFixed(1)}`).join("");
    return { path, area: `${path}L${W},${H}L0,${H}Z`, base: ys[0], xs, ys };
  }, [shown]);

  if (shown.length < 2) return null;
  const first = shown[0].net_cents, last = shown[shown.length - 1].net_cents;
  const up = last >= first;

  const pick = (i: number | null) => { setAt(i); onScrub(i === null ? null : shown[i]); };
  const fromPointer = (clientX: number) => {
    const r = box.current!.getBoundingClientRect();
    const k = Math.min(1, Math.max(0, (clientX - r.left) / r.width));
    pick(Math.round(k * (shown.length - 1)));
  };
  const summary = zh
    ? `${rangeLabel(range, true)}净资产走势：从 ${money(first, cur)} 到 ${money(last, cur)}`
    : `Net worth over the ${rangeLabel(range, false)}: from ${money(first, cur)} to ${money(last, cur)}`;

  return (
    <div data-testid="net-worth-chart" className={cn("nw-chart", up ? "text-positive" : "text-destructive")}>
      <div
        ref={box}
        tabIndex={0}
        role="img"
        aria-label={summary}
        className="relative h-28 touch-pan-y select-none rounded-md outline-none focus-visible:ring-2 focus-visible:ring-ring sm:h-52"
        onPointerDown={(e) => fromPointer(e.clientX)}
        onPointerMove={(e) => fromPointer(e.clientX)}
        onPointerLeave={() => pick(null)}
        onPointerCancel={() => pick(null)}
        onKeyDown={(e) => {
          if (e.key === "ArrowLeft" || e.key === "ArrowRight") {
            e.preventDefault();
            const i = at ?? shown.length - 1;
            pick(Math.min(shown.length - 1, Math.max(0, i + (e.key === "ArrowLeft" ? -1 : 1))));
          } else if (e.key === "Home" || e.key === "End") { e.preventDefault(); pick(e.key === "Home" ? 0 : shown.length - 1); }
          else if (e.key === "Escape") pick(null);
        }}
        onBlur={() => pick(null)}
      >
        <svg viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" className="absolute inset-0 size-full overflow-visible" aria-hidden="true">
          <defs>
            <linearGradient id={grad} x1="0" y1="0" x2="0" y2="1">
              <stop offset="0" stopColor="currentColor" stopOpacity="0.16" />
              <stop offset="1" stopColor="currentColor" stopOpacity="0" />
            </linearGradient>
          </defs>
          <line x1="0" x2={W} y1={base} y2={base} className="nw-base" vectorEffect="non-scaling-stroke" />
          <path d={area} fill={`url(#${grad})`} className="nw-area" key={"a" + range} />
          <path d={path} fill="none" stroke="currentColor" strokeWidth="2" strokeLinejoin="round" strokeLinecap="round"
            vectorEffect="non-scaling-stroke" pathLength={1} className="nw-line" key={"l" + range} />
        </svg>
        {at !== null && <>
          <span aria-hidden="true" className="pointer-events-none absolute inset-y-0 w-px bg-foreground/25" style={{ left: `${(xs[at] / W) * 100}%` }} />
          <span aria-hidden="true" className="pointer-events-none absolute size-2.5 -translate-x-1/2 -translate-y-1/2 rounded-full bg-current ring-4 ring-background"
            style={{ left: `${(xs[at] / W) * 100}%`, top: `${(ys[at] / H) * 100}%` }} />
        </>}
      </div>
      <div className="mt-2 flex items-center justify-between gap-3 sm:mt-3">
        <p className="tnum min-w-0 text-xs text-muted-foreground" aria-live="polite">{at !== null ? day(shown[at].date) : <span className="hidden sm:inline">{`${day(shown[0].date)} – ${day(shown[shown.length - 1].date)}`}</span>}</p>
        <div role="group" aria-label={zh ? "时间范围" : "Range"} className="flex gap-0.5 rounded-full bg-muted p-0.5">
          {RANGES.map((r) => (
            <button key={r.key} type="button" aria-pressed={range === r.key} onClick={() => onRange(r.key)}
              className={cn("min-h-8 whitespace-nowrap rounded-full px-2.5 text-xs font-medium motion-safe:transition-colors",
                range === r.key ? "bg-card text-foreground shadow-[var(--shadow-card)]" : "text-muted-foreground hover:text-foreground")}>
              {zh ? r.zh : r.en}
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}

/** The change over a range, from the series' own first and last day (or the scrubbed day). */
export function NetChange({ from, to, cur, zh, note, testId, corner = false }: { from: number; to: number; cur: string; zh: boolean; note: string; testId?: string; corner?: boolean }) {
  const delta = to - from, pct = from > 0 ? Math.round((delta / from) * 1000) / 10 : null;
  // Today's lower-right corner: the change as a light figure, the range and percentage as its caption.
  if (corner) return <div className="shrink-0 text-right" data-testid={testId}>
    <p className="figure tnum text-[19px] leading-tight sm:text-[22px]"><span className="sr-only">{delta >= 0 ? (zh ? "增加" : "Up") : (zh ? "减少" : "Down")} </span>{delta >= 0 ? "+" : "−"}{money(Math.abs(delta), cur, true)}</p>
    <p className="mt-0.5 text-xs text-muted-foreground">{note}{pct !== null && <> · <span className={delta >= 0 ? "text-positive" : "text-destructive"}>{delta >= 0 ? (zh ? "涨" : "up") : (zh ? "跌" : "down")} {Math.abs(pct)}%</span></>}</p>
  </div>;
  return <p className="flex flex-wrap items-center gap-x-2 text-sm" data-testid={testId}>
    <span className={"tnum inline-flex items-center gap-1 font-semibold " + (delta >= 0 ? "text-positive" : "text-destructive")}>
      {delta >= 0 ? <ArrowUpRight className="size-4" aria-hidden="true" /> : <ArrowDownRight className="size-4" aria-hidden="true" />}
      <span className="sr-only">{delta >= 0 ? (zh ? "增加" : "Up") : (zh ? "减少" : "Down")} </span>{money(Math.abs(delta), cur, true)}{pct !== null && ` (${Math.abs(pct)}%)`}</span>
    <span className="text-muted-foreground">{note}</span></p>;
}

/** A small trend in the corner of Today. It is a glance, not a trading screen; tapping it opens the full curve. */
export function NetWorthSpark({ points, range, zh, onOpen, mini = false, onPass = false }: { points: NetPoint[]; range: RangeKey; zh: boolean; onOpen: () => void; mini?: boolean; onPass?: boolean }) {
  const shown = sliceRange(points, range);
  const W = 300, H = 64;
  const vals = shown.map((p) => p.net_cents), lo = Math.min(...vals), hi = Math.max(...vals), span = hi - lo || 1;
  const d = vals.map((v, i) => `${i ? "L" : "M"}${((i / (vals.length - 1)) * W).toFixed(1)},${(3 + (1 - (v - lo) / span) * (H - 6)).toFixed(1)}`).join("");
  const up = vals[vals.length - 1] >= vals[0];
  const label = zh ? `${rangeLabel(range, true)}净资产走势，点按查看详情` : `Net worth over the ${rangeLabel(range, false)}; open the full chart`;
  const line = <path d={d} fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinejoin="round" vectorEffect="non-scaling-stroke" pathLength={1} className="nw-line" />;
  // On the pass's stub the trend is frosted glass on the blue, drawn in the pass's own ink, as the approved mock has it.
  if (onPass) return (
    <button type="button" onClick={onOpen} data-testid={mini ? "net-worth-spark-mini" : "net-worth-spark"} aria-label={label}
      className="pass-spark grid gap-1 rounded-xl px-2.5 pb-1.5 pt-2 text-center">
      <svg viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" className={cn("h-7 overflow-visible", mini ? "w-[104px]" : "w-[200px]")} aria-hidden="true">{line}</svg>
      <span className="pass-label text-[10px]">{zh ? `净资产 · ${rangeLabel(range, true)}` : `Net worth · ${rangeLabel(range, false)}`}</span>
    </button>
  );
  // On a phone the trend rides beside the change line: a glance, one tap to the full chart.
  if (mini) return (
    <button type="button" onClick={onOpen} data-testid="net-worth-spark-mini" aria-label={label}
      className="flex shrink-0 items-center gap-1.5 rounded-lg bg-card px-2 py-1.5 shadow-[var(--shadow-card)]">
      <svg viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" className={cn("h-7 w-20 overflow-visible", up ? "text-positive" : "text-destructive")} aria-hidden="true">{line}</svg>
      <Maximize2 className="size-3 text-muted-foreground" aria-hidden="true" />
    </button>
  );
  return (
    <button type="button" onClick={onOpen} data-testid="net-worth-spark"
      aria-label={label}
      className="group w-full rounded-xl bg-card p-3 text-left shadow-[var(--shadow-card)] motion-safe:transition-shadow hover:shadow-[var(--shadow-card),0_6px_20px_-8px_oklch(0.22_0.035_265/0.18)]">
      <span className="flex items-center justify-between text-xs text-muted-foreground"><span>{zh ? "走势 · " : "Trend · "}{rangeLabel(range, zh)}</span>
        <Maximize2 className="size-3.5 opacity-60 group-hover:opacity-100" aria-hidden="true" /></span>
      <svg viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" className={cn("mt-2 h-12 w-full overflow-visible", up ? "text-positive" : "text-destructive")} aria-hidden="true">{line}</svg>
    </button>
  );
}

/** The full curve, on demand: the figure follows the pointer, and the range can be changed. */
export function NetWorthDialog({ open, onOpenChange, points, cur, zh, range, onRange }: {
  open: boolean; onOpenChange: (o: boolean) => void; points: NetPoint[]; cur: string; zh: boolean; range: RangeKey; onRange: (r: RangeKey) => void;
}) {
  const [scrub, setScrub] = useState<NetPoint | null>(null);
  const shown = sliceRange(points, range);
  const at = scrub ?? shown[shown.length - 1];
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="gap-3 p-5 sm:max-w-3xl sm:p-6" data-testid="net-worth-dialog">
        <DialogTitle className="font-sans text-sm font-medium text-muted-foreground">{zh ? "净资产走势" : "Net worth over time"}</DialogTitle>
        <DialogDescription className="sr-only">{zh ? "在曲线上移动可查看任意一天的净资产。" : "Move along the curve to see net worth on any day."}</DialogDescription>
        <p className="figure text-5xl leading-none tracking-tight sm:text-6xl" data-testid="net-worth-dialog-amount"><Odometer value={money(at.net_cents, cur, true)} instant={!!scrub} /></p>
        <NetChange from={shown[0].net_cents} to={at.net_cents} cur={cur} zh={zh} note={scrub ? (zh ? `截至 ${day(scrub.date)}` : `as of ${day(scrub.date)}`) : rangeLabel(range, zh)} testId="net-worth-dialog-change" />
        <div className="mt-2"><NetWorthChart points={points} cur={cur} zh={zh} range={range} onRange={onRange} onScrub={setScrub} /></div>
      </DialogContent>
    </Dialog>
  );
}
