/**
 * Pull down at the top of a page to refresh, as in native apps (phones, preview only). A spring-loaded indicator
 * follows the finger; past the threshold, letting go runs onRefresh while a spinner turns.
 */
import { animate, motion, useMotionValue, useTransform } from "motion/react";
import { RotateCw } from "lucide-react";
import { useEffect, useRef, useState, type ReactNode } from "react";

const THRESHOLD = 72;

export function PullToRefresh({ onRefresh, children, label }: { onRefresh: () => Promise<unknown> | void; children: ReactNode; label: string }) {
  const y = useMotionValue(0);
  const [busy, setBusy] = useState(false);
  const start = useRef<number | null>(null);
  const rotate = useTransform(y, [0, THRESHOLD], [0, 270]);
  const opacity = useTransform(y, [0, 24, THRESHOLD], [0, 0.4, 1]);
  useEffect(() => {
    const down = (e: TouchEvent) => { start.current = window.scrollY <= 0 && !busy ? e.touches[0].clientY : null; };
    const move = (e: TouchEvent) => {
      if (start.current === null) return;
      const d = e.touches[0].clientY - start.current;
      if (d <= 0) { y.set(0); return; }
      y.set(Math.min(120, d * 0.5));          // resistance: the indicator moves half as far as the finger
    };
    const up = async () => {
      if (start.current === null) return;
      start.current = null;
      if (y.get() >= THRESHOLD) {
        setBusy(true);
        animate(y, THRESHOLD * 0.75, { type: "spring", bounce: 0.2, duration: 0.3 });
        try { await onRefresh(); } finally { setBusy(false); animate(y, 0, { type: "spring", bounce: 0, duration: 0.35 }); }
      } else animate(y, 0, { type: "spring", bounce: 0, duration: 0.3 });
    };
    window.addEventListener("touchstart", down, { passive: true });
    window.addEventListener("touchmove", move, { passive: true });
    window.addEventListener("touchend", up);
    return () => { window.removeEventListener("touchstart", down); window.removeEventListener("touchmove", move); window.removeEventListener("touchend", up); };
  }, [busy, onRefresh, y]);
  return (
    <>
      <motion.div aria-hidden={!busy} role="status" aria-label={busy ? label : undefined} style={{ y, opacity }}
        className="pointer-events-none fixed inset-x-0 top-10 z-20 flex justify-center lg:hidden">
        <span className="grid size-9 place-items-center rounded-full bg-card shadow-[var(--shadow-card)]">
          <motion.span style={{ rotate }} className={busy ? "animate-spin" : undefined}><RotateCw className="size-4 text-[var(--acc-ink)]" /></motion.span>
        </span>
      </motion.div>
      {children}
    </>
  );
}
