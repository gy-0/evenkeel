/**
 * Fades and un-blurs its children into place. Adapted from Magic UI's BlurFade (MIT, https://magicui.design).
 * Respects reduced motion: the content simply appears.
 */
import { EASE_OUT_QUINT } from "@/lib/motion";
import { motion, useReducedMotion } from "motion/react";
import type { ReactNode } from "react";

export function BlurFade({ children, className, delay = 0, y = 8, duration = 0.45 }: { children: ReactNode; className?: string; delay?: number; y?: number; duration?: number }) {
  const reduce = useReducedMotion();
  if (reduce) return <div className={className}>{children}</div>;
  return (
    <motion.div className={className} initial={{ opacity: 0, y, filter: "blur(6px)" }} animate={{ opacity: 1, y: 0, filter: "blur(0px)" }}
      transition={{ delay: 0.04 + delay, duration, ease: EASE_OUT_QUINT }}>
      {children}
    </motion.div>
  );
}
