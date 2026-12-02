import { cn } from "@/lib/utils";

/**
 * A page's own sections as one tab row: each job is a tap from the top instead of a scroll down a long stack.
 * Months and each Plan view use it. Panels carry id `pane-<id>` and aria-labelledby `tab-<id>`.
 */
export default function PaneTabs<T extends string>({ label, panes, value, onChange, testId }: {
  label: string; panes: { id: T; label: string; badge?: string | null }[]; value: T; onChange: (id: T) => void; testId?: string;
}) {
  const move = (e: React.KeyboardEvent, i: number) => {
    const j = e.key === "ArrowRight" ? i + 1 : e.key === "ArrowLeft" ? i - 1 : -1;
    if (j < 0 || j >= panes.length) return;
    e.preventDefault();
    onChange(panes[j].id);
    document.getElementById(`tab-${panes[j].id}`)?.focus();
  };
  return (
    <div role="tablist" aria-label={label} data-testid={testId}
      className="-mx-4 mb-8 flex gap-1 overflow-x-auto border-b px-4 [scrollbar-width:none] sm:mx-0 sm:px-0 [&::-webkit-scrollbar]:hidden">
      {panes.map((p, i) => {
        const on = p.id === value;
        return (
          <button key={p.id} id={`tab-${p.id}`} type="button" role="tab" aria-selected={on} aria-controls={`pane-${p.id}`} tabIndex={on ? 0 : -1}
            onClick={() => onChange(p.id)} onKeyDown={(e) => move(e, i)}
            className={cn("relative -mb-px inline-flex h-11 shrink-0 items-center gap-1.5 whitespace-nowrap border-b-2 px-2.5 text-sm font-medium transition-colors focus-visible:outline-2 focus-visible:outline-ring sm:px-3",
              on ? "border-foreground text-foreground" : "border-transparent text-muted-foreground hover:text-foreground")}>
            {p.label}
            {p.badge && <span className={cn("tnum hidden rounded-full px-1.5 py-0.5 text-[11px] leading-none sm:inline", on ? "bg-foreground text-background" : "bg-muted text-muted-foreground")}>{p.badge}</span>}
          </button>
        );
      })}
    </div>
  );
}
