import { BRAND } from "@/brand";
import { track } from "@/analytics";
import { useMemo, useRef, useState } from "react";
import { Area, AreaChart, ReferenceDot, ReferenceLine, XAxis, YAxis } from "recharts";
import { RotateCcw } from "lucide-react";
import type { DebtItem, Overview } from "@/api";
import ApplyButton, { disclosureText } from "@/components/ApplyButton";
import AccountBadge from "@/components/AccountBadge";
import CardFace from "@/components/CardFace";
import MerchantLogo from "@/components/MerchantLogo";
import { PageHeader } from "@/components/AppShell";
import { Odometer } from "@/components/motion";
import { Button } from "@/components/ui/button";
import { ChartContainer, ChartTooltip, ChartTooltipContent, type ChartConfig } from "@/components/ui/chart";
import { compact, money } from "@/format";
import { useAppLang } from "@/i18n";
import { cn } from "@/lib/utils";
import { useScrollFade } from "@/useScrollFade";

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

// The card language shared by Idle cash, the debt simulator and What if: one title size, one label size, one figure size.
const TITLE = "text-[15px] font-semibold";
const LABEL = "text-[13px] text-muted-foreground";
const PILL = "inline-flex h-10 shrink-0 items-center whitespace-nowrap rounded-full border px-3.5 text-[13px] font-medium transition-colors sm:h-8";
const pill = (on: boolean) => cn(PILL, on ? "border-transparent bg-[var(--tab-active)] text-[var(--acc)]" : "border-border bg-card text-muted-foreground hover:text-foreground");
const ASK = "h-10 rounded-full px-4 text-foreground sm:h-8 sm:px-3.5 sm:text-[13px]";

/** Debt & idle cash: the optimizer half of Plan. What-if scenarios live in their own Plan view ("whatif"). */
/** The tooltip both planner charts use: each series' name and its amount. */
function moneyTooltip(config: ChartConfig, cur: string) {
  return <ChartTooltip content={<ChartTooltipContent formatter={(v, name) => (
    <div className="flex w-full items-center justify-between gap-4">
      <span className="text-muted-foreground">{config[name as string]?.label}</span>
      <span className="tnum font-medium">{money(Number(v), cur)}</span>
    </div>
  )} />} />;
}

