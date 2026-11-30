import { useRef } from "react";
import { EASE_OUT } from "@/lib/motion";
import { motion, useInView, useReducedMotion } from "motion/react";
import { ChevronRight } from "lucide-react";
import { PurchaseCheck } from "./PurchaseCheck";
import { CashSleeve, sleeveCovers, useSleeveProgress } from "./CashSleeve";
import type { SafeToSpend } from "@/api";
import { Odometer } from "./motion";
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
  const heroRef = useRef<HTMLElement>(null);
  const inView = useInView(heroRef, { once: true, amount: 0.3 });
  const when = day(s.until, false);
  const over = s.cents < 0;
  const note = provisionalNote(s, zh);
  // The drain metaphor: one thick cash bar where the three reservations peel away — bills first,
  // then tax, then the cushion — and what remains solid IS the big number itself. Only the part that
  // is truly the household's wears the data highlight --chart-1; the reservations are the three ink
  // greys the Review money-flow bar already uses, so colour = yours, grey = spoken for. The legend
  // never repeats the safe amount (the big number says it); each reservation carries its own why.
  // The sleeve arc: the figure starts at today's cash and counts down as each sleeve slides on,
  // settling on the safe number the moment the last sleeve does. The countdown and the strip share
  // one clock (useSleeveProgress) so they can never tell two different stories mid-animation.
  const normal = !over && !(s.cents === 0 && cushionShort(s));
  const covers = sleeveCovers(s, zh);
  const { progress, running } = useSleeveProgress(s, normal ? covers : [], inView);
  const shownCents = normal ? (running ? Math.round(progress * s.cash_cents) : s.cents) : s.cents;
  return (
    <section ref={heroRef} aria-label={zh ? "能放心花" : "Safe to spend"} data-testid="safe-hero"
      className="surface relative overflow-hidden p-5 sm:p-7">
      <div className="relative">
        <div className="flex flex-wrap items-center gap-2">
          <h2 className="flex items-center gap-2 text-[15px] font-medium text-foreground/80 sm:text-base">
            <span className={cn("size-1.5 rounded-full", over ? "bg-[var(--warning)]" : "bg-[var(--positive)]")} aria-hidden="true" />
            {safeHeading(s, zh)}
          </h2>
          {s.provisional && <span className="whitespace-nowrap rounded-full bg-muted px-2 py-0.5 text-[11px] font-medium text-muted-foreground" title={note ?? undefined}>{zh ? "估算" : "estimate"}</span>}
        </div>
        <button type="button" onClick={onOpen}
          aria-label={zh ? `能放心花 ${money(s.cents, cur)}，查看怎么算的` : `Safe to spend ${money(s.cents, cur)}. See how it's worked out`}
          className={cn("figure -ml-1 mt-2 block rounded-xl px-1 text-left text-[48px] leading-[0.95] tracking-[-0.03em] transition-colors hover:bg-muted/50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring sm:text-[60px]",
            over ? "text-foreground/70" : "text-foreground")}>
          <span data-testid="safe-figure"><Odometer value={money(shownCents, cur)} instant={running} /></span>
        </button>
        {showPerDay(s) && !over && (
          <motion.p className="mt-2 text-[15px] text-muted-foreground" initial={false} animate={{ opacity: running ? 0 : 1 }} transition={{ duration: 0.35 }} aria-hidden={running || undefined}>
            {zh ? "每天约 " : "About "}<b className="tnum font-semibold text-foreground">{money(s.per_day_cents, cur)}</b>{zh ? `，到${when}` : ` a day until ${when}`}
          </motion.p>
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
          <div className="mt-5">
            <CashSleeve s={s} cur={cur} zh={zh} onOpen={onOpen} active={inView} />
          </div>
        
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
