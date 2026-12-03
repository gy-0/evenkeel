import { money } from "@/format";
import { cn } from "@/lib/utils";
import { CategoryBar } from "@/components/ui/category-bar";

/**
 * Credit utilization, drawn as the story it actually is: one number is only the aggregate — what a score
 * weighs is also how the load is spread across cards. The bands a score cares about are one segmented bar
 * (Tremor's category bar) with a marker where you stand, and each card gets the same bar at its own size.
 * Everything here renders the server's cents; nothing computes.
 *
 * Severity semantics (visual engagement audit §7): the bands read neutral → amber → red, escalating.
 * Utilization under 30% is ink — normal doesn't need a reward, abnormal needs to be seen. Green never
 * appears here; it belongs to money coming in.
 */

export type UtilTier = "best" | "fine" | "high" | "severe";
/** The bands a credit score cares about: best under 10%, fine under 30%, weighing 30–50%, severe over 50%. */
export function utilTier(u: number): UtilTier {
  if (u < 0.1) return "best";
  if (u < 0.3) return "fine";
  if (u < 0.5) return "high";
  return "severe";
}
export const TIER_COLOR: Record<UtilTier, string> = {
  best: "var(--foreground)",
  fine: "var(--foreground)",
  high: "var(--warning)",
  severe: "var(--negative)",
};
/** The bands as widths of 100%, and the colour each band wears on the bar. */
const BANDS = [10, 20, 20, 50];
export const BAND_COLOR: Record<UtilTier, string> = {
  best: "color-mix(in oklab, var(--foreground) 16%, var(--card))",
  fine: "color-mix(in oklab, var(--foreground) 30%, var(--card))",
  high: "color-mix(in oklab, var(--warning) 75%, var(--card))",
  severe: "color-mix(in oklab, var(--negative) 75%, var(--card))",
};
const COLORS = [BAND_COLOR.best, BAND_COLOR.fine, BAND_COLOR.high, BAND_COLOR.severe];

export function UtilizationBar({ value, label }: { value: number; label: string }) {
  const v = Math.max(0, Math.min(1, value));
  return (
    <div data-testid="utilization-gauge" data-tier={utilTier(v)}>
      <CategoryBar focus values={BANDS} colors={COLORS} labelSuffix="%" marker={{ value: v * 100, color: "var(--foreground)", label }} />
    </div>
  );
}

/** Each card's own load: aggregate numbers hide the one card pinned at 90%, and a score sees it anyway. */
export function PerCardBars({ cards, cur, zh }: {
  cards: { id: string; name: string; mask?: string | null; balance_cents: number; limit_cents: number | null; utilization: number | null }[];
  cur: string; zh: boolean;
}) {
  const rows = cards.filter((c) => c.limit_cents && c.utilization !== null).sort((a, b) => (b.utilization ?? 0) - (a.utilization ?? 0));
  if (!rows.length) return null;
  return (
    <ul className="space-y-4" data-testid="per-card-utilization">
      {rows.map((c) => {
        const u = c.utilization!;
        const tier = utilTier(u);
        return (
          <li key={c.id} data-severity={tier}>
            <div className="flex items-baseline justify-between gap-3 text-[13px]">
              <span className="min-w-0 truncate font-medium">
                {c.name}{c.mask ? <span className="tnum font-normal text-muted-foreground"> ·· {c.mask}</span> : ""}
              </span>
              <span className="tnum shrink-0 text-muted-foreground">
                {money(c.balance_cents, cur)} <span className="opacity-60">/ {money(c.limit_cents!, cur)}</span>
                <span className={cn("ml-2 inline-block w-10 text-right font-semibold", tier === "severe" ? "text-negative" : "text-foreground")}>{Math.round(u * 100)}%</span>
              </span>
            </div>
            <CategoryBar className="mt-2" size="sm" showLabels={false} focus values={BANDS} colors={COLORS}
              marker={{ value: Math.min(1, u) * 100, color: "var(--foreground)", label: `${c.name} ${Math.round(u * 100)}%` }} />
          </li>
        );
      })}
      <p className="pt-1 text-[12px] leading-relaxed text-muted-foreground">
        {zh ? "信用分不只看总额——任何一张卡单独用得太满，一样会被看见。" : "A score sees more than the total — any single card pinned near its limit counts against you too."}
      </p>
    </ul>
  );
}
