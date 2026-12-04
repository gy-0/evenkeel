import { useLayoutEffect, useRef, useState } from "react";
import { animate, motion, useMotionValue, useReducedMotion, type AnimationPlaybackControls } from "motion/react";
import { cn } from "@/lib/utils";

/**
 * One selection mark shared by every item of a tab row, segmented control or tab bar. It never jumps or
 * remounts: on a change the edge facing the new item leaves first and arrives at 60% of the move, the other
 * edge follows, so the mark stretches on the way; at its longest it is 15% thinner, then settles.
 * Items mark themselves with `data-indicator="<key>"`; the indicator's parent is the track and must be positioned.
 * `fit="underline"` draws a 2px rule along the item's bottom edge; `fit="box"` fills the item.
 * Resizes and first paint place it without motion: they are not transitions.
 */
export default function SlidingIndicator({ active, fit = "box", className, kind = "indicator" }: {
  active: string | null; fit?: "box" | "underline"; className?: string;
  /** "highlight" follows a pointer down a menu: shorter, so it never lags the cursor */
  kind?: "indicator" | "highlight";
}) {
  // The track is found through the indicator's own element: its ref is attached before this component's
  // layout effects run, unlike a ref on the parent, so the first frame is already placed.
  const self = useRef<HTMLSpanElement>(null);
  const track = { get current() { return self.current?.parentElement ?? null; } };
  const x = useMotionValue(0), w = useMotionValue(0), top = useMotionValue(0), h = useMotionValue(0);
  const sy = useMotionValue(1), opacity = useMotionValue(0);
  const reduce = useReducedMotion();
  const running = useRef<AnimationPlaybackControls[]>([]);
  const shown = useRef(false);

  const measure = () => {
    const t = track.current;
    const el = active == null || !t ? null : t.querySelector<HTMLElement>(`[data-indicator="${CSS.escape(active)}"]`);
    if (!t || !el) return null;
    const r = el.getBoundingClientRect(), tr = t.getBoundingClientRect();
    const left = r.left - tr.left + t.scrollLeft;
    return fit === "underline"
      ? { left, width: r.width, top: r.bottom - tr.top + t.scrollTop - 2, height: 2 }
      : { left, width: r.width, top: r.top - tr.top + t.scrollTop, height: r.height };
  };
  const stop = () => { running.current.forEach((a) => a.stop()); running.current = []; };
  const place = () => {
    const m = measure();
    if (!m) { opacity.set(0); shown.current = false; return; }
    x.set(m.left); w.set(m.width); top.set(m.top); h.set(m.height); sy.set(1); opacity.set(1); shown.current = true;
  };

  // The selection changed: move from wherever the mark is now (mid-flight included) to the new item.
  // Along a row it travels sideways (15% thinner at its longest); down a menu it travels vertically.
  useLayoutEffect(() => {
    const m = measure();
    if (!m || !shown.current || reduce) { stop(); place(); return; }
    const vertical = Math.abs(m.top - top.get()) > Math.abs(m.left - x.get());
    const [pos, len, P1, S1] = vertical ? [top, h, m.top, m.height] : [x, w, m.left, m.width];
    const [cross, C1, CS1] = vertical ? [x, m.left, m.width] : [top, m.top, m.height];
    cross.set(C1); (vertical ? w : h).set(CS1);
    const A0 = pos.get(), B0 = A0 + len.get(), A1 = P1, B1 = P1 + S1;
    if (Math.abs(A0 - A1) < 0.5 && Math.abs(B0 - B1) < 0.5) return;
    const forward = A1 > A0;
    const isHighlight = kind === "highlight";
    const leadSpring = isHighlight
      ? { type: "spring" as const, stiffness: 620, damping: 42, mass: 0.65 }
      : { type: "spring" as const, stiffness: 520, damping: 36, mass: 0.72 };
    const trailSpring = isHighlight
      ? { type: "spring" as const, stiffness: 540, damping: 40, mass: 0.7 }
      : { type: "spring" as const, stiffness: 430, damping: 34, mass: 0.78 };
    stop();
    sy.set(1);
    running.current = [
      animate(pos, A1, forward ? trailSpring : leadSpring),
      animate(len, S1, forward ? leadSpring : trailSpring),
    ];
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [active, reduce]);

  // Layout changes (fonts, badges, viewport) re-place it without animation.
  useLayoutEffect(() => {
    const t = track.current;
    if (!t || typeof ResizeObserver === "undefined") return;
    const ro = new ResizeObserver(() => { if (!running.current.some((a) => a.state === "running")) place(); });
    ro.observe(t);
    t.querySelectorAll("[data-indicator]").forEach((el) => ro.observe(el));
    return () => ro.disconnect();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [active]);

  return (
    <motion.span ref={self} aria-hidden="true" data-testid="sliding-indicator"
      className={cn("pointer-events-none absolute left-0 top-0", className)}
      style={{ x, y: top, width: w, height: h, scaleY: sy, opacity, contain: "layout size" }} />
  );
}

/**
 * A menu's or select's highlight as one block that glides from item to item with the pointer or the arrow keys
 * (pattern f) instead of each row lighting up on its own. Radix moves focus to the highlighted item; this follows
 * focus, and hides the block when focus leaves the items.
 */
export function useMenuHighlight() {
  const [active, setActive] = useState<string | null>(null);
  const n = useRef(0);
  const ITEM = '[role^="menuitem"],[role="option"]';
  return {
    active,
    onFocusCapture: (e: React.FocusEvent) => {
      const el = (e.target as HTMLElement).closest<HTMLElement>(ITEM);
      if (!el || el.hasAttribute("data-disabled")) return;
      const k = String(++n.current);
      el.dataset.indicator = k;
      setActive(k);
    },
    onBlurCapture: (e: React.FocusEvent) => {
      const next = e.relatedTarget as HTMLElement | null;
      if (!next?.closest?.(ITEM)) setActive(null);
    },
  };
}
