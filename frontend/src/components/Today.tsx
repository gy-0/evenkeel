import { useState } from "react";
import { ArrowRight } from "lucide-react";
import type { SafeToSpend } from "@/api";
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
  // Squares wear the same colours as the hero bar, so the arithmetic reads as the graphic drained: ink grey = spoken for, highlight = yours.
  const swatch: Record<string, string> = { cash: "bg-foreground/70", bills: "bg-foreground/45", tax: "bg-foreground/25", cushion: "bg-foreground/12", safe: "bg-[var(--chart-1)]" };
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
                  <p className="flex items-center gap-1.5 text-sm font-medium"><span className={cn("size-2 shrink-0 rounded-[3px]", swatch[r.key])} aria-hidden="true" />{r.label}</p>
                  <p className="mt-0.5 text-xs leading-snug text-muted-foreground">{r.hint}</p>
                  {r.action && <button type="button" onClick={r.action.on} className="mt-1 text-xs font-medium text-positive underline-offset-4 hover:underline">{r.action.label} →</button>}
                </div>
                <span className="tnum shrink-0 whitespace-nowrap text-[15px] font-medium">{m(Math.abs(r.cents))}</span>
              </li>
            ))}
            <li data-part="safe" data-cents={s.cents} className="flex items-baseline gap-3 py-4">
              <span className="tnum w-4 shrink-0 text-center text-muted-foreground" aria-hidden="true">=</span>
              <p className="flex flex-1 items-center gap-1.5 text-sm font-semibold"><span className={cn("size-2 shrink-0 rounded-[3px]", swatch.safe)} aria-hidden="true" />{zh ? "能放心花" : "Safe to spend"}</p>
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

export { DayRibbon } from "./DayRibbon";
