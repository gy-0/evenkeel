import { CalendarCheck2, CalendarClock, CreditCard, Nfc, Gauge as GaugeIcon, Info, Landmark, Percent, RotateCw, type LucideIcon } from "lucide-react";
import type { CreditHealth as Credit, Overview } from "@/api";
import { BlurFade } from "@/components/fx/BlurFade";
import { useState } from "react";
import { PerCardBars, UtilizationBar, utilTier, type UtilTier } from "@/components/UtilizationArc";
import { Odometer } from "@/components/motion";
import { Chip, TiltCard, type Finish } from "@/components/fx/TiltCard";
import { money } from "@/format";
import { cn } from "@/lib/utils";

/**
 * The credit check-up, in ink and paper: a quiet ink panel with one gauge, the
 * factors as calm cards where only a small dot carries status, and each card as a metal card you can tilt and turn
 * over. Same numbers and advice as the current page, all from the server's check-up. Nothing here is a score.
 */

const pct = (u: number) => `${Math.round(u * 100)}%`;
const worth = (cents: number | null, limit: number | null) => !!cents && cents >= Math.max(500, Math.floor((limit ?? 0) / 100));
const FACTOR_ICON: Record<string, LucideIcon> = { utilization: GaugeIcon, interest: Percent, payments: CalendarCheck2, overdraft: Landmark, no_card: CreditCard };
const STATUS = {
  good: { dot: "bg-[var(--positive)]", en: "On track", zh: "保持得好" },
  watch: { dot: "bg-[var(--warning)]", en: "Keep an eye", zh: "留意" },
  act: { dot: "bg-[var(--negative)]", en: "Needs action", zh: "需要处理" },
} as const;
/** Status in words: blue while the total sits in the ranges a score likes, amber then red as it weighs. */
const VERDICT_COLOR: Record<UtilTier, string> = { best: "var(--primary)", fine: "var(--primary)", high: "var(--warning)", severe: "var(--negative)" };
const BAND_WORDS: Record<UtilTier, [string, string]> = {
  best: ["Under 10%", "低于 10%"], fine: ["Under 30%", "低于 30%"], high: ["Over 30%", "超过 30%"], severe: ["Over 50%", "超过 50%"],
};

type CardRow = Credit["cards"][number];

