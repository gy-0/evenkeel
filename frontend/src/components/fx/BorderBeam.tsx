/**
 * A short light that travels around its parent's border. Adapted from Magic UI's BorderBeam (MIT, https://magicui.design).
 * The parent needs `relative` and a border radius; the beam stays still under reduced motion.
 */
import { motion, useReducedMotion, type MotionStyle } from "motion/react";
import type { CSSProperties } from "react";

export function BorderBeam({ size = 120, duration = 8, delay = 0, from = "#34d399", to = "#60a5fa", width = 1.5 }: { size?: number; duration?: number; delay?: number; from?: string; to?: string; width?: number }) {
  const reduce = useReducedMotion();
  if (reduce) return null;
  return (
    <div aria-hidden="true" className="pointer-events-none absolute inset-0 rounded-[inherit] border-(length:--beam-w) border-transparent mask-[linear-gradient(transparent,transparent),linear-gradient(#000,#000)] mask-intersect [mask-clip:padding-box,border-box]"
      style={{ "--beam-w": `${width}px` } as CSSProperties}>
      <motion.div className="absolute aspect-square bg-linear-to-l from-(--beam-from) via-(--beam-to) to-transparent"
        style={{ width: size, offsetPath: `rect(0 auto auto 0 round ${size}px)`, "--beam-from": from, "--beam-to": to } as MotionStyle}
        initial={{ offsetDistance: "0%" }} animate={{ offsetDistance: ["0%", "100%"] }}
        transition={{ repeat: Infinity, ease: "linear", duration, delay: -delay }} />
    </div>
  );
}
