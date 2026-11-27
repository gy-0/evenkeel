import { motion, useReducedMotion } from "motion/react";
import { ArrowRight } from "lucide-react";
import type { SafeToSpend } from "@/api";
import { Odometer } from "./motion";
import { BlurFade } from "@/components/fx/BlurFade";
import { day, money } from "@/format";
import { provisionalNote, safeHeading, showPerDay } from "@/safe";
import { cn } from "@/lib/utils";
import { cushionShort } from "./Today";

/**
 * The redesigned "safe to spend" (preview, ?design=next): the same number and the same server figures, in a card,
 * with today's cash drawn as one bar split into what's safe and what's set aside (bills, tax, cushion).
 */
export default function SafeHeroNext({ s, cur, zh, onOpen }: { s: SafeToSpend; cur: string; zh: boolean; onOpen: () => void }) {
  const reduce = useReducedMotion();
  const when = day(s.until, false);
  const over = s.cents < 0;
  const note = provisionalNote(s, zh);
  const parts = [
    { key: "safe", label: zh ? "能放心花" : "Safe to spend", cents: Math.max(0, s.cents), color: "bg-emerald-500", dot: "bg-emerald-500" },
    { key: "bills", label: zh ? "账单" : "Bills", cents: s.bills_cents, color: "bg-sky-500", dot: "bg-sky-500" },
    ...(s.tax_cents > 0 ? [{ key: "tax", label: zh ? "税" : "Taxes", cents: s.tax_cents, color: "bg-violet-500", dot: "bg-violet-500" }] : []),
    ...(s.cushion_cents > 0 ? [{ key: "cushion", label: zh ? "安全垫" : "Cushion", cents: s.cushion_cents, color: "bg-amber-400", dot: "bg-amber-400" }] : []),
  ];
  const total = Math.max(1, parts.reduce((t, p) => t + p.cents, 0), s.cash_cents);
  return (
    <section aria-label={zh ? "能放心花" : "Safe to spend"} data-testid="safe-hero" data-design="next"
      className="relative overflow-hidden rounded-[28px] bg-card p-5 shadow-[0_1px_2px_rgba(10,37,64,0.05),0_20px_48px_-24px_rgba(10,37,64,0.25)] ring-1 ring-border sm:p-7">
      <div aria-hidden="true" className={cn("pointer-events-none absolute -right-20 -top-24 size-72 rounded-full blur-3xl", over ? "bg-amber-300/30" : "bg-emerald-300/35 dark:bg-emerald-400/15")} />
      <div aria-hidden="true" className="pointer-events-none absolute -left-24 top-24 size-64 rounded-full bg-sky-300/20 blur-3xl dark:bg-sky-400/10" />
      <div className="relative">
        <div className="flex flex-wrap items-center gap-2">
          <h1 className="flex items-center gap-2 text-[15px] font-medium text-foreground/80 sm:text-base">
            <span className="relative flex size-2" aria-hidden="true">
              {!over && !reduce && <span className="absolute inline-flex size-full animate-ping rounded-full bg-emerald-400 opacity-60" />}
              <span className={cn("relative inline-flex size-2 rounded-full", over ? "bg-amber-400" : "bg-emerald-500")} />
            </span>
            {safeHeading(s, zh)}
          </h1>
          {s.provisional && <span className="whitespace-nowrap rounded-full bg-amber-500/10 px-2 py-0.5 text-[11px] font-semibold text-amber-800 dark:text-amber-200" title={note ?? undefined}>{zh ? "估算" : "estimate"}</span>}
        </div>
        <button type="button" onClick={onOpen}
          aria-label={zh ? `能放心花 ${money(s.cents, cur)}，查看怎么算的` : `Safe to spend ${money(s.cents, cur)}. See how it's worked out`}
          className={cn("figure -ml-1 mt-2 block rounded-xl px-1 text-left text-[68px] leading-[0.95] tracking-[-0.03em] transition-colors hover:bg-muted/50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-400 sm:text-[92px]",
            over ? "text-foreground/70" : "text-foreground")}>
          <span data-testid="safe-figure"><Odometer value={(over ? "−" : "") + money(Math.abs(s.cents), cur)} /></span>
        </button>
        {showPerDay(s) && !over && (
          <p className="mt-2 text-[15px] text-muted-foreground">{zh ? "每天约 " : "About "}<b className="tnum font-semibold text-foreground">{money(s.per_day_cents, cur)}</b>{zh ? `，到${when}` : ` a day until ${when}`}</p>
        )}

        {over ? (
          <p className="mt-4 max-w-xl rounded-2xl bg-amber-500/10 p-4 text-[15px] leading-relaxed text-foreground/85" data-testid="safe-shortfall">
            {zh ? <>到{when}要付的账单{s.tax_cents > 0 ? "和税" : ""}，比现在的现金多 {money(-s.cents, cur)}。先付必需的，下面两周能看到什么时候有钱进来。</>
              : <>Bills{s.tax_cents > 0 ? " and tax" : ""} due before {when} are {money(-s.cents, cur)} more than your cash. Pay the essentials first; the two weeks below show when money comes in.</>}
          </p>
        ) : s.cents === 0 && cushionShort(s) ? (
          <div className="mt-4 max-w-xl rounded-2xl bg-emerald-500/[0.07] p-4" data-testid="safe-cushion-building">
            <p className="text-[15px] leading-relaxed text-foreground/85">
              {zh ? <>付完账单{s.tax_cents > 0 ? "和税" : ""}后剩下的 {money(s.cushion_cents, cur)} 都留作安全垫，目标是 {money(s.cushion_target_cents!, cur)}。攒够之前，先只花必需的。</>
                : <>After bills{s.tax_cents > 0 ? " and tax" : ""}, the {money(s.cushion_cents, cur)} left goes toward your {money(s.cushion_target_cents!, cur)} cushion. Until it's full, stick to essentials.</>}
            </p>
            <div className="mt-3 h-2.5 overflow-hidden rounded-full bg-emerald-500/15" role="progressbar" aria-label={zh ? "安全垫进度" : "Cushion progress"}
              aria-valuemin={0} aria-valuemax={s.cushion_target_cents!} aria-valuenow={s.cushion_cents}>
              <motion.div className="h-full rounded-full bg-gradient-to-r from-emerald-400 to-emerald-600" initial={{ width: reduce ? undefined : 0 }}
                animate={{ width: `${Math.min(100, (s.cushion_cents / Math.max(1, s.cushion_target_cents!)) * 100)}%` }} transition={{ duration: 0.9, ease: [0.22, 1, 0.36, 1], delay: 0.2 }} />
            </div>
          </div>
        ) : (
          <BlurFade delay={0.15} className="mt-5">
            <p className="mb-2 text-xs font-medium text-muted-foreground">{zh ? `现在的现金 ${money(s.cash_cents, cur)}，这样分` : `Your ${money(s.cash_cents, cur)} of cash, split`}</p>
            <div className="flex h-3 gap-1 overflow-hidden rounded-full" aria-hidden="true">
              {parts.filter((p) => p.cents > 0).map((p, i) => (
                <motion.span key={p.key} className={cn("h-full rounded-full", p.color)} initial={{ width: reduce ? `${(p.cents / total) * 100}%` : 0 }}
                  animate={{ width: `${(p.cents / total) * 100}%` }} transition={{ duration: 0.8, ease: [0.22, 1, 0.36, 1], delay: 0.2 + i * 0.08 }} />
              ))}
            </div>
            <ul className="mt-4 grid grid-cols-2 gap-x-4 gap-y-3 sm:grid-cols-4">
              {parts.map((p) => (
                <li key={p.key} className="min-w-0">
                  <span className="flex items-center gap-1.5 text-xs text-muted-foreground"><span className={cn("size-2 shrink-0 rounded-[3px]", p.dot)} aria-hidden="true" />{p.label}</span>
                  <span className="tnum mt-0.5 block text-[15px] font-semibold">{money(p.cents, cur)}</span>
                </li>
              ))}
            </ul>
          </BlurFade>
        )}
        {note && <p className="mt-2 text-xs text-muted-foreground">{note}</p>}
        <button type="button" onClick={onOpen} className="group mt-5 inline-flex items-center gap-1.5 rounded-full bg-foreground px-4 py-2 text-sm font-medium text-background transition-transform active:scale-[0.98]">
          {zh ? "看看怎么算的" : "How it's worked out"}<ArrowRight className="size-3.5 transition-transform group-hover:translate-x-0.5" />
        </button>
      </div>
    </section>
  );
}