/** One card, drawn as the card: the front carries its balance, the back its limit and the room left under 30%. */
function CardItem({ r, cur, zh, single }: { r: CardRow; cur: string; zh: boolean; single: boolean }) {
  const L = (en: string, cn_: string) => (zh ? cn_ : en);
  const fin: Finish = "sky";
  const tip = r.status === "high" && worth(r.pay_to_fair_cents, r.limit_cents) ? (zh ? `再还 ${money(r.pay_to_fair_cents ?? 0, cur)}，降到 30% 以下` : `Pay ${money(r.pay_to_fair_cents ?? 0, cur)} to get under 30%`)
    : r.status === "fair" && worth(r.pay_to_good_cents, r.limit_cents) ? (zh ? `再还 ${money(r.pay_to_good_cents ?? 0, cur)}，降到 10% 以下` : `Pay ${money(r.pay_to_good_cents ?? 0, cur)} to get under 10%`)
    : r.utilization !== null ? (r.utilization < 0.1 ? L("In the best range", "在最好的区间") : L("Under 30%, fine", "低于 30%，没问题")) : L("The bank didn't share this card's limit.", "银行没有提供这张卡的额度。");
  const front = (
    <div className="flex h-full flex-col">
      <div className="flex items-start justify-between gap-3">
        <span className="min-w-0 truncate text-[13px] font-semibold tracking-[0.01em] opacity-90">{r.name}</span>
        <Nfc className="size-5 shrink-0 opacity-60" strokeWidth={1.6} aria-hidden="true" />
      </div>
      <div className="mt-3"><Chip finish={fin} /></div>
      <div className="mt-auto flex items-end justify-between gap-3">
        <div>
          <p className="tnum text-[12px] tracking-[0.18em] opacity-60" aria-hidden="true">{r.mask ? `•••• ${r.mask}` : ""}</p>
          <p className="figure mt-1 text-[30px] leading-none">{money(r.balance_cents, cur)}</p>
        </div>
        {r.utilization !== null && <span className="tnum text-[12px] opacity-70">{pct(r.utilization)} {L("used", "已用")}</span>}
      </div>
    </div>
  );
  const back = (
    <div className="flex h-full flex-col text-[13px]">
      <div aria-hidden="true" className="-mx-5 -mt-1 h-9 bg-[#1c2b55]/80" />
      <dl className="mt-4 grid grid-cols-2 gap-x-4 gap-y-2.5">
        <div><dt className="opacity-60">{L("Balance", "欠款")}</dt><dd className="tnum font-semibold">{money(r.balance_cents, cur)}</dd></div>
        <div><dt className="opacity-60">{L("Limit", "额度")}</dt><dd className="tnum font-semibold">{r.limit_cents ? money(r.limit_cents, cur) : L("Not shared", "未提供")}</dd></div>
        {r.utilization !== null && <div><dt className="opacity-60">{L("Used", "使用率")}</dt><dd className="tnum font-semibold">{pct(r.utilization)}</dd></div>}
        {r.utilization !== null && r.limit_cents ? <div><dt className="opacity-60">{L("Room under 30%", "30% 以内还能用")}</dt><dd className="tnum font-semibold">{money(Math.max(0, Math.floor(r.limit_cents * 0.3) - r.balance_cents), cur)}</dd></div> : null}
      </dl>
      <p className="mt-auto leading-snug opacity-80">{tip}</p>
    </div>
  );
  return (
    <li className={cn("shrink-0 snap-center [perspective:900px]", single ? "w-[78%] max-w-[320px]" : "w-[80%] sm:w-auto")}>
      <TiltCard finish={fin} front={front} back={back} className="credit-card-lean" label={zh ? `${r.name}，点击翻面查看详情` : `${r.name}. Tap to turn over for details`} />
      {!single && <p className="mt-3 px-1 text-sm text-muted-foreground">{tip}</p>}
    </li>
  );
}

/**
 * The pass for this screen: what to pay before the statement closes, as three real choices. Each choice is the
 * check-up's own totals: the balance down to 30% or 10% of the limits, or all of it, and what that leaves used.
 */
