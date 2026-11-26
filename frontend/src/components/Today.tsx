import { useMemo } from "react";
import { motion } from "motion/react";
import type { Overview, Recurring } from "@/api";
import MerchantLogo from "./MerchantLogo";
import { Odometer } from "./motion";
import { day, money, pretty } from "@/format";
import { cn } from "@/lib/utils";

const ease = [0.25, 1, 0.5, 1] as const;

/** "Blue Bottle Cafe Payroll Dir Dep" → "Blue Bottle Cafe": who pays, without the bank's routing words. */
const payer = (label: string) => pretty(label).replace(/\s+(payroll|dir(ect)?\s*dep(osit)?|ach|ppd|deposit|direct|pay)\b.*$/i, "").trim() || pretty(label);

/** A number inside a sentence that opens its evidence. */
function Fig({ children, onClick, tone, title }: { children: React.ReactNode; onClick?: () => void; tone?: "good" | "warn"; title?: string }) {
  const cls = cn("figure inline-block rounded-md px-0.5 text-[1.08em] leading-none underline decoration-1 underline-offset-[6px] transition-colors",
    tone === "good" ? "text-emerald-700 decoration-emerald-600/30 dark:text-emerald-300" : tone === "warn" ? "text-amber-700 decoration-amber-600/30 dark:text-amber-300" : "decoration-foreground/20",
    onClick && "cursor-pointer hover:bg-muted hover:decoration-foreground/50");
  return onClick ? <button type="button" title={title} onClick={onClick} className={cls}>{children}</button> : <span title={title} className={cls}>{children}</span>;
}

/** The home screen opens with a letter, not a dashboard: three or four plain sentences that say how things stand,
 *  each number one tap from its evidence. Written from the same calculations as the rest of the app. */
