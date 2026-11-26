import { useState } from "react";
import { motion } from "motion/react";
import { SlidersHorizontal, Sparkles } from "lucide-react";
import type { Overview } from "@/api";
import { HoverArrow } from "@/components/motion";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { money } from "@/format";
import { cn } from "@/lib/utils";

const PRESETS = [
  { label: "Dinner out", dollars: 200 },
  { label: "Weekend trip", dollars: 750 },
  { label: "New phone", dollars: 1200 },
  { label: "Big buy", dollars: 3000 },
];

// Logarithmic slider mapping ($50 to $15,000) so small and large purchases both feel precise.
const MIN_LOG = Math.log(50);
const MAX_LOG = Math.log(15000);
const toSlider = (dollars: number) => {
  const clamped = Math.max(50, Math.min(15000, dollars || 50));
  return Math.round(((Math.log(clamped) - MIN_LOG) / (MAX_LOG - MIN_LOG)) * 1000);
};
const fromSlider = (pos: number) => {
  const raw = Math.exp(MIN_LOG + (pos / 1000) * (MAX_LOG - MIN_LOG));
  const step = raw < 500 ? 10 : raw < 2000 ? 50 : 100;
  return Math.round(raw / step) * step;
};

/** Zero-latency interactive "Before you buy" simulator right on Overview — uses the exact same rules as advisor.py. */
export default function WhatIfBar({ d, due, onAsk }: { d: Overview; due: number; onAsk: (q: string) => void }) {
  const [dollars, setDollars] = useState<number>(600);
  const [draft, setDraft] = useState<string>("600");
  const cur = d.currency;
  const prof = d.review?.profile;
  const cash = d.cash.available_cents;
  const safe = Math.max(0, cash - due);
  const amount = Math.max(0, Math.round(dollars * 100));
  const essentials = prof?.essentials_cents ?? 0;
  const surplus = prof?.surplus_cents ?? 0;
  const cushionBefore = essentials > 0 ? +(cash / essentials).toFixed(1) : null;
  const cushionAfter = essentials > 0 ? +Math.max(0, (cash - amount) / essentials).toFixed(1) : null;
  const share = surplus > 0 ? Math.round((amount / surplus) * 100) : null;
  const safeAfter = cash - due - amount;

  let verdict: string, tone: string, barTone: string, note: string;
  if (amount === 0) {
    verdict = "Enter an amount"; tone = "bg-muted text-muted-foreground"; barTone = "bg-emerald-500";
    note = "Slide or type a purchase price to test how it hits your safe-to-spend cash and cushion.";
  } else if (amount > cash) {
    verdict = "Not right now"; tone = "bg-rose-50 text-rose-700 dark:bg-rose-400/15 dark:text-rose-300"; barTone = "bg-rose-500";
    note = `Exceeds your ${money(cash, cur)} spendable cash by ${money(amount - cash, cur)}.`;
  } else if (amount > safe) {
    verdict = "Tight"; tone = "bg-amber-50 text-amber-800 dark:bg-amber-400/15 dark:text-amber-300"; barTone = "bg-amber-500";
    note = `Leaves ${money(cash - amount, cur)}, short of the ${money(due, cur)} in bills due in the next 30 days.`;
  } else if ((cushionAfter !== null && cushionAfter < 3) || (surplus <= 0 && amount > (prof?.flexible_cents ?? 0) * 0.25)) {
    verdict = "It's a stretch"; tone = "bg-amber-50 text-amber-800 dark:bg-amber-400/15 dark:text-amber-300"; barTone = "bg-amber-500";
    note = cushionAfter !== null
      ? `Brings your cash cushion to ${cushionAfter} months of essentials (under the 3-month floor).`
      : "Comes directly out of savings because recent spending outpaced income.";
  } else if (share !== null && share > 60) {
    verdict = "Yes, big one"; tone = "bg-sky-50 text-sky-800 dark:bg-sky-400/15 dark:text-sky-300"; barTone = "bg-sky-500";
    note = `Uses ${share}% of a typical month's leftover (${money(surplus, cur)}/mo)${prof?.irregular ? " — worth timing after a deposit lands." : "."}`;
  } else if (share !== null && share <= 10) {
    verdict = "Comfortably"; tone = "bg-emerald-50 text-emerald-700 dark:bg-emerald-400/15 dark:text-emerald-300"; barTone = "bg-emerald-500";
    note = `Only ${share}% of your usual monthly leftover, leaving ${money(safeAfter, cur)} safe to spend.`;
  } else {
    verdict = "Yes"; tone = "bg-emerald-50 text-emerald-700 dark:bg-emerald-400/15 dark:text-emerald-300"; barTone = "bg-emerald-500";
    note = share !== null
      ? `Uses ${share}% of your usual monthly leftover; ${money(safeAfter, cur)} remains free after 30-day bills.`
      : `Leaves ${money(safeAfter, cur)} free after the next 30 days of bills.`;
  }

  const pick = (v: number) => { setDollars(v); setDraft(String(v)); };
  const gaugeMax = 12;
  const pctAfter = cushionAfter !== null ? Math.min(100, (cushionAfter / gaugeMax) * 100) : 0;
  const pctBefore = cushionBefore !== null ? Math.min(100, (cushionBefore / gaugeMax) * 100) : 0;

  return (
    <section aria-label="Before you buy simulator" className="overflow-hidden rounded-2xl border bg-card">
      <div className="grid gap-6 p-5 sm:p-6 lg:grid-cols-[1.1fr_1fr] lg:items-center">
        <div>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="flex items-center gap-1.5 text-xs font-medium uppercase tracking-[0.14em] text-muted-foreground">
              <SlidersHorizontal className="size-3.5 text-brand" />Before you buy
            </p>
            <Badge variant="secondary" className={cn("rounded-full px-2.5 py-0.5 text-xs font-semibold", tone)}>{verdict}</Badge>
          </div>
          <div className="mt-3 flex items-baseline gap-2">
            <span className="font-display text-3xl text-muted-foreground">{cur === "CAD" ? "C$" : "$"}</span>
            <input
              type="text"
              inputMode="numeric"
              aria-label="Purchase amount to test"
              value={draft}
              size={Math.max(3, draft.length)}
              onChange={(e) => {
                const digits = e.target.value.replace(/[^0-9]/g, "").slice(0, 6);
                setDraft(digits);
                setDollars(Number(digits || 0));
              }}
              onBlur={() => setDraft(String(dollars))}
              className="figure w-auto min-w-16 max-w-44 bg-transparent text-[44px] leading-none text-foreground outline-none focus-visible:rounded focus-visible:ring-2 focus-visible:ring-ring"
            />
            <span className="text-sm text-muted-foreground">one-time purchase</span>
          </div>
          <input
            type="range"
            min={0}
            max={1000}
            value={toSlider(dollars)}
            aria-label="Slide to test purchase size"
            onChange={(e) => pick(fromSlider(Number(e.target.value)))}
            className="mt-4 h-1.5 w-full cursor-pointer appearance-none rounded-full bg-muted accent-emerald-500"
          />
          <div className="mt-3 flex flex-wrap gap-1.5">
            {PRESETS.map((p) => (
              <button
                key={p.label}
                type="button"
                onClick={() => pick(p.dollars)}
                className={cn(
                  "rounded-full border px-2.5 py-1 text-xs transition-colors",
                  dollars === p.dollars
                    ? "border-foreground/30 bg-foreground text-background dark:border-emerald-400 dark:bg-emerald-400 dark:text-[#061523]"
                    : "bg-background text-muted-foreground hover:text-foreground",
                )}
              >
                {p.label} · {money(p.dollars * 100, cur)}
              </button>
            ))}
          </div>
        </div>

        <div className="flex flex-col justify-between gap-4 rounded-xl bg-muted/45 p-4 sm:p-5">
          <p className="text-sm leading-relaxed text-foreground/90">{note}</p>
          <div className="grid grid-cols-3 gap-3 border-t pt-3.5 text-xs">
            <div>
              <p className="text-muted-foreground">Safe left</p>
              <p className={cn("tnum mt-0.5 text-sm font-semibold", safeAfter < 0 ? "text-destructive" : "text-foreground")}>
                {safeAfter < 0 ? "−" : ""}{money(Math.abs(safeAfter), cur)}
              </p>
            </div>
            <div>
              <p className="text-muted-foreground">Of leftover</p>
              <p className="tnum mt-0.5 text-sm font-semibold">{share !== null ? `${share}%` : "—"}</p>
            </div>
            <div>
              <p className="text-muted-foreground">Cushion</p>
              <p className="tnum mt-0.5 text-sm font-semibold">
                {cushionBefore !== null && cushionAfter !== null ? `${cushionBefore} → ${cushionAfter} mo` : "—"}
              </p>
            </div>
          </div>
          {cushionBefore !== null && cushionAfter !== null && (
            <div>
              <div className="relative h-2 rounded-full bg-background">
                <motion.div
                  animate={{ width: `${pctAfter}%` }}
                  transition={{ duration: 0.35, ease: [0.25, 1, 0.5, 1] }}
                  className={cn("h-full rounded-full", barTone)}
                />
                {pctBefore > pctAfter && (
                  <span
                    className="absolute top-0 h-full rounded-r-full bg-foreground/15"
                    style={{ left: `${pctAfter}%`, width: `${pctBefore - pctAfter}%` }}
                  />
                )}
                <span className="absolute -top-0.5 h-3 w-px bg-foreground/30" style={{ left: "25%" }} title="3 months minimum" />
                <span className="absolute -top-0.5 h-3 w-px bg-foreground/30" style={{ left: "50%" }} title="6 months solid" />
              </div>
              <div className="relative mt-1 flex justify-between text-[10px] text-muted-foreground">
                <span>0</span>
                <span>3 mo min</span>
                <span>6 mo solid</span>
                <span>12+ mo</span>
              </div>
            </div>
          )}
          {dollars > 0 && (
            <Button
              size="sm"
              variant="outline"
              className="w-full rounded-full bg-background"
              onClick={() => onAsk(`Can I afford a ${money(amount, cur)} purchase right now?`)}
            >
              <Sparkles className="size-3.5 text-emerald-500" />Get full Ask breakdown for {money(amount, cur)} <HoverArrow />
            </Button>
          )}
        </div>
      </div>
    </section>
  );
}
