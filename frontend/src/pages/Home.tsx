import { useMemo, useState } from "react";
import { Area, AreaChart, Bar, BarChart, CartesianGrid, XAxis, YAxis } from "recharts";
import { ArrowDownRight, ArrowUpRight, CircleAlert, Info, Lightbulb, TrendingUp } from "lucide-react";
import type { Overview, Recurring } from "@/api";
import Ask from "@/Ask";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardAction, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { ChartContainer, ChartTooltip, ChartTooltipContent, type ChartConfig } from "@/components/ui/chart";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import MerchantLogo from "@/components/MerchantLogo";
import { HoverArrow, Odometer, Reveal } from "@/components/motion";
import type { Tab } from "@/components/AppShell";
import { compact, day, money, month, pretty } from "@/format";
import { cn } from "@/lib/utils";

const recurringKey = (r: Recurring) => `${r.account_id}|${r.merchant}`;

function greeting() {
  const h = new Date().getHours();
  return h < 5 ? "Good evening" : h < 12 ? "Good morning" : h < 18 ? "Good afternoon" : "Good evening";
}

export default function Home({ d, onTab, hidden, askBody }: { d: Overview; onTab: (t: Tab) => void; hidden: string[]; askBody: Record<string, unknown> | null }) {
  const upcoming = d.upcoming.filter((r) => !hidden.includes(recurringKey(r)));
  const due = upcoming.reduce((s, r) => s + r.amount_cents, 0);
  const missing = d.source.missing ?? [];
  const unknown = (d.source.kind === "csv" && !d.source.balance_known) || (missing.length > 0 && d.counts.accounts === 0);
  return (
    <div className="space-y-6">
      <div>
        <p className="text-sm text-muted-foreground">{greeting()}</p>
        <h1 className="mt-0.5 text-2xl font-semibold tracking-tight">Here's where your money stands</h1>
      </div>

      <Reveal className="grid gap-6 lg:grid-cols-3">
        <NetWorthCard d={d} unknown={unknown} className="lg:col-span-2" />
        <SafeToSpendCard d={d} due={due} unknown={unknown} onTab={onTab} />
      </Reveal>

      {askBody && !unknown && <Reveal delay={80}><Ask key={JSON.stringify(askBody).length + d.as_of + d.counts.transactions} body={askBody} hidden={hidden} /></Reveal>}

      <Reveal delay={140} className="grid gap-6 lg:grid-cols-2">
        <SpendingCard d={d} />
        <UpcomingCard d={d} upcoming={upcoming} onTab={onTab} />
      </Reveal>

      <Reveal className="grid gap-6 lg:grid-cols-3">
        <CashFlowCard d={d} className="lg:col-span-2" />
        <InsightsCard d={d} onTab={onTab} />
      </Reveal>
    </div>
  );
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

function NetWorthCard({ d, unknown, className }: { d: Overview; unknown: boolean; className?: string }) {
  const cur = d.currency;
  const [range, setRange] = useState<Range>("3M");
  const [hover, setHover] = useState<{ date: string; value: number } | null>(null);
  const daily = d.net_worth.daily ?? [];
  const points = useMemo(() => {
    const start = rangeStart(range, d.as_of);
    return daily.filter((p) => !start || p.date >= start).map((p) => ({ date: p.date, value: p.net_cents }));
  }, [daily, range, d.as_of]);
  const config = { value: { label: "Net worth", color: "var(--chart-1)" } } satisfies ChartConfig;
  const enough = points.length >= 7;
  const first = points[0]?.value ?? d.net_worth.net_cents;
  const shown = hover?.value ?? d.net_worth.net_cents;
  const change = shown - first;
  const pct = first !== 0 ? (change / Math.abs(first)) * 100 : 0;
  const missing = d.source.missing ?? [];
  const span = points.length;
  const tick = (v: string) => (span > 200 ? month(v.slice(0, 7)) + (v.slice(5, 7) === "01" ? ` ’${v.slice(2, 4)}` : "") : day(v, false));
  return (
    <Card className={className}>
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
        <CardTitle className="text-4xl font-semibold tracking-tight">
          {unknown ? "—" : hover ? <span className="tnum">{money(hover.value, cur)}</span> : <Odometer value={money(d.net_worth.net_cents, cur)} />}
        </CardTitle>
        {!unknown && enough && (
          <p className={cn("tnum text-sm font-medium", change >= 0 ? "text-emerald-600" : "text-destructive")}>
            {change >= 0 ? "+" : "−"}{money(Math.abs(change), cur)} ({change >= 0 ? "+" : "−"}{Math.abs(pct).toFixed(1)}%)
            <span className="ml-1.5 font-normal text-muted-foreground">{hover ? `since ${day(points[0].date, false)}` : RANGE_LABEL[range]}</span>
          </p>
        )}
      </CardHeader>
      <CardContent className="space-y-4">
        {unknown ? (
          <p className="text-sm text-muted-foreground">{d.source.kind === "csv" ? "Your file has no balance column, so balances are unknown." : "Your bank isn't answering right now, so balances are unavailable. Reconnect or remove it in Privacy & data."}</p>
        ) : enough ? (
          <ChartContainer config={config} className="aspect-auto h-56 w-full">
            <AreaChart data={points} margin={{ top: 8, right: 4, bottom: 0, left: 4 }}
              onMouseMove={(e) => { const i = Number(e?.activeTooltipIndex); if (Number.isFinite(i) && points[i]) setHover(points[i]); }}
              onMouseLeave={() => setHover(null)}>
              <defs>
                <linearGradient id="nw-fill" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor="var(--color-value)" stopOpacity={0.22} />
                  <stop offset="100%" stopColor="var(--color-value)" stopOpacity={0} />
                </linearGradient>
              </defs>
              <CartesianGrid vertical={false} strokeDasharray="3 3" />
              <XAxis dataKey="date" tickLine={false} axisLine={false} tickMargin={8} minTickGap={48} tickFormatter={tick} />
              <YAxis width={56} tickLine={false} axisLine={false} tickMargin={4} tickFormatter={(v: number) => compact(v, cur)} domain={["auto", "auto"]} tickCount={4} />
              <ChartTooltip cursor={{ stroke: "var(--foreground)", strokeOpacity: 0.25, strokeDasharray: "3 3" }} content={() => null} />
              <Area dataKey="value" type="monotone" stroke="var(--color-value)" strokeWidth={2} fill="url(#nw-fill)"
                activeDot={{ r: 4.5, strokeWidth: 2, stroke: "#fff" }} animationDuration={400} animationEasing="ease-out" />
            </AreaChart>
          </ChartContainer>
        ) : (
          <div className="flex h-40 items-center justify-center rounded-lg border border-dashed text-center text-sm text-muted-foreground">Your trend line appears after a week of history.</div>
        )}
        {!unknown && daily.length > 7 && (
          <div className="flex items-center justify-between gap-3">
            <ToggleGroup type="single" size="sm" value={range} onValueChange={(v) => v && setRange(v as Range)} className="gap-0.5">
              {RANGES.map((r) => <ToggleGroupItem key={r} value={r} className="h-7 rounded-full px-3 text-xs font-medium data-[state=on]:bg-foreground data-[state=on]:text-background">{r}</ToggleGroupItem>)}
            </ToggleGroup>
          </div>
        )}
        {!unknown && (
          <div className="grid grid-cols-3 gap-4 border-t pt-4 text-sm">
            <Stat label="Assets" value={money(d.net_worth.assets_cents, cur)} />
            <Stat label="Debts" value={money(d.net_worth.liabilities_cents, cur)} />
            <Stat label="Accounts" value={`${d.counts.accounts} at ${d.institutions.length}`} />
          </div>
        )}
        {!unknown && missing.length > 0 && <p className="text-xs text-amber-700">Not included: {missing.join(", ")} (needs attention)</p>}
      </CardContent>
    </Card>
  );
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <div className="min-w-0">
      <p className="text-xs text-muted-foreground">{label}</p>
      <p className="tnum truncate font-semibold">{value}</p>
    </div>
  );
}

