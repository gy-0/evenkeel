/** Text with a light sweeping across it, for "working on it" labels. From Motion Primitives (MIT, motion-primitives.com). */
import { motion, useReducedMotion } from "motion/react";
import type { CSSProperties } from "react";
import { cn } from "@/lib/utils";

export function TextShimmer({ children, className, duration = 1.6, spread = 2 }: { children: string; className?: string; duration?: number; spread?: number }) {
  const reduce = useReducedMotion();
  if (reduce) return <span className={className}>{children}</span>;
  return (
    <motion.span
      className={cn("relative inline-block bg-[length:250%_100%,auto] bg-clip-text text-transparent [background-repeat:no-repeat,padding-box]",
        "[--base:color-mix(in_oklch,var(--foreground)_45%,transparent)] [--shine:var(--foreground)]", className)}
      initial={{ backgroundPosition: "100% center" }} animate={{ backgroundPosition: "0% center" }}
      transition={{ repeat: Infinity, duration, ease: "linear" }}
      style={{ "--spread": `${children.length * spread}px`,
        backgroundImage: "linear-gradient(90deg,#0000 calc(50% - var(--spread)),var(--shine),#0000 calc(50% + var(--spread))), linear-gradient(var(--base), var(--base))" } as CSSProperties}>
      {children}
    </motion.span>
  );
}
