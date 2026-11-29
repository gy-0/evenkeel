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
import { cushionShort, payer } from "./Today";

/**
 * "Safe to spend": the number and the server figures behind it, in a card,
 * with today's cash drawn as one bar split into what's safe and what's set aside (bills, tax, cushion).
 */
export default function SafeHero({ s, cur, zh, onOpen }: { s: SafeToSpend; cur: string; zh: boolean; onOpen: () => void }) {
  const reduce = useReducedMotion();
  const when = day(s.until, false);
  const over = s.cents < 0;
  const note = provisionalNote(s, zh);
  // The drain metaphor: one thick cash bar where the three reservations peel away — bills first,
  // then tax, then the cushion — and what remains solid IS the big number itself. Only the part that
  // is truly the household's wears the data highlight --chart-1; the reservations are the three ink
  // greys the Review money-flow bar already uses, so colour = yours, grey = spoken for. The legend
  // never repeats the safe amount (the big number says it); each reservation carries its own why.
  const bills = s.bills ?? [];
  const biggest = [...bills].sort((a, b) => b.cents - a.cents)[0];
  const who = biggest ? payer(biggest.merchant) : "";
  const billWhy = !bills.length
    ? (zh ? "按过去的规律预计" : "from their past rhythm")
    : bills.length === 1
      ? who
      : (zh ? `${who}，另 ${bills.length - 1} 笔` : `${who} + ${bills.length - 1} more`);
  const parts = [
    { key: "safe", cents: Math.max(0, s.cents), color: "bg-[var(--chart-1)]", ink: false },
    { key: "bills", cents: s.bills_cents, color: "bg-foreground/45", ink: true,
      label: zh ? "账单" : "bills", why: billWhy },
    ...(s.tax_cents > 0 ? [{ key: "tax", cents: s.tax_cents, color: "bg-foreground/25", ink: true,
      label: zh ? "税" : "taxes", why: zh ? `收入的 ${s.tax_rate_pct}%` : `${s.tax_rate_pct}% of income` }] : []),
    ...(s.cushion_cents > 0 ? [{ key: "cushion", cents: s.cushion_cents, color: "bg-foreground/12", ink: true,
      label: zh ? "安全垫" : "cushion", why: zh ? `${s.cushion_months} 个月必需开支` : `${s.cushion_months} ${s.cushion_months === 1 ? "month" : "months"} of essentials` }] : []),
  ];
  const total = Math.max(1, parts.reduce((t, p) => t + p.cents, 0), s.cash_cents);
  return (
    <section aria-label={zh ? "能放心花" : "Safe to spend"} data-testid="safe-hero"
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
                        <p className="mb-2.5 text-xs font-medium text-muted-foreground">{zh ? `现在的现金 ${money(s.cash_cents, cur)}，灰色已另有安排` : `Your ${money(s.cash_cents, cur)} cash — grey is already spoken for`}</p>
            <div className="flex h-4 items-stretch gap-0.5 overflow-hidden rounded-full" aria-hidden="true" data-testid="safe-split-bar">
              {parts.filter((p) => p.cents > 0).map((p, i) => (
                <motion.span key={p.key} className={cn("h-full first:rounded-l-full last:rounded-r-full", p.color)}
                  style={{ borderRadius: i === 0 && parts.filter((q) => q.cents > 0).length === 1 ? "999px" : undefined }}
                  initial={reduce ? { width: `${(p.cents / total) * 100}%` } : p.ink ? { width: `${(p.cents / total) * 100}%`, y: "-110%", opacity: 0 } : { width: `${(p.cents / total) * 100}%` }}
                  animate={reduce ? undefined : p.ink ? { y: 0, opacity: 1 } : undefined}
                  transition={{ duration: 0.45, ease: EASE_OUT, delay: 0.35 + i * 0.18 }} />
              ))}
            </div>
            <ul className="mt-3 grid gap-x-4 gap-y-2.5 sm:grid-cols-3">
              {parts.filter((p) => p.key !== "safe").map((p) => (
                <li key={p.key} className="min-w-0" data-legend={p.key}>
                  <span className="flex items-center gap-1.5 text-xs text-muted-foreground"><span className={cn("size-2 shrink-0 rounded-[3px]", p.color)} aria-hidden="true" />{p.label}</span>
                  <span className="tnum mt-0.5 block text-[15px] font-semibold">{money(p.cents, cur)}</span>
                  <span className="mt-px block truncate text-xs text-muted-foreground" title={typeof p.why === "string" ? p.why : undefined}>{p.why}</span>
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