export function Delta({ cents, cur, invert = false }: { cents: number; cur: string; invert?: boolean }) {
  if (cents === 0) return <Badge variant="secondary">No change</Badge>;
  const good = invert ? cents < 0 : cents > 0;
  const Icon = cents > 0 ? ArrowUpRight : ArrowDownRight;
  return (
    <Badge variant="secondary" className={cn("tnum gap-0.5 font-medium", good ? "bg-emerald-50 text-emerald-700" : "bg-red-50 text-red-700")}>
      <Icon className="size-3.5" />{money(Math.abs(cents), cur)}
    </Badge>
  );
}

function SafeToSpendCard({ d, due, unknown, onTab }: { d: Overview; due: number; unknown: boolean; onTab: (t: Tab) => void }) {
  const cur = d.currency;
  const avail = d.cash.available_cents;
  const free = avail - due;
  const pct = avail > 0 ? Math.min(100, (due / avail) * 100) : 100;
  const horizon = new Date(d.as_of + "T00:00:00");
  horizon.setDate(horizon.getDate() + 30);
  return (
    <Card>
      <CardHeader>
        <CardDescription>Safe to spend</CardDescription>
        <CardTitle className={cn("tnum text-4xl font-semibold tracking-tight", !unknown && free < 0 && "text-destructive")}>
          {unknown ? "—" : <Odometer value={money(free, cur)} />}
        </CardTitle>
        <p className="text-sm text-muted-foreground">{unknown ? "Needs a balance to work out." : free < 0 ? "Bills due in the next 30 days are more than your spendable cash." : `After every bill expected before ${horizon.toLocaleDateString("en-US", { month: "short", day: "numeric" })}.`}</p>
      </CardHeader>
      <CardContent className="space-y-4">
        {!unknown && (
          <div className="space-y-2">
            <div className="h-2 overflow-hidden rounded-full bg-muted">
              <div className={cn("h-full rounded-full", free < 0 ? "bg-destructive" : "bg-amber-400")} style={{ width: `${pct}%` }} />
            </div>
            <div className="flex justify-between text-xs text-muted-foreground"><span>Bills {Math.round(pct)}%</span><span>Free {Math.max(0, 100 - Math.round(pct))}%</span></div>
          </div>
        )}
        <dl className="space-y-2.5 text-sm">
          <Row label="Cash available" value={unknown ? "—" : money(avail, cur)} />
          <Row label="Bills, next 30 days" value={`−${money(due, cur)}`} />
          {d.cash.reserved_cents > 0 && <Row label="Set aside (CDs, HSA, tax)" value={money(d.cash.reserved_cents, cur)} muted />}
        </dl>
        <Button variant="ghost" size="sm" className="-ml-2 text-accent-foreground" onClick={() => onTab("accounts")}>See accounts <HoverArrow /></Button>
      </CardContent>
    </Card>
  );
}

