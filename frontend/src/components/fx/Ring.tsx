/** A small progress ring that fills to its value. Adapted from Magic UI's animated circular progress bar (MIT). */
import { EASE_OUT_QUINT } from "@/lib/motion";
import { motion, useReducedMotion } from "motion/react";
import type { ReactNode } from "react";

export function Ring({ value, color, size = 44, stroke = 5, children }: { value: number; color: string; size?: number; stroke?: number; children?: ReactNode }) {
  const reduce = useReducedMotion();
  const r = (size - stroke) / 2, c = 2 * Math.PI * r, v = Math.max(0, Math.min(1, value));
  return (
    <span className="relative inline-grid shrink-0 place-items-center" style={{ width: size, height: size }}>
      <svg width={size} height={size} className="-rotate-90" aria-hidden="true">
        <circle cx={size / 2} cy={size / 2} r={r} stroke="currentColor" strokeOpacity={0.1} strokeWidth={stroke} fill="none" />
        <motion.circle cx={size / 2} cy={size / 2} r={r} style={{ stroke: color }} strokeWidth={stroke} strokeLinecap="round" fill="none" strokeDasharray={c}
          initial={{ strokeDashoffset: reduce ? c * (1 - v) : c }} animate={{ strokeDashoffset: c * (1 - Math.max(v, 0.02)) }}
          transition={{ duration: 0.9, ease: EASE_OUT_QUINT, delay: 0.2 }} />
      </svg>
      {children && <span className="absolute inset-0 grid place-items-center text-[11px] font-semibold tnum">{children}</span>}
    </span>
  );
}
