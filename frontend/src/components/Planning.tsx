import { useMemo, useState } from "react";
import { Area, AreaChart, CartesianGrid, ReferenceDot, ReferenceLine, XAxis, YAxis } from "recharts";
import { motion } from "motion/react";
import { AlertTriangle, ArrowDownLeft, BellRing, CalendarClock, Check, Flag, Plus, Sparkles, Target, TrendingUp, X } from "lucide-react";
import type { Attention, Forecast, Goal, GoalSpec } from "@/api";
import { Button } from "@/components/ui/button";
import { Card, CardAction, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { ChartContainer, ChartTooltip, type ChartConfig } from "@/components/ui/chart";
import MerchantLogo from "./MerchantLogo";
import { catName, day, money, pretty } from "@/format";
import { useAppLang } from "@/i18n";
import { cn } from "@/lib/utils";
import { useNext } from "@/design";
import GoalsNext from "./GoalsNext";
import NeedsYouNext from "./NeedsYouNext";

const ICON: Record<string, typeof AlertTriangle> = { low_balance: AlertTriangle, bill_tomorrow: CalendarClock, price_up: TrendingUp, spend_pace: TrendingUp, unusual: BellRing, income: ArrowDownLeft };
const TONE: Record<string, string> = {
  low_balance: "bg-rose-50 text-rose-700 dark:bg-rose-400/10 dark:text-rose-300", unusual: "bg-amber-50 text-amber-700 dark:bg-amber-400/10 dark:text-amber-300",
  price_up: "bg-amber-50 text-amber-700 dark:bg-amber-400/10 dark:text-amber-300", spend_pace: "bg-amber-50 text-amber-700 dark:bg-amber-400/10 dark:text-amber-300", income: "bg-emerald-50 text-emerald-700 dark:bg-emerald-400/10 dark:text-emerald-300",
  bill_tomorrow: "bg-sky-50 text-sky-700 dark:bg-sky-400/10 dark:text-sky-300",
};
const DISMISSED = "plainsight.dismissed-attention.v1";

export type NeedItem = { key: string; kind: string; title: string; body: string; icon?: typeof AlertTriangle; tone?: string; onOpen?: () => void; data?: Attention; cents?: number; unit?: "year" };

/** Turns the backend's alerts into "needs you" rows, in the app's language. Items with a cta open wherever `open` sends them. */
export const attentionItems = (items: Attention[], zh: boolean, open?: (cta: string) => void): NeedItem[] =>
  items.map((a) => ({ key: a.dedupe, kind: a.kind, title: zh ? a.title_zh ?? a.title : a.title, body: zh ? a.body_zh ?? a.body : a.body,
    onOpen: a.cta && open ? () => open(a.cta!) : undefined, data: a }));

/** At most three things that want a decision today. Swiping one away keeps it away on this device. */
export function NeedsYou(props: { items: NeedItem[]; max?: number; memberDismissed?: string[]; onSyncDismissed?: (keys: string[]) => void; cur?: string }) {
  return useNext() ? <NeedsYouNext {...props} /> : <NeedsYouClassic {...props} />;
}

function NeedsYouClassic({ items, max = 3, memberDismissed, onSyncDismissed }: { items: NeedItem[]; max?: number; memberDismissed?: string[]; onSyncDismissed?: (keys: string[]) => void; cur?: string }) {
  const zh = useAppLang()[0] === "zh";
  const [localGone, setGone] = useState<string[]>(() => { try { return JSON.parse(localStorage.getItem(DISMISSED) || "[]"); } catch { return []; } });
  // Members: the account's list is the truth across devices; anything swiped before signing in rides along once.
  const gone = memberDismissed ? Array.from(new Set([...memberDismissed, ...localGone])) : localGone;
  const shown = items.filter((a) => !gone.includes(a.key)).slice(0, max);
  const dismiss = (k: string) => {
    const next = [...gone, k].slice(-200);
    setGone(next);
    try { localStorage.setItem(DISMISSED, JSON.stringify(next)); } catch { /* ignore */ }
    if (memberDismissed && onSyncDismissed) onSyncDismissed(next);
  };
  return (
    <section aria-label={zh ? "需要你处理" : "Needs you"}>
      <h2 className="mb-2 text-[15px] font-medium">{zh ? "需要你处理" : "Needs you"}</h2>
      {shown.length === 0 ? (
        <p className="flex items-center gap-2 rounded-2xl border border-dashed px-4 py-4 text-sm text-muted-foreground"><Check className="size-4 text-emerald-600" />{zh ? "今天没有要你处理的事。" : "Nothing needs you today."}</p>
      ) : (
        <ul className="divide-y divide-border/70 rounded-2xl border bg-card">
          {shown.map((a, i) => {
            const Icon = a.icon ?? ICON[a.kind] ?? Flag;
            const body = (
              <>
                <span className={cn("flex size-9 shrink-0 items-center justify-center rounded-xl", a.tone ?? TONE[a.kind] ?? "bg-muted text-muted-foreground")}><Icon className="size-4" /></span>
                <span className="min-w-0 flex-1 self-center">
                  <span className="block text-sm font-medium leading-snug">{a.title}</span>
                  <span className="mt-0.5 block text-[13px] leading-snug text-muted-foreground">{a.body}</span>
                </span>
              </>
            );
            return (
              <motion.li key={a.key} data-need={a.kind} initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: i * 0.06, duration: 0.35, ease: [0.25, 1, 0.5, 1] }}
                className="group relative">
                {a.onOpen
                  ? <button type="button" onClick={a.onOpen} className="flex w-full gap-3 rounded-2xl px-4 py-3.5 pr-12 text-left transition-colors hover:bg-muted/50">{body}</button>
                  : <div className="flex gap-3 px-4 py-3.5 pr-12">{body}</div>}
                <button className="absolute right-2 top-1/2 -translate-y-1/2 rounded-md p-1.5 text-muted-foreground opacity-60 transition-opacity hover:bg-muted hover:opacity-100 focus-visible:opacity-100" aria-label={zh ? `忽略：${a.title}` : `Dismiss ${a.title}`} onClick={() => dismiss(a.key)}><X className="size-4" /></button>
              </motion.li>
            );
          })}
        </ul>
      )}
    </section>
  );
}

