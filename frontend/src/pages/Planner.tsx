import { useMemo, useState } from "react";
import { Area, AreaChart, CartesianGrid, ReferenceLine, XAxis, YAxis } from "recharts";
import { AlertTriangle, Compass, Landmark, Percent, RotateCcw, Sparkles, TrendingUp, Zap } from "lucide-react";
import type { DebtItem, Overview } from "@/api";
import { PageHeader } from "@/components/AppShell";
import { HoverArrow, Odometer } from "@/components/motion";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { ChartContainer, ChartTooltip, ChartTooltipContent, type ChartConfig } from "@/components/ui/chart";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { compact, money } from "@/format";
import { useAppLang } from "@/i18n";
import { cn } from "@/lib/utils";

type Strategy = "avalanche" | "snowball";

function simulateDebts(debts: DebtItem[], extraMonthlyCents: number, strategy: Strategy, maxMonths = 120) {
  if (!debts.length) return { months: 0, interestCents: 0, series: [] as { m: number; bal: number }[], order: [] as { id: string; name: string; apr: number; paidMonth: number }[] };
  const state = debts.map((d) => ({ ...d, bal: d.balance_cents, paidMonth: 0 }));
  const totalMin = state.reduce((s, d) => s + d.min_payment_cents, 0);
  const budget = totalMin + extraMonthlyCents;
  let interestCents = 0;
  const series: { m: number; bal: number }[] = [{ m: 0, bal: state.reduce((s, d) => s + d.bal, 0) }];

  for (let m = 1; m <= maxMonths; m++) {
    let rem = budget;
    for (const d of state) {
      if (d.bal <= 0) continue;
      const interest = Math.round((d.bal * (d.apr / 100)) / 12);
      d.bal += interest;
      interestCents += interest;
    }
    // Pay minimums first.
    for (const d of state) {
      if (d.bal <= 0) continue;
      const pay = Math.min(d.bal, d.min_payment_cents, rem);
      d.bal -= pay;
      rem -= pay;
      if (d.bal === 0 && !d.paidMonth) d.paidMonth = m;
    }
    // Roll remaining budget to priority debt (avalanche = highest APR; snowball = smallest balance).
    const order = [...state].filter((d) => d.bal > 0).sort((a, b) => (strategy === "avalanche" ? b.apr - a.apr || a.bal - b.bal : a.bal - b.bal || b.apr - a.apr));
    for (const d of order) {
      if (rem <= 0) break;
      const pay = Math.min(d.bal, rem);
      d.bal -= pay;
      rem -= pay;
      if (d.bal === 0 && !d.paidMonth) d.paidMonth = m;
    }
    const left = state.reduce((s, d) => s + d.bal, 0);
    series.push({ m, bal: left });
    if (left === 0) break;
  }
  const done = state.every((d) => d.bal === 0);
  return {
    months: done ? series.length - 1 : maxMonths,
    capped: !done,
    interestCents,
    series,
    order: [...state].sort((a, b) => (a.paidMonth || 999) - (b.paidMonth || 999)).map((d) => ({ id: d.id, name: d.name, apr: d.apr, paidMonth: d.paidMonth })),
  };
}

function futureMonthLabel(asOf: string, addMonths: number, zh: boolean): string {
  const [y, m] = asOf.split("-").map(Number);
  const dt = new Date(Date.UTC(y, m - 1 + addMonths, 1));
  const yy = dt.getUTCFullYear();
  const mm = dt.getUTCMonth() + 1;
  if (zh) return `${yy}年${mm}月`;
  const names = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
  return `${names[mm - 1]} ${yy}`;
}

