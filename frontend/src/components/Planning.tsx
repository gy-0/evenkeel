import { useMemo, useState } from "react";
import { Area, AreaChart, CartesianGrid, ReferenceDot, ReferenceLine, XAxis, YAxis } from "recharts";
import type { Attention, Forecast } from "@/api";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { ChartContainer, ChartTooltip, type ChartConfig } from "@/components/ui/chart";
import MerchantLogo from "./MerchantLogo";
import { day, money, pretty } from "@/format";
import { cn } from "@/lib/utils";

export type NeedItem = { key: string; kind: string; title: string; body: string; onOpen?: () => void; data?: Attention; cents?: number; unit?: "year" };

/** Turns the backend's alerts into "needs you" rows, in the app's language. Items with a cta open wherever `open` sends them. */
export const attentionItems = (items: Attention[], zh: boolean, open?: (cta: string) => void): NeedItem[] =>
  items.map((a) => ({ key: a.dedupe, kind: a.kind, title: zh ? a.title_zh ?? a.title : a.title, body: zh ? a.body_zh ?? a.body : a.body,
    onOpen: a.cta && open ? () => open(a.cta!) : undefined, data: a }));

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
                <span className={cn("tnum font-medium", e.cents > 0 && "text-positive")}>{e.cents > 0 ? "+" : "−"}{money(Math.abs(e.cents), cur)}</span>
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


