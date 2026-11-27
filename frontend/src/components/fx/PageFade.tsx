/**
 * Fades the page in whenever `k` changes (a new page or section), in the redesign preview only. Opacity alone, so
 * nothing inside it loses `position: fixed` (a transform or filter on an ancestor would break the Ask layout).
 */
import { animate, useReducedMotion } from "motion/react";
import { useLayoutEffect, useRef, type ReactNode } from "react";
import { useNext } from "@/design";

export function PageFade({ k, children }: { k: string; children: ReactNode }) {
  const next = useNext();
  const reduce = useReducedMotion();
  const ref = useRef<HTMLDivElement>(null);
  const first = useRef(true);
  useLayoutEffect(() => {
    if (first.current) { first.current = false; return; }
    if (!next || reduce || !ref.current) return;
    const a = animate(ref.current, { opacity: [0, 1] }, { duration: 0.26, ease: [0.22, 1, 0.36, 1] });
    return () => a.stop();
  }, [k, next, reduce]);
  return <div ref={ref}>{children}</div>;
}