export default function Planner({ d, onAsk }: { d: Overview; onAsk: (q: string) => void }) {
  const [lang] = useAppLang();
  const zh = lang === "zh";
  const cur = d.currency;
  const opt = d.review?.optimize;
  const prof = d.review?.profile;
  const [tab, setTab] = useState<"optimize" | "scenarios">("optimize");

  return (
    <div className="space-y-8">
      <PageHeader
        title={zh ? "省钱与决策沙盘" : "Planner & scenarios"}
        description={zh
          ? "基于你真实的余额、利率与月度收支，测算闲置现金收益、最优还债路径与人生重大财务决定。"
          : "Turn your real balances, rates and cash flow into concrete moves: put idle cash to work, crush debt faster, or stress-test a life change."}
      />
      <Tabs value={tab} onValueChange={(v) => setTab(v as "optimize" | "scenarios")}>
        <TabsList className="mb-6">
          <TabsTrigger value="optimize"><Zap className="size-3.5" />{zh ? "闲置现金与还债优化" : "Cash & debt optimizer"}</TabsTrigger>
          <TabsTrigger value="scenarios"><Compass className="size-3.5" />{zh ? "人生决策沙盘 (24 个月)" : "Life decision sandbox"}</TabsTrigger>
        </TabsList>

        <TabsContent value="optimize" className="space-y-8">
          <IdleCashRadar d={d} cur={cur} zh={zh} idle={opt?.idle_cash} onAsk={onAsk} />
          <div id="planner-debt"><DebtSimulator d={d} cur={cur} zh={zh} debts={opt?.debts ?? []} onAsk={onAsk} /></div>
        </TabsContent>

        <TabsContent value="scenarios" className="space-y-8">
          <LifeSandbox d={d} cur={cur} zh={zh} prof={prof} onAsk={onAsk} />
        </TabsContent>
      </Tabs>
    </div>
  );
}