function PayPass({ c, d, cur, zh, onAsk }: { c: Credit; d: Overview; cur: string; zh: boolean; onAsk: (q: string) => void }) {
  const bal = c.total_balance_cents ?? 0, lim = c.total_limit_cents ?? 0, u = c.utilization ?? 0;
  const toFair = u >= 0.3 ? Math.max(0, bal - Math.round(lim * 0.3)) : 0;
  const toGood = u >= 0.1 ? Math.max(0, bal - Math.round(lim * 0.1)) : 0;
  const options = [
    ...(toFair > 0 ? [{ id: "fair", en: "To 30%", zh: "到 30%", cents: toFair }] : []),
    ...(toGood > 0 ? [{ id: "good", en: "To 10%", zh: "到 10%", cents: toGood }] : []),
    { id: "full", en: "In full", zh: "全部还清", cents: bal },
  ];
  const [pick, setPick] = useState(toGood > 0 ? "good" : options[0].id);
  if (bal <= 0 || lim <= 0) return null;
  const o = options.find((x) => x.id === pick) ?? options[0];
  const left = bal - o.cents;
  const title = o.id === "full"
    ? (zh ? <>还 <span className="tnum">{money(o.cents, cur)}</span>，全部还清</> : <>Pay <span className="tnum">{money(o.cents, cur)}</span> to clear every card</>)
    : (zh ? <>再还 <span className="tnum">{money(o.cents, cur)}</span>，降到 {o.id === "good" ? "10%" : "30%"}</> : <>Pay <span className="tnum">{money(o.cents, cur)}</span> to reach {o.id === "good" ? "10%" : "30%"}</>);
  // Where the payment would come from: the checking account holding the most cash, and what it keeps afterwards
  // (the lower of available and balance, as everywhere cash is counted, so an overdraft line never counts).
  const usable = (a: Overview["accounts"][number]) => Math.min(a.balance_cents ?? 0, a.available_cents ?? a.balance_cents ?? 0);
  const from = d.accounts.filter((a) => a.group === "cash" && a.balance_cents !== null && (!a.currency || a.currency === cur))
    .sort((x, y) => Number(y.subtype === "checking") - Number(x.subtype === "checking") || usable(y) - usable(x))[0];
  const ask = zh ? `这个月要不要在信用卡上还 ${money(o.cents, cur)}？` : `Should I pay ${money(o.cents, cur)} on my cards before the statement closes?`;
  return (
    <div className="pass-card mt-4 px-5 pb-4 pt-5 sm:px-7" data-testid="credit-pass">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="pass-label flex items-center gap-2 text-[12px]">
            <CalendarClock className="size-3.5 shrink-0" aria-hidden="true" />{zh ? "账单日之前" : "Before the statement closes"}
            {u < 0.1 && <span className="rounded-full bg-white/45 px-2 py-px text-[11px] font-medium text-primary">{zh ? "已在最佳区间" : "In the best range"}</span>}
          </p>
          <h3 className="mt-1.5 text-[21px] leading-snug" data-testid={pick === "good" ? "util-target-label" : undefined} aria-live="polite">{title}</h3>
          <p className="pass-label tnum mt-0.5 text-[12.5px]">
            {zh ? `之后卡上还剩 ${money(left, cur)}，用了 ${pct(left / lim)}` : `Leaves ${money(left, cur)} on the cards · ${pct(left / lim)} used`}
          </p>
        </div>
        <button type="button" onClick={() => onAsk(ask)} aria-label={zh ? `问 Ask：${ask}` : `Ask: ${ask}`} data-testid="credit-pass-ask"
          className="pass-glass press grid size-10 shrink-0 place-items-center rounded-full"><span className="ai-orb size-[18px]" aria-hidden="true" /></button>
      </div>
      <div role="radiogroup" aria-label={zh ? "还多少" : "How much to pay"} className="pass-seg tnum mt-4 grid gap-0.5 rounded-2xl p-1" style={{ gridTemplateColumns: `repeat(${options.length}, minmax(0, 1fr))` }}>
        {options.map((x) => (
          <button key={x.id} type="button" role="radio" aria-checked={x.id === o.id} onClick={() => setPick(x.id)}
            className="press rounded-xl px-1 py-2 text-center text-[12.5px] transition-[background-color,color,box-shadow] duration-200 data-[on=true]:bg-card data-[on=true]:text-primary data-[on=true]:shadow-[0_6px_14px_-8px_rgba(30,50,100,0.45)]" data-on={x.id === o.id}>
            {zh ? x.zh : x.en}<small className="block text-[11px] opacity-70">{money(x.cents, cur)}</small>
          </button>
        ))}
      </div>
      {from && (
        <>
          <div className="pass-perf -mx-5 mt-4 sm:-mx-7" aria-hidden="true" />
          <div className="mt-3 flex items-center justify-between gap-3 text-[12.5px]" data-testid="credit-pass-from">
            <span className="inline-flex min-w-0 items-center gap-1.5"><Landmark className="size-3.5 shrink-0" aria-hidden="true" />
              <span className="truncate">{zh ? "从" : "From"} {from.name}{from.mask ? <span className="tnum"> ·· {from.mask}</span> : null}</span></span>
            <span className="pass-label tnum shrink-0">{zh ? `还完剩 ${money(usable(from) - o.cents, cur)}` : `${money(usable(from) - o.cents, cur)} left after`}</span>
          </div>
        </>
      )}
    </div>
  );
}

function utilLabel(u: number, zh: boolean) {
  if (u < 0.1) return zh ? "非常好" : "Excellent";
  if (u < 0.3) return zh ? "良好" : "Good";
  if (u < 0.5) return zh ? "偏高" : "High";
  return zh ? "很高" : "Very high";
}

