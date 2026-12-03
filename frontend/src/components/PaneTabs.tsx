import { useRef } from "react";
import { motion, useReducedMotion } from "motion/react";
import SlidingIndicator from "@/components/fx/SlidingIndicator";
import { EASE_OUT, moveDuration } from "@/lib/motion";
import { cn } from "@/lib/utils";

/**
 * A page's own sections as one tab row: each job is a tap from the top instead of a scroll down a long stack.
 * Months and each Plan view use it. Panels carry id `pane-<id>` and aria-labelledby `tab-<id>` (see PanePanel).
 * The underline is one mark that slides between tabs; it never blinks out and back in.
 */
export default function PaneTabs<T extends string>({ label, panes, value, onChange, testId, trailing }: {
  label: string; panes: { id: T; label: string; badge?: string | null }[]; value: T; onChange: (id: T) => void; testId?: string;
  /** A control that belongs on the same line, such as the month picker: one row of chrome, not two. */
  trailing?: React.ReactNode;
}) {
  const move = (e: React.KeyboardEvent, i: number) => {
    const j = e.key === "ArrowRight" ? i + 1 : e.key === "ArrowLeft" ? i - 1 : -1;
    if (j < 0 || j >= panes.length) return;
    e.preventDefault();
    onChange(panes[j].id);
    document.getElementById(`tab-${panes[j].id}`)?.focus();
  };
  return (
    <div className="-mx-4 mb-8 flex items-center gap-4 border-b px-4 sm:mx-0 sm:px-0">
      <div role="tablist" aria-label={label} data-testid={testId}
        className="relative -mb-px flex min-w-0 gap-1 overflow-x-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
        <SlidingIndicator active={value} fit="underline" className="bg-foreground" />
        {panes.map((p, i) => {
          const on = p.id === value;
          return (
            <button key={p.id} id={`tab-${p.id}`} data-indicator={p.id} type="button" role="tab" aria-selected={on} aria-controls={`pane-${p.id}`} tabIndex={on ? 0 : -1}
              onClick={() => onChange(p.id)} onKeyDown={(e) => move(e, i)}
              className={cn("relative inline-flex h-11 shrink-0 items-center gap-1.5 whitespace-nowrap border-b-2 border-transparent px-2.5 text-sm font-medium transition-colors focus-visible:outline-2 focus-visible:outline-ring sm:px-3",
                on ? "text-foreground" : "text-muted-foreground hover:text-foreground")}>
              {p.label}
              {p.badge && <span className={cn("tnum hidden rounded-full px-1.5 py-0.5 text-[11px] leading-none sm:inline", on ? "bg-[var(--tab-active)] text-[var(--acc)]" : "bg-muted text-muted-foreground")}>{p.badge}</span>}
            </button>
          );
        })}
      </div>
      {trailing && <div className="ml-auto hidden shrink-0 sm:block">{trailing}</div>}
    </div>
  );
}

/**
 * The selected pane's content. A new pane enters from the side of the tab that was chosen (16px, faded in once
 * the move is half done). The old pane leaves the layout at once: an exit that waits on an animation can be
 * stranded by a suspended lazy page, leaving two panes on screen. First paint does not animate.
 * Reduced motion: a 150ms fade, no movement. `order` gives the tabs' left-to-right order.
 */
export function PanePanel({ value, order, className, children, labelled = true }: {
  value: string; order: readonly string[]; className?: string; children: React.ReactNode;
  /** false when the content is not a tab panel (a sub-page under a segmented control) */
  labelled?: boolean;
}) {
  const reduce = useReducedMotion();
  const prev = useRef(value);
  const dir = useRef(0);
  const changed = useRef(false);
  if (prev.current !== value) {
    dir.current = Math.sign(order.indexOf(value) - order.indexOf(prev.current));
    prev.current = value;
    changed.current = true;
  }
  const d = moveDuration("indicator");
  return (
    <motion.div key={value}
      {...(labelled ? { role: "tabpanel", id: `pane-${value}`, "aria-labelledby": `tab-${value}` } : {})}
      className={className}
      initial={!changed.current ? false : reduce ? { opacity: 0 } : { opacity: 0, x: dir.current * 16 }}
      animate={reduce
        ? { opacity: 1, transition: { duration: 0.15 } }
        : { opacity: 1, x: 0, transition: { x: { duration: d, ease: EASE_OUT }, opacity: { duration: d * 0.5, delay: d * 0.45, ease: "linear" } } }}>
      {children}
    </motion.div>
  );
}