function IdleCashRadar({ d, cur, zh, idle, onAsk }: {
  d: Overview; cur: string; zh: boolean; idle?: NonNullable<Overview["review"]>["optimize"] extends infer T ? T extends { idle_cash: infer I } ? I : never : never; onAsk: (q: string) => void;
}) {
  const essentials = d.review?.profile.essentials_cents ?? 300_000;
  const checking = idle?.checking_cents ?? 0;
  const due30 = d.cash.due_30_cents;
  const [bufferMonths, setBufferMonths] = useState(1.5);
  const [targetApy, setTargetApy] = useState(idle?.target_apy ?? 4.25);

  const floorCents = Math.max(Math.round(essentials * bufferMonths), due30);
  const movableCents = Math.max(0, checking - floorCents);
  const yearlyGain = Math.round((movableCents * targetApy) / 100);
  const fiveYearGain = Math.round(movableCents * (Math.pow(1 + targetApy / 100, 5) - 1));
  const plusMultiple = Math.floor(yearlyGain / 7999);

  return (
    <section id="planner-idle-cash" aria-label={zh ? "闲置现金雷达" : "Idle cash radar"} className="overflow-hidden rounded-2xl border bg-card">
      <div className="grid gap-6 bg-[#0a2540] px-6 py-6 text-white lg:grid-cols-[1.2fr_1fr] lg:items-end">
        <div>
          <p className="flex items-center gap-1.5 text-xs font-medium text-emerald-300">
            <Landmark className="size-3.5" />{zh ? "闲置现金雷达" : "Idle cash radar"}
          </p>
          <h2 className="mt-2 font-display text-[34px] leading-tight sm:text-[42px]">
            {movableCents > 0
              ? (zh ? "活期账户里有钱正在白白睡大觉" : "Cash sitting idle in checking")
              : (zh ? "你的活期现金配置很紧凑" : "Your checking cash is already lean")}
          </h2>
          <p className="mt-2 max-w-lg text-sm text-white/70">
            {zh
              ? `你当前低息活期余额 ${money(checking, cur)}，留足 ${bufferMonths.toFixed(1)} 个月必需开支（${money(floorCents, cur)}）后，仍有 ${money(movableCents, cur)} 可转入高息储蓄或货币基金。`
              : `You hold ${money(checking, cur)} in near-zero checking. Keeping ${bufferMonths.toFixed(1)} months of essentials (${money(floorCents, cur)}) still leaves ${money(movableCents, cur)} earning almost nothing.`}
          </p>
        </div>
        <div className="text-left lg:text-right">
          <p className="text-xs font-medium text-white/50">
            {zh ? `按 ${targetApy.toFixed(2)}% 年化参考估算` : `Estimated extra yield at ${targetApy.toFixed(2)}% APY`}
          </p>
          <p className="figure mt-1 text-[48px] text-emerald-300">
            +<Odometer value={money(yearlyGain, cur)} /><span className="ml-1 font-sans text-sm text-white/60">{zh ? "/年" : "/yr"}</span>
          </p>
          {plusMultiple >= 2 && (
            <p className="mt-1 text-xs text-emerald-200/80">
              {zh ? `约等于 5 年复利多赚 ${money(fiveYearGain, cur)}（相当于 Plainsight 年费的 ${plusMultiple} 倍）` : `About ${money(fiveYearGain, cur)} compounded over 5 years — ${plusMultiple}× Plainsight Plus`}
            </p>
          )}
        </div>
      </div>

      <div className="grid gap-6 p-6 lg:grid-cols-2">
        <div className="space-y-5">
          <div>
            <div className="mb-1.5 flex items-baseline justify-between text-sm">
              <span className="text-muted-foreground">{zh ? "活期保留缓冲月数" : "Checking buffer to keep"}</span>
              <span className="tnum font-semibold">{bufferMonths.toFixed(1)} {zh ? "个月" : "mo"} ({money(floorCents, cur)})</span>
            </div>
            <input type="range" min={0.5} max={4} step={0.5} value={bufferMonths} aria-label={zh ? "活期保留缓冲月数" : "Checking buffer months"}
              onChange={(e) => setBufferMonths(Number(e.target.value))} className="h-1.5 w-full cursor-pointer accent-emerald-500" />
          </div>
          <div>
            <div className="mb-1.5 flex items-baseline justify-between text-sm">
              <span className="text-muted-foreground">{zh ? "目标高息储蓄年化利率" : "Target high-yield APY"}</span>
              <span className="tnum font-semibold">{targetApy.toFixed(2)}%</span>
            </div>
            <input type="range" min={2.5} max={5.5} step={0.25} value={targetApy} aria-label={zh ? "目标储蓄年化利率" : "Target savings APY"}
              onChange={(e) => setTargetApy(Number(e.target.value))} className="h-1.5 w-full cursor-pointer accent-emerald-500" />
            <p className="mt-1 text-[11px] text-muted-foreground">
              {idle?.uses_own_apy
                ? (zh ? "默认取你已连接储蓄账户中最高的年化利率。Plainsight 仅作数学测算，不替你转账。" : "Defaults to the highest APY among your linked savings accounts. Plainsight is read-only and never moves money.")
                : (zh ? "4.25% 仅为常见高息储蓄参考基准，非具体理财推荐。" : "4.25% is an illustrative HYSA benchmark, not financial advice or a guaranteed rate.")}
            </p>
          </div>
        </div>

        <div className="flex flex-col justify-between gap-4 rounded-xl bg-muted/45 p-4">
          <div className="grid grid-cols-3 gap-3 text-xs">
            <div>
              <p className="text-muted-foreground">{zh ? "可挪动闲钱" : "Movable cash"}</p>
              <p className="tnum mt-1 text-base font-semibold">{money(movableCents, cur)}</p>
            </div>
            <div>
              <p className="text-muted-foreground">{zh ? "每月多赚" : "Extra / month"}</p>
              <p className="tnum mt-1 text-base font-semibold text-emerald-700 dark:text-emerald-400">+{money(Math.round(yearlyGain / 12), cur)}</p>
            </div>
            <div>
              <p className="text-muted-foreground">{zh ? "5 年复利" : "5-year gain"}</p>
              <p className="tnum mt-1 text-base font-semibold text-emerald-700 dark:text-emerald-400">+{money(fiveYearGain, cur)}</p>
            </div>
          </div>
          {idle && idle.accounts.length > 0 && (
            <ul className="divide-y border-t pt-2 text-xs">
              {idle.accounts.map((a) => (
                <li key={a.id} className="flex items-center justify-between py-1.5">
                  <span className="truncate font-medium">{a.name}</span>
                  <span className="tnum text-muted-foreground">{money(a.balance_cents, cur)} · {zh ? `年化 ${a.apy.toFixed(2)}%` : `${a.apy.toFixed(2)}% APY`}</span>
                </li>
              ))}
            </ul>
          )}
          <Button size="sm" variant="outline" className="w-full rounded-full bg-background"
            onClick={() => onAsk(zh ? `我活期里有 ${money(movableCents, cur)} 闲钱，现在适合留多少在活期？` : `I have ${money(movableCents, cur)} above my checking buffer — how much cash should I keep liquid?`)}>
            <Sparkles className="size-3.5 text-emerald-500" />{zh ? "让 Ask 帮我评估现金配置" : "Ask Plainsight about my cash cushion"} <HoverArrow />
          </Button>
        </div>
      </div>
    </section>
  );
}

