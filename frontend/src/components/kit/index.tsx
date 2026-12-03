/**
 * The kit for the airy direction (owner, 2026-12-03: "Nordic aviation minimalism + soft tactile glass").
 * Six primitives every screen builds from, so a page never invents its own card, header or segmented control:
 *
 *   TopMetaBar               a quiet line of context above a screen's hero (place · date · source)
 *   SplitHeroHeader          one light hero figure on the left, one status highlight on the right
 *   FramelessVisualCanvas    a chart with no box and no gridlines: feathered edges, HUD pills floating over it
 *   AtmosphericCard          the one blue-gradient card a viewport may hold, optionally perforated
 *   TactileSegmentedControl  a quiet track with a white pill that slides between choices
 *   (FloatingNavDock is AppShell's phone tab bar; it already follows the same rules.)
 *
 * Styling lives in index.css (.atmo-card, .seg, .hud-pill, .feather-x, @utility micro / hero-metric).
 */
import type { ReactNode } from "react";
import SlidingIndicator from "@/components/fx/SlidingIndicator";
import { cn } from "@/lib/utils";

/** A quiet context line above a screen's hero: what this is on the left (often the page's h1), when on the right. */
export function TopMetaBar({ children, trailing, className }: { children: ReactNode; trailing?: ReactNode; className?: string }) {
  return (
    <div className={cn("micro tabular flex min-w-0 flex-wrap items-baseline justify-between gap-x-3 gap-y-1", className)}>
      <div className="min-w-0">{children}</div>
      {trailing && <div className="shrink-0">{trailing}</div>}
    </div>
  );
}

/** The money with its currency sign and cents stepped back: "$" and ".55" small and grey, the dollars light and large. */
export function HeroAmount({ text, className }: { text: string; className?: string }) {
  const m = text.match(/^([−-]?)([^\d−-]*)([\d,]+)(\.\d+)?(.*)$/);
  if (!m) return <span className={className}>{text}</span>;
  const [, sign, cur, whole, cents, rest] = m;
  return (
    <span className={cn("hero-metric", className)}>
      {sign}{cur && <span className="mr-[0.04em] align-[0.42em] text-[0.46em] text-[var(--ink-2)]">{cur}</span>}{whole}
      {cents && <span className="text-[0.46em] text-[var(--ink-3)]">{cents}</span>}{rest}
    </span>
  );
}

/** One hero on the left (label above a light figure), one status highlight on the right. */
export function SplitHeroHeader({ label, figure, status, statusNote, className }: {
  label: ReactNode; figure: ReactNode; status?: ReactNode; statusNote?: ReactNode; className?: string;
}) {
  return (
    <div className={cn("flex items-end justify-between gap-4", className)}>
      <div className="min-w-0">
        <p className="micro">{label}</p>
        <div className="mt-1.5 min-w-0">{figure}</div>
      </div>
      {(status || statusNote) && (
        <div className="shrink-0 pb-1 text-right">
          {status && <p className="status-hi leading-tight">{status}</p>}
          {statusNote && <p className="micro mt-0.5">{statusNote}</p>}
        </div>
      )}
    </div>
  );
}

/** A chart without a frame: no border, no gridlines, edges feathered into the page, HUD pills on top. */
export function FramelessVisualCanvas({ children, hud, className, feather = true }: {
  children: ReactNode; hud?: ReactNode; className?: string; feather?: boolean;
}) {
  return (
    <div className={cn("relative", className)}>
      <div className={cn(feather && "feather-x")}>{children}</div>
      {hud && <div className="pointer-events-none absolute inset-x-0 top-0 flex justify-between gap-2 [&>*]:pointer-events-auto">{hud}</div>}
    </div>
  );
}

export function HudPill({ children, className }: { children: ReactNode; className?: string }) {
  return <span className={cn("hud-pill tabular inline-flex items-center gap-1.5 px-2.5 py-1 text-[12px] font-medium text-foreground", className)}>{children}</span>;
}

/** The one gradient card a viewport may hold. `perforated` adds the dashed tear line with side notches. */
export function AtmosphericCard({ children, stub, className, notch = true, ...rest }: {
  children: ReactNode; stub?: ReactNode; className?: string; notch?: boolean;
} & Omit<React.HTMLAttributes<HTMLElement>, "children">) {
  return (
    <section className={cn("atmo-card", className)} {...rest}>
      <div className="p-5 sm:p-6">{children}</div>
      {stub && <><div className="atmo-divider mx-0" data-notch={notch || undefined} /><div className="px-5 py-4 sm:px-6">{stub}</div></>}
    </section>
  );
}

/** A quiet track with a white pill that slides between choices. Works on white and on the atmospheric card. */
export function TactileSegmentedControl<T extends string>({ options, value, onChange, label, className, size = "md" }: {
  options: { value: T; label: ReactNode; sub?: ReactNode }[]; value: T; onChange: (v: T) => void; label: string;
  className?: string; size?: "sm" | "md";
}) {
  return (
    <div role="radiogroup" aria-label={label} className={cn("seg relative", className)}>
      <SlidingIndicator active={value} className="seg-thumb" />
      {options.map((o) => (
        <button key={o.value} type="button" role="radio" aria-checked={o.value === value} data-indicator={o.value}
          onClick={() => onChange(o.value)}
          className={cn("seg-item press", size === "sm" && "py-1.5 text-[12px]")}>
          <span className="relative block">{o.label}</span>
          {o.sub && <small className="tabular relative mt-0.5 block text-[11px] font-normal text-[var(--ink-2)]">{o.sub}</small>}
        </button>
      ))}
    </div>
  );
}
