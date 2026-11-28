/**
 * A half-circle gauge from 0 to 100%, with coloured zones and the value drawn on top; the arc and its knob sweep
 * into place together. Idea from Magic UI's animated circular progress bar (MIT), redrawn as a half circle.
 */
import { EASE_OUT_QUINT } from "@/lib/motion";
import { animate, motion, useMotionValue, useReducedMotion, useTransform } from "motion/react";
import { useEffect } from "react";

type Zone = { to: number; color: string };

const R = 80, CX = 100, CY = 96, LEN = Math.PI * R;
const pt = (f: number, r = R) => { const a = Math.PI * (1 - f); return [CX + r * Math.cos(a), CY - r * Math.sin(a)] as const; };
const arc = (a: number, b: number) => { const [x1, y1] = pt(a), [x2, y2] = pt(b); return `M ${x1} ${y1} A ${R} ${R} 0 0 1 ${x2} ${y2}`; };

export function Gauge({ value, zones, track = "rgba(255,255,255,0.12)", marks = [], glow = true }: { value: number; zones: Zone[]; track?: string; marks?: number[]; glow?: boolean }) {
  const reduce = useReducedMotion();
  const v = Math.max(0, Math.min(1, value));
  const color = (zones.find((z) => v < z.to) ?? zones[zones.length - 1]).color;
  const p = useMotionValue(reduce ? v : 0);
  useEffect(() => {
    if (reduce) { p.set(v); return; }
    const a = animate(p, v, { duration: 1.2, ease: EASE_OUT_QUINT, delay: 0.15 });
    return () => a.stop();
  }, [v, reduce, p]);
  const offset = useTransform(p, (f) => LEN * (1 - Math.max(f, 0.012)));
  const kx = useTransform(p, (f) => pt(f)[0]);
  const ky = useTransform(p, (f) => pt(f)[1]);
  let start = 0;
  return (
    <svg viewBox="0 0 200 110" className="w-full overflow-visible" aria-hidden="true">
      <path d={arc(0, 1)} stroke={track} strokeWidth={glow ? 14 : 8} strokeLinecap="round" fill="none" />
      {zones.length > 1 && zones.map((z, i) => { const d = arc(start + 0.004, Math.min(1, z.to) - 0.004); start = z.to; return <path key={i} d={d} stroke={z.color} strokeOpacity={0.25} strokeWidth={glow ? 14 : 8} fill="none" />; })}
      <motion.path d={arc(0, 1)} stroke={color} strokeWidth={glow ? 14 : 8} strokeLinecap="round" fill="none" strokeDasharray={LEN}
        style={{ strokeDashoffset: offset, filter: glow ? `drop-shadow(0 0 6px ${color}99)` : undefined }} />
      {marks.map((m) => { const [x1, y1] = pt(m, R + 11), [x2, y2] = pt(m, R + 16); return <line key={m} x1={x1} y1={y1} x2={x2} y2={y2} stroke="currentColor" strokeOpacity={0.45} strokeWidth="1.5" strokeLinecap="round" />; })}
      {glow && <motion.circle r="7.5" fill="#fff" stroke={color} strokeWidth="3.5" cx={kx} cy={ky} />}
    </svg>
  );
}
