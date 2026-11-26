import { useEffect, useMemo, useRef, useState } from "react";
import { Area, AreaChart, Bar, BarChart, CartesianGrid, XAxis, YAxis } from "recharts";
import { ArrowDownRight, ArrowUpRight, ChevronRight, CircleAlert, Info, Lightbulb, TrendingUp } from "lucide-react";
import type { GoalSpec, Overview, Recurring } from "@/api";
import Ask from "@/Ask";
import { AttentionPanel, ForecastCard, GoalsCard } from "@/components/Planning";
import WhatIfBar from "@/components/WhatIfBar";
import ActionPlanCard from "@/components/ActionPlanCard";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardAction, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { ChartContainer, ChartTooltip, ChartTooltipContent, type ChartConfig } from "@/components/ui/chart";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import MerchantLogo from "@/components/MerchantLogo";
import { HoverArrow, Odometer, Reveal } from "@/components/motion";
import { today, type Tab } from "@/components/AppShell";
import { compact, day, money, month, pretty } from "@/format";
import { useAppLang } from "@/i18n";
import { cn } from "@/lib/utils";

const recurringKey = (r: Recurring) => `${r.account_id}|${r.merchant}`;

function greeting() {
  const h = new Date().getHours();
  return h < 5 ? "Good evening" : h < 12 ? "Good morning" : h < 18 ? "Good afternoon" : "Good evening";
}

const GOAL_CATS = new Set(["FOOD_AND_DRINK", "GENERAL_MERCHANDISE", "ENTERTAINMENT", "TRAVEL", "TRANSPORTATION", "PERSONAL_CARE"]);
function suggestGoals(d: Overview): GoalSpec[] {
  const existing = new Set((d.goals ?? []).map((g) => g.category));
  return d.spending.categories
    .filter((c) => GOAL_CATS.has(c.id) && !existing.has(c.id) && Math.max(c.prior_avg_cents, c.cents) >= 8_000)
    .slice(0, 3)
    .map((c) => {
      const base = c.prior_avg_cents > 0 ? c.prior_avg_cents : c.cents;
      // Round to a clean $25 or $50 cap near the user's usual spend.
      const step = base >= 30_000 ? 5_000 : 2_500;
      const cents = Math.max(5_000, Math.round(base / step) * step);
      return { kind: "cap", category: c.id, subcategory: null, cents, label: c.name };
    });
}