export default function CreditHealth({ d, zh, onAsk }: {
  d: Overview; zh: boolean; onAsk: (q: string) => void;
}) {
  const c: Credit | undefined = d.credit;
  const cur = d.currency;
  if (!c) return null;
  const L = (en: string, cn_: string) => (zh ? cn_ : en);
  // The hero already reads out card limits used, so the check-up lists the other factors rather than repeating it.
  const factors = c.utilization !== null ? c.factors.filter((f) => f.id !== "utilization") : c.factors;
  const good = factors.filter((f) => f.status === "good").length;
  return (
    <div className="max-w-2xl space-y-8" data-testid="credit-health">
      {c.utilization !== null && (
        <BlurFade>
          <section aria-label={L("Card limits used", "信用卡额度使用率")} className="@container" data-testid="credit-hero">
            <div className="flex items-start justify-between gap-4">
              <div className="min-w-0">
                <p className="text-[13px] text-muted-foreground">{L("Card limits used", "信用卡额度用了")}</p>
                <span data-testid="credit-utilization" className="mt-1 block"><Odometer value={pct(c.utilization)} instant className="figure text-[64px] leading-none sm:text-[80px]" /></span>
                <p className="tnum mt-2 text-[13px] text-muted-foreground">
                  {zh ? <>总额度 {money(c.total_limit_cents, cur)}，已用 <span className="text-foreground">{money(c.total_balance_cents, cur)}</span></>
                    : <><span className="text-foreground">{money(c.total_balance_cents, cur)}</span> of {money(c.total_limit_cents, cur)} used</>}
                </p>
              </div>
              <div className="shrink-0 pt-6 text-right">
                <p className="text-[20px] leading-tight" style={{ color: VERDICT_COLOR[utilTier(c.utilization)] }} data-testid="credit-utilization-status">{utilLabel(c.utilization, zh)}</p>
                <p className="tnum mt-1 text-[13px] text-muted-foreground">{BAND_WORDS[utilTier(c.utilization)][zh ? 1 : 0]} · {zh ? `${c.cards.length} 张卡` : `${c.cards.length} ${c.cards.length === 1 ? "card" : "cards"}`}</p>
              </div>
            </div>
            {/* Where you stand, tagged the way the reference tags the chosen seat: the bar's own labels name the boundaries. */}
            <div className="relative mt-5 pb-8">
              <UtilizationBar value={c.utilization} label={L(`You are at ${pct(c.utilization)}`, `你在 ${pct(c.utilization)}`)} />
              <span data-testid="credit-you" className="tnum absolute bottom-0 inline-flex items-center gap-1.5 whitespace-nowrap rounded-lg bg-foreground px-2 py-1 text-[11px] font-medium text-background shadow-[0_6px_14px_-8px_rgba(20,30,60,0.6)]"
                style={{ left: `clamp(0px, calc(${Math.min(1, c.utilization) * 100}% - 2.25rem), calc(100% - 4.5rem))` }}>
                <span className="size-1.5 rounded-full" style={{ backgroundColor: VERDICT_COLOR[utilTier(c.utilization)] }} aria-hidden="true" />
                {L("You", "你")} {pct(c.utilization)}
              </span>
            </div>

            {c.cards.length > 0 && (
              <div className="mt-2" data-testid="credit-cards">
                <h2 className="sr-only">{L("Card by card", "逐张信用卡")}</h2>
                <div className="relative">
                  {/* the dashed orbit the mock draws around its card: the card is the subject of this screen */}
                  {c.cards.length === 1 && <div aria-hidden="true" className="credit-orbit pointer-events-none absolute left-1/2 top-1/2 size-[300px] -translate-x-1/2 -translate-y-1/2 rounded-full" />}
                  <ul className={cn("relative -mx-4 flex snap-x snap-mandatory gap-5 -mb-6 overflow-x-auto px-4 pb-14 pt-8 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden",
                    c.cards.length === 1 ? "justify-center" : "sm:mx-0 sm:grid sm:grid-cols-[repeat(auto-fill,minmax(280px,340px))] sm:justify-center sm:overflow-visible sm:px-0")}>
                    {c.cards.map((r) => <CardItem key={r.id} r={r} cur={cur} zh={zh} single={c.cards.length === 1} />)}
                  </ul>
                </div>
                <p className="relative -mt-2 flex items-center justify-center gap-1 text-[12px] text-muted-foreground"><RotateCw className="size-3" aria-hidden="true" />{L("Tap a card to turn it over", "点卡片可以翻面")}</p>
              </div>
            )}
            {c.cards.filter((r) => r.limit_cents && r.utilization !== null).length > 1 && (
              <div className="surface mt-2 px-5 py-5"><PerCardBars cards={c.cards} cur={cur} zh={zh} /></div>
            )}
            <PayPass c={c} d={d} cur={cur} zh={zh} onAsk={onAsk} />
          </section>
        </BlurFade>
      )}

      {c.actions.length > 0 && (c.cards.length > 1 || c.utilization === null) && (
        <BlurFade delay={0.05}>
          <section className="surface p-5 sm:p-6">
            <h2 className="text-[15px] font-semibold">{L("What to do next", "下一步怎么做")}</h2>
            <ol className="mt-4 space-y-3">
              {c.actions.map((a, i) => (
                <li key={i} className="flex gap-3.5 text-sm leading-relaxed">
                  <span className="tnum grid size-6 shrink-0 place-items-center rounded-full bg-foreground text-[11px] font-semibold text-background">{i + 1}</span>
                  <span className="pt-0.5">{zh ? a.text_zh : a.text}</span>
                </li>
              ))}
            </ol>
          </section>
        </BlurFade>
      )}

      {factors.length > 0 && <BlurFade delay={0.08}>
        <section>
          <div className="mb-3 flex items-baseline justify-between gap-3">
            <h2 className="text-[15px] font-semibold">{L("Your check-up", "体检结果")}</h2>
            <p className="text-[13px] text-muted-foreground">{zh ? `${factors.length} 项里有 ${good} 项状态良好` : `${good} of ${factors.length} in good shape`}</p>
          </div>
          <ul className="surface divide-y divide-border overflow-hidden">
            {factors.map((f) => {
              const s = STATUS[f.status as keyof typeof STATUS];
              const Icon = FACTOR_ICON[f.id] ?? CreditCard;
              return (
                <li key={f.id} className="flex gap-4 px-5 py-4" data-status={f.status}>
                  <span className="mt-0.5 grid size-9 shrink-0 place-items-center rounded-[10px] bg-muted text-foreground/75"><Icon className="size-[18px]" strokeWidth={1.75} /></span>
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
                      <p className="text-[15px] font-medium">{zh ? f.title_zh : f.title}</p>
                      <span className="inline-flex items-center gap-1.5 text-[12px] text-muted-foreground"><span className={cn("size-1.5 rounded-full", s.dot)} />{zh ? s.zh : s.en}</span>
                    </div>
                    <p className="mt-1 text-sm leading-relaxed text-muted-foreground">{zh ? f.detail_zh : f.detail}</p>
                  </div>
                </li>
              );
            })}
          </ul>
        </section>
      </BlurFade>}

      <BlurFade delay={0.16}>
        <div className="flex gap-3 border-t pt-5 text-[13px] leading-relaxed text-muted-foreground">
          <Info className="mt-0.5 size-4 shrink-0" />
          <p>{zh ? c.note_zh : c.note}</p>
        </div>
        <span className="ask-glow mt-6 inline-flex rounded-full">
          <button type="button" onClick={() => onAsk(zh ? "怎么提高我的信用分？" : "How do I improve my credit score?")}
            className="press inline-flex h-11 items-center gap-2.5 rounded-full bg-background px-5 text-sm font-medium">
            <span className="ai-orb size-5" aria-hidden="true" />{L("Ask about my credit", "用 Ask 问问我的信用")}
          </button>
        </span>
      </BlurFade>
    </div>
  );
}