function Row({ label, value, muted }: { label: string; value: string; muted?: boolean }) {
  return (
    <div className={cn("flex items-center justify-between gap-3", muted && "text-muted-foreground")}>
      <dt className="text-muted-foreground">{label}</dt>
      <dd className="tnum font-medium">{value}</dd>
    </div>
  );
}

function SpendingCard({ d }: { d: Overview }) {
  const cur = d.currency;
  const all = d.spending.categories;
  const rest = all.slice(5);
  const cats = rest.length > 1 ? [...all.slice(0, 5), { id: "_rest", name: `Everything else`, cents: rest.reduce((s, c) => s + c.cents, 0), prior_avg_cents: rest.reduce((s, c) => s + c.prior_avg_cents, 0) }] : all;
  const max = Math.max(1, ...cats.map((c) => Math.max(c.cents, c.prior_avg_cents)));
  return (
    <Card>
      <CardHeader>
        <CardDescription>Spending in {month(d.spending.month, false)}</CardDescription>
        <CardTitle className="tnum text-2xl font-semibold">{money(d.spending.total_cents, cur)}</CardTitle>
        <CardAction><span className="text-xs text-muted-foreground">so far</span></CardAction>
      </CardHeader>
      <CardContent>
        {cats.length === 0 && <p className="text-sm text-muted-foreground">No spending yet this month.</p>}
        <ul className="space-y-3.5">
          {cats.map((c) => {
            const over = c.prior_avg_cents > 0 && c.cents > c.prior_avg_cents * 1.15;
            return (
              <li key={c.id} className="space-y-1.5">
                <div className="flex items-baseline justify-between gap-3 text-sm">
                  <span className="truncate">{c.name}</span>
                  <span className="tnum shrink-0 font-medium">{money(c.cents, cur)}</span>
                </div>
                <div className="relative h-1.5 rounded-full bg-muted">
                  <div className={cn("absolute inset-y-0 left-0 rounded-full", over ? "bg-amber-400" : "bg-brand")} style={{ width: `${(c.cents / max) * 100}%` }} />
                  {c.prior_avg_cents > 0 && <div className="absolute -top-1 h-3.5 w-0.5 rounded bg-foreground/40" style={{ left: `${(c.prior_avg_cents / max) * 100}%` }} title={`Usual month: ${money(c.prior_avg_cents, cur)}`} />}
                </div>
              </li>
            );
          })}
        </ul>
        {cats.length > 0 && <p className="mt-4 flex items-center gap-2 text-xs text-muted-foreground"><span className="inline-block h-3 w-0.5 rounded bg-foreground/40" /> your usual full month (3-month average)</p>}
      </CardContent>
    </Card>
  );
}