function DebtSimulator({ d, cur, zh, debts, onAsk }: { d: Overview; cur: string; zh: boolean; debts: DebtItem[]; onAsk: (q: string) => void }) {
  const [extraDollars, setExtraDollars] = useState(300);
  const [strategy, setStrategy] = useState<Strategy>("avalanche");
  const base = useMemo(() => simulateDebts(debts, 0, strategy), [debts, strategy]);
  const fast = useMemo(() => simulateDebts(debts, extraDollars * 100, strategy), [debts, extraDollars, strategy]);

  if (!debts.length) {
    return (
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2"><Percent className="size-4 text-brand" />{zh ? "还债加速器" : "Debt payoff simulator"}</CardTitle>
          <CardDescription>{zh ? "当前没有检测到有余额的信用卡或贷款，零负债状态非常棒。" : "No credit card or loan balances found — you're debt-free."}</CardDescription>
        </CardHeader>
      </Card>
    );
  }

  const monthsSaved = Math.max(0, base.months - fast.months);
  const interestSaved = Math.max(0, base.interestCents - fast.interestCents);
  const chartLen = Math.max(base.series.length, fast.series.length);
  const chartData = Array.from({ length: chartLen }, (_, i) => ({
    m: i,
    label: i === 0 ? (zh ? "现在" : "Now") : `${i}${zh ? "月" : "m"}`,
    baseline: base.series[Math.min(i, base.series.length - 1)]?.bal ?? 0,
    accelerated: fast.series[Math.min(i, fast.series.length - 1)]?.bal ?? 0,
  }));
  const config = {
    baseline: { label: zh ? "维持最低还款" : "Minimum payments", color: "#94a3b8" },
    accelerated: { label: zh ? `每月多还 ${money(extraDollars * 100, cur)}` : `With +${money(extraDollars * 100, cur)}/mo`, color: "var(--chart-1)" },
  } satisfies ChartConfig;

  return (
    <Card className="overflow-hidden">
      <CardHeader className="border-b pb-5">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <p className="kicker">{zh ? "雪崩 vs 雪球策略模拟" : "Avalanche vs. snowball"}</p>
            <CardTitle className="mt-1.5 font-display text-[32px] font-normal leading-none">
              {zh ? "还债加速沙盘" : "Debt payoff simulator"}
            </CardTitle>
            <CardDescription className="mt-1.5">
              {zh ? "每月多还一笔，看看能提前几个月清零负债、省下多少利息。" : "Slide an extra monthly payment to see exact months and interest cut off your debt."}
            </CardDescription>
          </div>
          <div className="inline-flex rounded-full bg-muted p-0.5 text-xs">
            {(["avalanche", "snowball"] as const).map((s) => (
              <button key={s} type="button" onClick={() => setStrategy(s)}
                className={cn("h-7 whitespace-nowrap rounded-full px-3 font-medium transition-colors", strategy === s ? "bg-background text-foreground shadow-xs" : "text-muted-foreground hover:text-foreground")}>
                {s === "avalanche" ? (zh ? "雪崩（先还高息）" : "Avalanche (highest APR)") : (zh ? "雪球（先清小额）" : "Snowball (smallest first)")}
              </button>
            ))}
          </div>
        </div>
      </CardHeader>
      <CardContent className="space-y-6 pt-6">
        <div className="grid gap-6 lg:grid-cols-[1fr_1.4fr] lg:items-center">
          <div className="space-y-4">
            <div className="flex items-baseline justify-between">
              <span className="text-sm text-muted-foreground">{zh ? "每月额外多还" : "Extra monthly payment"}</span>
              <span className="figure text-[38px] text-emerald-700 dark:text-emerald-400">+{money(extraDollars * 100, cur)}<span className="font-sans text-xs text-muted-foreground">{zh ? "/月" : "/mo"}</span></span>
            </div>
            <input type="range" min={0} max={1500} step={50} value={extraDollars} aria-label={zh ? "每月额外多还" : "Extra monthly debt payment"}
              onChange={(e) => setExtraDollars(Number(e.target.value))} className="h-1.5 w-full cursor-pointer accent-emerald-500" />
            <div className="flex flex-wrap gap-1.5">
              {[100, 250, 500, 1000].map((v) => (
                <button key={v} type="button" onClick={() => setExtraDollars(v)}
                  className={cn("rounded-full border px-2.5 py-1 text-xs transition-colors", extraDollars === v ? "bg-foreground text-background dark:bg-emerald-400 dark:text-[#061523]" : "bg-background text-muted-foreground hover:text-foreground")}>
                  +{money(v * 100, cur)}
                </button>
              ))}
            </div>
            <div className="grid grid-cols-3 gap-2.5 pt-2">
              <div className="rounded-xl bg-muted/50 p-3">
                <p className="text-[11px] text-muted-foreground">{zh ? "省下利息" : "Interest saved"}</p>
                <p className="figure mt-1 text-[24px] text-emerald-700 dark:text-emerald-400">{money(interestSaved, cur)}</p>
              </div>
              <div className="rounded-xl bg-muted/50 p-3">
                <p className="text-[11px] text-muted-foreground">{zh ? "提前清零" : "Time saved"}</p>
                <p className="figure mt-1 text-[24px]">{monthsSaved} {zh ? "个月" : "mo"}</p>
              </div>
              <div className="rounded-xl bg-muted/50 p-3">
                <p className="text-[11px] text-muted-foreground">{zh ? "预计清零日" : "Debt-free"}</p>
                <p className="tnum mt-1.5 text-xs font-semibold">{fast.capped ? (zh ? "10 年以上" : "10y+") : futureMonthLabel(d.as_of, fast.months, zh)}</p>
              </div>
            </div>
          </div>

          <ChartContainer config={config} className="aspect-auto h-56 w-full">
            <AreaChart data={chartData} margin={{ top: 8, right: 8, bottom: 0, left: 4 }}>
              <defs>
                <linearGradient id="debt-fast" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor="var(--color-accelerated)" stopOpacity={0.22} />
                  <stop offset="100%" stopColor="var(--color-accelerated)" stopOpacity={0} />
                </linearGradient>
              </defs>
              <CartesianGrid vertical={false} strokeDasharray="3 3" />
              <XAxis dataKey="label" tickLine={false} axisLine={false} minTickGap={24} />
              <YAxis width={54} tickLine={false} axisLine={false} tickFormatter={(v: number) => compact(v, cur)} />
              <ChartTooltip content={<ChartTooltipContent formatter={(v, name) => (
                <div className="flex w-full items-center justify-between gap-4">
                  <span className="text-muted-foreground">{config[name as keyof typeof config]?.label}</span>
                  <span className="tnum font-medium">{money(Number(v), cur)}</span>
                </div>
              )} />} />
              <Area dataKey="baseline" type="monotone" stroke="var(--color-baseline)" strokeWidth={1.6} strokeDasharray="4 4" fill="none" isAnimationActive={false} />
              <Area dataKey="accelerated" type="monotone" stroke="var(--color-accelerated)" strokeWidth={2.2} fill="url(#debt-fast)" isAnimationActive={false} />
            </AreaChart>
          </ChartContainer>
        </div>

        {/* Payoff priority queue */}
        <div className="border-t pt-4">
          <div className="mb-2.5 flex items-center justify-between">
            <p className="text-xs font-semibold text-muted-foreground">{zh ? "建议还清顺序" : "Payoff order"}</p>
            <Button size="sm" variant="ghost" className="h-7 text-xs text-accent-foreground" onClick={() => onAsk(zh ? "我应该先还哪笔债？每个月多还多少划算？" : "Which debt should I pay off first and how much interest am I paying?")}>
              {zh ? "让 Ask 规划还款" : "Ask for a payoff plan"} <HoverArrow />
            </Button>
          </div>
          <ol className="grid gap-2 sm:grid-cols-2">
            {fast.order.map((item, idx) => {
              const orig = debts.find((x) => x.id === item.id)!;
              return (
                <li key={item.id} className="flex items-center gap-3 rounded-xl border bg-muted/30 px-3.5 py-2.5 text-sm">
                  <span className="tnum flex size-6 shrink-0 items-center justify-center rounded-full bg-foreground text-xs font-semibold text-background dark:bg-emerald-400 dark:text-[#061523]">{idx + 1}</span>
                  <div className="min-w-0 flex-1">
                    <p className="truncate font-medium">{item.name}</p>
                    <p className="tnum text-xs text-muted-foreground">
                      {money(orig.balance_cents, cur)} · {zh ? `年利率 ${item.apr.toFixed(2)}%` : `${item.apr.toFixed(2)}% APR`}{orig.apr_estimated ? (zh ? " (估算)" : " (est.)") : ""}
                    </p>
                  </div>
                  <Badge variant="secondary" className="tnum shrink-0 whitespace-nowrap text-[11px]">
                    {item.paidMonth ? futureMonthLabel(d.as_of, item.paidMonth, zh) : (zh ? "10 年以上" : "10y+")}
                  </Badge>
                </li>
              );
            })}
          </ol>
        </div>
      </CardContent>
    </Card>
  );
}

