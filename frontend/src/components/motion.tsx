import { useEffect, useRef, useState } from "react";
import { cn } from "@/lib/utils";

/** Stripe's hover arrow: a chevron whose shaft draws in and steps right when its link or button is hovered. */
export function HoverArrow({ className }: { className?: string }) {
  return (
    <svg className={cn("hover-arrow size-2.5", className)} viewBox="0 0 10 10" fill="none" stroke="currentColor" strokeWidth={1.6} aria-hidden="true">
      <path className="ha-line" d="M0 5h7" />
      <path className="ha-tip" d="M1 1l4 4-4 4" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

const reduced = () => typeof window !== "undefined" && !!window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;

/**
 * A money figure whose digits roll into place, like Stripe's live GDP counter.
 * Screen readers get the plain value; the rolling columns are decorative.
 */
export function Odometer({ value, className }: { value: string; className?: string }) {
  const [shown, setShown] = useState(reduced());
  useEffect(() => {
    if (shown) return;
    const id = requestAnimationFrame(() => requestAnimationFrame(() => setShown(true)));
    return () => cancelAnimationFrame(id);
  }, [shown]);
  const chars = [...value];
  const digits = chars.filter((c) => /\d/.test(c)).length;
  let seen = 0;
  return (
    <span className={cn("tnum", className)} aria-label={value} role="text">
      <span className="odo" aria-hidden="true">
        {chars.map((c, i) => {
          if (!/\d/.test(c)) return <span key={i}>{c}</span>;
          const d = Number(c);
          const delay = (digits - ++seen) * 35;
          return (
            <span key={i} className="odo-col">
              {/* the column is as wide as its final digit, so proportional figures (a serif "1") leave no gap */}
              <span className="odo-size">{c}</span>
              <span className="odo-strip" style={{ transform: `translateY(-${shown ? d : 0}em)`, ["--odo-delay" as string]: `${delay}ms` }}>
                {Array.from({ length: 10 }, (_, n) => <span key={n}>{n}</span>)}
              </span>
            </span>
          );
        })}
      </span>
    </span>
  );
}

/** Plaid-style reveal: children rise 16px and fade in the first time they scroll into view. */
export function Reveal({ children, delay = 0, className, as: Tag = "div" }: { children: React.ReactNode; delay?: number; className?: string; as?: "div" | "section" | "li" }) {
  const ref = useRef<HTMLElement>(null);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    if (reduced() || !("IntersectionObserver" in window)) { el.classList.add("is-in"); return; }
    const io = new IntersectionObserver(([e]) => { if (e.isIntersecting) { el.classList.add("is-in"); io.disconnect(); } }, { rootMargin: "0px 0px -8% 0px" });
    io.observe(el);
    return () => io.disconnect();
  }, []);
  return <Tag ref={ref as React.Ref<never>} className={cn("reveal", className)} style={{ ["--reveal-delay" as string]: `${delay}ms` }}>{children}</Tag>;
}
