import { useEffect, useId, useMemo, useRef, useState } from "react";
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
          } else if (e.key === "Escape") pick(null);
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
