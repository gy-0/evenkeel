import { useEffect, useId, useMemo, useRef, useState } from "react";
import { ArrowDownRight, ArrowUpRight, Maximize2 } from "lucide-react";
import { Odometer } from "@/components/motion";
import SlidingIndicator from "@/components/fx/SlidingIndicator";
import { FramelessVisualCanvas, HudPill } from "@/components/kit";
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

/** Resample any series to N normalized Y-coordinates so switching ranges morphs smoothly instead of redrawing. */
function resample(vals: number[], n: number, H: number, PAD: number): number[] {
  const lo = Math.min(...vals), hi = Math.max(...vals), span = hi - lo || 1;
  const out: number[] = [];
  for (let i = 0; i < n; i++) {
    const pos = (i / (n - 1)) * (vals.length - 1);
    const loIdx = Math.floor(pos), hiIdx = Math.min(vals.length - 1, Math.ceil(pos));
    const t = pos - loIdx;
    const v = vals[loIdx] + (vals[hiIdx] - vals[loIdx]) * t;
    out.push(PAD + (1 - (v - lo) / span) * (H - PAD * 2));
  }
  return out;
}

function useMorphPath(vals: number[], W: number, H: number, PAD: number) {
  const N = 72;
  const target = useMemo(() => (vals.length >= 2 ? resample(vals, N, H, PAD) : []), [vals, H, PAD]);
  const [ys, setYs] = useState<number[]>(target);
  const currRef = useRef<number[]>(target);
  useEffect(() => {
    if (target.length < 2) return;
    if (currRef.current.length !== target.length || window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      currRef.current = target;
      setYs(target);
      return;
    }
    const from = currRef.current;
    const start = performance.now();
    const dur = 420;
    let raf = 0;
    const step = (now: number) => {
      const p = Math.min(1, (now - start) / dur);
      const e = 1 - Math.pow(1 - p, 3);
      const next = from.map((y0, i) => y0 + (target[i] - y0) * e);
      currRef.current = next;
      setYs(next);
      if (p < 1) raf = requestAnimationFrame(step);
    };
    raf = requestAnimationFrame(step);
    return () => cancelAnimationFrame(raf);
  }, [target]);

  const path = useMemo(() => {
    if (ys.length < 2) return "";
    return ys.map((y, i) => `${i ? "L" : "M"}${((i / (ys.length - 1)) * W).toFixed(1)},${y.toFixed(1)}`).join("");
  }, [ys, W]);
  return { path, area: path ? `${path}L${W},${H}L0,${H}Z` : "" };
}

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
  const vals = useMemo(() => shown.map((p) => p.net_cents), [shown]);
  const { path, area } = useMorphPath(vals, W, H, PAD);
  const { xs, ys } = useMemo(() => {
    const lo = Math.min(...vals), hi = Math.max(...vals), span = hi - lo || 1;
    const xs = shown.map((_, i) => (shown.length === 1 ? W / 2 : (i / (shown.length - 1)) * W));
    const ys = vals.map((v) => PAD + (1 - (v - lo) / span) * (H - PAD * 2));
    return { xs, ys };
  }, [shown, vals]);

  if (shown.length < 2) return null;
  const first = shown[0].net_cents, last = shown[shown.length - 1].net_cents;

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
    <div data-testid="net-worth-chart" className="nw-chart text-[var(--acc)]">
      <FramelessVisualCanvas hud={at !== null ? <><span /><HudPill className="tnum">{day(shown[at].date)} · {money(shown[at].net_cents, cur, true)}</HudPill></> : undefined}>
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
              <stop offset="0" stopColor="currentColor" stopOpacity="0.2" />
              <stop offset="1" stopColor="currentColor" stopOpacity="0" />
            </linearGradient>
          </defs>
          <path d={area} fill={`url(#${grad})`} />
          <path d={path} fill="none" stroke="currentColor" strokeWidth="2" strokeLinejoin="round" strokeLinecap="round"
            vectorEffect="non-scaling-stroke" />
        </svg>
        {at !== null && <>
          <span aria-hidden="true" className="pointer-events-none absolute inset-y-0 w-px bg-[var(--acc)]/30" style={{ left: `${(xs[at] / W) * 100}%` }} />
          <span aria-hidden="true" className="pointer-events-none absolute size-2.5 -translate-x-1/2 -translate-y-1/2 rounded-full bg-current ring-4 ring-background"
            style={{ left: `${(xs[at] / W) * 100}%`, top: `${(ys[at] / H) * 100}%` }} />
        </>}
      </div>
      </FramelessVisualCanvas>
      <div className="mt-2 flex items-center justify-between gap-3 sm:mt-3">
        <p className="tnum min-w-0 text-xs text-muted-foreground" aria-live="polite">{at !== null ? day(shown[at].date) : <span className="hidden sm:inline">{`${day(shown[0].date)} – ${day(shown[shown.length - 1].date)}`}</span>}</p>
        <div role="group" aria-label={zh ? "时间范围" : "Range"} className="seg relative">
          <SlidingIndicator active={range} className="seg-thumb" />
          {RANGES.map((r) => (
            <button key={r.key} type="button" aria-pressed={range === r.key} onClick={() => onRange(r.key)} data-indicator={r.key} data-on={range === r.key || undefined}
              className="seg-item min-h-8 flex-none px-3 py-1 text-xs hover:text-foreground">
              <span className="relative">{zh ? r.zh : r.en}</span>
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
    <p className="figure tnum text-[20px] leading-tight"><span className="sr-only">{delta >= 0 ? (zh ? "增加" : "Up") : (zh ? "减少" : "Down")} </span>{delta >= 0 ? "+" : "−"}{money(Math.abs(delta), cur, true)}</p>
    <p className="mt-0.5 text-xs text-muted-foreground">{note}{pct !== null && <> · <span className={delta >= 0 ? "text-positive" : "text-destructive"}>{delta >= 0 ? (zh ? "涨" : "up") : (zh ? "跌" : "down")} {Math.abs(pct)}%</span></>}</p>
  </div>;
  return <p className="flex flex-wrap items-center gap-x-2 text-sm" data-testid={testId}>
    <span className={"tnum inline-flex items-center gap-1 font-medium " + (delta >= 0 ? "text-positive" : "text-destructive")}>
      {delta >= 0 ? <ArrowUpRight className="size-4" aria-hidden="true" /> : <ArrowDownRight className="size-4" aria-hidden="true" />}
      <span className="sr-only">{delta >= 0 ? (zh ? "增加" : "Up") : (zh ? "减少" : "Down")} </span>{money(Math.abs(delta), cur, true)}{pct !== null && ` (${Math.abs(pct)}%)`}</span>
    <span className="text-muted-foreground">{note}</span></p>;
}

/** A small trend in the corner of Today. It is a glance, not a trading screen; tapping it opens the full curve. */
export function NetWorthSpark({ points, range, zh, onOpen, mini = false, onPass = false }: { points: NetPoint[]; range: RangeKey; zh: boolean; onOpen: () => void; mini?: boolean; onPass?: boolean }) {
  const gradId = useId().replace(/:/g, "");
  const shown = sliceRange(points, range);
  const W = 300, H = 64;
  const vals = shown.map((p) => p.net_cents), lo = Math.min(...vals), hi = Math.max(...vals), span = hi - lo || 1;
  const coords = vals.map((v, i) => [((i / Math.max(1, vals.length - 1)) * W), (6 + (1 - (v - lo) / span) * (H - 12))] as const);
  const d = coords.map(([x, y], i) => `${i ? "L" : "M"}${x.toFixed(1)},${y.toFixed(1)}`).join("");
  const area = `${d} L${W},${H} L0,${H} Z`;
  const [ex, ey] = coords[coords.length - 1] ?? [W, H / 2];

  const label = zh ? `${rangeLabel(range, true)}净资产走势，点按查看详情` : `Net worth over the ${rangeLabel(range, false)}; open the full chart`;
  const line = <path d={d} fill="none" stroke="currentColor" strokeWidth="2" strokeLinejoin="round" strokeLinecap="round" vectorEffect="non-scaling-stroke" pathLength={1} className="nw-line" />;
  // On the pass's stub the trend sits in a frosted glass capsule with luminous fill and a live endpoint beacon.
  if (onPass) return (
    <button type="button" onClick={onOpen} data-testid={mini ? "net-worth-spark-mini" : "net-worth-spark"} aria-label={label}
      className="pass-spark grid gap-1 rounded-2xl px-3 pb-2 pt-2.5 text-center">
      <svg viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" className={cn("h-8 overflow-visible", mini ? "w-[110px]" : "w-[210px]")} aria-hidden="true">
        <defs>
          <linearGradient id={gradId} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="currentColor" stopOpacity="0.26" />
            <stop offset="100%" stopColor="currentColor" stopOpacity="0" />
          </linearGradient>
        </defs>
        <path d={area} fill={`url(#${gradId})`} className="nw-area" />
        {line}
        <circle cx={ex} cy={ey} r="4.5" fill="currentColor" opacity="0.25" />
        <circle cx={ex} cy={ey} r="2.6" fill="currentColor" />
      </svg>
      <span className="pass-label text-[10px] font-medium">{zh ? `净资产 · ${rangeLabel(range, true)}` : `Net worth · ${rangeLabel(range, false)}`}</span>
    </button>
  );
  // On a phone the trend rides beside the change line: a glance, one tap to the full chart.
  if (mini) return (
    <button type="button" onClick={onOpen} data-testid="net-worth-spark-mini" aria-label={label}
      className="flex shrink-0 items-center gap-1.5 rounded-lg bg-card px-2 py-1.5 shadow-[var(--shadow-card)]">
      <svg viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" className="h-7 w-20 overflow-visible text-[var(--acc)]" aria-hidden="true">{line}</svg>
      <Maximize2 className="size-3 text-muted-foreground" aria-hidden="true" />
    </button>
  );
  return (
    <button type="button" onClick={onOpen} data-testid="net-worth-spark"
      aria-label={label}
      className="group w-full rounded-xl bg-card p-3 text-left shadow-[var(--shadow-card)] motion-safe:transition-shadow hover:shadow-[var(--shadow-card),0_6px_20px_-8px_oklch(0.22_0.035_265/0.18)]">
      <span className="flex items-center justify-between text-xs text-muted-foreground"><span>{zh ? "走势 · " : "Trend · "}{rangeLabel(range, zh)}</span>
        <Maximize2 className="size-3.5 opacity-60 group-hover:opacity-100" aria-hidden="true" /></span>
      <svg viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" className="mt-2 h-12 w-full overflow-visible text-[var(--acc)]" aria-hidden="true">{line}</svg>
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
        <p className="hero-metric" data-testid="net-worth-dialog-amount"><Odometer value={money(at.net_cents, cur, true)} instant={!!scrub} /></p>
        <NetChange from={shown[0].net_cents} to={at.net_cents} cur={cur} zh={zh} note={scrub ? (zh ? `截至 ${day(scrub.date)}` : `as of ${day(scrub.date)}`) : rangeLabel(range, zh)} testId="net-worth-dialog-change" />
        <div className="mt-2"><NetWorthChart points={points} cur={cur} zh={zh} range={range} onRange={onRange} onScrub={setScrub} /></div>
      </DialogContent>
    </Dialog>
  );
}