function LifeSandbox({ d, cur, zh, prof, onAsk }: { d: Overview; cur: string; zh: boolean; prof?: NonNullable<Overview["review"]>["profile"]; onAsk: (q: string) => void }) {
  const baseInc = prof?.income_cents ?? 600_000;
  const baseSpend = prof?.spending_cents ?? 420_000;
  const baseFlex = prof?.flexible_cents ?? 120_000;
  const baseNw = d.net_worth.net_cents;
  const baseCash = d.cash.available_cents;

  const [incomePct, setIncomePct] = useState(0);
  const [fixedDelta, setFixedDelta] = useState(0); // dollars/month
  const [oneTime, setOneTime] = useState(0); // dollars
  const [gapMonths, setGapMonths] = useState(0);
  const [trimFlexPct, setTrimFlexPct] = useState(0);

  const reset = () => { setIncomePct(0); setFixedDelta(0); setOneTime(0); setGapMonths(0); setTrimFlexPct(0); };
  const presets = [
    { label: zh ? "换更好公寓 (+$600/月)" : "Upgrade rent (+$600/mo)", apply: () => { reset(); setFixedDelta(600); } },
    { label: zh ? "停薪休假 3 个月" : "3-month sabbatical", apply: () => { reset(); setGapMonths(3); } },
    { label: zh ? "涨薪 20%" : "20% raise", apply: () => { reset(); setIncomePct(20); } },
    { label: zh ? "买车 ($5k 首付 + $650/月)" : "Car ($5k down + $650/mo)", apply: () => { reset(); setOneTime(5000); setFixedDelta(650); } },
    { label: zh ? "弹性开支砍 25%" : "Cut flexible 25%", apply: () => { reset(); setTrimFlexPct(25); } },
  ];

  const sim = useMemo(() => {
    const rows: { m: number; label: string; baseline: number; scenario: number; cash: number }[] = [];
    let bNw = baseNw, sNw = baseNw - oneTime * 100, sCash = baseCash - oneTime * 100;
    let firstNegativeMonth: number | null = sCash < 0 ? 0 : null;
    let lowestCash = sCash;

    for (let m = 0; m <= 24; m++) {
      rows.push({
        m,
        label: m === 0 ? (zh ? "现在" : "Now") : m % 6 === 0 ? `${m}${zh ? "月" : "m"}` : `${m}`,
        baseline: bNw,
        scenario: sNw,
        cash: sCash,
      });
      const bNet = baseInc - baseSpend;
      const mInc = m < gapMonths ? 0 : Math.round(baseInc * (1 + incomePct / 100));
      const mSpend = Math.max(0, baseSpend + fixedDelta * 100 - Math.round((baseFlex * trimFlexPct) / 100));
      const sNet = mInc - mSpend;
      bNw += bNet;
      sNw += sNet;
      sCash += sNet;
      if (sCash < lowestCash) lowestCash = sCash;
      if (sCash < 0 && firstNegativeMonth === null) firstNegativeMonth = m + 1;
    }
    return {
      rows,
      diff24: rows[24].scenario - rows[24].baseline,
      endScenario: rows[24].scenario,
      lowestCash,
      firstNegativeMonth,
    };
  }, [baseNw, baseCash, baseInc, baseSpend, baseFlex, incomePct, fixedDelta, oneTime, gapMonths, trimFlexPct, zh]);

  const config = {
    baseline: { label: zh ? "维持现状" : "Current path", color: "#94a3b8" },
    scenario: { label: zh ? "调整后轨迹" : "New scenario", color: sim.diff24 >= 0 ? "var(--chart-1)" : "var(--destructive)" },
  } satisfies ChartConfig;
  const changed = incomePct !== 0 || fixedDelta !== 0 || oneTime !== 0 || gapMonths !== 0 || trimFlexPct !== 0;

  return (
    <section aria-label={zh ? "人生决策沙盘" : "Life decision sandbox"} className="space-y-6">
      {/* Quick scenario presets */}
      <div className="flex flex-wrap items-center gap-2">
        {presets.map((p) => (
          <button key={p.label} type="button" onClick={p.apply}
            className="whitespace-nowrap rounded-full border bg-card px-3.5 py-1.5 text-xs font-medium text-muted-foreground transition-colors hover:border-foreground/30 hover:text-foreground">
            {p.label}
          </button>
        ))}
        {changed && (
          <Button size="sm" variant="ghost" className="h-7 rounded-full text-xs" onClick={reset}>
            <RotateCcw className="size-3" />{zh ? "重置" : "Reset"}
          </Button>
        )}
      </div>

      {sim.firstNegativeMonth !== null && (
        <div className="flex items-start gap-3 rounded-2xl border border-rose-200 bg-rose-50 px-5 py-4 text-sm text-rose-950 dark:border-rose-400/30 dark:bg-rose-400/10 dark:text-rose-100" role="alert">
          <AlertTriangle className="mt-0.5 size-4 shrink-0 text-rose-600 dark:text-rose-300" />
          <p>
            {zh
              ? `现金预警：按这个方案，你的可用现金会在第 ${sim.firstNegativeMonth} 个月跌破 0（最低 ${money(sim.lowestCash, cur)}），建议提前准备缓冲或缩小开支。`
              : `Cash runway warning: under this scenario your spendable cash runs out in month ${sim.firstNegativeMonth} (lowest point ${money(sim.lowestCash, cur)}).`}
          </p>
        </div>
      )}

      <div className="grid gap-6 lg:grid-cols-[1fr_1.45fr]">
        {/* Controls */}
        <Card>
          <CardHeader>
            <CardTitle className="text-base">{zh ? "调整变量" : "Adjust variables"}</CardTitle>
            <CardDescription>{zh ? `起点：月均入 ${money(baseInc, cur)} · 月均出 ${money(baseSpend, cur)}` : `Baseline: ${money(baseInc, cur)}/mo in · ${money(baseSpend, cur)}/mo out`}</CardDescription>
          </CardHeader>
          <CardContent className="space-y-5">
            <SliderRow label={zh ? "月收入变化" : "Monthly income shift"} value={`${incomePct >= 0 ? "+" : "−"}${Math.abs(incomePct)}%`}
              min={-50} max={50} step={5} current={incomePct} onChange={setIncomePct} />
            <SliderRow label={zh ? "固定月开支变化（房租/车贷）" : "Monthly fixed cost change"} value={`${fixedDelta >= 0 ? "+" : "−"}${money(Math.abs(fixedDelta) * 100, cur)}${zh ? "/月" : "/mo"}`}
              min={-1000} max={2500} step={100} current={fixedDelta} onChange={setFixedDelta} />
            <SliderRow label={zh ? "一次性开销 / 首付" : "One-time cost / down payment"} value={money(oneTime * 100, cur)}
              min={0} max={40000} step={1000} current={oneTime} onChange={setOneTime} />
            <SliderRow label={zh ? "无收入休假月数" : "Unpaid gap / sabbatical"} value={`${gapMonths} ${zh ? "个月" : "mo"}`}
              min={0} max={6} step={1} current={gapMonths} onChange={setGapMonths} />
            <SliderRow label={zh ? "削减弹性消费" : "Trim flexible spending"} value={`−${trimFlexPct}%`}
              min={0} max={40} step={5} current={trimFlexPct} onChange={setTrimFlexPct} />
          </CardContent>
        </Card>

        {/* Live 24-month trajectory */}
        <Card className="flex flex-col justify-between">
          <CardHeader>
            <div className="flex flex-wrap items-end justify-between gap-4">
              <div>
                <p className="kicker">{zh ? "24 个月后净资产预测" : "24-month net worth projection"}</p>
                <p className="figure mt-1.5 text-[48px]">{money(sim.endScenario, cur)}</p>
                <p className={cn("tnum mt-1 flex items-center gap-1 text-sm font-medium", sim.diff24 >= 0 ? "text-emerald-700 dark:text-emerald-400" : "text-destructive")}>
                  <TrendingUp className="size-4" />
                  {sim.diff24 >= 0 ? "+" : "−"}{money(Math.abs(sim.diff24), cur)} {zh ? "对比维持现状" : "vs. current path"}
                </p>
              </div>
              <div className="rounded-xl bg-muted/50 px-3.5 py-2.5 text-right text-xs">
                <p className="text-muted-foreground">{zh ? "24 个月内现金最低点" : "Lowest cash point"}</p>
                <p className={cn("tnum mt-0.5 text-sm font-semibold", sim.lowestCash < 0 ? "text-destructive" : "text-foreground")}>
                  {sim.lowestCash < 0 ? "−" : ""}{money(Math.abs(sim.lowestCash), cur)}
                </p>
              </div>
            </div>
          </CardHeader>
          <CardContent className="space-y-4">
            <ChartContainer config={config} className="aspect-auto h-60 w-full">
              <AreaChart data={sim.rows} margin={{ top: 8, right: 8, bottom: 0, left: 4 }}>
                <defs>
                  <linearGradient id="life-fill" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0%" stopColor="var(--color-scenario)" stopOpacity={0.22} />
                    <stop offset="100%" stopColor="var(--color-scenario)" stopOpacity={0} />
                  </linearGradient>
                </defs>
                <CartesianGrid vertical={false} strokeDasharray="3 3" />
                <XAxis dataKey="label" tickLine={false} axisLine={false} minTickGap={20} />
                <YAxis width={58} tickLine={false} axisLine={false} tickFormatter={(v: number) => compact(v, cur)} />
                <ReferenceLine y={0} stroke="var(--border)" />
                <ChartTooltip content={<ChartTooltipContent formatter={(v, name) => (
                  <div className="flex w-full items-center justify-between gap-4">
                    <span className="text-muted-foreground">{config[name as keyof typeof config]?.label}</span>
                    <span className="tnum font-medium">{money(Number(v), cur)}</span>
                  </div>
                )} />} />
                <Area dataKey="baseline" type="monotone" stroke="var(--color-baseline)" strokeWidth={1.6} strokeDasharray="4 4" fill="none" isAnimationActive={false} />
                <Area dataKey="scenario" type="monotone" stroke="var(--color-scenario)" strokeWidth={2.2} fill="url(#life-fill)" isAnimationActive={false} />
              </AreaChart>
            </ChartContainer>
            <div className="flex flex-wrap items-center justify-between gap-3 border-t pt-3 text-xs text-muted-foreground">
              <span>{zh ? "纯现金流直线推演，不假设投资涨跌或未来加薪。" : "Cash-flow projection only; assumes no market gains, tax shifts or unmodelled raises."}</span>
              <Button size="sm" variant="outline" className="h-7 rounded-full text-xs"
                onClick={() => onAsk(zh
                  ? `如果我每月固定支出变化 ${fixedDelta >= 0 ? "+" : "-"}$${Math.abs(fixedDelta)}、一次性花 $${oneTime}、休假 ${gapMonths} 个月，你觉得风险大吗？`
                  : `If my fixed costs change by ${fixedDelta >= 0 ? "+" : "-"}$${Math.abs(fixedDelta)}/mo with $${oneTime} upfront and ${gapMonths} months off, how safe am I?`)}>
                <Sparkles className="size-3.5 text-emerald-500" />{zh ? "让 Ask 压力测试这个方案" : "Stress-test with Ask"} <HoverArrow />
              </Button>
            </div>
          </CardContent>
        </Card>
      </div>
    </section>
  );
}

function SliderRow({ label, value, min, max, step, current, onChange }: {
  label: string; value: string; min: number; max: number; step: number; current: number; onChange: (n: number) => void;
}) {
  return (
    <div>
      <div className="mb-1.5 flex items-baseline justify-between gap-2 text-sm">
        <span className="text-muted-foreground">{label}</span>
        <span className="tnum shrink-0 font-semibold">{value}</span>
      </div>
      <input type="range" min={min} max={max} step={step} value={current} aria-label={label}
        onChange={(e) => onChange(Number(e.target.value))} className="h-1.5 w-full cursor-pointer accent-emerald-500" />
    </div>
  );
}