/** The next 30 days of spendable cash: today's balance, minus the bills Plainsight expects, plus steady paychecks. */
export function ForecastCard({ f, cur, className }: { f: Forecast; cur: string; className?: string }) {
  const [hover, setHover] = useState<number | null>(null);
  const data = useMemo(() => f.days.map((d, i) => ({ ...d, i })), [f]);
  const config = { cents: { label: "Cash", color: "var(--chart-1)" } } satisfies ChartConfig;
  const point = hover !== null ? data[hover] : null;
  const lowIdx = data.findIndex((d) => d.date === f.low.date);
  const negative = f.low.cents < 0;
  const events = data.filter((d) => d.events.length).slice(0, 6);
  const vals = data.map((d) => d.cents);
  const span = Math.max(...vals) - Math.min(...vals);
  return (
    <Card className={cn("flat", className)}>
      <CardHeader>
        <CardTitle>Next 30 days</CardTitle>
        <CardDescription>
          {point ? <>{day(point.date)}: <b className="tnum text-foreground">{money(point.cents, cur)}</b>{point.events.length > 0 && <> after {point.events.map((e) => pretty(e.label)).join(", ")}</>}</>
            : negative ? <span className="text-destructive">Your cash dips to {money(f.low.cents, cur)} on {day(f.low.date, false)} unless money comes in first.</span>
            : <>Lowest point: <b className="tnum text-foreground">{money(f.low.cents, cur)}</b> on {day(f.low.date, false)}.{f.income_counted.length ? ` Counts paychecks from ${f.income_counted.map(pretty).join(" and ")}.` : " Irregular income isn't counted, so this is the cautious view."}</>}
        </CardDescription>
      </CardHeader>
      <CardContent>
        <ChartContainer config={config} className="aspect-auto h-44 w-full">
          <AreaChart data={data} margin={{ top: 8, right: 8, bottom: 0, left: 4 }} onMouseMove={(e) => { const i = Number(e?.activeTooltipIndex); setHover(Number.isFinite(i) ? i : null); }} onMouseLeave={() => setHover(null)}>
            <defs>
              <linearGradient id="fc-fill" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stopColor="var(--color-cents)" stopOpacity={0.2} /><stop offset="100%" stopColor="var(--color-cents)" stopOpacity={0} /></linearGradient>
            </defs>
            <CartesianGrid vertical={false} strokeDasharray="3 3" />
            <XAxis dataKey="date" tickLine={false} axisLine={false} tickMargin={8} minTickGap={40} tickFormatter={(v: string) => day(v, false)} />
            <YAxis width={60} tickLine={false} axisLine={false} tickFormatter={(v: number) => axisMoney(v, cur, span)} domain={["auto", "auto"]} tickCount={4} />
            {negative && <ReferenceLine y={0} stroke="var(--destructive)" strokeDasharray="4 4" />}
            <ChartTooltip cursor={{ stroke: "var(--foreground)", strokeOpacity: 0.2 }} content={() => null} />
            <Area dataKey="cents" type="stepAfter" stroke="var(--color-cents)" strokeWidth={2} fill="url(#fc-fill)" isAnimationActive animationDuration={700} />
            {lowIdx >= 0 && <ReferenceDot x={data[lowIdx].date} y={f.low.cents} r={4} fill={negative ? "var(--destructive)" : "var(--color-cents)"} stroke="var(--card)" strokeWidth={2} />}
          </AreaChart>
        </ChartContainer>
        {events.length > 0 && (
          <ul className="mt-3 flex flex-wrap gap-1.5">
            {events.flatMap((d) => d.events.slice(0, 2).map((e, k) => (
              <li key={d.date + k} className="flex items-center gap-1.5 rounded-full border bg-card py-1 pl-1 pr-2.5 text-xs">
                <MerchantLogo name={e.label} logo={e.logo} size="sm" className="size-5" />
                <span className="text-muted-foreground">{day(d.date, false)}</span>
                <span className={cn("tnum font-medium", e.cents > 0 && "text-emerald-600 dark:text-emerald-400")}>{e.cents > 0 ? "+" : "−"}{money(Math.abs(e.cents), cur)}</span>
              </li>
            )))}
          </ul>
        )}
      </CardContent>
    </Card>
  );
}

