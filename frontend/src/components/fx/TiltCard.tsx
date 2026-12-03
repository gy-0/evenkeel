/**
 * A payment card you can handle: it tilts toward the pointer or finger on a spring, a glare follows it across the
 * metal, and a tap turns it over. The technique (CSS custom properties driven by smoothed pointer position, a radial
 * glare and an edge highlight) follows React Bits' TiltedCard and react-parallax-tilt; the finishes are our own.
 * Under reduced motion it stays flat and still flips.
 */
import { motion, useMotionTemplate, useMotionValue, useReducedMotion, useSpring, useTransform } from "motion/react";
import { useRef, useState, type ReactNode } from "react";
import { cn } from "@/lib/utils";

export type Finish = "graphite" | "titanium" | "midnight" | "champagne" | "sky";

/** Brushed-metal faces: a base gradient, fine brushing lines and a soft vignette. Text colour follows the metal. */
export const FINISH: Record<Finish, { face: string; ink: "light" | "dark" }> = {
  graphite: {
    face: "linear-gradient(135deg, #3a3a3c 0%, #1f1f21 45%, #2c2c2e 70%, #161617 100%)",
    ink: "light",
  },
  titanium: {
    face: "linear-gradient(135deg, #f4f3f0 0%, #d9d7d2 40%, #ecebe7 65%, #c9c6c0 100%)",
    ink: "dark",
  },
  midnight: {
    face: "linear-gradient(135deg, #1d2a44 0%, #0e1628 50%, #18233a 75%, #0a1020 100%)",
    ink: "light",
  },
  /** Airy blue: pale periwinkle metal, the approved mock's card. */
  sky: {
    face: "linear-gradient(135deg, #f6f9ff 0%, #dbe6fb 45%, #b9cdf5 100%)",
    ink: "dark",
  },
  champagne: {
    face: "linear-gradient(135deg, #e9dcc4 0%, #c9b28c 42%, #e2d3b6 68%, #b59c74 100%)",
    ink: "dark",
  },
};

const BRUSH = "repeating-linear-gradient(90deg, rgba(255,255,255,0.035) 0px, rgba(255,255,255,0.035) 1px, transparent 1px, transparent 3px)";

export function TiltCard({ finish, front, back, label, className }: { finish: Finish; front: ReactNode; back: ReactNode; label: string; className?: string }) {
  const reduce = useReducedMotion();
  const ref = useRef<HTMLButtonElement>(null);
  const [flipped, setFlipped] = useState(false);
  // pointer position across the card, 0..1, smoothed by a spring so the card has weight
  const px = useMotionValue(0.5), py = useMotionValue(0.5), hover = useMotionValue(0);
  const sx = useSpring(px, { stiffness: 180, damping: 18, mass: 0.6 });
  const sy = useSpring(py, { stiffness: 180, damping: 18, mass: 0.6 });
  const glow = useSpring(hover, { stiffness: 200, damping: 25 });
  const rotX = useTransform(sy, [0, 1], [9, -9]);
  const rotY = useTransform(sx, [0, 1], [-12, 12]);
  const flip = useSpring(0, { stiffness: 140, damping: 20, mass: 0.9 });
  const rotateY = useTransform([rotY, flip], ([r, f]: number[]) => (reduce ? 0 : r) + f);
  const rotateX = useTransform(rotX, (r) => (reduce ? 0 : r));
  const gx = useTransform(sx, (v) => `${v * 100}%`), gy = useTransform(sy, (v) => `${v * 100}%`);
  const glare = useMotionTemplate`radial-gradient(circle at ${gx} ${gy}, rgba(255,255,255,0.38), rgba(255,255,255,0.08) 32%, transparent 60%)`;
  const sheen = useMotionTemplate`linear-gradient(115deg, transparent calc(${gx} - 30%), rgba(255,255,255,0.18) ${gx}, transparent calc(${gx} + 30%))`;

  const move = (e: React.PointerEvent) => {
    const r = ref.current?.getBoundingClientRect();
    if (!r) return;
    px.set(Math.min(1, Math.max(0, (e.clientX - r.left) / r.width)));
    py.set(Math.min(1, Math.max(0, (e.clientY - r.top) / r.height)));
  };
  const leave = () => { px.set(0.5); py.set(0.5); hover.set(0); };
  const turn = () => { const f = !flipped; setFlipped(f); flip.set(f ? 180 : 0); };
  const m = FINISH[finish];

  const face = (children: ReactNode, backSide?: boolean) => (
    <div className={cn("absolute inset-0 overflow-hidden rounded-[20px] [backface-visibility:hidden]", m.ink === "light" ? "text-white" : finish === "sky" ? "text-[#1c2b55]" : "text-[#1c1b19]")}
      style={{ background: `${BRUSH}, ${m.face}`, transform: backSide ? "rotateY(180deg)" : undefined,
        boxShadow: "inset 0 1px 0 rgba(255,255,255,0.25), inset 0 -1px 0 rgba(0,0,0,0.25), inset 0 0 0 1px rgba(255,255,255,0.06)" }}>
      <motion.div aria-hidden="true" className="pointer-events-none absolute inset-0 mix-blend-overlay" style={{ background: glare, opacity: glow }} />
      <motion.div aria-hidden="true" className="pointer-events-none absolute inset-0" style={{ background: sheen, opacity: glow }} />
      <div className="relative h-full p-5">{children}</div>
    </div>
  );

  return (
    <div className={cn("[perspective:1100px]", className)}>
      <motion.button ref={ref} type="button" onClick={turn} aria-pressed={flipped} aria-label={label}
        onPointerMove={move} onPointerEnter={() => hover.set(1)} onPointerLeave={leave} onPointerCancel={leave}
        className="relative block aspect-[1.586] w-full touch-pan-y rounded-[20px] text-left outline-none [transform-style:preserve-3d] focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2"
        style={{ rotateX, rotateY, boxShadow: "0 1px 1px rgba(0,0,0,0.08), 0 12px 24px -10px rgba(0,0,0,0.35), 0 30px 60px -30px rgba(0,0,0,0.45)" }}
        whileTap={reduce ? undefined : { scale: 0.98 }}>
        {face(front)}
        {face(back, true)}
      </motion.button>
    </div>
  );
}

/** An EMV chip drawn in metal: contacts, not a yellow rectangle. */
export function Chip({ finish }: { finish: Finish }) {
  const gold = finish === "champagne" || finish === "titanium" || finish === "sky";
  return (
    <svg viewBox="0 0 44 34" className="h-[30px] w-[40px] drop-shadow-[0_1px_0_rgba(255,255,255,0.25)]" aria-hidden="true">
      <defs>
        <linearGradient id={`chip-${finish}`} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor={gold ? "#f1e3bf" : "#e7e7e9"} />
          <stop offset="0.5" stopColor={gold ? "#c8a96a" : "#a9a9ae"} />
          <stop offset="1" stopColor={gold ? "#e8d4a2" : "#d4d4d8"} />
        </linearGradient>
      </defs>
      <rect x="0.5" y="0.5" width="43" height="33" rx="6" fill={`url(#chip-${finish})`} stroke="rgba(0,0,0,0.25)" />
      <path d="M0.5 12h13m17 0h13M0.5 22h13m17 0h13M13.5 0.5v33m17-33v33M13.5 12h17v10h-17z" stroke="rgba(0,0,0,0.28)" strokeWidth="1" fill="none" />
    </svg>
  );
}