export function TodayBrief({ d, upcoming, zh, onBills, onSpending, onAccounts }: {
  d: Overview; upcoming: Recurring[]; zh: boolean; onBills: () => void; onSpending: () => void; onAccounts: () => void;
}) {
  const cur = d.currency;
  const m = (c: number) => money(c, cur);
  const asOf = new Date(d.as_of + "T00:00:00");
  const due30 = upcoming.reduce((s, r) => s + r.amount_cents, 0);
  const safe = d.cash.available_cents - due30;
  // Free to spend keeps three months of essentials aside after the bills: the same rule the purchase check and Ask use.
  const cushion = d.cash.cushion_cents ?? 0;
  const free = safe - cushion;
  const prof = d.review?.profile;
  const weekEnd = new Date(asOf.getTime() + 7 * 864e5).toISOString().slice(0, 10);
  const week = upcoming.filter((u) => u.next_date <= weekEnd);
  const biggest = [...week].sort((a, b) => b.amount_cents - a.amount_cents)[0];
  const dim = new Date(asOf.getFullYear(), asOf.getMonth() + 1, 0).getDate();
  const usual = d.spending.categories.reduce((s, c) => s + c.prior_avg_cents, 0);
  // Compare with what earlier months had spent by this same day (rent on the 1st included), not a straight-line share.
  const usualByNow = d.spending.usual_to_date_cents || (usual > 0 ? usual * (asOf.getDate() / dim) : 0);
  const pace = usualByNow > 0 && asOf.getDate() >= 3 ? (d.spending.total_cents / usualByNow) - 1 : null;
  const income = d.forecast?.days.flatMap((x) => x.events.filter((e) => e.kind === "income").map((e) => ({ ...e, date: x.date })))[0];
  const low = d.forecast?.low;

  const cushionTip = zh ? "安全垫 = 三个月的必需开支（住房、水电、贷款、保险、食品、交通等），先留着，剩下的才算可以放心花。"
    : "The cushion is three months of your usual essentials (housing, utilities, loans, insurance, groceries, transport), kept aside before anything counts as free.";
  const s1 = safe < 0
    ? (zh ? <>未来 30 天的账单 <Fig onClick={onBills}>{m(due30)}</Fig> 比你账上的现金多 <Fig tone="warn" onClick={onAccounts}>{m(-safe)}</Fig>。</>
      : <>Your <Fig onClick={onBills}>{m(due30)}</Fig> in bills over the next 30 days is <Fig tone="warn" onClick={onAccounts}>{m(-safe)}</Fig> more than the cash you have.</>)
    : !cushion
      ? (zh ? <>你现在可以放心花 <Fig tone="good" onClick={onAccounts}>{m(safe)}</Fig>，这已经扣掉了未来 30 天要付的 <Fig onClick={onBills}>{m(due30)}</Fig> 账单。</>
        : <>You have <Fig tone="good" onClick={onAccounts}>{m(safe)}</Fig> free to spend, after the <Fig onClick={onBills}>{m(due30)}</Fig> in bills due over the next 30 days.</>)
      : free > 0
        ? (zh ? <>你有 <Fig tone="good" onClick={onAccounts}>{m(free)}</Fig> 可以放心花。已经扣掉 30 天内的账单 <Fig onClick={onBills}>{m(due30)}</Fig>，并留出了三个月的安全垫 <Fig title={cushionTip}>{m(cushion)}</Fig>。</>
          : <>You have <Fig tone="good" onClick={onAccounts}>{m(free)}</Fig> free to spend, after <Fig onClick={onBills}>{m(due30)}</Fig> in bills and a three‑month cushion of <Fig title={cushionTip}>{m(cushion)}</Fig>.</>)
        : (zh ? <>30 天内的账单都付得起，剩下的 <Fig tone="warn" onClick={onAccounts}>{m(safe)}</Fig> 还在三个月安全垫 <Fig title={cushionTip}>{m(cushion)}</Fig> 以内，大额开销先缓一缓。</>
          : <>Your bills are covered. The <Fig tone="warn" onClick={onAccounts}>{m(safe)}</Fig> left sits inside your three‑month cushion of <Fig title={cushionTip}>{m(cushion)}</Fig>, so hold off on big extras.</>);
  const s2 = week.length === 0
    ? (zh ? <>这周没有账单要付。</> : <>Nothing is due this week.</>)
    : zh
      ? <>这周要付 {week.length} 笔，最大的是 {pretty(biggest.merchant)}，<Fig onClick={onBills}>{m(biggest.amount_cents)}</Fig>，{day(biggest.next_date, false)} 扣。</>
      : <>{week.length === 1 ? "One bill lands" : `${week.length} bills land`} this week; the biggest is {pretty(biggest.merchant)}, <Fig onClick={onBills}>{m(biggest.amount_cents)}</Fig> on {day(biggest.next_date, false)}.</>;
  const s3 = pace === null ? null : zh
    ? <>这个月已经花了 <Fig onClick={onSpending}>{m(d.spending.total_cents)}</Fig>，比平时同期{pace >= 0 ? "多" : "少"} <Fig tone={pace > 0.1 ? "warn" : pace < -0.05 ? "good" : undefined} onClick={onSpending}>{Math.abs(Math.round(pace * 100))}%</Fig>。</>
    : <>You've spent <Fig onClick={onSpending}>{m(d.spending.total_cents)}</Fig> this month, <Fig tone={pace > 0.1 ? "warn" : pace < -0.05 ? "good" : undefined} onClick={onSpending}>{Math.abs(Math.round(pace * 100))}%</Fig> {pace >= 0 ? "more" : "less"} than usual by this date.</>;
  const s4 = income
    ? (zh ? <>下一笔进账：{day(income.date, false)}，{payer(income.label)} <Fig tone="good">{m(income.cents)}</Fig>。</>
      : <>Next money in: <Fig tone="good">{m(income.cents)}</Fig> from {payer(income.label)} on {day(income.date, false)}.</>)
    : low && low.cents < safe * 0.6 ? (zh ? <>未来 30 天现金最低会在 {day(low.date, false)}，还剩 <Fig tone={low.cents < 0 ? "warn" : undefined}>{m(low.cents)}</Fig>。</>
      : <>Your cash is lowest on {day(low.date, false)}, at <Fig tone={low.cents < 0 ? "warn" : undefined}>{m(low.cents)}</Fig>.</>) : null;

  const s5 = prof && prof.months >= 3 && prof.surplus_cents < 0 && -prof.surplus_cents >= 5000
    ? (zh ? <>过去 {prof.months} 个月，你平均每月比收入多花 <Fig tone="warn">{m(-prof.surplus_cents)}</Fig>。</>
      : <>Over the last {prof.months} months, you spent <Fig tone="warn">{m(-prof.surplus_cents)}</Fig> a month more than you earned.</>)
    : null;

  // One idea per line: the call that matters most leads, large; the rest follow as short, scannable lines.
  const rest = [s2, s3, s5, s4].filter(Boolean);
  return (
    <div className="space-y-3">
      <motion.p initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.5, ease }}
        className={cn("max-w-[30ch] text-balance font-display text-[27px] leading-[1.3] sm:text-[34px]", zh && "max-w-none text-[23px] leading-[1.55] sm:text-[28px]")}>
        {s1}
      </motion.p>
      <ul className="space-y-1.5 border-l-2 border-emerald-500/40 pl-4">
        {rest.map((line, i) => (
          <motion.li key={i} initial={{ opacity: 0, x: -6 }} animate={{ opacity: 1, x: 0 }} transition={{ delay: 0.25 + i * 0.12, duration: 0.4, ease }}
            className={cn("font-display text-[19px] leading-[1.45] text-foreground/75 sm:text-[21px]", zh && "text-[17px] leading-[1.7] sm:text-[18px]")}>
            {line}
          </motion.li>
        ))}
      </ul>
    </div>
  );
}