export default function Home({ d, onTab, hidden, askBody, askEndpoint, askPrefill, onAsk, onPrefillConsumed, onGoal, onRemoveGoal, onCategory, onRecurring }: {
  d: Overview; onTab: (t: Tab) => void; hidden: string[]; askBody: Record<string, unknown> | null; askEndpoint?: string; askPrefill?: { q: string; n: number } | null;
  onAsk: (q: string) => void; onPrefillConsumed?: () => void; onGoal: (g: NonNullable<Overview["goals"]>[number] | GoalSpec) => void; onRemoveGoal: (i: number) => void;
  onCategory?: (catName: string) => void; onRecurring?: (key: string) => void;
}) {
  const upcoming = d.upcoming.filter((r) => !hidden.includes(recurringKey(r)));
  const due = upcoming.reduce((s, r) => s + r.amount_cents, 0);
  const missing = d.source.missing ?? [];
  const unknown = (d.source.kind === "csv" && !d.source.balance_known) || (missing.length > 0 && d.counts.accounts === 0);
  const [lang] = useAppLang();
  const zh = lang === "zh";
  const goalSuggestions = useMemo(() => suggestGoals(d), [d]);
  const leaksYearly = d.review?.leaks.total_yearly_cents ?? 0;
  const idleYearly = d.review?.optimize?.idle_cash.missed_yearly_cents ?? 0;
  return (
    <div className="space-y-10">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="kicker">{today()} · {zh ? "欢迎回来" : greeting()}</p>
          <h1 className="mt-3 font-display text-[48px] leading-[0.95] tracking-[-0.015em]">{zh ? "你的财务全景" : "Here's where your money stands"}</h1>
        </div>
        {!unknown && d.review && (
          <Button variant="outline" size="sm" className="shrink-0 rounded-full" onClick={() => onTab(idleYearly >= 50_000 ? "planner" : "review")}>
            {idleYearly >= 50_000
              ? (zh ? `闲置现金 +${money(idleYearly, d.currency)}/年` : `Idle cash +${money(idleYearly, d.currency)}/yr`)
              : (zh ? "月度简报" : "Monthly brief") + (leaksYearly > 0 ? ` · ${money(leaksYearly, d.currency)}/yr` : "")}
            <HoverArrow />
          </Button>
        )}
      </div>

      {!!d.attention?.length && <AttentionPanel items={d.attention} />}

      <Reveal><NetWorthCard d={d} unknown={unknown} due={due} onTab={onTab} /></Reveal>

      {!unknown && <Reveal delay={50}><WhatIfBar d={d} due={due} onAsk={onAsk} /></Reveal>}

      {!unknown && <Reveal delay={70}><ActionPlanCard d={d} onTab={onTab} onAsk={onAsk} onRecurring={onRecurring} onCategory={onCategory} /></Reveal>}

      {askBody && !unknown && <Reveal delay={80}><Ask key={d.source.kind + (d.source.persona?.id ?? "") + d.counts.accounts} body={askBody} endpoint={askEndpoint} hidden={hidden} prefill={askPrefill} onPrefillConsumed={onPrefillConsumed} onGoal={onGoal} /></Reveal>}

      {!unknown && d.forecast && (
        <Reveal delay={100} className="grid gap-x-14 gap-y-10 lg:grid-cols-5">
          <ForecastCard f={d.forecast} cur={d.currency} className="lg:col-span-3" />
          <GoalsCard goals={d.goals ?? []} suggestions={goalSuggestions} cur={d.currency} className="lg:col-span-2" onAdd={onGoal} onRemove={onRemoveGoal} onAsk={() => onAsk("Help me set a monthly cap for eating out")} />
        </Reveal>
      )}

      <Reveal delay={140} className="grid gap-x-14 lg:grid-cols-2">
        <SpendingCard d={d} onCategory={onCategory} />
        <UpcomingCard d={d} upcoming={upcoming} onTab={onTab} onRecurring={onRecurring} />
      </Reveal>

      <Reveal className="grid gap-x-14 lg:grid-cols-3">
        <CashFlowCard d={d} className="lg:col-span-2" />
        <InsightsCard d={d} onTab={onTab} />
      </Reveal>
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
const RANGE_LABEL: Record<Range, string> = { "1M": "past month", "3M": "past 3 months", "6M": "past 6 months", YTD: "this year", "1Y": "past year", All: "all time" };

function NetWorthCard({ d, unknown, due, onTab, className }: { d: Overview; unknown: boolean; due: number; onTab: (t: Tab) => void; className?: string }) {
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
  const config = { value: { label: "Net worth", color: "var(--chart-1)" } } satisfies ChartConfig;
  const enough = points.length >= 7;
  const first = points[0]?.value ?? d.net_worth.net_cents;
  const shown = hover?.value ?? d.net_worth.net_cents;
  const change = shown - first;
  const pct = first !== 0 ? (change / Math.abs(first)) * 100 : 0;
  const missing = d.source.missing ?? [];
  const spanDays = (target[1] - target[0]) / 864e5;
  const tick = (t: number) => { const v = new Date(t).toISOString().slice(0, 10); return spanDays > 120 ? month(v.slice(0, 7)) + (v.slice(5, 7) === "01" ? ` ’${v.slice(2, 4)}` : "") : day(v, false); };
  return (
    <Card className={cn("flat no-rule", className)}>
      <CardHeader>
        <CardDescription className="flex items-center gap-1.5">
          {hover ? day(hover.date) : "Net worth"}
          {!hover && (
            <Tooltip>
              <TooltipTrigger asChild><Info className="size-3.5 cursor-help" aria-label="How net worth is calculated" /></TooltipTrigger>
              <TooltipContent className="max-w-64">Everything you own minus everything you owe, in {cur}. Past days replay each account's transactions back from today's balance; investments follow their market value.</TooltipContent>
            </Tooltip>
          )}
        </CardDescription>
        <CardTitle className="font-display text-[56px] font-normal leading-[0.95] sm:text-[68px] tracking-[-0.02em]">
          {unknown ? "—" : <Odometer value={money(shown, cur)} instant={!!hover} />}
        </CardTitle>
        {!unknown && enough && (
          <p className={cn("tnum text-sm font-medium", change >= 0 ? "text-emerald-600 dark:text-emerald-400" : "text-destructive")}>
            {change >= 0 ? "+" : "−"}{money(Math.abs(change), cur)} ({change >= 0 ? "+" : "−"}{Math.abs(pct).toFixed(1)}%)
            <span className="ml-1.5 font-normal text-muted-foreground">{hover ? `since ${day(points[0].date, false)}` : RANGE_LABEL[range]}</span>
          </p>
        )}
      </CardHeader>
      <CardContent className="space-y-4">
        {!unknown && (
          <div className="grid grid-cols-2 gap-x-6 border-y sm:grid-cols-4 sm:gap-x-0 sm:divide-x">
            <StripStat label="Safe to spend" value={`${d.cash.available_cents - due < 0 ? "−" : ""}${money(Math.abs(d.cash.available_cents - due), cur)}`} tone={d.cash.available_cents - due < 0 ? "bad" : "good"}
              hint="Spendable cash minus every bill expected in the next 30 days." onClick={() => onTab("accounts")} className="border-b sm:border-b-0" />
            <StripStat label="Cash" value={money(d.cash.available_cents, cur)} hint="Checking and savings you can spend today." onClick={() => onTab("accounts")} className="border-b sm:border-b-0" />
            <StripStat label="Bills, 30 days" value={money(due, cur)} hint="Recurring charges expected in the next 30 days." onClick={() => onTab("recurring")} />
            <StripStat label="Debts" value={money(d.net_worth.liabilities_cents, cur)} hint={`Cards and loans across ${d.institutions.length} institutions.`} onClick={() => onTab("accounts")} />
          </div>
        )}
        {unknown ? (
          <p className="text-sm text-muted-foreground">{d.source.kind === "csv" ? "Your file has no balance column, so balances are unknown." : "Your bank isn't answering right now, so balances are unavailable. Reconnect or remove it in Privacy & data."}</p>
        ) : enough ? (
          <ChartContainer config={config} className="aspect-auto h-52 w-full sm:h-64">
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
          <div className="flex h-40 items-center justify-center rounded-lg border border-dashed text-center text-sm text-muted-foreground">Your trend line appears after a week of history.</div>
        )}
        {!unknown && daily.length > 7 && (
          <div className="flex items-center justify-between gap-3">
            <ToggleGroup type="single" size="sm" value={range} onValueChange={(v) => v && setRange(v as Range)} className="gap-0.5">
              {RANGES.map((r) => <ToggleGroupItem key={r} value={r} className="h-7 rounded-full px-3 text-xs font-medium data-[state=on]:bg-foreground data-[state=on]:text-background dark:data-[state=on]:bg-emerald-400 dark:data-[state=on]:text-[#061523]">{r}</ToggleGroupItem>)}
            </ToggleGroup>
          </div>
        )}
        {!unknown && missing.length > 0 && <p className="text-xs text-amber-700 dark:text-amber-300">Not included: {missing.join(", ")} (needs attention)</p>}
      </CardContent>
    </Card>
  );
}

function StripStat({ label, value, hint, tone, onClick, className }: { label: string; value: string; hint: string; tone?: "good" | "bad"; onClick: () => void; className?: string }) {
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <button onClick={onClick} className={cn("group px-0 py-4 text-left transition-colors duration-200 hover:bg-muted/40 sm:px-5 sm:first:pl-0", className)}>
          <p className="text-xs text-muted-foreground">{label}</p>
          <p className={cn("figure mt-1.5 text-[28px] sm:text-[32px]", tone === "bad" && "text-destructive", tone === "good" && "text-emerald-700 dark:text-emerald-400")}>{value}</p>
        </button>
      </TooltipTrigger>
      <TooltipContent>{hint}</TooltipContent>
    </Tooltip>
  );
}

export function Delta({ cents, cur, invert = false }: { cents: number; cur: string; invert?: boolean }) {
  if (cents === 0) return <Badge variant="secondary">No change</Badge>;
  const good = invert ? cents < 0 : cents > 0;
  const Icon = cents > 0 ? ArrowUpRight : ArrowDownRight;
  return (
    <Badge variant="secondary" className={cn("tnum gap-0.5 font-medium", good ? "bg-emerald-50 text-emerald-700 dark:bg-emerald-400/10 dark:text-emerald-300" : "bg-red-50 text-red-700 dark:bg-rose-400/10 dark:text-rose-300")}>
      <Icon className="size-3.5" />{money(Math.abs(cents), cur)}
    </Badge>
  );
}

function SpendingCard({ d, onCategory }: { d: Overview; onCategory?: (catName: string) => void }) {
  const cur = d.currency;
  const all = d.spending.categories;
  const rest = all.slice(5);
  const cats = rest.length > 1 ? [...all.slice(0, 5), { id: "_rest", name: `Everything else`, cents: rest.reduce((s, c) => s + c.cents, 0), prior_avg_cents: rest.reduce((s, c) => s + c.prior_avg_cents, 0) }] : all;
  const max = Math.max(1, ...cats.map((c) => Math.max(c.cents, c.prior_avg_cents)));
  return (
    <Card className="flat">
      <CardHeader>
        <CardDescription>Spending in {month(d.spending.month, false)}</CardDescription>
        <CardTitle className="figure font-display text-[40px] font-normal">{money(d.spending.total_cents, cur)}</CardTitle>
        <CardAction><span className="text-xs text-muted-foreground">so far</span></CardAction>
      </CardHeader>
      <CardContent>
        {cats.length === 0 && <p className="text-sm text-muted-foreground">No spending yet this month.</p>}
        <ul className="-mx-2 space-y-1">
          {cats.map((c) => {
            const over = c.prior_avg_cents > 0 && c.cents > c.prior_avg_cents * 1.15;
            const clickable = !!onCategory && c.id !== "_rest";
            const inner = (
              <>
                <div className="flex items-baseline justify-between gap-3 text-sm">
                  <span className="flex min-w-0 items-center gap-1 truncate">
                    <span className="truncate">{c.name}</span>
                    {clickable && <ChevronRight className="size-3.5 shrink-0 text-muted-foreground/0 transition-[color,transform] duration-200 group-hover:translate-x-0.5 group-hover:text-muted-foreground" />}
                  </span>
                  <span className="tnum shrink-0 font-medium">{money(c.cents, cur)}</span>
                </div>
                <div className="relative h-1.5 rounded-full bg-muted">
                  <div className={cn("absolute inset-y-0 left-0 rounded-full", over ? "bg-amber-400" : "bg-brand")} style={{ width: `${(c.cents / max) * 100}%` }} />
                  {c.prior_avg_cents > 0 && <div className="absolute -top-1 h-3.5 w-0.5 rounded bg-foreground/40" style={{ left: `${(c.prior_avg_cents / max) * 100}%` }} title={`Usual month: ${money(c.prior_avg_cents, cur)}`} />}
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
        {cats.length > 0 && <p className="mt-4 flex items-center gap-2 text-xs text-muted-foreground"><span className="inline-block h-3 w-0.5 rounded bg-foreground/40" /> your usual full month (3-month average)</p>}
      </CardContent>
    </Card>
  );
}

function UpcomingCard({ d, upcoming, onTab, onRecurring }: { d: Overview; upcoming: Recurring[]; onTab: (t: Tab) => void; onRecurring?: (key: string) => void }) {
  const cur = d.currency;
  return (
    <Card className="flat">
      <CardHeader>
        <CardDescription>Coming up</CardDescription>
        <CardTitle className="text-base font-semibold">Bills in the next 30 days</CardTitle>
        <CardAction><Button variant="ghost" size="sm" className="text-accent-foreground" onClick={() => onTab("recurring")}>All recurring <HoverArrow /></Button></CardAction>
      </CardHeader>
      <CardContent>
        {upcoming.length === 0 && <p className="text-sm text-muted-foreground">{d.source.syncing ? "Still reading your transaction history…" : "No repeating payments expected in the next 30 days."}</p>}
        <ul className="-mx-2">
          {upcoming.slice(0, 6).map((r) => (
            <li key={recurringKey(r) + r.next_date}>
              <button type="button" onClick={() => (onRecurring ? onRecurring(recurringKey(r)) : onTab("recurring"))}
                className="group flex w-full items-center gap-3 rounded-lg px-2 py-2 text-left transition-colors duration-200 hover:bg-muted/60">
                <MerchantLogo name={r.merchant} logo={r.logo} />
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-medium">{pretty(r.merchant)}</p>
                  <p className="text-xs text-muted-foreground">{day(r.next_date, false)} · {r.cadence}</p>
                </div>
                <span className="tnum text-sm font-medium">{r.variable ? "~" : ""}{money(r.amount_cents, cur, true)}</span>
              </button>
            </li>
          ))}
        </ul>
      </CardContent>
    </Card>
  );
}

function CashFlowCard({ d, className }: { d: Overview; className?: string }) {
  const cur = d.currency;
  const data = d.cash_flow.map((m) => ({ month: m.month, income: m.income_cents, spending: m.spending_cents, partial: m.partial }));
  const config = { income: { label: "Money in", color: "var(--chart-1)" }, spending: { label: "Money out", color: "var(--chart-2)" } } satisfies ChartConfig;
  const full = d.cash_flow.filter((m) => !m.partial);
  const avgNet = full.length ? Math.round(full.reduce((s, m) => s + m.net_cents, 0) / full.length) : 0;
  return (
    <Card className={cn("flat", className)}>
      <CardHeader>
        <CardDescription>Cash flow · transfers between your accounts excluded</CardDescription>
        <CardTitle className="text-base font-semibold">Money in vs. money out</CardTitle>
        {full.length > 0 && (
          <CardAction className="text-right">
            <p className="text-xs text-muted-foreground">Avg. monthly net</p>
            <p className={cn("tnum text-sm font-semibold", avgNet < 0 ? "text-destructive" : "text-emerald-700 dark:text-emerald-400")}>{avgNet >= 0 ? "+" : "−"}{money(Math.abs(avgNet), cur)}</p>
          </CardAction>
        )}
      </CardHeader>
      <CardContent>
        <ChartContainer config={config} className="aspect-auto h-56 w-full">
          <BarChart data={data} margin={{ top: 8, right: 8, bottom: 0, left: 4 }} barGap={2}>
            <CartesianGrid vertical={false} strokeDasharray="3 3" />
            <XAxis dataKey="month" tickLine={false} axisLine={false} tickMargin={8} minTickGap={12} tickFormatter={(m: string) => month(m)} />
            <YAxis width={56} tickLine={false} axisLine={false} tickFormatter={(v: number) => compact(v, cur)} tickCount={4} />
            <ChartTooltip cursor={{ fill: "var(--muted)" }} content={<ChartTooltipContent
              labelFormatter={(_, p) => { const r = p?.[0]?.payload; return r ? `${month(r.month, false)}${r.partial ? " (so far)" : ""}` : ""; }}
              formatter={(v, name) => (
                <div className="flex w-full items-center justify-between gap-4">
                  <span className="text-muted-foreground">{config[name as keyof typeof config]?.label}</span>
                  <span className="tnum font-medium">{money(Number(v), cur)}</span>
                </div>
              )} />} />
            <Bar dataKey="income" fill="var(--color-income)" radius={[4, 4, 0, 0]} maxBarSize={18} animationDuration={400} />
            <Bar dataKey="spending" fill="var(--color-spending)" radius={[4, 4, 0, 0]} maxBarSize={18} animationDuration={400} />
          </BarChart>
        </ChartContainer>
        <div className="mt-3 flex gap-4 text-xs text-muted-foreground">
          <span className="flex items-center gap-1.5"><span className="size-2 rounded-sm bg-chart-1" /> Money in</span>
          <span className="flex items-center gap-1.5"><span className="size-2 rounded-sm bg-chart-2" /> Money out</span>
        </div>
      </CardContent>
    </Card>
  );
}

function InsightsCard({ d, onTab }: { d: Overview; onTab: (t: Tab) => void }) {
  const icon = { bad: CircleAlert, warn: TrendingUp, info: Lightbulb } as const;
  const tint = { bad: "bg-red-50 text-red-600 dark:bg-red-400/10 dark:text-red-300", warn: "bg-amber-50 text-amber-600 dark:bg-amber-400/10 dark:text-amber-300", info: "bg-sky-50 text-sky-600 dark:bg-sky-400/10 dark:text-sky-300" } as const;
  return (
    <Card className="flat">
      <CardHeader>
        <CardDescription>For you</CardDescription>
        <CardTitle className="text-base font-semibold">Worth a look</CardTitle>
      </CardHeader>
      <CardContent>
        {d.insights.length === 0 && <p className="text-sm text-muted-foreground">Nothing unusual. Plainsight flags price hikes, spending spikes and bills that outrun your cash.</p>}
        <ul className="space-y-4">
          {d.insights.slice(0, 4).map((i) => {
            const Icon = icon[i.tone];
            return (
              <li key={i.title + i.body} className="flex gap-3">
                <span className={cn("mt-0.5 flex size-7 shrink-0 items-center justify-center rounded-lg", tint[i.tone])}><Icon className="size-4" /></span>
                <div className="min-w-0 text-sm">
                  <p className="font-medium leading-snug">{i.title}</p>
                  <p className="mt-0.5 text-muted-foreground">{i.body}</p>
                  {i.action === "smoothing" && <Button variant="link" size="sm" className="h-auto px-0 text-accent-foreground" onClick={() => onTab("smoothing")}>Set up a steady paycheck <HoverArrow /></Button>}
                </div>
              </li>
            );
          })}
        </ul>
      </CardContent>
    </Card>
  );
}
