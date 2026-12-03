import { ArrowDownRight, CalendarCheck2, CreditCard, Nfc, Gauge as GaugeIcon, Info, Landmark, Percent, RotateCw, type LucideIcon } from "lucide-react";
import type { CreditHealth as Credit, Overview } from "@/api";
import { BlurFade } from "@/components/fx/BlurFade";
import { BAND_COLOR, PerCardBars, UtilizationBar, TIER_COLOR, utilTier } from "@/components/UtilizationArc";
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
const FINISHES: Finish[] = ["graphite", "titanium", "midnight", "champagne"];
const finishOf = (s: string) => FINISHES[[...s].reduce((h, ch) => (h * 31 + ch.charCodeAt(0)) >>> 0, 7) % FINISHES.length];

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
  const good = c.factors.filter((f) => f.status === "good").length;
  return (
    <div className="max-w-4xl space-y-8" data-testid="credit-health">
      {c.utilization !== null && (
        <BlurFade>
          <section aria-label={L("Card limits used", "信用卡额度使用率")} className="surface @container px-6 py-7 sm:px-8">
            <div className="flex flex-wrap items-end justify-between gap-x-6 gap-y-2">
              <div>
                <p className="text-[13px] text-muted-foreground">{L("Card limits used", "信用卡额度用了")}</p>
                <div className="mt-1.5 flex items-center gap-3">
                  <span data-testid="credit-utilization"><Odometer value={pct(c.utilization)} instant className="figure text-[56px] leading-none" /></span>
                  <span className="inline-flex items-center gap-1.5 rounded-full bg-muted px-2.5 py-1 text-[12px] font-medium" data-testid="credit-utilization-status">
                    <span className="size-1.5 rounded-full" style={{ backgroundColor: TIER_COLOR[utilTier(c.utilization)] }} aria-hidden />{utilLabel(c.utilization, zh)}
                  </span>
                </div>
              </div>
              <p className="tnum pb-1.5 text-[14px] text-muted-foreground">
                <span className="font-medium text-foreground">{money(c.total_balance_cents, cur)}</span> {L("of", "/")} {money(c.total_limit_cents, cur)} {L("in limits", "总额度")}
              </p>
            </div>
            <UtilizationBar value={c.utilization} label={L(`You are at ${pct(c.utilization)}`, `你在 ${pct(c.utilization)}`)} />
            <dl className="mt-4 grid grid-cols-2 gap-x-4 gap-y-3 text-[12px] @md:grid-cols-4" data-testid="utilization-legend">
              {([
                ["best", "0–10%", L("Best", "最好")],
                ["fine", "10–30%", L("Fine", "还行")],
                ["high", "30–50%", L("Weighs on a score", "拉低信用分")],
                ["severe", "50%+", L("Weighs heavily", "严重拉低")],
              ] as const).map(([tier, range, label]) => {
                const here = tier === utilTier(c.utilization!);
                return (
                  <div key={tier} className={cn("flex items-start gap-2", !here && "opacity-55")} data-tier={tier} data-current={here || undefined}>
                    <span className="mt-1 h-2 w-3 shrink-0 rounded-full" style={{ backgroundColor: BAND_COLOR[tier] }} aria-hidden />
                    <div>
                      <dt className={cn("tnum whitespace-nowrap", here ? "font-semibold" : "font-medium")}>{range}</dt>
                      <dd className="mt-0.5 leading-snug text-muted-foreground">{label}</dd>
                    </div>
                  </div>
                );
              })}
            </dl>
            {c.utilization >= 0.1 && !!c.total_limit_cents && Math.max(0, (c.total_balance_cents ?? 0) - Math.round((c.total_limit_cents ?? 0) * 0.1)) > 0 && (
              <p className="mt-5 flex items-center gap-2.5 rounded-xl bg-muted px-4 py-3 text-[13px]" data-testid="util-target-label">
                <ArrowDownRight className="size-4 shrink-0 text-muted-foreground" aria-hidden />
                <span>{zh ? <>再还 <b className="tnum font-semibold">{money(Math.max(0, (c.total_balance_cents ?? 0) - Math.round((c.total_limit_cents ?? 0) * 0.1)), cur)}</b>，总使用率就降到 10% 以下的最佳区间。</>
                  : <>Pay <b className="tnum font-semibold">{money(Math.max(0, (c.total_balance_cents ?? 0) - Math.round((c.total_limit_cents ?? 0) * 0.1)), cur)}</b> to bring the total under 10%, the best range.</>}</span>
              </p>
            )}
            <div className="mt-6 border-t pt-5">
              <PerCardBars cards={c.cards} cur={cur} zh={zh} />
            </div>
          </section>
        </BlurFade>
      )}

      {c.actions.length > 0 && (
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

      <BlurFade delay={0.08}>
        <section>
          <div className="mb-3 flex items-baseline justify-between gap-3">
            <h2 className="text-[15px] font-semibold">{L("Your check-up", "体检结果")}</h2>
            <p className="text-[13px] text-muted-foreground">{zh ? `${c.factors.length} 项里有 ${good} 项状态良好` : `${good} of ${c.factors.length} in good shape`}</p>
          </div>
          <ul className="surface divide-y divide-border overflow-hidden">
            {c.factors.map((f) => {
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
      </BlurFade>

      {c.cards.length > 0 && (
        <BlurFade delay={0.12}>
          <section>
            <div className="mb-3 flex items-baseline justify-between gap-3">
              <h2 className="text-[15px] font-semibold">{L("Card by card", "逐张信用卡")}</h2>
              <p className="inline-flex items-center gap-1 text-[12px] text-muted-foreground"><RotateCw className="size-3" />{L("Tap a card to turn it over", "点卡片可以翻面")}</p>
            </div>
            <ul className="-mx-4 -mb-8 flex snap-x snap-mandatory gap-5 overflow-x-auto px-4 pb-12 pt-2 [scrollbar-width:none] sm:mx-0 sm:grid sm:grid-cols-[repeat(auto-fill,minmax(280px,340px))] sm:overflow-visible sm:px-0 [&::-webkit-scrollbar]:hidden">
              {c.cards.map((r) => {
                const fin = finishOf(r.name);
                const tip = r.status === "high" && worth(r.pay_to_fair_cents, r.limit_cents) ? (zh ? `再还 ${money(r.pay_to_fair_cents ?? 0, cur)}，降到 30% 以下` : `Pay ${money(r.pay_to_fair_cents ?? 0, cur)} to get under 30%`)
                  : r.status === "fair" && worth(r.pay_to_good_cents, r.limit_cents) ? (zh ? `再还 ${money(r.pay_to_good_cents ?? 0, cur)}，降到 10% 以下` : `Pay ${money(r.pay_to_good_cents ?? 0, cur)} to get under 10%`)
                  : r.utilization !== null ? (r.utilization < 0.1 ? L("In the best range", "在最好的区间") : L("Under 30%, fine", "低于 30%，没问题")) : L("The bank didn't share this card's limit.", "银行没有提供这张卡的额度。");
                const front = (
                  <div className="flex h-full flex-col">
                    <div className="flex items-start justify-between gap-3">
                      <span className="min-w-0 truncate text-[13px] font-semibold tracking-[0.01em] opacity-90">{r.name}</span>
                      <Nfc className="size-5 shrink-0 opacity-60" strokeWidth={1.6} aria-hidden="true" />
                    </div>
                    <div className="mt-4"><Chip finish={fin} /></div>
                    <div className="mt-auto flex items-end justify-between gap-3">
                      <div>
                        <p className="tnum text-[12px] tracking-[0.18em] opacity-60" aria-hidden="true">{r.mask ? `•••• ${r.mask}` : ""}</p>
                        <p className="figure mt-1 text-[30px] leading-none [text-shadow:0_1px_0_rgba(255,255,255,0.15)]">{money(r.balance_cents, cur)}</p>
                      </div>
                      {r.utilization !== null && <span className="tnum text-[12px] opacity-70">{pct(r.utilization)} {L("used", "已用")}</span>}
                    </div>
                  </div>
                );
                const back = (
                  <div className="flex h-full flex-col text-[13px]">
                    <div aria-hidden="true" className="-mx-5 -mt-1 h-9 bg-black/70" />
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
                  <li key={r.id} className="w-[84%] shrink-0 snap-center sm:w-auto">
                    <TiltCard finish={fin} front={front} back={back} label={zh ? `${r.name}，点击翻面查看详情` : `${r.name}. Tap to turn over for details`} />
                    <p className="mt-3 px-1 text-sm text-muted-foreground">{tip}</p>
                  </li>
                );
              })}
            </ul>
          </section>
        </BlurFade>
      )}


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
