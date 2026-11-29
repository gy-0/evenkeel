import { EASE_OUT } from "@/lib/motion";
import { motion, useReducedMotion } from "motion/react";
import { ChevronRight } from "lucide-react";
import { PurchaseCheck } from "./PurchaseCheck";
import type { SafeToSpend } from "@/api";
import { Odometer } from "./motion";
import { BlurFade } from "@/components/fx/BlurFade";
import { day, money } from "@/format";
import { provisionalNote, safeHeading, showPerDay } from "@/safe";
import { cn } from "@/lib/utils";
import { cushionShort } from "./Today";

/**
 * "Safe to spend": the number and the server figures behind it, in a card,
 * with today's cash drawn as one bar split into what's safe and what's set aside (bills, tax, cushion).
 */
export default function SafeHero({ s, cur, zh, onOpen }: { s: SafeToSpend; cur: string; zh: boolean; onOpen: () => void }) {
  const reduce = useReducedMotion();
  const when = day(s.until, false);
  const over = s.cents < 0;
  const note = provisionalNote(s, zh);
  // The drain metaphor with the owner's colour law reconciled: data is drawn in the calm palette
  // (owner, 2026-11-28) — but the part that is truly the household's wears the positive green, because
  // money you can spend is money in. The set-asides sit behind it in the quieter palette seats, and the
  // bar reads as what it is: colour you keep, then what the month has already spoken for. The legend
  // repeats the amount only for the parts the big number doesn't already say.
  const parts = [
    { key: "safe", label: zh ? "能放心花" : "Safe to spend", cents: Math.max(0, s.cents), color: "bg-[var(--positive)]", dot: "bg-[var(--positive)]", ink: false },
    { key: "bills", label: zh ? "账单" : "for bills", cents: s.bills_cents, color: "bg-[var(--chart-3)]", dot: "bg-[var(--chart-3)]", ink: true },
    ...(s.tax_cents > 0 ? [{ key: "tax", label: zh ? "税" : "for taxes", cents: s.tax_cents, color: "bg-[var(--chart-5)]", dot: "bg-[var(--chart-5)]", ink: true }] : []),
    ...(s.cushion_cents > 0 ? [{ key: "cushion", label: zh ? "安全垫" : "the cushion", cents: s.cushion_cents, color: "bg-[var(--chart-2)]", dot: "bg-[var(--chart-2)]", ink: true }] : []),
  ];
  const total = Math.max(1, parts.reduce((t, p) => t + p.cents, 0), s.cash_cents);
  return (
    <section aria-label={zh ? "能放心花" : "Safe to spend"} data-testid="safe-hero"
      className="surface relative overflow-hidden p-5 sm:p-7">
      <div className="relative">
        <div className="flex flex-wrap items-center gap-2">
          <h1 className="flex items-center gap-2 text-[15px] font-medium text-foreground/80 sm:text-base">
            <span className={cn("size-1.5 rounded-full", over ? "bg-[var(--warning)]" : "bg-[var(--positive)]")} aria-hidden="true" />
            {safeHeading(s, zh)}
          </h1>
          {s.provisional && <span className="whitespace-nowrap rounded-full bg-muted px-2 py-0.5 text-[11px] font-medium text-muted-foreground" title={note ?? undefined}>{zh ? "估算" : "estimate"}</span>}
        </div>
        <button type="button" onClick={onOpen}
          aria-label={zh ? `能放心花 ${money(s.cents, cur)}，查看怎么算的` : `Safe to spend ${money(s.cents, cur)}. See how it's worked out`}
          className={cn("figure -ml-1 mt-2 block rounded-xl px-1 text-left text-[68px] leading-[0.95] tracking-[-0.03em] transition-colors hover:bg-muted/50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring sm:text-[92px]",
            over ? "text-foreground/70" : "text-foreground")}>
          <span data-testid="safe-figure"><Odometer value={money(s.cents, cur)} /></span>
        </button>
        {showPerDay(s) && !over && (
          <p className="mt-2 text-[15px] text-muted-foreground">{zh ? "每天约 " : "About "}<b className="tnum font-semibold text-foreground">{money(s.per_day_cents, cur)}</b>{zh ? `，到${when}` : ` a day until ${when}`}</p>
        )}

        {over ? (
          <p className="mt-4 max-w-xl rounded-2xl bg-muted p-4 text-[15px] leading-relaxed text-foreground/85" data-testid="safe-shortfall">
            {zh ? <>到{when}要付的账单{s.tax_cents > 0 ? "和税" : ""}，比现在的现金多 {money(-s.cents, cur)}。先付必需的，下面两周能看到什么时候有钱进来。</>
              : <>Bills{s.tax_cents > 0 ? " and tax" : ""} due before {when} are {money(-s.cents, cur)} more than your cash. Pay the essentials first; the two weeks below show when money comes in.</>}
          </p>
        ) : s.cents === 0 && cushionShort(s) ? (
          <div className="mt-4 max-w-xl rounded-2xl bg-muted p-4" data-testid="safe-cushion-building">
            <p className="text-[15px] leading-relaxed text-foreground/85">
              {zh ? <>付完账单{s.tax_cents > 0 ? "和税" : ""}后剩下的 {money(s.cushion_cents, cur)} 都留作安全垫，目标是 {money(s.cushion_target_cents!, cur)}。攒够之前，先只花必需的。</>
                : <>After bills{s.tax_cents > 0 ? " and tax" : ""}, the {money(s.cushion_cents, cur)} left goes toward your {money(s.cushion_target_cents!, cur)} cushion. Until it's full, stick to essentials.</>}
            </p>
            <div className="mt-3 h-2 overflow-hidden rounded-full bg-foreground/10" role="progressbar" aria-label={zh ? "安全垫进度" : "Cushion progress"}
              aria-valuemin={0} aria-valuemax={s.cushion_target_cents!} aria-valuenow={s.cushion_cents}>
              <motion.div className="h-full rounded-full bg-foreground" initial={{ width: reduce ? undefined : 0 }}
                animate={{ width: `${Math.min(100, (s.cushion_cents / Math.max(1, s.cushion_target_cents!)) * 100)}%` }} transition={{ duration: 0.9, ease: EASE_OUT, delay: 0.2 }} />
            </div>
          </div>
        ) : (
          <BlurFade delay={0.15} className="mt-5">
            <p className="mb-2.5 text-xs font-medium text-muted-foreground">{zh ? `现在的现金 ${money(s.cash_cents, cur)}，绿色是你的` : `Your ${money(s.cash_cents, cur)} cash — green is yours`}</p>
            <div className="flex h-3.5 items-stretch overflow-hidden rounded-full" aria-hidden="true" data-testid="safe-split-bar">
              {parts.filter((p) => p.cents > 0).map((p, i) => (
                <motion.span key={p.key} className={cn("h-full first:rounded-l-full last:rounded-r-full", p.color)}
                  style={{ borderRadius: i === 0 && parts.filter((q) => q.cents > 0).length === 1 ? "999px" : undefined }}
                  initial={{ width: reduce ? `${(p.cents / total) * 100}%` : 0 }}
                  animate={{ width: `${(p.cents / total) * 100}%` }} transition={{ duration: 0.8, ease: EASE_OUT, delay: 0.2 + i * 0.08 }} />
              ))}
            </div>
            <ul className="mt-3 grid grid-cols-2 gap-x-4 gap-y-2.5 sm:grid-cols-4">
              {parts.map((p) => (
                <li key={p.key} className="min-w-0">
                  <span className="flex items-center gap-1.5 text-xs text-muted-foreground"><span className={cn("size-2 shrink-0 rounded-[3px]", p.dot)} aria-hidden="true" />{p.label}</span>
                  {/* the safe amount is already the giant number above; repeating it here taught nothing */}
                  {p.key !== "safe" && <span className="tnum mt-0.5 block text-[15px] font-semibold">{money(p.cents, cur)}</span>}
                </li>
              ))}
            </ul>
          </BlurFade>
        )}
        <PurchaseCheck s={s} cur={cur} zh={zh} />
        {note && <p className="mt-2 text-xs text-muted-foreground">{note}</p>}
      </div>
      {/* a quiet row at the foot of the card, the way a settings list opens its detail */}
      <button type="button" onClick={onOpen} className="group relative -mx-5 -mb-5 mt-2 flex w-[calc(100%+2.5rem)] items-center justify-between border-t border-border px-5 py-3.5 text-left text-sm text-muted-foreground transition-colors hover:bg-muted/40 hover:text-foreground sm:-mx-7 sm:-mb-7 sm:w-[calc(100%+3.5rem)] sm:px-7">
        <span>{zh ? "看看怎么算的" : "How it's worked out"}</span>
        <ChevronRight className="size-4 transition-transform group-hover:translate-x-0.5" />
      </button>
    </section>
  );
}
