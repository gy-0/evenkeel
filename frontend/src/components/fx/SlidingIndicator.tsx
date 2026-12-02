import { useLayoutEffect, useRef } from "react";
import { animate, motion, useMotionValue, useReducedMotion, type AnimationPlaybackControls } from "motion/react";
import { EASE_OUT, moveDuration } from "@/lib/motion";
import { cn } from "@/lib/utils";

/**
 * One selection mark shared by every item of a tab row, segmented control or tab bar. It never jumps or
 * remounts: on a change the edge facing the new item leaves first and arrives at 60% of the move, the other
 * edge follows, so the mark stretches on the way; at its longest it is 15% thinner, then settles.
 * Items mark themselves with `data-indicator="<key>"`; the indicator's parent is the track and must be positioned.
 * `fit="underline"` draws a 2px rule along the item's bottom edge; `fit="box"` fills the item.
 * Resizes and first paint place it without motion: they are not transitions.
 */
export default function SlidingIndicator({ active, fit = "box", className }: {
  active: string | null; fit?: "box" | "underline"; className?: string;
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
  useLayoutEffect(() => {
    const m = measure();
    if (!m || !shown.current || reduce) { stop(); place(); return; }
    top.set(m.top); h.set(m.height);
    const L0 = x.get(), R0 = L0 + w.get(), L1 = m.left, R1 = m.left + m.width;
    if (Math.abs(L0 - L1) < 0.5 && Math.abs(R0 - R1) < 0.5) return;
    const right = L1 > L0;
    const Lm = right ? L0 + (L1 - L0) * 0.35 : L1;
    const Rm = right ? R1 : R0 + (R1 - R0) * 0.35;
    const opts = { duration: moveDuration("indicator"), times: [0, 0.6, 1], ease: [EASE_OUT, EASE_OUT] as [typeof EASE_OUT, typeof EASE_OUT] };
    stop();
    running.current = [
      animate(x, [L0, Lm, L1], opts),
      animate(w, [R0 - L0, Rm - Lm, R1 - L1], opts),
      animate(sy, [sy.get(), 0.85, 1], opts),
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
