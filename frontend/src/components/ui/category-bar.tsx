// Adapted from Tremor Raw CategoryBar v0.0.3 (https://github.com/tremorlabs/tremor, Apache-2.0).
// Changes: colours are CSS values instead of Tremor's palette keys; labels take a suffix; the marker eases into
// place on mount; segments can be muted except the one the marker sits in; the marker has an accessible label;
// no "0" label at the start (a bar starts at zero, and on a phone it crowded the first boundary).

import * as React from "react";
import { cn } from "@/lib/utils";

const sum = (arr: number[]) => arr.reduce((a, n) => a + n, 0);
const fmt = (n: number) => (Number.isInteger(n) ? n.toString() : n.toFixed(1));

function BarLabels({ values, suffix }: { values: number[]; suffix: string }) {
  const total = sum(values);
  let prefix = 0;
  let hidden = 0;
  return (
    <div className="relative mb-2 flex h-5 w-full text-[12px] font-medium text-muted-foreground" aria-hidden="true">
      {values.map((w, i) => {
        prefix += w;
        const show = (w >= 0.1 * total || hidden >= 0.09 * total) && total - prefix >= 0.1 * total && prefix >= 0.1 * total && prefix < 0.9 * total;
        hidden = show ? 0 : hidden + w;
        return (
          <div key={i} className="flex items-center justify-end pr-0.5" style={{ width: `${(w / total) * 100}%` }}>
            {show ? <span className="tnum block translate-x-1/2">{fmt(prefix)}{suffix}</span> : null}
          </div>
        );
      })}
      <div className="tnum absolute bottom-0 right-0 flex items-center">{fmt(total)}{suffix}</div>
    </div>
  );
}

export interface CategoryBarProps extends React.HTMLAttributes<HTMLDivElement> {
  values: number[];
  colors: string[];
  marker?: { value: number; color: string; label?: string };
  showLabels?: boolean;
  labelSuffix?: string;
  /** dim every segment but the one the marker sits in */
  focus?: boolean;
  size?: "sm" | "md";
}

export const CategoryBar = React.forwardRef<HTMLDivElement, CategoryBarProps>(
  ({ values, colors, marker, showLabels = true, labelSuffix = "", focus = false, size = "md", className, ...props }, ref) => {
    const max = sum(values);
    const at = marker ? Math.max(0, Math.min(max, marker.value)) : 0;
    let acc = 0;
    const markerSeg = marker ? values.findIndex((v) => (acc += v) >= at && v > 0) : -1;
    const [left, setLeft] = React.useState(0);
    React.useEffect(() => {
      const id = requestAnimationFrame(() => setLeft((at / max) * 100));
      return () => cancelAnimationFrame(id);
    }, [at, max]);
    return (
      <div ref={ref} className={cn(className)} {...props}>
        {showLabels ? <BarLabels values={values} suffix={labelSuffix} /> : null}
        <div className={cn("relative flex w-full items-center", size === "md" ? "h-2.5" : "h-1.5")}>
          <div className="flex h-full flex-1 items-center gap-0.5 overflow-hidden rounded-full">
            {values.map((v, i) => (
              <div key={i} data-segment={i} className={cn("h-full transition-opacity", v === 0 && "hidden")}
                style={{ width: `${(v / max) * 100}%`, backgroundColor: colors[i], opacity: focus && marker && i !== markerSeg ? 0.35 : 1 }} />
            ))}
          </div>
          {marker ? (
            <div className="absolute w-2 -translate-x-1/2 transition-[left] duration-700 ease-[var(--ease-out)] motion-reduce:transition-none"
              style={{ left: `${left}%` }} role="img" aria-label={marker.label} data-marker="">
              <div className={cn("mx-auto w-1 rounded-full ring-2 ring-card", size === "md" ? "h-5" : "h-3.5")} style={{ backgroundColor: marker.color }} />
            </div>
          ) : null}
        </div>
      </div>
    );
  },
);
CategoryBar.displayName = "CategoryBar";
