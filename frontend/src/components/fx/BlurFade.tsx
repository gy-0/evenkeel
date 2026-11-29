/**
 * Fades and un-blurs its children into place. Adapted from Magic UI's BlurFade (MIT, https://magicui.design).
 * Respects reduced motion: the content simply appears.
 */
import { EASE_OUT } from "@/lib/motion";
import { motion, useReducedMotion } from "motion/react";
import type { ReactNode } from "react";

export function BlurFade({ children, className, delay = 0, y = 6, duration = 0.3 }: { children: ReactNode; className?: string; delay?: number; y?: number; duration?: number }) {
  const reduce = useReducedMotion();
  if (reduce) return <div className={className}>{children}</div>
  // No blur pass: sections remount on every subnav switch, and a defocus-to-sharp sweep reads as a flash
  // each time. A short opacity-and-drift entrance keeps the softness without the flicker.
  return (
    <motion.div className={className} initial={{ opacity: 0, y }} animate={{ opacity: 1, y: 0 }}
      transition={{ delay: 0.03 + delay, duration, ease: EASE_OUT }}>
      {children}
    </motion.div>
  );
}
