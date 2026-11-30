import { useId, useRef, useState } from "react";
import { motion, useReducedMotion } from "motion/react";
import { ArrowDownLeft, CreditCard } from "lucide-react";
import type { Overview } from "@/api";
import { day, money, pretty } from "@/format";
import { EASE_OUT } from "@/lib/motion";
import { cn } from "@/lib/utils";
import MerchantLogo from "./MerchantLogo";
import FlowCompare from "./FlowCompare";
import { ProgressiveBlur } from "./fx/ProgressiveBlur";

/** Event buoys come in three tiers by the size of the payment, so rent reads heavier than a subscription. */
const TIER_R = [3, 4.5, 6];
const tier = (cents: number) => (Math.abs(cents) >= 100000 ? 2 : Math.abs(cents) >= 10000 ? 1 : 0);

/** The next two weeks as a body of water: the balance line is the surface, events are buoys riding it,
 *  and the lowest point carries the flag — the one number that decides whether the fortnight is safe. */
export function DayRibbon({ d, zh, onBills, onBill, onCard }: { d: Overview; zh: boolean; onBills: () => void; onBill?: (label: string) => void; onCard?: () => void }) {
  const reduce = useReducedMotion();
  const [selection, setSelection] = useState<string | null>(null);
  const detailId = useId();
  const uid = useId().replace(/[^a-zA-Z0-9]/g, "");
  const flagRef = useRef<HTMLButtonElement>(null);
  const days = (d.forecast?.days ?? []).slice(0, 14);
  const title = days.length === 14 ? (zh ? "未来两周" : "The next two weeks") : (zh ? "现金预测" : "Cash forecast");
  if (!days.length) return <section aria-label={title}><h2 className="text-[15px] font-medium">{title}</h2><p className="mt-1 text-sm text-muted-foreground">{zh ? "暂无每日现金预测。" : "No daily cash forecast is available yet."}</p></section>;
  const cur = d.currency;
  const vals = days.map((x) => x.cents);
  const min = Math.min(...vals), maxCents = Math.max(...vals);
  const lowI = vals.indexOf(min);
  const highI = vals.indexOf(maxCents);
  // Honest scale, anchored at 0 (lower if cash really goes negative): the water sits where the money sits.
  const bottom = Math.min(0, min);
  const top = maxCents * 1.1;
  const span = top - bottom || 1;
  const H = 150, W = 1400, colW = W / days.length;
  const pad = 6;
  const yOf = (c: number) => pad + (1 - (c - bottom) / span) * (H - pad * 2);
  const xs = days.map((_, i) => i * colW + colW / 2);
  const ys = days.map((x) => yOf(x.cents));
  const line = xs.map((x, i) => `${i ? "L" : "M"}${x},${ys[i]}`).join(" ");
  const area = `${line} L${xs[xs.length - 1]},${H} L${xs[0]},${H} Z`;
  // Water below the critical level exists only where the surface really dips under it: clamping the
  // surface to the level collapses to a zero-area line everywhere the cash stays safe.
  const clamped = (cut: number) => xs.map((x, i) => `${i ? "L" : "M"}${x},${Math.max(ys[i], cut)}`).join(" ");
  const start = days[0].cents;
  const safeCents = d.forecast?.safe_cents;
  // The dashed critical level: cash minus what is already spoken for. Below it, every dollar is borrowed.
  const th = typeof safeCents === "number" ? Math.max(0, start - safeCents) : null;
  const thY = th !== null && th < top ? yOf(th) : null;
  // When the water never ducks under the critical level, the fortnight ends safe end to end —
  // that deserves its own small celebration: a quiet flag on the roomiest day (the high-water mark).
  const neverDips = thY !== null && th !== null && th > 0 && vals.every((v) => v >= th);
  const ins = days.flatMap((x) => x.events).filter((e) => e.kind === "income").reduce((s, e) => s + e.cents, 0);
  const outs = -days.flatMap((x) => x.events).filter((e) => e.kind !== "income").reduce((s, e) => s + e.cents, 0);
  const billEvents = days.flatMap((x) => x.events).filter((e) => e.kind === "bill");
  const anyAssumed = billEvents.some((e) => e.assumed);
  const emptyRibbon = days.every((x) => !x.events.length);
  const flat = min === maxCents;
  const selected = days.find((x) => x.date === selection);
  const inspect = (date: string) => setSelection((current) => (current === date ? null : date));
  const lowPctX = ((lowI + 0.5) / days.length) * 100;
  const highPctX = ((highI + 0.5) / days.length) * 100;
  // On a phone the first screen holds seven days: when the lowest day is past the bend, a compact chip
  // keeps the single most valuable number in view and slides the water to it.
  const scrollToLow = () => {
    inspect(days[lowI].date);
    requestAnimationFrame(() => flagRef.current?.scrollIntoView({ behavior: "smooth", inline: "center", block: "nearest" }));
  };
  return (
    <section aria-label={title}>
      <div className="mb-3 flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
        <h2 className="text-[15px] font-medium">{title}</h2>
        <div className="flex items-center gap-3">
          {(outs > 0 || ins > 0) && (
            <FlowCompare inCents={ins} outCents={outs} currency={cur} compact />
          )}
                    <button type="button" className="min-h-11 whitespace-nowrap text-sm text-muted-foreground underline-offset-4 hover:text-foreground hover:underline" onClick={onBills}>{zh ? "全部账单" : "All bills"}</button>
        </div>
      </div>
      {!flat && lowI >= 7 && (
        <button type="button" onClick={scrollToLow} className="mb-2 inline-flex min-h-9 items-center gap-2 rounded-md text-sm underline-offset-4 hover:underline focus-visible:outline sm:hidden">
          <span className="text-muted-foreground">{zh ? "最低" : "Lowest"}</span><b className="tnum font-medium">{money(min, cur, true)}</b><span className="text-muted-foreground">{day(days[lowI].date, false)} ›</span>
        </button>
      )}
      <div id={detailId} aria-live="polite" aria-atomic="true">
        {selected && (
          <motion.div initial={{ opacity: 0, y: -6 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.25, ease: EASE_OUT }}
            className="mb-3 space-y-1 rounded-xl border bg-card px-4 py-3 text-sm">
            <p className="flex flex-wrap justify-between gap-x-2"><strong>{day(selected.date, false)} · {selected.date === d.as_of ? (zh ? "起始现金" : "Starting cash") : (zh ? "预计日终现金" : "Projected closing cash")}</strong><b className="tnum">{money(selected.cents, cur, true)}</b></p>
            {selected.events.length > 0 && (
              <ul>{selected.events.map((e, i) => {
                const clickable = e.kind === "card_payment" ? !!onCard : e.kind !== "income" && !!onBill;
                const open = () => (e.kind === "card_payment" ? onCard?.() : onBill?.(e.label));
                const rowBody = (
                  <>
                    <span className="flex min-w-0 items-center gap-2.5">
                      {e.kind === "income"
                        ? <span aria-hidden="true" className="grid size-6 shrink-0 place-items-center rounded-full bg-[var(--positive)]/15 text-[var(--positive)]"><ArrowDownLeft className="size-3.5" strokeWidth={2} /></span>
                        : e.kind === "card_payment"
                          ? <span aria-hidden="true" className="grid size-6 shrink-0 place-items-center rounded-full bg-muted text-foreground/70"><CreditCard className="size-3.5" strokeWidth={1.75} /></span>
                          : <MerchantLogo name={e.label} logo={e.logo} size="sm" className="size-6 text-[9px]" />}
                      <span className="min-w-0"><span className="block truncate">{pretty(e.label)}{e.assumed && (zh ? "（按单次扣款估算）" : " (single-charge estimate)")}</span>
                        {clickable && <span className="block text-[11px] text-muted-foreground">{zh ? "查看规律 ›" : "See the rhythm ›"}</span>}</span>
                    </span>
                    <span data-amount className={cn("tnum shrink-0 whitespace-nowrap", e.cents > 0 && "text-positive")}>{e.cents > 0 && "+"}{money(e.cents, cur, true)}{e.assumed ? "*" : ""}</span>
                  </>
                );
                return (
                  <li key={i}>
                    {clickable
                      ? <button type="button" onClick={open} className="flex min-h-11 w-full items-center justify-between gap-4 rounded-md px-1 text-left hover:bg-muted focus-visible:outline-2 focus-visible:outline-ring">{rowBody}</button>
                      : <div className="flex min-h-9 items-center justify-between gap-4 px-1">{rowBody}</div>}
                  </li>
                );
              })}</ul>
            )}
            <p className="text-xs leading-relaxed text-muted-foreground">{selected.date === d.as_of ? (zh ? "以当前可用现金为起点。" : "The forecast starts with your available cash.") : (selected.events.length ? (zh ? "按预计日期汇总，不代表当天的入账顺序；实际余额可能更低。" : "Dates are estimated. Payments may leave before income arrives, so cash can dip lower during the day.") : (zh ? "当天没有预计收支。" : "No inflows or payments are forecast for this day."))} {zh ? "未计入计划外消费，这不是可放心花的金额。" : "Unplanned spending is not included. This is not a spending allowance."}</p>
          </motion.div>
        )}
      </div>
      {(!emptyRibbon || !flat) && (
        <div className="relative">
          <div className="-mx-4 overflow-x-auto overscroll-x-contain px-4 pb-2 [scrollbar-width:none] sm:mx-0 sm:px-0 [&::-webkit-scrollbar]:hidden" data-testid="ribbon-scroll">
            <div className="relative rounded-2xl border bg-card" style={{ minWidth: `calc(${days.length} * var(--ribbon-col, 68px))` }}>
              {/* Day headers: one transparent column per day; the water fills the space below. */}
              <ol className="relative grid" style={{ gridTemplateColumns: `repeat(${days.length}, minmax(0, 1fr))` }}>
                {days.map((x, i) => {
                  const dt = new Date(x.date + "T00:00:00");
                  const isToday = x.date === d.as_of, weekend = dt.getDay() === 0 || dt.getDay() === 6;
                  return (
                    <li key={x.date} className={cn("border-r pt-2.5 last:border-r-0", weekend && "bg-muted/25")}>
                      <button type="button" aria-label={zh ? `查看${day(x.date, false)}的现金` : `Inspect cash for ${day(x.date, false)}`} aria-expanded={selection === x.date} aria-controls={detailId} onClick={() => inspect(x.date)}
                        className="mx-auto block rounded-md px-1 py-0.5 hover:bg-muted focus-visible:outline aria-expanded:ring-1 aria-expanded:ring-foreground">
                        <span className={cn("block whitespace-nowrap text-center text-[11px]", isToday ? "font-semibold text-foreground" : "text-muted-foreground")}>
                          {isToday ? (zh ? "今天" : "Today") : dt.toLocaleDateString(zh ? "zh-CN" : "en-US", { weekday: "short" })}
                        </span>
                        <span className={cn("figure mx-auto mt-0.5 flex size-7 items-center justify-center rounded-full text-[19px]", isToday && "bg-foreground text-background")}>{dt.getDate()}</span>
                      </button>
                    </li>
                  );
                })}
              </ol>
              {/* The water: surface line, absolute-scale fill, critical level, buoys and the lowest flag all share this stage. */}
              <div className="relative h-[150px]" data-testid="float-stage" data-scale-bottom={bottom} data-scale-top={top}>
                <svg viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" className="absolute inset-0 h-full w-full" aria-hidden="true">
                  <defs>
                    <linearGradient id={`${uid}-water`} gradientUnits="userSpaceOnUse" x1="0" y1="0" x2="0" y2={H}>
                      <stop offset="0" stopColor="var(--chart-1)" stopOpacity="0.08" />
                      <stop offset="1" stopColor="var(--chart-1)" stopOpacity="0.015" />
                    </linearGradient>
                    {thY !== null && (
                      <linearGradient id={`${uid}-risk`} gradientUnits="userSpaceOnUse" x1="0" y1={thY} x2="0" y2={H}>
                        <stop offset="0" stopColor="var(--negative)" stopOpacity="0.1" />
                        <stop offset="1" stopColor="var(--negative)" stopOpacity="0.02" />
                      </linearGradient>
                    )}
                  </defs>
                  <motion.path d={area} fill={`url(#${uid}-water)`} initial={reduce ? { opacity: 1 } : { opacity: 0 }} animate={{ opacity: 1 }} transition={{ duration: reduce ? 0 : 1.1, ease: EASE_OUT }} />
                  {thY !== null && <path d={`${clamped(thY)} L${xs[xs.length - 1]},${thY} L${xs[0]},${thY} Z`} fill={`url(#${uid}-risk)`} />}
                  {thY !== null && (
                    <line x1="0" x2={W} y1={thY} y2={thY} stroke="var(--negative)" strokeOpacity="0.5" strokeWidth="1" strokeDasharray="5 5" vectorEffect="non-scaling-stroke" />
                  )}
                  <motion.path d={line} fill="none" stroke="var(--chart-1)" strokeOpacity="0.8" strokeWidth="1.6" vectorEffect="non-scaling-stroke"
                    initial={reduce ? { pathLength: 1 } : { pathLength: 0 }} animate={{ pathLength: 1 }} transition={{ duration: reduce ? 0 : 1, ease: EASE_OUT }} />
                </svg>
                {thY !== null && (
                  <span className="pointer-events-none absolute left-2 text-[10px] leading-none text-[var(--negative)]/80" style={{ top: `calc(${(thY / H) * 100}% - 12px)` }}>{zh ? "安全线" : "critical"}</span>
                )}
                {/* Buoys: each event rides the surface on its own day. Several events on one day stack vertically around
                    the surface point — never fanned sideways, because a buoy belongs to the spot on the water it floats on. */}
                {days.map((x, i) => x.events.map((e, k) => {
                  const n = x.events.length;
                  const offY = n === 1 ? 0 : (k - (n - 1) / 2) * Math.min(22, 40 / n);
                  const xp = ((i + 0.5) / days.length) * 100;
                  const yp = ((ys[i] + offY) / H) * 100;
                  const r = TIER_R[tier(e.cents)];
                  return (
                    <motion.button key={`${x.date}-${k}`} type="button" initial={reduce ? { opacity: 1, scale: 1 } : { opacity: 0, scale: 0.4 }} animate={{ opacity: 1, scale: 1 }} transition={{ delay: reduce ? 0 : 0.45 + i * 0.04 + k * 0.03, duration: reduce ? 0 : 0.3, ease: EASE_OUT }}
                      data-buoy data-kind={e.kind} data-tier={tier(e.cents)} data-x={`${(i + 0.5) / days.length}`} data-surface={`${ys[i] / H}`}
                      aria-label={`${pretty(e.label)} ${money(Math.abs(e.cents), cur, true)}${zh ? "，" : " on "}${day(x.date, false)}${e.assumed ? (zh ? "，预估" : " (estimate)") : ""}`}
                      aria-expanded={selection === x.date} aria-controls={detailId}
                      onClick={() => inspect(x.date)}
                      className="group absolute z-10 flex size-9 -translate-x-1/2 -translate-y-1/2 items-center justify-center rounded-full focus-visible:outline-2 focus-visible:outline-ring"
                      style={{ left: `${xp}%`, top: `${yp}%` }}>
                      <span className={cn("rounded-full border-[1.5px] transition-transform duration-150 group-hover:scale-125 group-active:scale-110",
                        e.kind === "income" ? "border-transparent bg-[var(--positive)]" : cn("bg-transparent border-foreground/75", e.assumed && "border-dashed border-foreground/50"))}
                        style={{ width: r * 2, height: r * 2 }} />
                    </motion.button>
                  );
                }))}
                {/* The flag: the single most valuable number on the ribbon, planted on the water at the lowest day. */}
                {!flat && (
                  <button type="button" ref={flagRef} data-testid="ribbon-low-flag" onClick={() => inspect(days[lowI].date)} aria-controls={detailId} aria-expanded={selected?.date === days[lowI].date}
                    aria-label={zh ? `预计现金最低点 ${money(min, cur, true)}，${day(days[lowI].date, false)}` : `Lowest projected balance ${money(min, cur, true)} on ${day(days[lowI].date, false)}`}
                    className={cn("absolute z-10 flex items-stretch text-left focus-visible:outline-2 focus-visible:outline-ring", lowPctX < 12 ? "translate-x-0" : lowPctX > 88 ? "-translate-x-full" : "-translate-x-1/2")}
                    style={{ left: `${lowPctX}%`, top: `calc(${(ys[lowI] / H) * 100}% - 30px)` }}>
                    <span aria-hidden="true" className="w-px self-stretch bg-foreground/70" />
                    <span className="rounded-r-md rounded-bl-md border border-foreground/15 bg-background/95 px-1.5 py-1 shadow-sm backdrop-blur-sm">
                      <span className="block text-[9px] font-medium uppercase leading-none tracking-wide text-muted-foreground">{zh ? "最低" : "Lowest"}</span>
                      <span className="tnum mt-0.5 block whitespace-nowrap text-[13px] font-semibold leading-none">{money(min, cur, true)}</span>
                      <span className="mt-0.5 block whitespace-nowrap text-[10px] leading-none text-muted-foreground">{day(days[lowI].date, false)}</span>
                    </span>
                  </button>
                )}
                {/* The calm counterpart: only when the water never ducks under the critical level does the roomiest day
                    earn a small flag — the fortnight is safe end to end, and this is the day it breathes easiest. */}
                {neverDips && highI !== lowI && !flat && (
                  <button type="button" data-testid="ribbon-roomiest-flag" onClick={() => inspect(days[highI].date)} aria-controls={detailId} aria-expanded={selected?.date === days[highI].date}
                    aria-label={zh ? `最宽裕的一天 ${day(days[highI].date, false)}，预计现金 ${money(maxCents, cur, true)}` : `Roomiest day ${day(days[highI].date, false)} with ${money(maxCents, cur, true)} projected`}
                    className={cn("absolute z-[5] flex items-stretch text-left focus-visible:outline-2 focus-visible:outline-ring", highPctX < 12 ? "translate-x-0" : highPctX > 88 ? "-translate-x-full" : "-translate-x-1/2")}
                    style={{ left: `${highPctX}%`, top: `calc(${(ys[highI] / H) * 100}% + 14px)` }}>
                    <span aria-hidden="true" className="w-px self-stretch bg-foreground/40" />
                    <span className="rounded-r-md rounded-bl-md bg-background/80 px-1.5 py-1 backdrop-blur-sm">
                      <span className="block text-[9px] font-medium uppercase leading-none tracking-wide text-muted-foreground">{zh ? "最松" : "Roomiest"}</span>
                      <span className="mt-0.5 block whitespace-nowrap text-[10px] leading-none text-muted-foreground">{day(days[highI].date, false)}</span>
                    </span>
                  </button>
                )}
              </div>
            </div>
          </div>
          {/* The 8th day blurs away at the edge: there is more water past the bend. */}
          <ProgressiveBlur position="right" className="absolute inset-y-0 right-0 z-20 w-14 sm:hidden" />
        </div>
      )}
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
