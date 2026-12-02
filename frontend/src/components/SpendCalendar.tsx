import { useMemo } from "react";
import type { Overview, Txn } from "@/api";
import { txnCurrency } from "@/lib/balanceCoverage";
import { day, money } from "@/format";
import { cn } from "@/lib/utils";

/**
 * Five weeks of spending as a heat grid: a darker square is a heavier day. Each square is the sum of that day's
 * outflows in the main currency, transfers and card payments left out, so it adds up to the rows it jumps to.
 */
const WEEKS = 5;
const DAY_MS = 864e5;
const iso = (t: number) => new Date(t).toISOString().slice(0, 10);

function daySpend(txns: Txn[], d: Overview, neutral: (t: Txn) => boolean) {
  const by = new Map<string, number>();
  for (const t of txns) {
    if (neutral(t) || t.amount_cents >= 0 || txnCurrency(t, d) !== d.currency) continue;
    by.set(t.date, (by.get(t.date) ?? 0) - t.amount_cents);
  }
  return by;
}

export default function SpendCalendar({ d, zh, neutral, onPick, picked }: {
  d: Overview; zh: boolean; neutral: (t: Txn) => boolean; onPick: (date: string) => void; picked?: string | null;
}) {
  const { cells, max, total } = useMemo(() => {
    const spend = daySpend(d.transactions, d, neutral);
    const end = Date.parse(d.as_of + "T00:00:00Z");
    const weekday = (new Date(end).getUTCDay() + 6) % 7; // Monday = 0
    const start = end - (weekday + 7 * (WEEKS - 1)) * DAY_MS;
    const cells = Array.from({ length: WEEKS * 7 }, (_, i) => {
      const date = iso(start + i * DAY_MS);
      return { date, cents: spend.get(date) ?? 0, future: date > d.as_of };
    });
    const values = cells.filter(c => !c.future).map(c => c.cents);
    return { cells, max: Math.max(1, ...values), total: values.reduce((s, v) => s + v, 0) };
  }, [d, neutral]);

  const heads = zh ? ["一", "二", "三", "四", "五", "六", "日"] : ["M", "T", "W", "T", "F", "S", "S"];
  return (
    <section className="mb-5 rounded-2xl bg-card p-4 [box-shadow:var(--shadow-card)]" aria-labelledby="spend-calendar-title" data-testid="spend-calendar">
      <div className="mb-3 flex items-baseline justify-between gap-3">
        <h2 id="spend-calendar-title" className="text-sm font-semibold">{zh ? "每天花了多少" : "Daily spending"}</h2>
        <p className="tnum text-xs text-muted-foreground">{zh ? `最近 5 周 ${money(total, d.currency, true)}` : `${money(total, d.currency, true)} over 5 weeks`}</p>
      </div>
      <div className="grid grid-cols-7 gap-1.5" role="group" aria-label={zh ? "每日支出日历" : "Daily spending calendar"}>
        {heads.map((h, i) => <span key={i} aria-hidden="true" className="pb-0.5 text-center text-[10px] text-muted-foreground">{h}</span>)}
        {cells.map(c => {
          if (c.future) return <span key={c.date} aria-hidden="true" className="h-8 rounded-md border border-dashed border-border/70" />;
          const level = c.cents === 0 ? 0 : Math.max(0.12, Math.sqrt(c.cents / max));
          const label = zh ? `${day(c.date, false)}：花了 ${money(c.cents, d.currency)}` : `${day(c.date, false)}: ${money(c.cents, d.currency)} spent`;
          return (
            <button key={c.date} type="button" data-day={c.date} data-cents={c.cents} aria-label={label} title={label}
              aria-pressed={picked === c.date} disabled={c.cents === 0}
              onClick={() => onPick(c.date)}
              className={cn("relative grid h-8 place-items-center overflow-hidden rounded-md bg-muted transition-transform focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                c.cents > 0 && "press hover:scale-[1.06]", picked === c.date && "ring-2 ring-foreground", c.date === d.as_of && "outline outline-1 outline-offset-1 outline-foreground/40")}>
              <span aria-hidden="true" className="absolute inset-0 bg-primary" style={{ opacity: level }} />
              <span aria-hidden="true" className={cn("relative text-[10px] tnum", level > 0.55 ? "text-primary-foreground" : "text-muted-foreground")}>{Number(c.date.slice(8))}</span>
            </button>
          );
        })}
      </div>
    </section>
  );
}