/** Net worth, small: the figure, the three-month change and a quiet line. The full chart is one tap away. */
export function NetWorthMini({ d, zh, onHistory }: { d: Overview; zh: boolean; onHistory: () => void }) {
  const cur = d.currency;
  const pts = useMemo(() => (d.net_worth.daily ?? []).slice(-92).map((p) => p.net_cents), [d]);
  const first = pts[0] ?? d.net_worth.net_cents;
  const change = d.net_worth.net_cents - first;
  const w = 220, h = 54;
  const min = Math.min(...pts), max = Math.max(...pts), span = max - min || 1;
  const path = pts.map((v, i) => `${i ? "L" : "M"}${((i / Math.max(1, pts.length - 1)) * w).toFixed(1)},${(h - 3 - ((v - min) / span) * (h - 6)).toFixed(1)}`).join(" ");
  return (
    <button type="button" onClick={onHistory} className="group block w-full rounded-2xl border bg-card p-5 text-left transition-[box-shadow,transform] duration-300 ease-out hover:-translate-y-0.5 hover:shadow-[0_12px_32px_-12px_rgba(10,37,64,0.25)]">
      <div className="flex items-baseline justify-between gap-3">
        <p className="text-sm text-muted-foreground">{zh ? "净资产" : "Net worth"}</p>
        <p className="text-xs text-muted-foreground transition-colors group-hover:text-foreground">{zh ? "查看走势 →" : "History →"}</p>
      </div>
      <p className="figure mt-2 text-[44px]"><Odometer value={money(d.net_worth.net_cents, cur)} /></p>
      <p className={cn("tnum mt-1.5 text-sm", change >= 0 ? "text-emerald-600" : "text-rose-600")}>
        {change >= 0 ? "+" : "−"}{money(Math.abs(change), cur)} <span className="text-muted-foreground">{zh ? "近 3 个月" : "in 3 months"}</span>
      </p>
      {pts.length > 2 && (
        <svg viewBox={`0 0 ${w} ${h}`} className="mt-3 h-14 w-full" preserveAspectRatio="none" aria-hidden="true">
          <defs><linearGradient id="nwm" x1="0" x2="0" y1="0" y2="1"><stop offset="0" stopColor="#10b981" stopOpacity=".18" /><stop offset="1" stopColor="#10b981" stopOpacity="0" /></linearGradient></defs>
          <path d={`${path} L${w},${h} L0,${h} Z`} fill="url(#nwm)" />
          <motion.path d={path} fill="none" stroke="#10b981" strokeWidth="1.6" vectorEffect="non-scaling-stroke" strokeLinejoin="round"
            initial={{ pathLength: 0 }} animate={{ pathLength: 1 }} transition={{ duration: 1.1, ease }} />
        </svg>
      )}
      <p className="mt-2 text-xs text-muted-foreground">{zh ? `${d.institutions.length} 家机构 · ${d.accounts.length} 个账户` : `${d.institutions.length} institutions · ${d.accounts.length} accounts`}</p>
    </button>
  );
}

