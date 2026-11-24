import { useCallback, useEffect, useMemo, useState } from "react";
import { Bar, CartesianGrid, ComposedChart, Line, LineChart, ReferenceLine, XAxis, YAxis } from "recharts";
import { ArrowRight, Check, Loader2, Settings2, Wallet } from "lucide-react";
import { analyze, type Analysis, type AnalyzeRequest, type ApiError, type Explanation, type Settings } from "@/api";
import ErrorBanner, { Notice } from "@/components/ErrorBanner";
import { PageHeader } from "@/components/AppShell";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardAction, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { ChartContainer, ChartTooltip, ChartTooltipContent, type ChartConfig } from "@/components/ui/chart";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Sheet, SheetContent, SheetDescription, SheetFooter, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { Skeleton } from "@/components/ui/skeleton";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { compact, day, money, month, scheduleName } from "@/format";
import { cn } from "@/lib/utils";

type Tab = "paycheck" | "backtest" | "income" | "taxes";

export default function Smoothing({ request, cur: initialCur }: { request: AnalyzeRequest; cur: string }) {
  const [base, setBase] = useState<AnalyzeRequest | null>(null);
  const [overrides, setOverrides] = useState<Record<string, string>>({});
  const [settings, setSettings] = useState<Partial<Settings> | undefined>(undefined);
  const [data, setData] = useState<Analysis | null>(null);
  const [error, setError] = useState<ApiError | null>(null);
  const [loading, setLoading] = useState(false);
  const [tab, setTab] = useState<Tab>("paycheck");
  const [showSettings, setShowSettings] = useState(false);

  const run = useCallback(async (req: AnalyzeRequest, ov: Record<string, string>, st?: Partial<Settings>): Promise<boolean> => {
    setLoading(true);
    setError(null);
    try {
      setData(await analyze({ ...req, overrides: ov, settings: st }));
      setBase(req);
      return true;
    } catch (e) {
      setError(e as ApiError);
      return false;
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    setOverrides({});
    setSettings(undefined);
    setData(null);
    run(request, {}, undefined);
  }, [request, run]);

  // A change that makes the analysis fail is undone, so the numbers on screen always match the labels shown.
  const relabel = async (id: string, label: string) => {
    if (!base) return;
    const prev = overrides;
    const ov = { ...overrides, [id]: label };
    setOverrides(ov);
    if (!(await run(base, ov, settings))) {
      setOverrides(prev);
      setError((e) => (e ? { ...e, message: `${e.message} That change was undone.` } : e));
    }
  };
  const applySettings = async (st: Partial<Settings>) => {
    if (!base) return;
    const prev = settings;
    setSettings(st);
    setShowSettings(false);
    if (!(await run(base, overrides, st))) {
      setSettings(prev);
      setError((e) => (e ? { ...e, message: `${e.message} That change was undone.` } : e));
    }
  };

  const header = (
    <PageHeader title="Paycheck" description={<>Turn uneven income into one steady paycheck, with taxes held back. <Badge variant="secondary" className="ml-1 align-middle text-[10px] font-semibold">PLUS</Badge></>}
      actions={data && <Button variant="outline" onClick={() => setShowSettings(true)}><Settings2 />Paycheck settings</Button>} />
  );
  if (!data) {
    return (
      <div>
        {header}
        {error ? <ErrorBanner error={error} onDismiss={() => setError(null)} onRetry={() => run(request, {}, undefined)} /> : (
          <div className="space-y-4" aria-label="Working out your paycheck"><Skeleton className="h-40 rounded-xl" /><Skeleton className="h-64 rounded-xl" /></div>
        )}
      </div>
    );
  }

  const cur = data.source.currency || initialCur;
  const warnings = data.warnings.filter((w) => w.code !== "zero_paycheck" && (w.code !== "needs_review" || tab !== "income"));
  return (
    <div>
      {header}
      <Tabs value={tab} onValueChange={(v) => setTab(v as Tab)}>
        <TabsList className="mb-5">
          <TabsTrigger value="paycheck">Paycheck</TabsTrigger>
          <TabsTrigger value="backtest">Last 12 months</TabsTrigger>
          <TabsTrigger value="income">Income inbox{data.counts.needs_review > 0 && <Badge className="ml-1.5 h-4.5 min-w-4.5 bg-amber-500 px-1 text-[10px] text-white">{data.counts.needs_review}</Badge>}</TabsTrigger>
          <TabsTrigger value="taxes">Taxes</TabsTrigger>
        </TabsList>
        <div className={cn("space-y-6 transition-opacity", loading && "pointer-events-none opacity-60")} aria-busy={loading}>
          {loading && <p className="flex items-center gap-2 text-sm text-muted-foreground"><Loader2 className="size-4 animate-spin" />Recalculating…</p>}
          {error && <ErrorBanner error={error} onDismiss={() => setError(null)} onRetry={base ? () => run(base, overrides, settings) : undefined} />}
          {warnings.map((w) => (
            <Notice key={w.code} tone="warn" action={
              w.code === "needs_review" ? <Button size="sm" variant="outline" onClick={() => setTab("income")}>Review</Button>
                : w.code === "estimated_balance" ? <Button size="sm" variant="outline" onClick={() => setShowSettings(true)}>Settings</Button> : undefined
            }>{w.message}</Notice>
          ))}
          <TabsContent value="paycheck" className="space-y-6"><PaycheckView d={data} cur={cur} onTab={setTab} onSettings={() => setShowSettings(true)} /></TabsContent>
          <TabsContent value="backtest" className="space-y-6"><BacktestView d={data} cur={cur} /></TabsContent>
          <TabsContent value="income" className="space-y-6"><IncomeView d={data} cur={cur} onRelabel={relabel} overrides={overrides} /></TabsContent>
          <TabsContent value="taxes" className="space-y-6"><TaxView d={data} cur={cur} /></TabsContent>
        </div>
      </Tabs>
      <SettingsSheet open={showSettings} s={data.settings} cur={cur} onClose={() => setShowSettings(false)} onApply={applySettings} />
    </div>
  );
}

function Why({ e }: { e: Explanation }) {
  return (
    <div className="space-y-1.5">
      <p className="text-sm leading-relaxed">{e.text}</p>
      <p className="text-xs text-muted-foreground">{e.source === "ai" ? "Worded by AI from the numbers above; every figure was checked against the calculation." : "Every number here comes from the deterministic calculation."}</p>
    </div>
  );
}

function Metric({ label, value, sub, tone }: { label: string; value: string; sub?: string; tone?: "bad" | "warn" | "good" }) {
  return (
    <Card className="gap-1 py-5">
      <CardHeader className="gap-1">
        <CardDescription>{label}</CardDescription>
        <CardTitle className={cn("tnum text-2xl font-semibold", tone === "bad" && "text-destructive", tone === "warn" && "text-amber-600", tone === "good" && "text-emerald-700")}>{value}</CardTitle>
        {sub && <p className="text-xs text-muted-foreground">{sub}</p>}
      </CardHeader>
    </Card>
  );
}

function PaycheckView({ d, cur, onTab, onSettings }: { d: Analysis; cur: string; onTab: (t: Tab) => void; onSettings: () => void }) {
  const p = d.paycheck;
  const rw = d.runway;
  if (p.amount_cents <= 0) {
    return (
      <Card className="border-dashed">
        <CardContent className="flex flex-col items-start gap-4 py-8 sm:flex-row sm:items-center">
          <span className="flex size-12 shrink-0 items-center justify-center rounded-2xl bg-amber-50 text-amber-600"><Wallet className="size-6" /></span>
          <div className="flex-1 space-y-1.5">
            <p className="text-lg font-semibold">No safe paycheck yet</p>
            <Why e={d.explanations.paycheck} />
          </div>
          <div className="flex flex-col gap-2 sm:items-end">
            <Button onClick={onSettings}>Set a starting buffer</Button>
            <Button variant="ghost" size="sm" onClick={() => onTab("income")}>Check what counts as income <ArrowRight /></Button>
          </div>
        </CardContent>
      </Card>
    );
  }
  const left = p.left_cents;
  const spentPct = p.amount_cents > 0 ? Math.min(100, (p.spent_since_cents / p.amount_cents) * 100) : 0;
  return (
    <>
      <Card className="overflow-hidden bg-gradient-to-br from-[#0a2540] via-[#123a63] to-[#0b5d4a] text-primary-foreground ring-0">
        <CardContent className="grid gap-6 py-2 md:grid-cols-[1.2fr_1fr]">
          <div>
            <p className="text-sm text-primary-foreground/75">Your next paycheck</p>
            <p className="tnum mt-1 text-5xl font-semibold tracking-tight">{money(p.amount_cents, cur)}</p>
            <p className="mt-2 text-sm text-primary-foreground/80">on {day(p.next_date)} · then every {p.schedule === "monthly" ? "month" : "1st and 15th"}</p>
          </div>
          <div className="rounded-xl bg-white/10 p-4">
            <div className="flex items-baseline justify-between text-sm"><span className="text-primary-foreground/75">This pay period</span><span className="tnum font-medium">{money(Math.max(0, left), cur)} left</span></div>
            <div className="mt-3 h-2 overflow-hidden rounded-full bg-white/15"><div className={cn("h-full rounded-full", left < 0 ? "bg-red-300" : "bg-emerald-300")} style={{ width: `${spentPct}%` }} /></div>
            <p className="mt-2 text-xs text-primary-foreground/75">
              {left < 0 ? `${money(-left, cur)} over this period's paycheck` : `${money(p.spent_since_cents, cur)} spent since ${day(p.last_date, false)} · ${money(Math.max(0, p.per_day_cents), cur)} a day for ${p.days_left} days`}
            </p>
          </div>
        </CardContent>
      </Card>

      <div className="grid gap-4 sm:grid-cols-3">
        <Metric label="Buffer after taxes" value={money(d.balance.buffer_cents, cur)} tone={d.balance.buffer_cents < 0 ? "bad" : undefined}
          sub={`${money(d.balance.current_cents, cur)} balance${d.balance.source === "estimated" ? " (estimated)" : ""} − ${money(d.balance.tax_reserve_cents, cur)} for tax`} />
        <Metric label="Runway with no new income" tone={rw.no_income && rw.no_income.paychecks_covered < 2 ? "warn" : undefined}
          value={rw.no_income ? `${rw.no_income.paychecks_covered} ${rw.no_income.paychecks_covered === 1 ? "paycheck" : "paychecks"}` : "—"}
          sub={rw.no_income?.covered_through ? `through ${day(rw.no_income.covered_through)}` : "not one is covered yet"} />
        <Metric label="Per month" value={money(p.monthly_cents, cur)} sub={`${scheduleName(p.schedule)}, before your own spending`} />
      </div>

      <div className="grid gap-6 lg:grid-cols-5">
        <Card className="lg:col-span-2">
          <CardHeader><CardTitle className="text-base font-semibold">Why {money(p.amount_cents, cur)}</CardTitle></CardHeader>
          <CardContent className="space-y-3">
            <Why e={d.explanations.paycheck} />
            <Button variant="link" className="h-auto px-0 text-accent-foreground" onClick={() => onTab("backtest")}>See how it would have played out last year <ArrowRight /></Button>
          </CardContent>
        </Card>
        <Card className="lg:col-span-3">
          <CardHeader>
            <CardTitle className="text-base font-semibold">Runway</CardTitle>
            <CardDescription>Buffer left after each paycheck over the next 12 months</CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            {rw.no_income && rw.conservative ? <RunwayChart a={rw.no_income} b={rw.conservative} currency={cur} /> : <p className="text-sm text-muted-foreground">No runway yet: there's no safe paycheck to forecast.</p>}
            <Why e={d.explanations.runway} />
          </CardContent>
        </Card>
      </div>
    </>
  );
}

function RunwayChart({ a, b, currency }: { a: NonNullable<Analysis["runway"]["no_income"]>; b: NonNullable<Analysis["runway"]["conservative"]>; currency: string }) {
  const data = a.series.map((p, i) => ({ date: p.date, none: p.buffer_cents, slow: b.series[i]?.buffer_cents ?? null }));
  const config = { slow: { label: "Slow months", color: "var(--chart-1)" }, none: { label: "No new income", color: "var(--destructive)" } } satisfies ChartConfig;
  return (
    <>
      <ChartContainer config={config} className="aspect-auto h-56 w-full">
        <LineChart data={data} margin={{ top: 8, right: 8, bottom: 0, left: 4 }}>
          <CartesianGrid vertical={false} strokeDasharray="3 3" />
          <XAxis dataKey="date" tickLine={false} axisLine={false} tickMargin={8} minTickGap={32} tickFormatter={(v: string) => month(v.slice(0, 7))} />
          <YAxis width={56} tickLine={false} axisLine={false} tickFormatter={(v: number) => compact(v, currency)} tickCount={4} />
          <ReferenceLine y={0} stroke="var(--border)" strokeWidth={1.5} />
          <ChartTooltip content={<ChartTooltipContent labelFormatter={(_, pl) => day(pl?.[0]?.payload?.date)}
            formatter={(v, name) => <div className="flex w-full justify-between gap-4"><span className="text-muted-foreground">{config[name as keyof typeof config]?.label}</span><span className="tnum font-medium">{money(Number(v), currency)}</span></div>} />} />
          <Line dataKey="slow" type="monotone" stroke="var(--color-slow)" strokeWidth={2} dot={false} animationDuration={400} />
          <Line dataKey="none" type="monotone" stroke="var(--color-none)" strokeWidth={2} strokeDasharray="5 4" dot={false} animationDuration={400} />
        </LineChart>
      </ChartContainer>
      <div className="flex flex-wrap gap-4 text-xs text-muted-foreground">
        <span className="flex items-center gap-1.5"><span className="h-0.5 w-4 bg-chart-1" />Slow months: half your usual income ({money(b.monthly_income_cents, currency)}/mo)</span>
        <span className="flex items-center gap-1.5"><span className="h-0.5 w-4 border-t-2 border-dashed border-destructive" />No new income at all</span>
      </div>
    </>
  );
}

function BacktestView({ d, cur }: { d: Analysis; cur: string }) {
  const b = d.backtest;
  const months = b.months.filter((m) => m.paychecks > 0 || m.net_cents > 0);
  const config = { net: { label: "After-tax income", color: "var(--chart-1)" } } satisfies ChartConfig;
  const pay = d.paycheck.monthly_cents;
  const data = months.map((m) => ({ month: m.month, net: m.net_cents, lean: m.net_cents < pay }));
  return (
    <>
      <div className="grid gap-4 sm:grid-cols-3">
        <Metric label="Lean months without smoothing" value={`${b.lean_months_without.length} of ${b.full_months}`} sub="months where income fell short of the paycheck" tone={b.lean_months_without.length ? "warn" : undefined} />
        <Metric label="Paychecks missed with Plainsight" value={String(b.missed_paychecks)} sub={`${b.paydays} paydays of ${money(d.paycheck.amount_cents, cur)}`} tone={b.missed_paychecks ? "bad" : "good"} />
        <Metric label="Tightest point" value={money(b.lowest_buffer_cents, cur)} sub={b.lowest_buffer_date ? `buffer on ${day(b.lowest_buffer_date)}` : undefined} />
      </div>
      <Card>
        <CardHeader>
          <CardTitle className="text-base font-semibold">What a fixed paycheck would have done</CardTitle>
          <CardDescription>{day(d.window.start)} – {day(d.window.end)}</CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <ChartContainer config={config} className="aspect-auto h-60 w-full">
            <ComposedChart data={data} margin={{ top: 16, right: 8, bottom: 0, left: 4 }}>
              <CartesianGrid vertical={false} strokeDasharray="3 3" />
              <XAxis dataKey="month" tickLine={false} axisLine={false} tickMargin={8} tickFormatter={(m: string) => month(m)} />
              <YAxis width={56} tickLine={false} axisLine={false} tickFormatter={(v: number) => compact(v, cur)} tickCount={4} />
              <ChartTooltip cursor={{ fill: "var(--muted)" }} content={<ChartTooltipContent labelFormatter={(_, pl) => month(pl?.[0]?.payload?.month ?? "", false)}
                formatter={(v) => <div className="flex w-full justify-between gap-4"><span className="text-muted-foreground">After tax</span><span className="tnum font-medium">{money(Number(v), cur)}</span></div>} />} />
              <Bar dataKey="net" radius={[4, 4, 0, 0]} maxBarSize={28} fill="var(--color-net)" shape={(props: { x?: number; y?: number; width?: number; height?: number; payload?: { lean: boolean } }) => (
                <rect x={props.x} y={props.y} width={props.width} height={Math.max(0, props.height ?? 0)} rx={4} fill={props.payload?.lean ? "var(--chart-2)" : "var(--chart-1)"} />
              )} />
              <ReferenceLine y={pay} stroke="var(--foreground)" strokeDasharray="4 4" label={{ value: `Paycheck ${money(pay, cur)}/mo`, position: "insideTopRight", fontSize: 11, fill: "var(--foreground)" }} />
            </ComposedChart>
          </ChartContainer>
          <div className="flex flex-wrap gap-4 text-xs text-muted-foreground">
            <span className="flex items-center gap-1.5"><span className="size-2 rounded-sm bg-chart-1" />Covered the paycheck</span>
            <span className="flex items-center gap-1.5"><span className="size-2 rounded-sm bg-chart-2" />Below it: the buffer filled the gap</span>
          </div>
          <Why e={d.explanations.backtest} />
        </CardContent>
      </Card>
      <Card className="gap-0 pb-0">
        <CardHeader className="pb-4"><CardTitle className="text-base font-semibold">Month by month</CardTitle></CardHeader>
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="border-y bg-muted/50 text-xs text-muted-foreground">
              <tr>{["Month", "Came in", "Set aside for tax", "After tax", "Paid yourself", "Buffer at month end"].map((h, i) => <th key={h} className={cn("px-5 py-2 font-medium", i ? "text-right" : "text-left")}>{h}</th>)}</tr>
            </thead>
            <tbody className="divide-y">
              {months.map((m) => (
                <tr key={m.month} className={m.net_cents < pay ? "bg-amber-50/50" : ""}>
                  <td className="px-5 py-2.5">{month(m.month, false)}</td>
                  {[m.gross_cents, m.tax_cents, m.net_cents, m.paid_cents, m.buffer_end_cents].map((v, i) => <td key={i} className="tnum px-5 py-2.5 text-right">{money(v, cur)}</td>)}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <p className="px-5 py-4 text-xs text-muted-foreground">The buffer starts at {d.starting_buffer.source === "statement" ? `your statement balance on ${day(d.starting_buffer.date)}` : "your starting buffer"} ({money(d.starting_buffer.cents, cur)}) and only counts income after tax minus your paychecks, so it shows the smoothing on its own, not your real balance.</p>
      </Card>
    </>
  );
}

function IncomeView({ d, cur, onRelabel, overrides }: { d: Analysis; cur: string; onRelabel: (id: string, l: string) => void; overrides: Record<string, string> }) {
  const [filter, setFilter] = useState<"review" | "all">(d.counts.needs_review > 0 ? "review" : "all");
  const items = useMemo(() => {
    const list = filter === "review" ? d.inbox.filter((i) => i.needs_review) : d.inbox;
    return [...list].sort((a, b) => Number(b.needs_review) - Number(a.needs_review) || b.date.localeCompare(a.date));
  }, [d.inbox, filter]);
  const income = d.inbox.filter((i) => i.tax_cents > 0 || i.buffer_cents > 0);
  const tax = income.reduce((s, i) => s + i.tax_cents, 0);
  const buf = income.reduce((s, i) => s + i.buffer_cents, 0);
  const labelName = Object.fromEntries(d.labels.map((l) => [l.id, l.name]));
  const inflowLabels = d.labels.filter((l) => l.id !== "expense" && l.id !== "tax_payment");
  return (
    <>
      <div className="grid gap-4 sm:grid-cols-3">
        <Metric label="Income in the last 12 months" value={money(tax + buf, cur)} sub={`${income.length} payments`} />
        <Metric label="Kept for taxes" value={money(tax, cur)} sub={`${d.settings.tax_rate_pct}% of self-employment income`} />
        <Metric label="To your paycheck buffer" value={money(buf, cur)} sub="salary is already taxed" />
      </div>
      <Card className="gap-0 pb-0">
        <CardHeader className="pb-4">
          <CardTitle className="text-base font-semibold">Every deposit, sorted</CardTitle>
          <CardDescription>Transfers, refunds and reimbursements stay out of the paycheck and tax math. Change a label and it applies to every payment from that payer.</CardDescription>
          <CardAction>
            <ToggleGroup type="single" size="sm" variant="outline" value={filter} onValueChange={(v) => v && setFilter(v as "review" | "all")}>
              <ToggleGroupItem value="review" className="px-3 text-xs">To review · {d.counts.needs_review}</ToggleGroupItem>
              <ToggleGroupItem value="all" className="px-3 text-xs">All · {d.inbox.length}</ToggleGroupItem>
            </ToggleGroup>
          </CardAction>
        </CardHeader>
        {items.length === 0 && <p className="border-t px-6 py-10 text-center text-sm text-muted-foreground">{filter === "review" ? "Nothing left to review. Every deposit has a confident label." : "No deposits found."}</p>}
        <ul className="divide-y border-t">
          {items.map((i) => (
            <li key={i.id} className={cn("flex flex-wrap items-center gap-x-4 gap-y-2 px-6 py-3.5", i.needs_review && "bg-amber-50/40")}>
              <div className="min-w-0 flex-1 basis-56">
                <p className="truncate text-sm font-medium">{i.payer}</p>
                <p className="truncate text-xs text-muted-foreground">{day(i.date)} · {i.description}</p>
                <p className="text-xs text-muted-foreground">{i.source === "user" ? "You set this" : i.source === "user_rule" ? "From your rule for this payer" : `${i.reason} · ${Math.round(i.confidence * 100)}% sure${i.source === "ai" ? " (AI)" : ""}`}</p>
              </div>
              <div className="text-right">
                <p className="tnum text-sm font-semibold">{money(i.amount_cents, cur, true)}</p>
                <p className="tnum text-xs text-muted-foreground">{i.tax_cents > 0 ? `${money(i.tax_cents, cur, true)} tax · ${money(i.buffer_cents, cur, true)} buffer` : i.buffer_cents > 0 ? "all to buffer" : "not income"}</p>
              </div>
              <Select value={overrides[i.id] ?? i.label} onValueChange={(v) => onRelabel(i.id, v)}>
                <SelectTrigger size="sm" className="w-40" aria-label={`Label for ${i.description}`}><SelectValue /></SelectTrigger>
                <SelectContent>{inflowLabels.map((l) => <SelectItem key={l.id} value={l.id}>{labelName[l.id]}</SelectItem>)}</SelectContent>
              </Select>
              {i.needs_review && <Button size="sm" variant="outline" onClick={() => onRelabel(i.id, i.label)}><Check />Looks right</Button>}
            </li>
          ))}
        </ul>
      </Card>
    </>
  );
}

function TaxView({ d, cur }: { d: Analysis; cur: string }) {
  const t = d.taxes;
  const ca = d.settings.country === "CA";
  const nd = t.next_due;
  return (
    <>
      <div className="grid gap-4 sm:grid-cols-3">
        <Metric label="Hold for taxes now" value={money(t.reserve_cents, cur)}
          sub={t.due_by_next_cents > t.accrued_cents ? `covers what's still owed by ${day(nd?.due ?? "")}` : `set aside ${money(t.set_aside_ytd_cents, cur)} − paid ${money(t.paid_ytd_cents, cur)} this year`} />
        <Metric label={nd ? `Next ${ca ? "instalment" : "estimated payment"}` : "Next payment"} value={nd ? money(Math.max(nd.target_cents, t.due_by_next_cents), cur) : "—"} sub={nd ? `due ${day(nd.due)}` : "none scheduled"} />
        <Metric label={ca ? "Instalment target for the year" : "Payment target for the year"} value={money(t.annual_target_cents, cur)}
          sub={t.basis === "prior_year" ? (ca ? "last year's tax (prior-year option)" : "last year's tax: the safe-harbor amount") : `${ca ? "100%" : "90%"} of ${money(t.projected_annual_tax_cents, cur)} projected tax`} />
      </div>
      <Card>
        <CardHeader>
          <CardTitle className="text-base font-semibold">{t.year} {ca ? "instalments" : "quarterly estimates"}</CardTitle>
          {ca && <CardDescription>The set-aside rate should cover federal and provincial tax plus both halves of CPP. GST/HST you collect isn't income: mark those deposits as Reimbursement in the Income inbox.</CardDescription>}
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            {t.periods.map((p) => (
              <div key={p.quarter} className={cn("rounded-xl border p-4", p.status === "current" && "border-primary/40 bg-accent/50", p.status === "past" && "opacity-70")}>
                <div className="flex items-center justify-between">
                  <span className="text-sm font-medium">{ca ? `Instalment ${p.quarter}` : `Q${p.quarter}`}</span>
                  <Badge variant={p.status === "current" ? "default" : "secondary"} className="text-[10px]">{p.status === "past" ? "Past" : p.status === "current" ? "Current" : "Upcoming"}</Badge>
                </div>
                <p className="tnum mt-2 text-xl font-semibold">{money(p.target_cents, cur)}</p>
                <p className="text-xs text-muted-foreground">Due {day(p.due)}</p>
                <p className="tnum mt-2 text-xs text-muted-foreground">{money(p.income_cents, cur)} earned · {money(p.set_aside_cents, cur)} set aside · {money(p.paid_cents, cur)} paid</p>
              </div>
            ))}
          </div>
          <p className="text-xs text-muted-foreground">
            {ca ? "Canada: instalments are due Mar 15, Jun 15, Sep 15 and Dec 15 when you owe more than $3,000 at filing." : "US: estimated payments are due Apr 15, Jun 15, Sep 15 and Jan 15. Paying 100% of last year's tax (110% above $150k AGI) avoids the underpayment penalty."} This is an estimate to plan cash, not tax advice.
          </p>
        </CardContent>
      </Card>
    </>
  );
}

function SettingsSheet({ open, s, cur, onClose, onApply }: { open: boolean; s: Settings; cur: string; onClose: () => void; onApply: (s: Partial<Settings>) => void }) {
  const init = () => ({
    country: s.country, tax_rate_pct: String(s.tax_rate_pct), schedule: s.schedule,
    starting_buffer: s.starting_buffer === null ? "" : String(s.starting_buffer), floor: String(s.floor),
    current_balance: s.current_balance === null ? "" : String(s.current_balance), prior_year_tax: s.prior_year_tax === null ? "" : String(s.prior_year_tax),
    high_income: s.high_income,
  });
  const [f, setF] = useState(init);
  const [err, setErr] = useState<string | null>(null);
  useEffect(() => { if (open) { setF(init()); setErr(null); } }, [open]); // eslint-disable-line react-hooks/exhaustive-deps
  const num = (v: string) => (v.trim() === "" ? null : Number(v.replace(/[$,\s]/g, "")));
  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    const rate = num(f.tax_rate_pct);
    if (rate === null || isNaN(rate) || rate < 0 || rate > 60) return setErr("Tax set-aside must be between 0% and 60%.");
    for (const [k, label] of [["starting_buffer", "Starting buffer"], ["floor", "Never go below"], ["current_balance", "Current balance"], ["prior_year_tax", "Last year's tax"]] as const) {
      const v = num(f[k]);
      if (v !== null && (isNaN(v) || v < -1e7 || v > 1e8)) return setErr(`${label} must be a number.`);
    }
    onApply({ country: f.country, tax_rate_pct: rate, schedule: f.schedule, starting_buffer: num(f.starting_buffer), floor: num(f.floor) ?? 0,
      current_balance: num(f.current_balance), prior_year_tax: num(f.prior_year_tax), high_income: f.high_income });
  };
  const sym = cur === "CAD" ? "C$" : "$";
  return (
    <Sheet open={open} onOpenChange={(o) => !o && onClose()}>
      <SheetContent className="w-full overflow-y-auto sm:max-w-md">
        <form onSubmit={submit} className="flex h-full flex-col">
          <SheetHeader>
            <SheetTitle>Paycheck settings</SheetTitle>
            <SheetDescription>Changes recalculate the paycheck, taxes and runway.</SheetDescription>
          </SheetHeader>
          <div className="flex-1 space-y-5 px-4">
            <Field label="Country">
              <Select value={f.country} onValueChange={(v) => setF({ ...f, country: v, tax_rate_pct: f.tax_rate_pct === (f.country === "CA" ? "25" : "28") ? (v === "CA" ? "25" : "28") : f.tax_rate_pct })}>
                <SelectTrigger className="w-full"><SelectValue /></SelectTrigger>
                <SelectContent><SelectItem value="US">United States</SelectItem><SelectItem value="CA">Canada</SelectItem></SelectContent>
              </Select>
            </Field>
            <Field label="Pay me">
              <Select value={f.schedule} onValueChange={(v) => setF({ ...f, schedule: v })}>
                <SelectTrigger className="w-full"><SelectValue /></SelectTrigger>
                <SelectContent><SelectItem value="semimonthly">Twice a month ({scheduleName("semimonthly")})</SelectItem><SelectItem value="monthly">Once a month ({scheduleName("monthly")})</SelectItem></SelectContent>
              </Select>
            </Field>
            <Field label="Set aside for tax (%)"><Input inputMode="decimal" value={f.tax_rate_pct} onChange={(e) => setF({ ...f, tax_rate_pct: e.target.value })} /></Field>
            <Field label={`Starting buffer a year ago (${sym})`} hint="Leave blank to use your statement balance."><Input inputMode="decimal" placeholder="From statement" value={f.starting_buffer} onChange={(e) => setF({ ...f, starting_buffer: e.target.value })} /></Field>
            <Field label={`Never let the buffer go below (${sym})`}><Input inputMode="decimal" value={f.floor} onChange={(e) => setF({ ...f, floor: e.target.value })} /></Field>
            <Field label={`Current balance (${sym})`} hint="Optional. Overrides the balance from your account."><Input inputMode="decimal" value={f.current_balance} onChange={(e) => setF({ ...f, current_balance: e.target.value })} /></Field>
            <Field label={`Last year's total tax (${sym})`} hint={f.country === "CA" ? "Optional. For the prior-year instalment option." : "Optional. For the safe-harbor target."}><Input inputMode="decimal" value={f.prior_year_tax} onChange={(e) => setF({ ...f, prior_year_tax: e.target.value })} /></Field>
            {f.country === "US" && (
              <label className="flex items-center gap-2 text-sm"><input type="checkbox" className="size-4 accent-[var(--primary)]" checked={f.high_income} onChange={(e) => setF({ ...f, high_income: e.target.checked })} /> Last year's AGI was over $150k (110% safe harbor)</label>
            )}
            {err && <p className="text-sm text-destructive" role="alert">{err}</p>}
          </div>
          <SheetFooter><Button type="submit">Recalculate</Button></SheetFooter>
        </form>
      </SheetContent>
    </Sheet>
  );
}

function Field({ label, hint, children }: { label: string; hint?: string; children: React.ReactNode }) {
  return (
    <label className="block space-y-1.5">
      <span className="text-sm font-medium">{label}</span>
      {children}
      {hint && <span className="block text-xs text-muted-foreground">{hint}</span>}
    </label>
  );
}
