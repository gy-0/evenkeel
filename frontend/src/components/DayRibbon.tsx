import { useId, useState } from "react";
import { motion } from "motion/react";
import { CreditCard, ArrowDownLeft } from "lucide-react";
import type { Overview } from "@/api";
import { day, money, pretty } from "@/format";
import { useScrollFade } from "@/useScrollFade";
import { EASE_OUT } from "@/lib/motion";
import { cn } from "@/lib/utils";
import MerchantLogo from "./MerchantLogo";

/** The next two weeks as a ribbon: each day, what leaves and what arrives, under a line of the cash you'll have. */
export function DayRibbon({ d, zh, onBills, onBill, onCard }: { d: Overview; zh: boolean; onBills: () => void; onBill?: (label: string) => void; onCard?: () => void }) {
  const ribbonFade = useScrollFade<HTMLDivElement>();
  const [selection, setSelection] = useState<string | null>(null);
  const detailId = useId();
  const days = (d.forecast?.days ?? []).slice(0, 14);
  const title = days.length === 14 ? (zh ? "未来两周" : "The next two weeks") : (zh ? "现金预测" : "Cash forecast");
  if (!days.length) return <section aria-label={title}><h2 className="text-[15px] font-medium">{title}</h2><p className="mt-1 text-sm text-muted-foreground">{zh ? "暂无每日现金预测。" : "No daily cash forecast is available yet."}</p></section>;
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
  const emptyRibbon = days.every(x => !x.events.length);
  const selected = days.find(x => x.date === selection);
  const inspect = (date: string) => setSelection(current => current === date ? null : date);
  // A flat line with a "lowest" label is noise: the low point only means something once money actually moves.
  const flat = min === max;
  const whole = (c: number) => money(c, cur).replace(/\.\d\d$/, "");
  return (
    <section aria-label={title}>
      <div className="mb-3 flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
        <h2 className="text-[15px] font-medium">{title}</h2>
        <p className="tnum text-sm text-muted-foreground">
          {outs > 0 && <span className="whitespace-nowrap">{zh ? "要付 " : ""}<b className="font-medium text-foreground">{money(outs, cur)}</b>{zh ? "" : " going out"}</span>}
          {ins > 0 && <span className="whitespace-nowrap">{outs > 0 && " · "}{zh ? "进账 " : ""}<b className="font-medium text-positive">{money(ins, cur)}</b>{zh ? "" : " coming in"}</span>}
          {(outs > 0 || ins > 0) && " · "}<button className="whitespace-nowrap underline-offset-4 hover:text-foreground hover:underline" onClick={onBills}>{zh ? "全部账单" : "All bills"}</button>
        </p>
      </div>
      {!flat && <button type="button" onClick={() => inspect(days[lowI].date)} aria-controls={detailId} aria-expanded={selected?.date === days[lowI].date}
        className="mb-2 inline-flex min-h-9 flex-wrap items-baseline gap-x-2 rounded text-sm underline-offset-4 hover:underline focus-visible:outline">
        <span>{zh ? "查看预计现金最低点" : "Inspect lowest projected balance"}</span><b className="tnum font-medium">{money(min, cur, true)}</b><span className="text-muted-foreground">{day(days[lowI].date, false)} ›</span>
      </button>}
      <div id={detailId} aria-live="polite" aria-atomic="true">
        {selected && <div className="mb-3 space-y-1 rounded-xl border bg-card px-4 py-3 text-sm">
          <p className="flex flex-wrap justify-between gap-x-2"><strong>{day(selected.date, false)} · {selected.date === d.as_of ? (zh ? "起始现金" : "Starting cash") : (zh ? "预计日终现金" : "Projected closing cash")}</strong><b className="tnum">{money(selected.cents, cur, true)}</b></p>
          {selected.events.length > 0 && <ul>{selected.events.map((e,i) => <li key={i} className="flex justify-between gap-4"><span>{pretty(e.label)}{e.assumed && (zh ? "（按单次扣款估算）" : " (single-charge estimate)")}</span><span className="tnum shrink-0">{e.cents > 0 && "+"}{money(e.cents, cur, true)}</span></li>)}</ul>}
          <p className="text-xs leading-relaxed text-muted-foreground">{selected.date === d.as_of ? (zh ? "以当前可用现金为起点。" : "The forecast starts with your available cash.") : (selected.events.length ? (zh ? "按预计日期汇总，不代表当天的入账顺序；实际余额可能更低。" : "Dates are estimated. Payments may leave before income arrives, so cash can dip lower during the day.") : (zh ? "当天没有预计收支。" : "No inflows or payments are forecast for this day."))} {zh ? "未计入计划外消费，这不是可放心花的金额。" : "Unplanned spending is not included. This is not a spending allowance."}</p>
        </div>}
      </div>
      {/* Wide enough that "−$1,850" always fits its day; on a phone the ribbon scrolls sideways instead of squeezing. */}
      {(!emptyRibbon || !flat) && <div ref={ribbonFade.ref} className={cn("-mx-4 overflow-x-auto overscroll-x-contain px-4 pb-2 [scrollbar-width:none] sm:mx-0 sm:px-0 [&::-webkit-scrollbar]:hidden", ribbonFade.fadeClass)} data-testid="ribbon-scroll">
        <div className="relative rounded-2xl border bg-card" style={{ minWidth: days.length * 62 }}>
          <svg viewBox={`0 0 ${W} ${H}`} className="pointer-events-none absolute inset-x-0 top-[52px] h-12 w-full" preserveAspectRatio="none" aria-hidden="true">
            <motion.path d={path} fill="none" stroke="var(--chart-1)" strokeOpacity="0.55" strokeWidth="1.6" vectorEffect="non-scaling-stroke"
              initial={{ pathLength: 0 }} animate={{ pathLength: 1 }} transition={{ duration: 1, ease: EASE_OUT }} />
          </svg>
          <ol className="relative grid" style={{ gridTemplateColumns: `repeat(${days.length}, minmax(0, 1fr))` }}>
            {days.map((x, i) => {
              const dt = new Date(x.date + "T00:00:00");
              const isToday = x.date === d.as_of, weekend = dt.getDay() === 0 || dt.getDay() === 6;
              return (
                <li key={x.date} className={cn("flex min-h-[156px] flex-col border-r px-1 pb-2.5 pt-2.5 last:border-r-0", weekend && "bg-muted/35")}>
                  <button type="button" aria-label={zh ? `查看${day(x.date, false)}的现金` : `Inspect cash for ${day(x.date, false)}`} aria-expanded={selection === x.date} aria-controls={detailId} onClick={() => inspect(x.date)} className="rounded-md py-0.5 hover:bg-muted focus-visible:outline aria-expanded:ring-1 aria-expanded:ring-foreground">
                  <span className={cn("block whitespace-nowrap text-center text-[11px]", isToday ? "font-semibold text-foreground" : "text-muted-foreground")}>
                    {isToday ? (zh ? "今天" : "Today") : dt.toLocaleDateString(zh ? "zh-CN" : "en-US", { weekday: "short" })}
                  </span>
                  <span className={cn("figure mx-auto mt-0.5 flex size-7 items-center justify-center rounded-full text-[19px]", isToday && "bg-foreground text-background")}>{dt.getDate()}</span></button>
                  <div className="h-12 shrink-0">
                    {i === lowI && !flat && <p className="tnum mt-0.5 whitespace-nowrap text-center text-[10.5px] leading-tight text-muted-foreground">{zh ? "最低" : "Lowest"}<br /><span className="text-foreground">{whole(x.cents)}</span></p>}
                  </div>
                  <ul className="mt-auto space-y-1">
                    {x.events.slice(0, 3).map((e, k) => (
                      <motion.li key={k} initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.3 + i * 0.03, duration: 0.35, ease: EASE_OUT }}>
                        <button type="button" disabled={e.kind === "card_payment" ? !onCard : e.kind === "income" || !onBill} onClick={() => (e.kind === "card_payment" ? onCard?.() : onBill?.(e.label))}
                          aria-label={`${e.kind === "card_payment" ? e.label : pretty(e.label)} ${money(Math.abs(e.cents), cur, true)}${zh ? "，" : " on "}${day(x.date, false)}${e.assumed ? (zh ? "，预估" : " (estimate)") : ""}`}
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
      </div>}
      {anyAssumed && (
        <p className="mt-2 text-xs text-muted-foreground">
          {zh
            ? "标 * 的是按单次扣款保守估计的固定开支（房租、保险、贷款）；等它们再出现一次，就会换成准确的规律。"
            : "Rows marked * are fixed costs estimated from a single charge (rent, insurance, loans). Once they repeat, the exact rhythm replaces the estimate."}
        </p>
      )}
      {emptyRibbon && flat && (
        <p className="mt-2 text-xs text-muted-foreground">
          {zh
            ? `截至${day(days[days.length - 1].date, false)}，没有预计收支。当前可用现金为 ${money(days[0].cents, cur, true)}；未计入计划外消费。`
            : `No inflows or payments forecast through ${day(days[days.length - 1].date, false)}. Starting cash is ${money(days[0].cents, cur, true)}; unplanned spending is not included.`}
        </p>
      )}
    </section>
  );
}