export default function Planner({ d, onAsk }: { d: Overview; onAsk: (q: string) => void }) {
  const [lang] = useAppLang();
  const zh = lang === "zh";
  const cur = d.currency;
  const opt = d.review?.optimize;

  return (
    <div className="space-y-8">
      {/* The header renders through Plan's override: this page is the "Debt & idle cash" view of Plan. */}
      <PageHeader title={zh ? "还债与闲钱" : "Debt & idle cash"} />
      <IdleCashRadar d={d} cur={cur} zh={zh} idle={opt?.idle_cash} onAsk={onAsk} />
      <div id="planner-debt"><DebtSimulator d={d} cur={cur} zh={zh} debts={opt?.debts ?? []} onAsk={onAsk} /></div>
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
  const gain = (cents: number) => cn("tnum mt-1 text-[17px] font-medium leading-tight", cents > 0 && "text-positive");

  return (
    <section id="planner-idle-cash" aria-label={zh ? "闲置现金雷达" : "Idle cash radar"} className="surface overflow-hidden">
      <div className="grid gap-5 p-5 sm:grid-cols-[minmax(0,1fr)_auto] sm:items-start sm:gap-10 sm:p-6">
        <div className="min-w-0">
          <h2 className={TITLE}>
            {movableCents > 0
              ? (zh ? "活期账户里有钱正在白白睡大觉" : "Cash sitting idle in checking")
              : (zh ? "你的活期现金配置很紧凑" : "Your checking cash is already lean")}
          </h2>
          <p className="mt-1 max-w-xl text-sm leading-relaxed text-muted-foreground">
            {zh
              ? `你当前低息活期余额 ${money(checking, cur)}，留足 ${bufferMonths.toFixed(1)} 个月必需开支（${money(floorCents, cur)}）后，仍有 ${money(movableCents, cur)} 可转入高息储蓄或货币基金。`
              : `You hold ${money(checking, cur)} in near-zero checking. Keeping ${bufferMonths.toFixed(1)} months of essentials (${money(floorCents, cur)}) still leaves ${money(movableCents, cur)} earning almost nothing.`}
          </p>
        </div>
        <div className="sm:text-right">
          <p className={LABEL}>
            {zh ? `按 ${targetApy.toFixed(2)}% 年化参考估算` : `Estimated extra yield at ${targetApy.toFixed(2)}% APY`}
          </p>
          <p className={cn("figure mt-1.5 text-[44px] leading-none", yearlyGain > 0 && "text-positive")}>
            +<Odometer value={money(yearlyGain, cur)} /><span className="ml-1 font-sans text-sm tracking-normal text-muted-foreground">{zh ? "/年" : "/yr"}</span>
          </p>
          {fiveYearGain > 0 && (
            <p className="tnum mt-2 text-[12px] text-muted-foreground">
              {zh ? `5 年复利约多赚 ${money(fiveYearGain, cur)}` : `About ${money(fiveYearGain, cur)} compounded over 5 years`}
            </p>
          )}
        </div>
      </div>

      <div className="grid border-t lg:grid-cols-2">
        <div className="space-y-7 p-5 sm:p-6">
          <SliderRow label={zh ? "活期保留缓冲月数" : "Checking buffer to keep"} ariaLabel={zh ? "活期保留缓冲月数" : "Checking buffer months"}
            value={`${bufferMonths.toFixed(1)} ${zh ? "个月" : "mo"} (${money(floorCents, cur)})`}
            min={0.5} max={4} step={0.5} current={bufferMonths} onChange={setBufferMonths} />
          <SliderRow label={zh ? "目标高息储蓄年化利率" : "Target high-yield APY"} ariaLabel={zh ? "目标储蓄年化利率" : "Target savings APY"}
            value={`${targetApy.toFixed(2)}%`}
            min={2.5} max={5.5} step={0.25} current={targetApy} onChange={setTargetApy}
            hint={idle?.uses_own_apy
              ? (zh ? `默认取你已连接储蓄账户中最高的年化利率。${BRAND} 仅作数学测算，不替你转账。` : `Defaults to the highest APY among your linked savings accounts. ${BRAND} is read-only and never moves money.`)
              : (zh ? "4.25% 仅为常见高息储蓄参考基准，非具体理财推荐。" : "4.25% is an illustrative high-yield savings benchmark, not financial advice or a guaranteed rate.")} />
        </div>

        <div className="flex flex-col gap-5 border-t p-5 sm:p-6 lg:border-l lg:border-t-0">
          <dl className="grid grid-cols-3 gap-4">
            <div className="min-w-0">
              <dt className={LABEL}>{zh ? "可挪动闲钱" : "Movable cash"}</dt>
              <dd className="tnum mt-1 text-[17px] font-medium leading-tight">{money(movableCents, cur)}</dd>
            </div>
            <div className="min-w-0">
              <dt className={LABEL}>{zh ? "每月多赚" : "Extra a month"}</dt>
              <dd className={gain(yearlyGain)}>+{money(Math.round(yearlyGain / 12), cur)}</dd>
            </div>
            <div className="min-w-0">
              <dt className={LABEL}>{zh ? "5 年复利" : "5-year gain"}</dt>
              <dd className={gain(fiveYearGain)}>+{money(fiveYearGain, cur)}</dd>
            </div>
          </dl>
          {idle && idle.accounts.length > 0 && (
            <ul className="divide-y divide-border border-t text-sm">
              {idle.accounts.map((a) => {
                const full = d.accounts.find((x) => x.id === a.id);
                const bank = full ? d.institutions.find((i) => i.id === full.institution_id) : undefined;
                return (
                  <li key={a.id} className="flex items-center justify-between gap-3 py-2.5">
                    <AccountBadge name={a.name} bankName={bank?.name} bankLogo={bank?.logo} mask={full?.mask} group={full?.group ?? "cash"} />
                    <span className="tnum shrink-0 text-[13px] text-muted-foreground">{money(a.balance_cents, cur)} · {zh ? `年化 ${a.apy.toFixed(2)}%` : `${a.apy.toFixed(2)}% APY`}</span>
                  </li>
                );
              })}
            </ul>
          )}
          <div className="mt-auto">
            <Button variant="outline" className={ASK}
              onClick={() => onAsk(zh ? `我活期里有 ${money(movableCents, cur)} 闲钱，现在适合留多少在活期？` : `I have ${money(movableCents, cur)} above my checking buffer — how much cash should I keep liquid?`)}>
              <span className="ai-orb size-3.5" aria-hidden="true" />{zh ? "让 Ask 帮我评估现金配置" : "Ask about my cash cushion"}
            </Button>
          </div>
        </div>
      </div>
    </section>
  );
}

function DebtSimulator({ d, cur, zh, debts, onAsk }: { d: Overview; cur: string; zh: boolean; debts: DebtItem[]; onAsk: (q: string) => void }) {
  const [extraDollars, setExtraDollars] = useState(300);
  const [strategy, setStrategy] = useState<Strategy>("avalanche");
  const [aprOverrides, setAprOverrides] = useState<Record<string, number>>({});
  const effectiveDebts = useMemo(
    () => debts.map((item) => (aprOverrides[item.id] !== undefined ? { ...item, apr: aprOverrides[item.id], apr_estimated: false } : item)),
    [debts, aprOverrides],
  );
  const hasCustomApr = Object.keys(aprOverrides).length > 0;
  const base = useMemo(() => simulateDebts(effectiveDebts, 0, strategy), [effectiveDebts, strategy]);
  const fast = useMemo(() => simulateDebts(effectiveDebts, extraDollars * 100, strategy), [effectiveDebts, extraDollars, strategy]);
  const bt = d.card_picks?.bt_pick ?? null;
  const topCard = d.card_picks?.cards?.[0] ?? null;

  if (!debts.length) {
    return (
      <section className="surface p-5 sm:p-6">
        <h2 className={TITLE}>{zh ? "还债加速器" : "Debt payoff simulator"}</h2>
        <p className="mt-1 flex items-center gap-2 text-sm text-muted-foreground">
          <span className="size-1.5 shrink-0 rounded-full bg-positive" aria-hidden="true" />
          {zh ? "当前没有检测到有余额的信用卡或贷款，零负债状态非常棒。" : "No credit card or loan balances found. You're debt-free."}
        </p>
      </section>
    );
  }

  const monthsSaved = Math.max(0, base.months - fast.months);
  const interestSaved = Math.max(0, base.interestCents - fast.interestCents);
  const chartLen = Math.max(base.series.length, fast.series.length);
  const chartData = Array.from({ length: chartLen }, (_, i) => ({
    m: i,
    label: i === 0 ? (zh ? "现在" : "Now") : `${i}${zh ? "个月" : "m"}`,
    baseline: base.series[Math.min(i, base.series.length - 1)]?.bal ?? 0,
    accelerated: fast.series[Math.min(i, fast.series.length - 1)]?.bal ?? 0,
  }));
  // The emotional peak of this simulator is the month the accelerated line touches zero.
  const freeAt = fast.capped ? null : fast.months;
  const freeLabel = freeAt != null ? chartData[Math.min(freeAt, chartLen - 1)]?.label : null;
  // Month ticks on round numbers (every quarter, half-year, year or two), however long the payoff runs.
  const tickStep = chartLen <= 19 ? 3 : chartLen <= 37 ? 6 : chartLen <= 85 ? 12 : 24;
  const ticks = chartData.filter((r) => r.m % tickStep === 0).map((r) => r.label);
  const config = {
    baseline: { label: zh ? "维持最低还款" : "Minimum payments", color: "var(--muted-foreground)" },
    accelerated: { label: zh ? `每月多还 ${money(extraDollars * 100, cur)}` : `With +${money(extraDollars * 100, cur)}/mo`, color: "var(--chart-1)" },
  } satisfies ChartConfig;

  return (
    <section aria-label={zh ? "还债加速沙盘" : "Debt payoff simulator"} className="surface overflow-hidden">
      <div className="flex flex-col gap-4 p-5 sm:flex-row sm:items-start sm:justify-between sm:gap-10 sm:p-6">
        <div className="min-w-0">
          <h2 className={TITLE}>{zh ? "还债加速沙盘" : "Debt payoff simulator"}</h2>
          <p className="mt-1 max-w-xl text-sm leading-relaxed text-muted-foreground">
            {zh
              ? "每月多还一笔，看看能提前几个月清零负债、省下多少利息。雪崩先还利率最高的，雪球先清余额最小的。"
              : "Add an extra monthly payment and see the months and interest it cuts. Avalanche pays the highest APR first; snowball clears the smallest balance first."}
          </p>
        </div>
        <div role="group" aria-label={zh ? "还款策略" : "Payoff strategy"} className="inline-flex w-full shrink-0 rounded-full bg-muted p-1 sm:w-auto">
          {(["avalanche", "snowball"] as const).map((s) => (
            <button key={s} type="button" aria-pressed={strategy === s} onClick={() => setStrategy(s)}
              className={cn("h-10 flex-1 whitespace-nowrap rounded-full px-4 text-[13px] font-medium transition-colors sm:h-8 sm:flex-none",
                strategy === s ? "bg-card text-foreground shadow-sm ring-1 ring-foreground/5 dark:bg-foreground/10" : "text-muted-foreground hover:text-foreground")}>
              {s === "avalanche" ? (zh ? "雪崩" : "Avalanche") : (zh ? "雪球" : "Snowball")}
            </button>
          ))}
        </div>
      </div>

      <div className="grid gap-8 border-t p-5 sm:p-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.4fr)] lg:gap-10">
        <div className="order-2 lg:order-1">
          <SliderRow label={zh ? "每月额外多还" : "Extra monthly payment"} ariaLabel={zh ? "每月额外多还" : "Extra monthly debt payment"}
            value={`+${money(extraDollars * 100, cur)}${zh ? "/月" : "/mo"}`}
            min={0} max={1500} step={50} current={extraDollars} onChange={setExtraDollars} />
          <div className="mt-5 flex flex-wrap gap-1.5">
            {[100, 250, 500, 1000].map((v) => (
              <button key={v} type="button" aria-pressed={extraDollars === v} onClick={() => setExtraDollars(v)} className={cn(pill(extraDollars === v), "tnum")}>
                +{money(v * 100, cur)}
              </button>
            ))}
          </div>
          <dl className="mt-7 grid grid-cols-3 gap-4 border-t pt-5">
            <div className="min-w-0">
              <dt className={LABEL}>{zh ? "省下利息" : "Interest saved"}</dt>
              <dd className={cn("tnum mt-1 text-[17px] font-medium leading-tight", interestSaved > 0 && "text-positive")}>{money(interestSaved, cur)}</dd>
            </div>
            <div className="min-w-0">
              <dt className={LABEL}>{zh ? "提前清零" : "Time saved"}</dt>
              <dd className="tnum mt-1 text-[17px] font-medium leading-tight">{monthsSaved} {zh ? "个月" : "mo"}</dd>
            </div>
            <div className="min-w-0">
              <dt className={LABEL}>{zh ? "预计清零日" : "Debt-free"}</dt>
              <dd className="tnum mt-1 text-[17px] font-medium leading-tight">{fast.capped ? (zh ? "10 年以上" : "10y+") : futureMonthLabel(d.as_of, fast.months, zh)}</dd>
            </div>
          </dl>
        </div>

        <div className="order-1 min-w-0 lg:order-2">
          <ChartContainer config={config} className="aspect-auto h-56 w-full">
            <AreaChart data={chartData} margin={{ top: 8, right: 16, bottom: 0, left: 4 }}>
              <defs>
                <linearGradient id="debt-fast" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor="var(--color-accelerated)" stopOpacity={0.18} />
                  <stop offset="100%" stopColor="var(--color-accelerated)" stopOpacity={0} />
                </linearGradient>
              </defs>
              {/* frameless: no gridlines */}
              <XAxis dataKey="label" tickLine={false} axisLine={false} tickMargin={8} ticks={ticks} interval={0} tickFormatter={axisMonth} />
              <YAxis width={54} tickLine={false} axisLine={false} tickFormatter={(v: number) => compact(v, cur)} />
              {moneyTooltip(config, cur)}
              {/* The wedge between the two lines is the entire point of this tool: the months and interest
                  the extra payment saves. Layer order builds it: the accelerated line's own soft tint first,
                  then the baseline filled positive-green down to zero, then an opaque paper fill under the
                  accelerated line cuts the green away everywhere below it — what survives is exactly the
                  wedge, money gained, per the house colour semantics. The two strokes draw last, on top. */}
              <Area dataKey="baseline" type="monotone" stroke="none" fill="var(--positive)" fillOpacity={0.12} isAnimationActive={false} legendType="none" tooltipType="none" />
              <Area dataKey="accelerated" type="monotone" stroke="none" fill="var(--card)" fillOpacity={1} isAnimationActive={false} legendType="none" tooltipType="none" />
              <Area dataKey="accelerated" type="monotone" stroke="none" fill="url(#debt-fast)" isAnimationActive={false} legendType="none" tooltipType="none" />
              <Area dataKey="baseline" type="monotone" stroke="var(--color-baseline)" strokeOpacity={0.7} strokeWidth={1.5} strokeDasharray="4 4" fill="none" isAnimationActive={false} />
              <Area dataKey="accelerated" type="monotone" stroke="var(--color-accelerated)" strokeWidth={1.5} fill="none" isAnimationActive={false} />
              {freeAt != null && freeLabel != null && (
                <ReferenceDot x={freeLabel} y={0} r={5.5} fill="var(--color-accelerated)" stroke="var(--background)" strokeWidth={2.5}
                  label={{ value: zh ? "自由" : "free", position: "top", fill: "var(--color-accelerated)", fontSize: 11, fontWeight: 600, dy: -4 }} />
              )}
            </AreaChart>
          </ChartContainer>
          <ChartKey solid={config.accelerated.label} dashed={config.baseline.label} note={zh ? "横轴：月" : undefined} />
        </div>
      </div>

      {/* Payoff order with inline editable APR (for real Plaid cards where APR isn't reported) */}
      <div className="border-t">
        <div className="flex flex-wrap items-center justify-between gap-2 px-5 pb-1 pt-5 sm:px-6">
          <h3 className={LABEL}>{zh ? "建议还清顺序 · 可直接修改年利率" : "Payoff order · edit any card's APR"}</h3>
          {hasCustomApr && (
            <button type="button" onClick={() => setAprOverrides({})} className="inline-flex items-center gap-1 text-[12px] font-medium text-[var(--acc)] hover:underline">
              <RotateCcw className="size-3" aria-hidden="true" />{zh ? "恢复默认利率" : "Reset rates"}
            </button>
          )}
        </div>
        <ol className="divide-y divide-border">
          {fast.order.map((item, idx) => {
            const orig = effectiveDebts.find((x) => x.id === item.id)!;
            const full = d.accounts.find((x) => x.id === item.id);
            const bank = full ? d.institutions.find((i) => i.id === full.institution_id) : undefined;
            return (
              <li key={item.id} className="flex flex-wrap items-center gap-3.5 px-5 py-3.5 sm:flex-nowrap sm:px-6">
                <span className="tnum grid size-6 shrink-0 place-items-center rounded-full bg-[var(--acc-soft)] text-[12px] font-semibold text-[var(--acc)]">{idx + 1}</span>
                <MerchantLogo name={bank?.name ?? item.name} logo={bank?.logo} size="sm" className="size-8 shrink-0 ring-1 ring-border/60" />
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <p className="truncate text-[15px] font-medium">{item.name}</p>
                    <AccountBadge
                      name={bank?.name ?? (full?.group === "loans" ? (zh ? "贷款" : "Loan") : (zh ? "信用卡" : "Card"))}
                      bankName={bank?.name}
                      bankLogo={bank?.logo}
                      mask={full?.mask}
                      group={full?.group ?? (/loan/i.test(item.name) ? "loans" : "credit")}
                      compact
                    />
                  </div>
                  <div className="mt-0.5 flex flex-wrap items-center gap-2 text-[13px] text-muted-foreground">
                    <span className="tnum">{money(orig.balance_cents, cur)}</span>
                    <span>·</span>
                    <label className="inline-flex items-center gap-1">
                      <span className="sr-only">{zh ? `${item.name} 年利率` : `${item.name} APR`}</span>
                      <input
                        type="number"
                        inputMode="decimal"
                        step="0.1"
                        min="0"
                        max="49.99"
                        value={Number(orig.apr.toFixed(2))}
                        onChange={(e) => {
                          const v = parseFloat(e.target.value);
                          if (!Number.isNaN(v) && v >= 0 && v <= 49.99) {
                            setAprOverrides((prev) => ({ ...prev, [item.id]: v }));
                          }
                        }}
                        className="tnum h-7 w-18 rounded-lg border border-border bg-card px-2 text-right text-[12.5px] font-medium text-foreground focus:border-[var(--acc)] focus:outline-none"
                      />
                      <span className="text-[12px]">% APR{orig.apr_estimated ? (zh ? " (估算)" : " (est.)") : ""}</span>
                    </label>
                  </div>
                </div>
                <p className="shrink-0 whitespace-nowrap text-right">
                  <span className="tnum block text-[15px] font-medium">{item.paidMonth ? futureMonthLabel(d.as_of, item.paidMonth, zh) : (zh ? "10 年以上" : "10y+")}</span>
                  <span className="block text-[12px] text-muted-foreground">{item.paidMonth ? (zh ? "还清" : "paid off") : (zh ? "按这个速度" : "at this pace")}</span>
                </p>
              </li>
            );
          })}
        </ol>
      </div>

      {/* 0% APR balance-transfer / card bridge right next to debt payoff */}
      {(bt || topCard) && (
        <div className="border-t bg-[var(--tab-active)]/35 px-5 py-4 sm:px-6" data-testid="debt-card-bridge">
          {bt ? (
            <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
              <div className="flex min-w-0 items-center gap-3.5">
                <a href={`/api/cards/go/${bt.id}?surface=debt-bridge-art`} target="_blank" rel="noreferrer" className="hidden w-24 shrink-0 sm:block" aria-label={zh ? `申请 ${bt.name}` : `Apply for ${bt.name}`}>
                  <CardFace name={bt.name} issuer={bt.issuer} network={/mastercard/i.test(bt.name) ? "mastercard" : /amex|american express/i.test(bt.name + bt.issuer) ? "amex" : "visa"} className="w-full" />
                </a>
                <div className="min-w-0">
                  <p className="text-[12px] font-medium text-[var(--acc)]">{zh ? "0% 利率余额转移 · 更快止血" : "0% APR balance transfer · cut interest faster"}</p>
                  <p className="mt-0.5 text-[15px] font-medium leading-snug">
                    {bt.name} · <span className="tnum text-positive">{zh ? `预计省息 ${money(bt.savings_cents, cur)}` : `Save ~${money(bt.savings_cents, cur)}`}</span>
                  </p>
                  <p className="mt-0.5 text-[12px] text-muted-foreground">
                    {zh ? `${bt.intro_months} 个月 0% 免息期（已扣转账费）。` : `0% intro APR for ${bt.intro_months} months, after transfer fee. `}{disclosureText(zh)}
                  </p>
                </div>
              </div>
              <div className="shrink-0">
                <ApplyButton cardId={bt.id} surface="debt-bridge" zh={zh} size="sm" tone="dark" />
              </div>
            </div>
          ) : topCard ? (
            <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
              <div className="min-w-0">
                <p className="text-[12px] font-medium text-[var(--acc)]">{zh ? "日常消费返现抵消部分压力" : "Offset everyday spend while paying debt down"}</p>
                <p className="mt-0.5 text-[14px] font-medium">{topCard.name} · <span className="tnum text-positive">+{money(topCard.value_year1_cents, cur)}</span> {zh ? "首年价值" : "first-year value"}</p>
                <p className="mt-0.5 text-[12px] text-muted-foreground">{disclosureText(zh)}</p>
              </div>
              <div className="shrink-0">
                <ApplyButton cardId={topCard.id} surface="debt-bridge" zh={zh} size="sm" tone="dark" />
              </div>
            </div>
          ) : null}
        </div>
      )}
      <div className="flex flex-wrap items-center justify-between gap-3 border-t px-5 py-4 text-[12px] leading-5 text-muted-foreground sm:px-6">
        <p>{zh ? "按今天的余额、利率和最低还款额模拟。" : "A simulation at today's balances, rates and minimum payments."}</p>
        <Button variant="outline" className={ASK} onClick={() => onAsk(zh ? "我应该先还哪笔债？每个月多还多少划算？" : "Which debt should I pay off first and how much interest am I paying?")}>
          <span className="ai-orb size-3.5" aria-hidden="true" />{zh ? "让 Ask 规划还款" : "Ask for a payoff plan"}
        </Button>
      </div>
    </section>
  );
}

export function LifeSandbox({ d, cur, zh, prof, onAsk }: { d: Overview; cur: string; zh: boolean; prof?: NonNullable<Overview["review"]>["profile"]; onAsk: (q: string) => void }) {
  // Gross income overstates a self-employed household's 24-month path by their whole tax rate: the same
  // money the safe number sets aside first. Net it out at the member's rate, so "what if" means what it says.
  const safe = d.cash.safe;
  const taxRate = safe?.self_employed ? (safe.tax_rate_pct ?? 25) / 100 : 0;
  const grossInc = prof?.income_cents ?? 600_000;
  const baseInc = Math.round(grossInc * (1 - taxRate));
  // For the self-employed the tax installments inside spending are income-side (already netted above);
  // counting them again here would double-charge every projection.
  const baseSpend = (prof?.spending_cents ?? 420_000) - (taxRate > 0 ? (prof?.tax_paid_cents ?? 0) : 0);
  const baseFlex = prof?.flexible_cents ?? 120_000;
  const baseNw = d.net_worth.net_cents;
  const baseCash = d.cash.available_cents;

  // The sandbox opens mid-story: the sabbatical stress test is preloaded so the first screen shows two
  // diverging lines and a real answer instead of an empty overlap. It is the universal question — "what
  // if the money stopped for a while" — and the reset pill is right there. Preloading it is not usage,
  // so the analytics event still waits for the visitor's own hand.
  const [incomePct, setIncomePct] = useState(0);
  const [fixedDelta, setFixedDelta] = useState(0); // dollars/month
  const [oneTime, setOneTime] = useState(0); // dollars
  const [gapMonths, setGapMonths] = useState(3);
  const [trimFlexPct, setTrimFlexPct] = useState(0);

  type Scenario = { incomePct?: number; fixedDelta?: number; oneTime?: number; gapMonths?: number; trimFlexPct?: number };
  const trackedRef = useRef(false);
  const noteUse = () => { if (!trackedRef.current) { trackedRef.current = true; track("whatif_used"); } };
  const apply = (v: Scenario) => { noteUse(); setIncomePct(v.incomePct ?? 0); setFixedDelta(v.fixedDelta ?? 0); setOneTime(v.oneTime ?? 0); setGapMonths(v.gapMonths ?? 0); setTrimFlexPct(v.trimFlexPct ?? 0); };
  const reset = () => apply({});
  // A preset reads as selected for as long as the sliders still say exactly what it set.
  const isOn = (v: Scenario) => incomePct === (v.incomePct ?? 0) && fixedDelta === (v.fixedDelta ?? 0) && oneTime === (v.oneTime ?? 0) && gapMonths === (v.gapMonths ?? 0) && trimFlexPct === (v.trimFlexPct ?? 0);
  const presets: { label: string; v: Scenario }[] = [
    { label: zh ? "升级租房 (+$600/月)" : "Upgrade rent (+$600/mo)", v: { fixedDelta: 600 } },
    { label: zh ? "停薪休假 3 个月" : "3-month sabbatical", v: { gapMonths: 3 } },
    { label: zh ? "涨薪 20%" : "20% raise", v: { incomePct: 20 } },
    { label: zh ? "买车 ($5k 首付 + $650/月)" : "Car ($5k down + $650/mo)", v: { oneTime: 5000, fixedDelta: 650 } },
    { label: zh ? "弹性开支砍 25%" : "Trim flexible spending 25%", v: { trimFlexPct: 25 } },
  ];

  const sim = useMemo(() => {
    const rows: { m: number; label: string; baseline: number; scenario: number; cash: number }[] = [];
    if (baseNw === null || baseCash === null) return null;
    let bNw = baseNw, sNw = baseNw - oneTime * 100, sCash = baseCash - oneTime * 100;
    let firstNegativeMonth: number | null = sCash < 0 ? 0 : null;
    let lowestCash = sCash;

    for (let m = 0; m <= 24; m++) {
      rows.push({
        m,
        label: m === 0 ? (zh ? "现在" : "Now") : m % 6 === 0 ? `${m}${zh ? "个月" : "m"}` : `${m}`,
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
    baseline: { label: zh ? "维持现状" : "Current path", color: "var(--muted-foreground)" },
    scenario: { label: zh ? "调整后轨迹" : "New scenario", color: "var(--chart-1)" },
  } satisfies ChartConfig;
  const changed = incomePct !== 0 || fixedDelta !== 0 || oneTime !== 0 || gapMonths !== 0 || trimFlexPct !== 0;

  const chipsFade = useScrollFade<HTMLDivElement>();
  if (!sim) return <p>{zh ? "暂无可用于模拟的余额。" : "Balances unavailable for this projection."}</p>;
  // Where the scenario line crosses zero, the fill below the axis fades into the negative colour: the
  // "when do you run out" region reads as danger without a word. The zero axis itself is emphasised.
  const lo = Math.min(0, ...sim.rows.map((r) => Math.min(r.baseline, r.scenario)));
  const hi = Math.max(0, ...sim.rows.map((r) => Math.max(r.baseline, r.scenario)));
  const zeroFrac = hi - lo > 0 ? hi / (hi - lo) : 1;
  const crossesZero = lo < 0 && hi > 0;
  const negativeOnly = hi <= 0 && lo < 0;
  return (
    <section aria-label={zh ? "人生决策沙盘" : "Life decision sandbox"} className="space-y-6">
      {/* Quick scenario presets */}
      <div ref={chipsFade.ref} className={cn("-mx-4 flex items-center gap-1.5 overflow-x-auto px-4 [scrollbar-width:none] sm:mx-0 sm:flex-wrap sm:overflow-visible sm:px-0 [&::-webkit-scrollbar]:hidden", chipsFade.fadeClass)}>
        {presets.map((p) => (
          <button key={p.label} type="button" aria-pressed={isOn(p.v)} onClick={() => apply(p.v)} className={pill(isOn(p.v))}>
            {p.label}
          </button>
        ))}
        {changed && (
          <Button variant="ghost" className="h-10 shrink-0 rounded-full px-3.5 text-[13px] text-muted-foreground sm:h-8" onClick={reset}>
            <RotateCcw className="size-3.5" />{zh ? "重置" : "Reset"}
          </Button>
        )}
      </div>

      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.45fr)]">
        {/* Controls — the chart answers first on a phone (progressive disclosure: answer, then its knobs). */}
        <div className="surface order-2 p-5 sm:p-6 lg:order-1">
          <h2 className={TITLE}>{zh ? "调整变量" : "Adjust variables"}</h2>
          <p className="tnum mt-1 text-[13px] text-muted-foreground">{zh ? `起点：月均入 ${money(baseInc, cur)} · 月均出 ${money(baseSpend, cur)}` : `Baseline: ${money(baseInc, cur)}/mo in · ${money(baseSpend, cur)}/mo out`}</p>
          <div className="mt-6 space-y-7">
            <SliderRow label={zh ? "月收入变化" : "Monthly income shift"} value={`${incomePct >= 0 ? "+" : "−"}${Math.abs(incomePct)}%`}
              min={-50} max={50} step={5} current={incomePct} onChange={(n) => { noteUse(); setIncomePct(n); }} />
            <SliderRow label={zh ? "固定月开支变化（房租/车贷）" : "Monthly fixed cost change"} value={`${fixedDelta >= 0 ? "+" : "−"}${money(Math.abs(fixedDelta) * 100, cur)}${zh ? "/月" : "/mo"}`}
              min={-1000} max={2500} step={100} current={fixedDelta} onChange={(n) => { noteUse(); setFixedDelta(n); }} />
            <SliderRow label={zh ? "一次性开销 / 首付" : "One-time cost / down payment"} value={money(oneTime * 100, cur)}
              min={0} max={40000} step={1000} current={oneTime} onChange={(n) => { noteUse(); setOneTime(n); }} />
            <SliderRow label={zh ? "无收入休假月数" : "Months without pay"} value={`${gapMonths} ${zh ? "个月" : "mo"}`}
              min={0} max={6} step={1} current={gapMonths} onChange={(n) => { noteUse(); setGapMonths(n); }} />
            <SliderRow label={zh ? "削减弹性消费" : "Trim flexible spending"} value={`−${trimFlexPct}%`}
              min={0} max={40} step={5} current={trimFlexPct} onChange={(n) => { noteUse(); setTrimFlexPct(n); }} />
          </div>
        </div>

        {/* Live 24-month trajectory */}
        <div className="surface order-1 flex min-w-0 flex-col overflow-hidden lg:order-2">
          <div className="grid gap-4 p-5 sm:grid-cols-[minmax(0,1fr)_auto] sm:items-end sm:gap-10 sm:p-6">
            <div className="min-w-0">
              <p className={LABEL}>{zh ? "24 个月后净资产预测" : "24-month net worth projection"}</p>
              <p className="figure mt-1.5 text-[44px] leading-none">{money(sim.endScenario, cur)}</p>
              <p className={cn("tnum mt-2 text-sm font-medium", sim.diff24 > 0 ? "text-positive" : sim.diff24 < 0 ? "text-negative" : "text-muted-foreground")}>
                {sim.diff24 >= 0 ? "+" : "−"}{money(Math.abs(sim.diff24), cur)} {zh ? "对比维持现状" : "vs. current path"}
              </p>
            </div>
            <div className="sm:text-right">
              <p className={LABEL}>{zh ? "24 个月内现金最低点" : "Lowest cash point"}</p>
              <p className={cn("tnum mt-1 text-[17px] font-medium leading-tight", sim.lowestCash < 0 && "text-negative")}>
                {sim.lowestCash < 0 ? "−" : ""}{money(Math.abs(sim.lowestCash), cur)}
              </p>
            </div>
          </div>

          {sim.firstNegativeMonth !== null && (
            <div className="flex items-start gap-2.5 border-t px-5 py-4 text-sm leading-relaxed sm:px-6" role="alert">
              <span className="mt-2 size-1.5 shrink-0 rounded-full bg-negative" aria-hidden="true" />
              <p>
                {zh
                  ? `现金预警：按这个方案，你的可用现金会在第 ${sim.firstNegativeMonth} 个月跌破 0（最低 ${money(sim.lowestCash, cur)}），建议提前准备缓冲或缩小开支。`
                  : `Cash runway warning: under this scenario your spendable cash runs out in month ${sim.firstNegativeMonth} (lowest point ${money(sim.lowestCash, cur)}). Plan a bigger buffer or trim costs before then.`}
              </p>
            </div>
          )}

          <div className="border-t p-5 sm:p-6">
            <ChartContainer config={config} className="aspect-auto h-60 w-full">
              <AreaChart data={sim.rows} margin={{ top: 8, right: 16, bottom: 0, left: 4 }}>
                <defs>
                  <linearGradient id="life-fill" x1="0" y1="0" x2="0" y2="1">
                    {negativeOnly ? (<>
                      <stop offset="0%" stopColor="var(--negative)" stopOpacity={0.1} />
                      <stop offset="100%" stopColor="var(--negative)" stopOpacity={0.22} />
                    </>) : (<>
                      <stop offset="0%" stopColor="var(--color-scenario)" stopOpacity={0.12} />
                      {crossesZero ? (<>
                        <stop offset={zeroFrac} stopColor="var(--color-scenario)" stopOpacity={0} />
                        <stop offset={zeroFrac} stopColor="var(--negative)" stopOpacity={0.1} />
                        <stop offset="100%" stopColor="var(--negative)" stopOpacity={0.22} />
                      </>) : (
                        <stop offset="100%" stopColor="var(--color-scenario)" stopOpacity={0} />
                      )}
                    </>)}
                  </linearGradient>
                </defs>
                {/* frameless: no gridlines */}
                <XAxis dataKey="label" tickLine={false} axisLine={false} tickMargin={8} interval={2} tickFormatter={axisMonth} />
                <YAxis width={58} tickLine={false} axisLine={false} tickFormatter={(v: number) => compact(v, cur)} />
                <ReferenceLine y={0} stroke="var(--foreground)" strokeOpacity={0.18} strokeWidth={1} strokeDasharray="2 4" />
                {moneyTooltip(config, cur)}
                <Area dataKey="baseline" type="monotone" stroke="var(--color-baseline)" strokeOpacity={0.7} strokeWidth={1.5} strokeDasharray="4 4" fill="none" isAnimationActive={false} />
                <Area dataKey="scenario" type="monotone" stroke="var(--color-scenario)" strokeWidth={1.5} fill="url(#life-fill)" isAnimationActive={false} />
              </AreaChart>
            </ChartContainer>
            <ChartKey solid={config.scenario.label} dashed={config.baseline.label} note={zh ? "横轴：月" : undefined} />
          </div>

          <div className="mt-auto flex flex-wrap items-center justify-between gap-3 border-t px-5 py-4 text-[12px] leading-5 text-muted-foreground sm:px-6">
            <p>{zh ? "纯现金流直线推演，不假设投资涨跌或未来加薪。" : "Cash flow only: no market gains, tax changes or raises you haven't entered."}</p>
            <Button variant="outline" className={ASK}
              onClick={() => onAsk(zh
                ? `如果我每月固定支出变化 ${fixedDelta >= 0 ? "+" : "-"}$${Math.abs(fixedDelta)}、一次性花 $${oneTime}、休假 ${gapMonths} 个月，你觉得风险大吗？`
                : `If my fixed costs change by ${fixedDelta >= 0 ? "+" : "-"}$${Math.abs(fixedDelta)}/mo with $${oneTime} upfront and ${gapMonths} months off, how safe am I?`)}>
              <span className="ai-orb size-3.5" aria-hidden="true" />{zh ? "让 Ask 压力测试这个方案" : "Stress-test with Ask"}
            </Button>
          </div>
        </div>
      </div>
    </section>
  );
}

// The track stays 8px; transparent padding (clipped out of the background) makes the touch target 40px, and the
// 4px/20px radius is what leaves the visible track with round 4px ends once that padding is taken off.
// Keyboard focus rings the thumb, the part that moves, not the whole padded box.
const RANGE = "range-next -my-4 box-content block h-2 w-full cursor-pointer appearance-none rounded-[4px/20px] bg-clip-content! py-4 outline-none "
  + "focus-visible:[&::-webkit-slider-thumb]:outline-2 focus-visible:[&::-webkit-slider-thumb]:outline-offset-2 focus-visible:[&::-webkit-slider-thumb]:outline-foreground "
  + "focus-visible:[&::-moz-range-thumb]:outline-2 focus-visible:[&::-moz-range-thumb]:outline-offset-2 focus-visible:[&::-moz-range-thumb]:outline-foreground";

/** Every slider on the page: the label, the value it sets, and the filled ink track. */
function SliderRow({ label, ariaLabel, value, min, max, step, current, onChange, hint }: {
  label: string; ariaLabel?: string; value: string; min: number; max: number; step: number; current: number; onChange: (n: number) => void; hint?: string;
}) {
  return (
    <div>
      <div className="mb-3.5 flex items-baseline justify-between gap-3">
        <span className="text-sm text-muted-foreground">{label}</span>
        <span className="tnum shrink-0 text-[15px] font-medium">{value}</span>
      </div>
      <input type="range" min={min} max={max} step={step} value={current} aria-label={ariaLabel ?? label}
        onChange={(e) => onChange(Number(e.target.value))}
        className={RANGE}
        style={{ "--fill": `${((current - min) / (max - min)) * 100}%` } as React.CSSProperties} />
      {hint && <p className="mt-3.5 text-[12px] leading-relaxed text-muted-foreground">{hint}</p>}
    </div>
  );
}

/** What the two lines of a chart are, in words: the ink line and the dashed one. `note` names the axis when its ticks are bare numbers. */
function ChartKey({ solid, dashed, note }: { solid: string; dashed: string; note?: string }) {
  return (
    <ul className="mt-3 flex flex-wrap gap-x-5 gap-y-1 text-[12px] text-muted-foreground">
      <li className="flex items-center gap-2"><span className="h-0.5 w-4 rounded-full bg-foreground" aria-hidden="true" />{solid}</li>
      <li className="flex items-center gap-2"><span className="w-4 border-t-[1.5px] border-dashed border-muted-foreground/70" aria-hidden="true" />{dashed}</li>
      {note && <li className="ml-auto">{note}</li>}
    </ul>
  );
}

// Chinese month labels ("12个月") crowd an axis; there the ticks are bare numbers and the chart key names the unit.
const axisMonth = (label: string) => label.replace("个月", "");
