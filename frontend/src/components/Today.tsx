import { EASE_OUT } from "@/lib/motion";
import { useScrollFade } from "@/useScrollFade";
import { useState } from "react";
import { motion } from "motion/react";
import { ArrowRight, CreditCard , ArrowDownLeft } from "lucide-react";
import type { Overview, SafeToSpend } from "@/api";
import MerchantLogo from "./MerchantLogo";
import { Button } from "@/components/ui/button";
import { day, money, pretty } from "@/format";
import { showPerDay } from "@/safe";
import { cn } from "@/lib/utils";
import { useBottomSheet } from "@/components/ui/adaptive-sheet";


/** "Blue Bottle Cafe Payroll Dir Dep" → "Blue Bottle Cafe": who pays, without the bank's routing words. */
export const payer = (label: string) => pretty(label).replace(/\s+(payroll|dir(ect)?\s*dep(osit)?|ach|ppd|deposit|direct|pay)\b.*$/i, "").trim() || pretty(label);

/** The cushion is a target: when cash can't fill it, it holds what's left and safe to spend is 0, never negative. */
export const cushionShort = (s: SafeToSpend) => (s.cushion_target_cents ?? s.cushion_cents) > s.cushion_cents;

/** "set aside: bills $2,668 · taxes $7,300 · cushion $6,970" — the tax part only when there is one. */
export function setAsideParts(s: SafeToSpend, cur: string, zh: boolean): string[] {
  return [
    `${zh ? "账单" : "bills"} ${money(s.bills_cents, cur)}`.replace(" ", "\u00a0"),
    ...(s.tax_cents > 0 ? [`${zh ? "税" : "taxes"} ${money(s.tax_cents, cur)}`.replace(" ", "\u00a0")] : []),
    ...(s.cushion_cents > 0 ? [`${zh ? "安全垫" : "cushion"} ${money(s.cushion_cents, cur)}${cushionShort(s) ? (zh ? `（目标 ${money(s.cushion_target_cents!, cur)}）` : ` of ${money(s.cushion_target_cents!, cur)}`) : ""}`] : []),
  ];
}