/** Axis labels precise enough to tell ticks apart: $10.5k when the range is narrow, $12k when it isn't. */
function axisMoney(cents: number, cur: string, span: number) {
  const v = cents / 100, sym = cur === "CAD" ? "C$" : "$", sign = v < 0 ? "−" : "";
  if (Math.abs(v) < 1000) return sign + sym + Math.round(Math.abs(v));
  return sign + sym + (Math.abs(v) / 1000).toFixed(span < 500_000 ? 1 : 0) + "k";
}

/** Monthly spending caps with this month's progress and pace. */
type GoalsProps = { goals: Goal[]; suggestions?: GoalSpec[]; cur: string; onAdd?: (g: GoalSpec) => void; onRemove?: (i: number) => void; onAsk: () => void; className?: string };

export function GoalsCard(props: GoalsProps) {
  return useNext() ? <GoalsNext {...props} /> : <GoalsClassic {...props} />;
}

function GoalsClassic({ goals, suggestions = [], cur, onAdd, onRemove, onAsk, className }: GoalsProps) {
  const zh = useAppLang()[0] === "zh";
  return (
    <Card className={cn("flat", className)}>
      <CardHeader>
        <CardTitle className="flex items-center gap-2"><Target className="size-4" />{zh ? "目标" : "Goals"}</CardTitle>
        <CardDescription>{goals.length ? (zh ? "这个月的花销，对照你设的上限。" : "This month, against the caps you set.") : (zh ? "直接问就能设每月上限，比如“外出吃饭每月不超过 $300”。" : "Set a monthly cap by asking, e.g. “keep eating out under $300 a month”.")}</CardDescription>
        {!goals.length && <CardAction><Button variant="outline" size="sm" onClick={onAsk}><Sparkles className="text-emerald-500" />{zh ? "让 AI 帮我设" : "Ask for a goal"}</Button></CardAction>}
      </CardHeader>
      {goals.length > 0 ? (
        <CardContent className="space-y-4">
          {goals.map((g, i) => {
            const pct = Math.min(1, g.spent_cents / g.cents), pace = Math.min(1, g.pace_cents / g.cents);
            return (
              <div key={(g.id ?? g.label) + i}>
                <div className="mb-1.5 flex items-baseline justify-between gap-3 text-sm">
                  <span className="font-medium">{catName(g.label, zh)}</span>
                  <span className="tnum text-muted-foreground"><b className="text-foreground">{money(g.spent_cents, cur)}</b> {zh ? "/" : "of"} {money(g.cents, cur)}
                    {onRemove && <button className="ml-2 text-xs underline-offset-2 hover:underline" onClick={() => onRemove(i)}>{zh ? "删除" : "Remove"}</button>}</span>
                </div>
                <div className="relative h-2.5 rounded-full bg-muted">
                  <motion.div initial={{ width: 0 }} animate={{ width: `${pct * 100}%` }} transition={{ duration: 0.8, ease: [0.25, 1, 0.5, 1] }}
                    className={cn("h-full rounded-full", g.status === "over" ? "bg-rose-500" : g.status === "at_risk" ? "bg-amber-500" : "bg-emerald-500")} />
                  <span className="absolute -top-1 h-4.5 w-0.5 rounded bg-foreground/50" style={{ left: `calc(${pace * 100}% - 1px)` }} title="Where this month's pace lands" />
                </div>
                <p className="mt-1 text-xs text-muted-foreground">{zh
                  ? (g.status === "over" ? `已超出 ${money(-g.left_cents, cur)}。` : g.status === "at_risk" ? `照这个速度会花到 ${money(g.pace_cents, cur)}，稍微慢一点。` : `进度正常，还剩 ${money(g.left_cents, cur)}。`)
                  : (g.status === "over" ? `Over by ${money(-g.left_cents, cur)}.` : g.status === "at_risk" ? `On pace for ${money(g.pace_cents, cur)}: slow down a little.` : `On track, ${money(g.left_cents, cur)} left.`)}</p>
              </div>
            );
          })}
        </CardContent>
      ) : suggestions.length > 0 && onAdd ? (
        <CardContent className="space-y-2">
          <p className="text-xs font-medium text-muted-foreground">{zh ? "按你的花销，一键设上限" : "Quick caps from your spending"}</p>
          <ul className="space-y-2">
            {suggestions.map((s) => (
              <li key={s.label}>
                <button type="button" onClick={() => onAdd(s)}
                  className="group flex w-full items-center justify-between gap-3 rounded-xl border bg-card px-3.5 py-2.5 text-left text-sm transition-colors hover:border-brand/40 hover:bg-muted/40">
                  <span className="min-w-0 truncate font-medium">{catName(s.label, zh)}</span>
                  <span className="flex shrink-0 items-center gap-2">
                    <span className="tnum text-muted-foreground">{money(s.cents, cur)}{zh ? "/月" : "/mo"}</span>
                    <span className="flex size-6 items-center justify-center rounded-full bg-muted text-muted-foreground transition-colors group-hover:bg-brand group-hover:text-white dark:group-hover:text-[#061523]"><Plus className="size-3.5" /></span>
                  </span>
                </button>
              </li>
            ))}
          </ul>
        </CardContent>
      ) : null}
    </Card>
  );
}
