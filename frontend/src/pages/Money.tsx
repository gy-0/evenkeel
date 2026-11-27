import { useEffect, useMemo, useRef, useState } from "react";
import { Area, AreaChart, CartesianGrid, XAxis, YAxis } from "recharts";
import { ChevronRight, Info } from "lucide-react";
import type { Overview } from "@/api";
import { MONEY_VIEWS, PageHeaderOverride, SubNav, type MoneyView } from "@/components/AppShell";
import { Card, CardAction, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { ChartContainer, ChartTooltip, type ChartConfig } from "@/components/ui/chart";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { catName, compact, day, money, month } from "@/format";
import { useAppLang } from "@/i18n";
import { cn } from "@/lib/utils";
import { useNext } from "@/design";

/**
 * Money: where it is and where it went. Accounts (with net worth over time), transactions, bills and
 * subscriptions, and each month in review. The existing pages are mounted as they are, named for their section.
 */
export default function Money({ d, view, onView, accounts, transactions, bills, months, onCategory }: {
  d: Overview; view: MoneyView; onView: (v: MoneyView) => void; onCategory?: (catName: string) => void;
  accounts: React.ReactNode; transactions: React.ReactNode; bills: React.ReactNode; months: React.ReactNode;
}) {
  const zh = useAppLang()[0] === "zh";
  const next = useNext();
  const item = MONEY_VIEWS.find((v) => v.id === view)!;
  const unknown = (d.source.kind === "csv" && !d.source.balance_known) || ((d.source.missing ?? []).length > 0 && d.counts.accounts === 0);
  const description: Partial<Record<MoneyView, string>> = zh
    ? { accounts: `${d.institutions.length} 家机构的 ${d.accounts.length} 个账户`, bills: "从按固定节奏重复的扣款里找出的账单和订阅。" }
    : { bills: "Bills and subscriptions, found from charges that repeat on a steady rhythm." };
  return (
    <div>
      <SubNav label={zh ? "钱的分类" : "Money sections"} items={MONEY_VIEWS} value={view} onChange={onView} />
      <PageHeaderOverride.Provider value={{
        kicker: zh ? "钱" : "Money", title: view === "months" ? undefined : zh ? item.zh : item.label, description: description[view],
        after: view === "accounts" && !unknown && !next ? <div className="mb-8"><NetWorthCard d={d} /></div> : undefined,
      }}>
        {view === "accounts" && accounts}
        {view === "transactions" && transactions}
        {view === "bills" && bills}
        {view === "months" && <div className="space-y-10">{months}<SpendingCard d={d} onCategory={onCategory} /></div>}
      </PageHeaderOverride.Provider>
    </div>
  );
}

/** Eases a tuple of numbers to a new target (Stripe's ease-out-quart, cubic-bezier(.25,1,.5,1) in spirit). */
function useTween<T extends number[]>(target: T, ms: number): T {
  const [v, setV] = useState<T>(target);
  const cur = useRef<T>(target);
  useEffect(() => {
    const from = cur.current, start = performance.now();
    if (from.every((x, i) => x === target[i])) return;
    let raf = 0;
    const step = (now: number) => {
      const k = Math.min(1, (now - start) / ms), e = 1 - Math.pow(1 - k, 4);
      const next = target.map((t, i) => from[i] + (t - from[i]) * e) as T;
      cur.current = next; setV(next);
      if (k < 1) raf = requestAnimationFrame(step);
    };
    raf = requestAnimationFrame(step);
    return () => cancelAnimationFrame(raf);
  }, [target, ms]);
  return v;
}

const RANGES = ["1M", "3M", "6M", "YTD", "1Y", "All"] as const;
type Range = (typeof RANGES)[number];
function rangeStart(range: Range, asOf: string): string | null {
  const d = new Date(asOf + "T00:00:00");
  if (range === "All") return null;
  if (range === "YTD") return `${d.getFullYear()}-01-01`;
  const months = { "1M": 1, "3M": 3, "6M": 6, "1Y": 12 }[range];
  d.setMonth(d.getMonth() - months);
  return d.toISOString().slice(0, 10);
}
const RANGE_LABEL: Record<Range, [string, string]> = {
  "1M": ["past month", "近 1 个月"], "3M": ["past 3 months", "近 3 个月"], "6M": ["past 6 months", "近 6 个月"],
  YTD: ["this year", "今年以来"], "1Y": ["past year", "近 1 年"], All: ["all time", "全部"],
};

/** Net worth over time: every account added up, every day, with ranges that zoom rather than redraw. */
function NetWorthCard({ d }: { d: Overview }) {
  const zh = useAppLang()[0] === "zh";
  const cur = d.currency;
  const [range, setRange] = useState<Range>("3M");
  const [hover, setHover] = useState<{ date: string; value: number } | null>(null);
  const daily = d.net_worth.daily ?? [];
  const all = useMemo(() => daily.map((p) => ({ date: p.date, t: Date.parse(p.date + "T00:00:00Z"), value: p.net_cents })), [daily]);
  const points = useMemo(() => {
    const start = rangeStart(range, d.as_of);
    return all.filter((p) => !start || p.date >= start);
  }, [all, range, d.as_of]);
  // The chart keeps every day and moves its window: switching ranges zooms, so the days a longer range adds slide in
  // from the edge and the line you were looking at stays put, instead of being redrawn from scratch.
  const target = useMemo<[number, number, number, number]>(() => {
    if (!points.length) return [0, 1, 0, 1];
    const vs = points.map((p) => p.value);
    const lo = Math.min(...vs), hi = Math.max(...vs), pad = Math.max((hi - lo) * 0.08, Math.abs(hi) * 0.01, 100);
    return [points[0].t, points[points.length - 1].t, lo - pad, hi + pad];
  }, [points]);
  const [x0, x1, y0, y1] = useTween(target, 520);
  const ticks = useMemo(() => {
    const span = (target[1] - target[0]) / 864e5;
    const pick = (p: { date: string }) => span > 120 ? p.date.endsWith("-01") : span > 45 ? /-(01|15)$/.test(p.date) : new Date(p.date + "T00:00:00Z").getUTCDay() === 1;
    return all.filter((p) => p.t >= x0 && p.t <= x1 && pick(p)).map((p) => p.t);
  }, [all, x0, x1, target]);
  const config = { value: { label: zh ? "净资产" : "Net worth", color: "var(--chart-1)" } } satisfies ChartConfig;
  const enough = points.length >= 7;
  const first = points[0]?.value ?? d.net_worth.net_cents;
  const shown = hover?.value ?? d.net_worth.net_cents;
  const change = shown - first;
  const pct = first !== 0 ? (change / Math.abs(first)) * 100 : 0;
  const missing = d.source.missing ?? [];
  const spanDays = (target[1] - target[0]) / 864e5;
  const tick = (t: number) => { const v = new Date(t).toISOString().slice(0, 10); return spanDays > 120 ? month(v.slice(0, 7)) + (v.slice(5, 7) === "01" && !zh ? ` ’${v.slice(2, 4)}` : "") : day(v, false); };
  return (
    <Card className="flat no-rule" aria-label={zh ? "净资产走势" : "Net worth over time"}>
      <CardHeader>
        <CardDescription className="flex items-center gap-1.5">
          {zh ? "净资产走势" : "Net worth over time"}
          <Tooltip>
            <TooltipTrigger asChild><Info className="size-3.5 cursor-help" aria-label={zh ? "净资产怎么算" : "How net worth is calculated"} /></TooltipTrigger>
            <TooltipContent className="max-w-64">{zh ? `你拥有的一切减去你欠的一切，以 ${cur} 计。过去每天的数字由今天的余额倒推各账户的交易得到；投资按市值。` : `Everything you own minus everything you owe, in ${cur}. Past days replay each account's transactions back from today's balance; investments follow their market value.`}</TooltipContent>
          </Tooltip>
        </CardDescription>
        {/* Today's figure heads the summary below; the chart's own headline is the change, and the day you point at. */}
        <div className="flex min-h-9 flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
          {enough && (
            <CardTitle className={cn("tnum font-display text-[28px] font-normal leading-none", change >= 0 ? "text-emerald-700 dark:text-emerald-400" : "text-rose-600 dark:text-rose-300")}>
              {change >= 0 ? "+" : "−"}{money(Math.abs(change), cur)}
              <span className="ml-2 font-sans text-sm font-medium">({change >= 0 ? "+" : "−"}{Math.abs(pct).toFixed(1)}%)</span>
              <span className="ml-1.5 font-sans text-sm font-normal text-muted-foreground">{hover ? (zh ? `自 ${day(points[0].date, false)}` : `since ${day(points[0].date, false)}`) : RANGE_LABEL[range][zh ? 1 : 0]}</span>
            </CardTitle>
          )}
          {hover && <p className="tnum text-sm text-muted-foreground">{day(hover.date)} · <span className="figure text-[24px] text-foreground">{money(hover.value, cur)}</span></p>}
        </div>
      </CardHeader>
      <CardContent className="space-y-4">
        {enough ? (
          <ChartContainer config={config} className="aspect-auto h-48 w-full sm:h-60">
            <AreaChart data={all} margin={{ top: 8, right: 4, bottom: 0, left: 4 }}
              onMouseMove={(e) => { const i = Number(e?.activeTooltipIndex); const p = all[i]; if (Number.isFinite(i) && p && p.t >= x0 && p.t <= x1) setHover(p); }}
              onMouseLeave={() => setHover(null)}>
              <defs>
                <linearGradient id="nw-fill" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor="var(--color-value)" stopOpacity={0.22} />
                  <stop offset="100%" stopColor="var(--color-value)" stopOpacity={0} />
                </linearGradient>
              </defs>
              <CartesianGrid vertical={false} strokeDasharray="3 3" />
              <XAxis dataKey="t" type="number" scale="time" domain={[x0, x1]} allowDataOverflow ticks={ticks} interval="preserveStartEnd" tickLine={false} axisLine={false} tickMargin={8} minTickGap={48} tickFormatter={tick} />
              <YAxis width={56} tickLine={false} axisLine={false} tickMargin={4} tickFormatter={(v: number) => compact(v, cur)} domain={[y0, y1]} allowDataOverflow ticks={[0.12, 0.42, 0.72, 0.98].map((f) => y0 + (y1 - y0) * f)} />
              <ChartTooltip cursor={{ stroke: "var(--foreground)", strokeOpacity: 0.25, strokeDasharray: "3 3" }} content={() => null} />
              <Area dataKey="value" type="monotone" stroke="var(--color-value)" strokeWidth={2} fill="url(#nw-fill)"
                activeDot={{ r: 4.5, strokeWidth: 2, stroke: "#fff" }} isAnimationActive={false} />
            </AreaChart>
          </ChartContainer>
        ) : (
          <div className="flex h-40 items-center justify-center rounded-lg border border-dashed text-center text-sm text-muted-foreground">{zh ? "有一周的记录后，这里会出现走势线。" : "Your trend line appears after a week of history."}</div>
        )}
        {daily.length > 7 && (
          <ToggleGroup type="single" size="sm" value={range} onValueChange={(v) => v && setRange(v as Range)} className="gap-0.5">
            {RANGES.map((r) => <ToggleGroupItem key={r} value={r} className="h-7 rounded-full px-3 text-xs font-medium data-[state=on]:bg-foreground data-[state=on]:text-background dark:data-[state=on]:bg-emerald-400 dark:data-[state=on]:text-[#061523]">{r}</ToggleGroupItem>)}
          </ToggleGroup>
        )}
        {missing.length > 0 && <p className="text-xs text-amber-700 dark:text-amber-300">{zh ? `没有算进去：${missing.join("、")}（需要处理）` : `Not included: ${missing.join(", ")} (needs attention)`}</p>}
      </CardContent>
    </Card>
  );
}

/** This month so far, category by category, against a usual month. Each row opens its transactions. */
function SpendingCard({ d, onCategory }: { d: Overview; onCategory?: (catName: string) => void }) {
  const cur = d.currency;
  const zh = useAppLang()[0] === "zh";
  const all = d.spending.categories;
  const rest = all.slice(5);
  const cats = rest.length > 1 ? [...all.slice(0, 5), { id: "_rest", name: "Everything else", cents: rest.reduce((s, c) => s + c.cents, 0), prior_avg_cents: rest.reduce((s, c) => s + c.prior_avg_cents, 0) }] : all;
  const max = Math.max(1, ...cats.map((c) => Math.max(c.cents, c.prior_avg_cents)));
  return (
    <Card className="flat" aria-label={zh ? "本月支出" : "This month's spending"}>
      <CardHeader>
        <CardDescription>{zh ? `${month(d.spending.month, false)}到今天的支出` : `Spending in ${month(d.spending.month, false)} so far`}</CardDescription>
        <CardTitle className="figure font-display text-[40px] font-normal">{money(d.spending.total_cents, cur)}</CardTitle>
        <CardAction><span className="text-xs text-muted-foreground">{zh ? "按类别" : "by category"}</span></CardAction>
      </CardHeader>
      <CardContent>
        {cats.length === 0 && <p className="text-sm text-muted-foreground">{zh ? "这个月还没有支出。" : "No spending yet this month."}</p>}
        <ul className="-mx-2 space-y-1">
          {cats.map((c) => {
            const over = c.prior_avg_cents > 0 && c.cents > c.prior_avg_cents * 1.15;
            const clickable = !!onCategory && c.id !== "_rest";
            const inner = (
              <>
                <div className="flex items-baseline justify-between gap-3 text-sm">
                  <span className="flex min-w-0 items-center gap-1 truncate">
                    <span className="truncate">{catName(c.name, zh)}</span>
                    {clickable && <ChevronRight className="size-3.5 shrink-0 text-muted-foreground/0 transition-[color,transform] duration-200 group-hover:translate-x-0.5 group-hover:text-muted-foreground" />}
                  </span>
                  <span className="tnum shrink-0 font-medium">{money(c.cents, cur)}</span>
                </div>
                <div className="relative h-1.5 rounded-full bg-muted">
                  <div className={cn("absolute inset-y-0 left-0 rounded-full", over ? "bg-amber-400" : "bg-brand")} style={{ width: `${(c.cents / max) * 100}%` }} />
                  {c.prior_avg_cents > 0 && <div className="absolute -top-1 h-3.5 w-0.5 rounded bg-foreground/40" style={{ left: `${(c.prior_avg_cents / max) * 100}%` }} title={zh ? `平时一个月：${money(c.prior_avg_cents, cur)}` : `Usual month: ${money(c.prior_avg_cents, cur)}`} />}
                </div>
              </>
            );
            return (
              <li key={c.id}>
                {clickable ? (
                  <button type="button" onClick={() => onCategory(c.name)} className="group block w-full space-y-1.5 rounded-lg px-2 py-2 text-left transition-colors duration-200 hover:bg-muted/60">
                    {inner}
                  </button>
                ) : (
                  <div className="space-y-1.5 px-2 py-2">{inner}</div>
                )}
              </li>
            );
          })}
        </ul>
        {cats.length > 0 && <p className="mt-4 flex items-center gap-2 text-xs text-muted-foreground"><span className="inline-block h-3 w-0.5 rounded bg-foreground/40" /> {zh ? "平时一整个月（近 3 个月平均）" : "your usual full month (3-month average)"}</p>}
      </CardContent>
    </Card>
  );
}
