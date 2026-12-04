import { useCallback, useRef } from "react";
import { cn } from "../lib/utils";

export type RulerTone = "comfortable" | "tight" | "no";

interface RulerSliderProps {
  value: number;
  max: number;
  step?: number;
  tone: RulerTone;
  label: string;
  formatMark: (v: number) => string;
  onChange: (next: number) => void;
}

const TICKS = 40;

/**
 * Precision tactile ruler slider inspired by analog financial instruments:
 * major/minor vertical tick marks, semantic glowing fill track, and a
 * pointer-captured needle thumb with full keyboard support.
 */
export function RulerSlider({
  value,
  max,
  step = 25,
  tone,
  label,
  formatMark,
  onChange,
}: RulerSliderProps) {
  const trackRef = useRef<HTMLDivElement>(null);
  const safeMax = Math.max(step, max);
  const clamped = Math.max(0, Math.min(safeMax, value));
  const pct = (clamped / safeMax) * 100;

  const snapFromClientX = useCallback(
    (clientX: number) => {
      const el = trackRef.current;
      if (!el) return;
      const rect = el.getBoundingClientRect();
      if (rect.width <= 0) return;
      const ratio = Math.max(0, Math.min(1, (clientX - rect.left) / rect.width));
      const raw = ratio * safeMax;
      const snapped = Math.round(raw / step) * step;
      onChange(Math.max(0, Math.min(safeMax, snapped)));
    },
    [onChange, safeMax, step],
  );

  const onPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    e.currentTarget.setPointerCapture(e.pointerId);
    snapFromClientX(e.clientX);
  };

  const onPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.buttons !== 1 && e.pointerType === "mouse") return;
    if (!e.currentTarget.hasPointerCapture(e.pointerId)) return;
    snapFromClientX(e.clientX);
  };

  const onKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
    if (e.key === "ArrowRight" || e.key === "ArrowUp") {
      e.preventDefault();
      onChange(Math.min(safeMax, clamped + step));
    } else if (e.key === "ArrowLeft" || e.key === "ArrowDown") {
      e.preventDefault();
      onChange(Math.max(0, clamped - step));
    } else if (e.key === "Home") {
      e.preventDefault();
      onChange(0);
    } else if (e.key === "End") {
      e.preventDefault();
      onChange(safeMax);
    }
  };

  const marks = [0, 0.25, 0.5, 0.75, 1].map((r) => Math.round((safeMax * r) / step) * step);
  const glowClass =
    tone === "comfortable"
      ? "ruler-glow-emerald"
      : tone === "tight"
        ? "ruler-glow-amber"
        : "ruler-glow-rose";

  return (
    <div className="select-none pt-1" data-testid="ruler-slider">
      <div
        ref={trackRef}
        role="slider"
        tabIndex={0}
        aria-label={label}
        aria-valuemin={0}
        aria-valuemax={safeMax}
        aria-valuenow={clamped}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onKeyDown={onKeyDown}
        className="relative flex h-11 cursor-ew-resize items-center touch-none rounded-xl focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--acc)]/45"
      >
        {/* Soft glowing range fill behind the ticks */}
        <div
          className={cn(
            "pointer-events-none absolute left-0 top-2.5 bottom-2.5 rounded-l-md transition-[width] duration-75 motion-reduce:transition-none",
            glowClass,
          )}
          style={{ width: `${pct}%` }}
          aria-hidden="true"
        />

        {/* Precision tick marks */}
        <div className="pointer-events-none relative flex w-full items-center justify-between" aria-hidden="true">
          {Array.from({ length: TICKS + 1 }, (_, i) => {
            const major = i % 10 === 0;
            const mid = !major && i % 5 === 0;
            const filled = (i / TICKS) * 100 <= pct + 0.5;
            return (
              <span
                key={i}
                className={cn(
                  "block w-[1.5px] rounded-full transition-colors duration-100 motion-reduce:transition-none",
                  major ? "h-5" : mid ? "h-3.5" : "h-2.5",
                  filled ? "bg-foreground/70" : "bg-foreground/18",
                )}
              />
            );
          })}
        </div>

        {/* Precision needle thumb */}
        <div
          className="ruler-needle pointer-events-none absolute top-1 bottom-1 w-[2.5px] -translate-x-1/2 rounded-full bg-foreground transition-[left] duration-75 motion-reduce:transition-none"
          style={{ left: `${pct}%` }}
          aria-hidden="true"
        />
      </div>

      {/* Numeric scale labels */}
      <div className="mt-1 flex items-center justify-between text-[11px] font-medium text-muted-foreground tnum">
        {marks.map((m, idx) => (
          <span key={idx}>{formatMark(m)}</span>
        ))}
      </div>
    </div>
  );
}