/** The formula, line by line: cash − bills − taxes − cushion = safe. Every line is a real figure in cents. */
export function SafeBreakdown({ s, cur, zh, open, onOpenChange, onPlan, onBills, side = "right" }: {
  s: SafeToSpend; cur: string; zh: boolean; open: boolean; onOpenChange: (o: boolean) => void; onPlan: () => void; onBills?: () => void; side?: "right" | "bottom";
}) {
  const when = day(s.until, false);
  const m = (c: number) => money(c, cur, true);
  const rows: { key: string; label: string; hint: string; cents: number; action?: { label: string; on: () => void } }[] = [
    { key: "cash", label: zh ? "现在能用的现金" : "Cash you can use today", hint: zh ? "支票和储蓄账户的可用余额" : "Available in checking and savings", cents: s.cash_cents },
    { key: "bills", label: zh ? `${when}前要付的账单` : `Bills due before ${when}`,
      hint: (s.assumed_cents ?? 0) > 0
        ? (zh ? `其中 ${money(s.assumed_cents ?? 0, cur)} 是按单次扣款保守估计的固定开支（房租、保险、贷款），等它们重复出现后会换成准确数字` : `${money(s.assumed_cents ?? 0, cur)} of this is fixed costs estimated from single charges (rent, insurance, loans) until they repeat`)
        : (zh ? "按过去的规律预计的固定支出和订阅" : "Recurring bills and subscriptions, from their past rhythm"),
      cents: -s.bills_cents,
      action: onBills ? { label: zh ? "看账单" : "See bills", on: onBills } : undefined },
    ...(s.self_employed || s.tax_cents > 0 ? [{ key: "tax", label: zh ? `留给税（${s.tax_rate_pct}%）` : `Taxes set aside (${s.tax_rate_pct}%)`,
      hint: zh ? "按你自己交税的收入估算，已扣除本季已预缴的部分" : "On income you pay your own taxes on, less what you've already paid this quarter", cents: -s.tax_cents }] : []),
    { key: "cushion", label: (zh ? `安全垫（${s.cushion_months} 个月必需开支）` : `Cushion (${s.cushion_months} ${s.cushion_months === 1 ? "month" : "months"} of essentials)`)
        + (cushionShort(s) ? (zh ? `，目标 ${money(s.cushion_target_cents!, cur)}，还在攒` : `, filling toward ${money(s.cushion_target_cents!, cur)}`) : ""),
      hint: s.irregular
        ? (zh ? "收入不太稳定，所以多留了一些" : "Your income varies, so a little more is kept aside")
        : s.cushion_months === 1.5 && s.cushion_source === "auto"
          ? (zh ? "记录还不够判断收入稳不稳，先按偏保守留" : "Too little history to tell how steady income is, so a little extra is kept")
          : (zh ? "房租、水电、保险、买菜、交通这些必需开支" : "Rent, utilities, insurance, groceries, transport"), cents: -s.cushion_cents },
  ];
  const BS = useBottomSheet(side === "bottom");
  return (
    <BS.Root open={open} onOpenChange={onOpenChange}>
      <BS.Content side={side} className={cn("overflow-y-auto", side === "bottom" ? "max-h-[88dvh] rounded-t-3xl" : "w-full sm:max-w-md")}>
        <BS.Header className="px-6 pt-6">
          <BS.Title className="font-display text-[30px] font-normal leading-tight">{zh ? "这个数字怎么来的" : "How it's worked out"}</BS.Title>
          <BS.Description>{zh ? "全部由程序按你的余额和账单算出，没有让 AI 估。" : "Computed by code from your balances and bills. No AI guesses."}</BS.Description>
        </BS.Header>
        <div className="px-6 pb-8">
          <ol className="divide-y border-y" aria-label={zh ? "算式" : "Formula"}>
            {rows.map((r, i) => (
              <li key={r.key} data-part={r.key} data-cents={r.cents} className="flex items-start gap-3 py-3.5">
                <span className="tnum mt-0.5 w-4 shrink-0 text-center text-muted-foreground" aria-hidden="true">{i === 0 ? "" : "−"}</span>
                <div className="min-w-0 flex-1">
                  <p className="text-sm font-medium">{r.label}</p>
                  <p className="mt-0.5 text-xs leading-snug text-muted-foreground">{r.hint}</p>
                  {r.action && <button type="button" onClick={r.action.on} className="mt-1 text-xs font-medium text-positive underline-offset-4 hover:underline">{r.action.label} →</button>}
                </div>
                <span className="tnum shrink-0 whitespace-nowrap text-[15px] font-medium">{m(Math.abs(r.cents))}</span>
              </li>
            ))}
            <li data-part="safe" data-cents={s.cents} className="flex items-baseline gap-3 py-4">
              <span className="tnum w-4 shrink-0 text-center text-muted-foreground" aria-hidden="true">=</span>
              <p className="flex-1 text-sm font-semibold">{zh ? "能放心花" : "Safe to spend"}</p>
              <span className={cn("figure whitespace-nowrap text-[34px]", s.cents < 0 && "text-foreground/70")}>{s.cents < 0 ? "−" : ""}{m(Math.abs(s.cents))}</span>
            </li>
          </ol>
          <div className="mt-4 space-y-1.5 text-sm text-muted-foreground">
            {showPerDay(s) && <p>{zh ? `到${when}还有 ${s.days} 天，每天约 ${money(s.per_day_cents, cur)}。` : `${s.days} days until ${when}: about ${money(s.per_day_cents, cur)} a day.`}</p>}
            {s.next_income && <p>{zh ? `下一笔进账：${day(s.next_income.date, false)}，${payer(s.next_income.merchant)} ${money(s.next_income.cents, cur)}。` : `Next money in: ${money(s.next_income.cents, cur)} from ${payer(s.next_income.merchant)} on ${day(s.next_income.date, false)}.`}</p>}
            {!s.self_employed && s.tax_cents === 0 && <p>{zh ? "如果你自己交税（自由职业、1099），可以在规划里打开，税会先留出来。" : "If you pay your own taxes (freelance, 1099), turn it on in Plan and they're set aside first."}</p>}
          </div>
          <Button variant="outline" className="mt-6 h-10 w-full rounded-full" onClick={onPlan}>
            {zh ? "调整安全垫和税" : "Change cushion or taxes"}<ArrowRight />
          </Button>
        </div>
      </BS.Content>
    </BS.Root>
  );
}

