import { useState } from "react";
import { motion } from "motion/react";
import { SlidersHorizontal, Sparkles } from "lucide-react";
import type { Overview } from "@/api";
import { HoverArrow } from "@/components/motion";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { money } from "@/format";
import { useAppLang } from "@/i18n";
import { cn } from "@/lib/utils";

const PRESETS = [
  { label: "Dinner out", zh: "外出吃饭", dollars: 200 },
  { label: "Weekend trip", zh: "周末旅行", dollars: 750 },
  { label: "New phone", zh: "新手机", dollars: 1200 },
  { label: "Big buy", zh: "大件", dollars: 3000 },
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
  const zh = useAppLang()[0] === "zh";
  const L = (en: string, cn: string) => (zh ? cn : en);
  const [dollars, setDollars] = useState<number>(600);
  const [draft, setDraft] = useState<string>("600");
  const cur = d.currency;
  const prof = d.review?.profile;
  const cash = d.cash.available_cents;
  // The one "safe to spend" number comes from the backend (money.safe_to_spend); never recomputed here.
  const safeNum = d.cash.safe;
  const freeNow = safeNum?.cents ?? d.cash.free_cents ?? 0;
  const cushion = safeNum?.cushion_cents ?? d.cash.cushion_cents ?? 0;
  const cushionMonths = safeNum?.cushion_months ?? d.cash.cushion_months ?? 3;
  const setAside = safeNum ? safeNum.bills_cents + safeNum.tax_cents : due;  // bills (and tax) the number already holds back
  const taxHeld = (safeNum?.tax_cents ?? 0) > 0;
  const afterBills = freeNow + cushion;  // cash once bills and tax are set aside, before the cushion
  const amount = Math.max(0, Math.round(dollars * 100));
  const essentials = prof?.essentials_cents ?? 0;
  const surplus = prof?.surplus_cents ?? 0;
  const cushionBefore = essentials > 0 ? +(cash / essentials).toFixed(1) : null;
  const cushionAfter = essentials > 0 ? +Math.max(0, (cash - amount) / essentials).toFixed(1) : null;
  const share = surplus > 0 ? Math.round((amount / surplus) * 100) : null;
  const freeAfter = freeNow - amount;
  const dips = cushion > 0 && freeAfter < 0;
  const deficit = surplus <= 0 && amount > (prof?.flexible_cents ?? 0) * 0.25;

  let verdict: string, tone: string, barTone: string, note: string;
  const amber = "bg-amber-50 text-amber-800 dark:bg-amber-400/15 dark:text-amber-300", green = "bg-emerald-50 text-emerald-700 dark:bg-emerald-400/15 dark:text-emerald-300";
  const left = money(freeAfter, cur);
  if (amount === 0) {
    verdict = L("Enter an amount", "输入金额"); tone = "bg-muted text-muted-foreground"; barTone = "bg-emerald-500";
    note = L("Slide or type a price to see how it lands.", "拖动或输入价格，看看这笔钱的影响。");
  } else if (amount > cash) {
    verdict = L("Not right now", "现在不建议"); tone = "bg-rose-50 text-rose-700 dark:bg-rose-400/15 dark:text-rose-300"; barTone = "bg-rose-500";
    note = L(`That's ${money(amount - cash, cur)} more than the ${money(cash, cur)} in your accounts.`, `比你账上的 ${money(cash, cur)} 还多 ${money(amount - cash, cur)}。`);
  } else if (amount > Math.max(0, afterBills)) {
    verdict = L("Tight", "会很紧"); tone = amber; barTone = "bg-amber-500";
    note = L(`Leaves ${money(cash - amount, cur)}, short of the ${money(setAside, cur)} set aside for bills${taxHeld ? " and tax" : ""}.`,
      `买完只剩 ${money(cash - amount, cur)}，不够留给账单${taxHeld ? "和税" : ""}的 ${money(setAside, cur)}。`);
  } else if (dips || (cushionAfter !== null && cushionAfter < 3) || deficit) {
    verdict = L("It's a stretch", "有点吃力"); tone = amber; barTone = "bg-amber-500";
    // Say the reason that actually triggered, never a generic one.
    note = dips
      ? L(`Dips ${money(-freeAfter, cur)} into the ${cushionMonths}-month cushion (${money(cushion, cur)}) you keep after bills.`, `会动用付完账单后留着的 ${cushionMonths} 个月安全垫（${money(cushion, cur)}）中的 ${money(-freeAfter, cur)}。`)
      : cushionAfter !== null && cushionAfter < 3
        ? L(`Leaves ${cushionAfter} months of essentials in cash, under a three-month cushion.`, `买完现金只够 ${cushionAfter} 个月的必需开支，低于三个月的安全线。`)
        : L(`Lately you've spent ${money(-surplus, cur)} a month more than you earned, so this comes out of savings.`, `最近你每月比收入多花 ${money(-surplus, cur)}，这笔钱会直接动用存款。`);
  } else if (share !== null && share > 60) {
    verdict = L("Yes, big one", "可以，但金额不小"); tone = "bg-sky-50 text-sky-800 dark:bg-sky-400/15 dark:text-sky-300"; barTone = "bg-sky-500";
    note = L(`Uses ${share}% of a typical month's leftover (${money(surplus, cur)}/mo)${prof?.irregular ? ", worth timing after a deposit lands." : "."}`,
      `会用掉平时每月结余（${money(surplus, cur)}）的 ${share}%${prof?.irregular ? "，最好等下一笔收入到账再买。" : "。"}`);
  } else if (share !== null && share <= 10) {
    verdict = L("Comfortably", "轻松承担"); tone = green; barTone = "bg-emerald-500";
    note = L(`Only ${share}% of your usual monthly leftover, leaving ${left} free to spend.`, `只占平时每月结余的 ${share}%，买完还有 ${left} 可以放心花。`);
  } else {
    verdict = L("Yes", "可以"); tone = green; barTone = "bg-emerald-500";
    note = share !== null
      ? L(`Uses ${share}% of your usual monthly leftover; ${left} stays free to spend.`, `会用掉平时每月结余的 ${share}%，还有 ${left} 可以放心花。`)
      : L(`Leaves ${left} free to spend.`, `买完还有 ${left} 可以放心花。`);
  }

  const pick = (v: number) => { setDollars(v); setDraft(String(v)); };
  const gaugeMax = 12;
  const pctAfter = cushionAfter !== null ? Math.min(100, (cushionAfter / gaugeMax) * 100) : 0;
  const pctBefore = cushionBefore !== null ? Math.min(100, (cushionBefore / gaugeMax) * 100) : 0;

  return (
    <section aria-label={L("Before you buy simulator", "买之前算一算")} className="overflow-hidden rounded-2xl border bg-card">
      <div className="grid gap-6 p-5 sm:p-6 lg:grid-cols-[1.1fr_1fr] lg:items-center">
        <div>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="flex items-center gap-1.5 text-xs font-medium text-muted-foreground">
              <SlidersHorizontal className="size-3.5 text-brand" />{L("Before you buy", "买之前算一算")}
            </p>
            <Badge variant="secondary" className={cn("shrink-0 whitespace-nowrap rounded-full px-2.5 py-0.5 text-xs font-semibold", tone)}>{verdict}</Badge>
          </div>
          <div className="mt-3 flex items-baseline gap-2">
            <span className="font-display text-3xl text-muted-foreground">{cur === "CAD" ? "C$" : "$"}</span>
            <input
              type="text"
              inputMode="numeric"
              aria-label={L("Purchase amount to test", "要测算的金额")}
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
            <span className="text-sm text-muted-foreground">{L("one-time purchase", "一次性消费")}</span>
          </div>
          <input
            type="range"
            min={0}
            max={1000}
            value={toSlider(dollars)}
            aria-label={L("Slide to test purchase size", "拖动测算金额")}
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
                  "whitespace-nowrap rounded-full border px-2.5 py-1 text-xs transition-colors",
                  dollars === p.dollars
                    ? "border-foreground/30 bg-foreground text-background dark:border-emerald-400 dark:bg-emerald-400 dark:text-[#061523]"
                    : "bg-background text-muted-foreground hover:text-foreground",
                )}
              >
                {zh ? p.zh : p.label} · {money(p.dollars * 100, cur)}
              </button>
            ))}
          </div>
        </div>

        <div className="flex flex-col justify-between gap-4 rounded-xl bg-muted/45 p-4 sm:p-5">
          <p className="text-sm leading-relaxed text-foreground/90">{note}</p>
          <div className="grid grid-cols-3 gap-3 border-t pt-3.5 text-xs">
            <div>
              <p className="text-muted-foreground">{L("Free after", "买完可花")}</p>
              <p className={cn("tnum mt-0.5 text-sm font-semibold", freeAfter < 0 ? "text-amber-700 dark:text-amber-300" : "text-foreground")}>
                {freeAfter < 0 ? "−" : ""}{money(Math.abs(freeAfter), cur)}
              </p>
            </div>
            <div>
              <p className="text-muted-foreground">{L("Of leftover", "占月结余")}</p>
              <p className="tnum mt-0.5 text-sm font-semibold">{share !== null ? `${share}%` : "—"}</p>
            </div>
            <div>
              <p className="text-muted-foreground">{L("Cushion", "安全垫")}</p>
              <p className="tnum mt-0.5 text-sm font-semibold">
                {cushionBefore !== null && cushionAfter !== null ? `${cushionBefore} → ${cushionAfter} ${L("mo", "个月")}` : "—"}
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
                <span className="absolute -top-0.5 h-3 w-px bg-foreground/30" style={{ left: "25%" }} title={L("3 months minimum", "至少 3 个月")} />
                <span className="absolute -top-0.5 h-3 w-px bg-foreground/30" style={{ left: "50%" }} title={L("6 months solid", "6 个月更稳")} />
              </div>
              <div className="relative mt-1 h-4 text-[11px] text-muted-foreground">
                <span className="absolute left-0">0</span>
                <span className="absolute -translate-x-1/2" style={{ left: "25%" }}>{L("3 mo", "3 个月")}</span>
                <span className="absolute -translate-x-1/2" style={{ left: "50%" }}>{L("6 mo", "6 个月")}</span>
                <span className="absolute right-0">{L("12+ mo", "12+ 个月")}</span>
              </div>
            </div>
          )}
          {dollars > 0 && (
            <Button
              size="sm"
              variant="outline"
              className="w-full rounded-full bg-background"
              onClick={() => onAsk(zh ? `我现在买得起 ${money(amount, cur)} 的东西吗？` : `Can I afford a ${money(amount, cur)} purchase right now?`)}
            >
              <Sparkles className="size-3.5 text-emerald-500" />{L(`Get full Ask breakdown for ${money(amount, cur)}`, `让 Ask 详细分析这 ${money(amount, cur)}`)} <HoverArrow />
            </Button>
          )}
        </div>
      </div>
    </section>
  );
}
