/**
 * Fades the page in whenever `k` changes (a new page or section). Opacity alone, so
 * nothing inside it loses `position: fixed` (a transform or filter on an ancestor would break the Ask layout).
 */
import { EASE_OUT_QUINT } from "@/lib/motion";
import { animate, useReducedMotion } from "motion/react";
import { useLayoutEffect, useRef, type ReactNode } from "react";

export function PageFade({ k, children }: { k: string; children: ReactNode }) {
  const reduce = useReducedMotion();
  const ref = useRef<HTMLDivElement>(null);
  const first = useRef(true);
  useLayoutEffect(() => {
    if (first.current) { first.current = false; return; }
    if (reduce || !ref.current) return;
    const a = animate(ref.current, { opacity: [0, 1] }, { duration: 0.26, ease: EASE_OUT_QUINT });
    return () => a.stop();
  }, [k, reduce]);
  return <div ref={ref}>{children}</div>;
}