/** The next two weeks as a ribbon: each day, what leaves and what arrives, under a line of the cash you'll have. */
export function DayRibbon({ d, zh, onBills, onBill }: { d: Overview; zh: boolean; onBills: () => void; onBill?: (label: string) => void }) {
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
  return (
    <section aria-label={zh ? "未来 14 天" : "The next two weeks"}>
      <div className="mb-3 flex flex-wrap items-baseline justify-between gap-2">
        <h2 className="text-[15px] font-medium">{zh ? "未来两周" : "The next two weeks"}</h2>
        <p className="tnum text-sm text-muted-foreground">
          {outs > 0 && <>{zh ? "支出" : "Out"} <b className="font-medium text-foreground">{money(outs, cur)}</b></>}
          {ins > 0 && <> · {zh ? "进账" : "In"} <b className="font-medium text-emerald-600">{money(ins, cur)}</b></>}
          {" · "}<button className="underline-offset-4 hover:text-foreground hover:underline" onClick={onBills}>{zh ? "全部账单" : "All bills"}</button>
        </p>
      </div>
      <div className="-mx-4 overflow-x-auto px-4 pb-2 [scrollbar-width:none] sm:mx-0 sm:px-0">
        <div className="relative min-w-[760px] rounded-2xl border bg-card">
          <svg viewBox={`0 0 ${W} ${H}`} className="pointer-events-none absolute inset-x-0 top-[60px] h-14 w-full" preserveAspectRatio="none" aria-hidden="true">
            <motion.path d={path} fill="none" stroke="#10b981" strokeOpacity="0.55" strokeWidth="1.6" vectorEffect="non-scaling-stroke"
              initial={{ pathLength: 0 }} animate={{ pathLength: 1 }} transition={{ duration: 1, ease }} />
          </svg>
          <ol className="relative grid" style={{ gridTemplateColumns: `repeat(${days.length}, minmax(0, 1fr))` }}>
            {days.map((x, i) => {
              const dt = new Date(x.date + "T00:00:00");
              const isToday = i === 0, weekend = dt.getDay() === 0 || dt.getDay() === 6;
              return (
                <li key={x.date} className={cn("flex min-h-[176px] flex-col border-r px-1.5 pb-3 pt-3 last:border-r-0", weekend && "bg-muted/35")}>
                  <p className={cn("text-center text-[11px]", isToday ? "font-semibold text-foreground" : "text-muted-foreground")}>
                    {isToday ? (zh ? "今天" : "Today") : dt.toLocaleDateString(zh ? "zh-CN" : "en-US", { weekday: "short" })}
                  </p>
                  <p className={cn("figure mx-auto mt-0.5 flex size-7 items-center justify-center rounded-full text-[19px]", isToday && "bg-foreground text-background")}>{dt.getDate()}</p>
                  <div className="h-14 shrink-0">
                    {i === lowI && <p className="tnum mt-0.5 text-center text-[10.5px] leading-tight text-muted-foreground">{zh ? "最低" : "Lowest"}<br /><span className="text-foreground">{money(x.cents, cur).replace(/\.\d\d$/, "")}</span></p>}
                  </div>
                  <ul className="mt-auto space-y-1.5">
                    {x.events.slice(0, 3).map((e, k) => (
                      <motion.li key={k} initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.3 + i * 0.03, duration: 0.35, ease }}>
                        <button type="button" disabled={e.kind === "income" || !onBill} onClick={() => onBill?.(e.label)}
                          aria-label={`${pretty(e.label)} ${money(Math.abs(e.cents), cur, true)} on ${day(x.date, false)}`}
                          className="flex w-full flex-col items-center gap-0.5 rounded-lg py-1 transition-colors enabled:hover:bg-muted">
                          <MerchantLogo name={e.label} logo={e.logo} size="sm" className="size-6 text-[9px]" />
                          <span className={cn("tnum text-[11px] leading-none", e.cents > 0 ? "font-medium text-emerald-600" : "text-foreground/80")}>
                            {e.cents > 0 ? "+" : "−"}{money(Math.abs(e.cents), cur).replace(/\.\d\d$/, "")}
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
    </section>
  );
}