function UpcomingCard({ d, upcoming, onTab }: { d: Overview; upcoming: Recurring[]; onTab: (t: Tab) => void }) {
  const cur = d.currency;
  return (
    <Card>
      <CardHeader>
        <CardDescription>Coming up</CardDescription>
        <CardTitle className="text-base font-semibold">Bills in the next 30 days</CardTitle>
        <CardAction><Button variant="ghost" size="sm" className="text-accent-foreground" onClick={() => onTab("recurring")}>All recurring <HoverArrow /></Button></CardAction>
      </CardHeader>
      <CardContent>
        {upcoming.length === 0 && <p className="text-sm text-muted-foreground">{d.source.syncing ? "Still reading your transaction history…" : "No repeating payments expected in the next 30 days."}</p>}
        <ul className="-mx-2">
          {upcoming.slice(0, 6).map((r) => (
            <li key={recurringKey(r) + r.next_date} className="flex items-center gap-3 rounded-lg px-2 py-2 transition-colors duration-200 hover:bg-muted/60">
              <MerchantLogo name={r.merchant} logo={r.logo} />
              <div className="min-w-0 flex-1">
                <p className="truncate text-sm font-medium">{pretty(r.merchant)}</p>
                <p className="text-xs text-muted-foreground">{day(r.next_date, false)} · {r.cadence}</p>
              </div>
              <span className="tnum text-sm font-medium">{r.variable ? "~" : ""}{money(r.amount_cents, cur, true)}</span>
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
    <Card className={className}>
      <CardHeader>
        <CardDescription>Cash flow · transfers between your accounts excluded</CardDescription>
        <CardTitle className="text-base font-semibold">Money in vs. money out</CardTitle>
        {full.length > 0 && (
          <CardAction className="text-right">
            <p className="text-xs text-muted-foreground">Avg. monthly net</p>
            <p className={cn("tnum text-sm font-semibold", avgNet < 0 ? "text-destructive" : "text-emerald-700")}>{avgNet >= 0 ? "+" : "−"}{money(Math.abs(avgNet), cur)}</p>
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
  const tint = { bad: "bg-red-50 text-red-600", warn: "bg-amber-50 text-amber-600", info: "bg-sky-50 text-sky-600" } as const;
  return (
    <Card>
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