/** Small screens get the breakdown as a bottom sheet; wide ones as a side panel. */
export function useSheetSide(): "right" | "bottom" {
  const [side] = useState<"right" | "bottom">(() => (typeof window !== "undefined" && window.innerWidth < 640 ? "bottom" : "right"));
  return side;
}

/** The next two weeks as a ribbon: each day, what leaves and what arrives, under a line of the cash you'll have. */
export function DayRibbon({ d, zh, onBills, onBill, onCard }: { d: Overview; zh: boolean; onBills: () => void; onBill?: (label: string) => void; onCard?: () => void }) {
  const ribbonFade = useScrollFade<HTMLDivElement>();
  const days = (d.forecast?.days ?? []).slice(0, 14);
  if (days.length < 7) return null;
  const cur = d.currency;
  const vals = days.map((x) => x.cents);
  const min = Math.min(...vals), max = Math.max(...vals), span = max - min || 1;
  const W = days.length * 100, H = 56;
  const xy = days.map((x, i) => [i * 100 + 50, H - 8 - ((x.cents - min) / span) * (H - 16)]);
  const path = xy.map(([x, y], i) => `${i ? "L" : "M"}${x},${y}`).join(" ");
  const lowI = vals.indexOf(min);
  const ins = days.flatMap((x) => x.events).filter((e) => e.kind === "income").reduce((s, e) => s + e.cents, 0);
  const outs = -days.flatMap((x) => x.events).filter((e) => e.kind !== "income").reduce((s, e) => s + e.cents, 0);
  const billEvents = days.flatMap((x) => x.events).filter((e) => e.kind === "bill");
  const anyAssumed = billEvents.some((e) => e.assumed);
  const emptyRibbon = billEvents.length === 0 && ins === 0;
  // A flat line with a "lowest" label is noise: the low point only means something once money actually moves.
  const flat = min === max;
  const whole = (c: number) => money(c, cur).replace(/\.\d\d$/, "");
  return (
    <section aria-label={zh ? "未来 14 天" : "The next two weeks"}>
      <div className="mb-3 flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
        <h2 className="text-[15px] font-medium">{zh ? "未来两周" : "The next two weeks"}</h2>
        <p className="tnum text-sm text-muted-foreground">
          {outs > 0 && <span className="whitespace-nowrap">{zh ? "要付 " : ""}<b className="font-medium text-foreground">{money(outs, cur)}</b>{zh ? "" : " going out"}</span>}
          {ins > 0 && <span className="whitespace-nowrap"> · {zh ? "进账 " : ""}<b className="font-medium text-positive">{money(ins, cur)}</b>{zh ? "" : " coming in"}</span>}
          {" · "}<button className="whitespace-nowrap underline-offset-4 hover:text-foreground hover:underline" onClick={onBills}>{zh ? "全部账单" : "All bills"}</button>
        </p>
      </div>
      {/* Wide enough that "−$1,850" always fits its day; on a phone the ribbon scrolls sideways instead of squeezing. */}
      <div ref={ribbonFade.ref} className={cn("-mx-4 overflow-x-auto overscroll-x-contain px-4 pb-2 [scrollbar-width:none] sm:mx-0 sm:px-0 [&::-webkit-scrollbar]:hidden", ribbonFade.fadeClass)} data-testid="ribbon-scroll">
        <div className="relative min-w-[868px] rounded-2xl border bg-card">
          <svg viewBox={`0 0 ${W} ${H}`} className="pointer-events-none absolute inset-x-0 top-[52px] h-12 w-full" preserveAspectRatio="none" aria-hidden="true">
            <motion.path d={path} fill="none" stroke="var(--color-emerald-500)" style={{ stroke: "var(--ribbon-line, #10b981)" }} strokeOpacity="0.55" strokeWidth="1.6" vectorEffect="non-scaling-stroke"
              initial={{ pathLength: 0 }} animate={{ pathLength: 1 }} transition={{ duration: 1, ease: EASE_OUT }} />
          </svg>
          <ol className="relative grid" style={{ gridTemplateColumns: `repeat(${days.length}, minmax(0, 1fr))` }}>
            {days.map((x, i) => {
              const dt = new Date(x.date + "T00:00:00");
              const isToday = i === 0, weekend = dt.getDay() === 0 || dt.getDay() === 6;
              return (
                <li key={x.date} className={cn("flex min-h-[156px] flex-col border-r px-1 pb-2.5 pt-2.5 last:border-r-0", weekend && "bg-muted/35")}>
                  <p className={cn("whitespace-nowrap text-center text-[11px]", isToday ? "font-semibold text-foreground" : "text-muted-foreground")}>
                    {isToday ? (zh ? "今天" : "Today") : dt.toLocaleDateString(zh ? "zh-CN" : "en-US", { weekday: "short" })}
                  </p>
                  <p className={cn("figure mx-auto mt-0.5 flex size-7 items-center justify-center rounded-full text-[19px]", isToday && "bg-foreground text-background")}>{dt.getDate()}</p>
                  <div className="h-12 shrink-0">
                    {i === lowI && !flat && <p className="tnum mt-0.5 whitespace-nowrap text-center text-[10.5px] leading-tight text-muted-foreground">{zh ? "最低" : "Lowest"}<br /><span className="text-foreground">{whole(x.cents)}</span></p>}
                  </div>
                  <ul className="mt-auto space-y-1">
                    {x.events.slice(0, 3).map((e, k) => (
                      <motion.li key={k} initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.3 + i * 0.03, duration: 0.35, ease: EASE_OUT }}>
                        <button type="button" disabled={e.kind === "income" || !onBill} onClick={() => (e.kind === "card_payment" ? onCard?.() : onBill?.(e.label))}
                          aria-label={`${e.kind === "card_payment" ? e.label : pretty(e.label)} ${money(Math.abs(e.cents), cur, true)} on ${day(x.date, false)}${e.assumed ? (zh ? "，预估" : " (estimate)") : ""}`}
                          className="flex w-full flex-col items-center gap-0.5 rounded-lg py-1 transition-colors enabled:hover:bg-muted">
                          {e.kind === "card_payment"
                            ? <span className="grid size-6 place-items-center rounded-full bg-muted text-foreground/70" title={zh ? "信用卡还款" : "Card payment"}><CreditCard className="size-3.5" strokeWidth={1.75} /></span>
                            : e.kind === "income"
                              /* Money in wears the one green: an income event is not a merchant, so no random
                                 brand-hash tile arguing with the green amount beneath it. */
                              ? <span className="grid size-6 place-items-center rounded-full bg-[var(--positive)]/15 text-[var(--positive)]" title={zh ? "进账" : "Income"}><ArrowDownLeft className="size-3.5" strokeWidth={2} /></span>
                              : <MerchantLogo name={e.label} logo={e.logo} size="sm" className={cn("size-6 text-[9px]", e.assumed && "opacity-70")} />}
                          <span data-amount className={cn("tnum whitespace-nowrap text-[11px] leading-none tracking-[-0.01em]", e.cents > 0 ? "font-medium text-positive" : "text-foreground/80", e.assumed && "italic opacity-75")}>
                            {e.cents > 0 ? "+" : "−"}{whole(Math.abs(e.cents))}{e.assumed ? "*" : ""}
                          </span>
                        </button>
                      </motion.li>
                    ))}
                    {x.events.length > 3 && <li className="text-center text-[10px] text-muted-foreground">+{x.events.length - 3}</li>}
                  </ul>
                </li>
              );
            })}
          </ol>
        </div>
      </div>
      {anyAssumed && (
        <p className="mt-2 text-xs text-muted-foreground">
          {zh
            ? "标 * 的是按单次扣款保守估计的固定开支（房租、保险、贷款）；等它们再出现一次，就会换成准确的规律。"
            : "Rows marked * are fixed costs estimated from a single charge (rent, insurance, loans). Once they repeat, the exact rhythm replaces the estimate."}
        </p>
      )}
      {emptyRibbon && (
        <p className="mt-2 text-xs text-muted-foreground">
          {zh
            ? "还没有看出固定的账单和收入节奏。记录攒够后，这里会出现未来两周的进出。"
            : "No bill or income rhythm is visible yet. As history builds, the next two weeks fill in here."}
        </p>
      )}
    </section>
  );
}
