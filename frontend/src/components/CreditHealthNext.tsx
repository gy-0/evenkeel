import { CalendarCheck2, CreditCard, Gauge as GaugeIcon, Info, Landmark, Percent, Wifi, type LucideIcon } from "lucide-react";
import type { CreditHealth as Credit, Overview } from "@/api";
import { BlurFade } from "@/components/fx/BlurFade";
import { BorderBeam } from "@/components/fx/BorderBeam";
import { Gauge } from "@/components/fx/Gauge";
import { Ring } from "@/components/fx/Ring";
import { money } from "@/format";
import { cn } from "@/lib/utils";

/**
 * The redesigned credit check-up (preview, ?design=next). Same numbers and advice as the current page, all from the
 * server's check-up: a gauge for how much of the card limits is in use, a tile per factor, steps to take, and each
 * card drawn as a card. Nothing here is a score.
 */

const pct = (u: number) => `${Math.round(u * 100)}%`;
const worth = (cents: number | null, limit: number | null) => !!cents && cents >= Math.max(500, Math.floor((limit ?? 0) / 100));
const EMERALD = "#10b981", SKY = "#38bdf8", AMBER = "#f59e0b", ROSE = "#f43f5e";
const ZONES = [{ to: 0.1, color: EMERALD }, { to: 0.3, color: SKY }, { to: 0.5, color: AMBER }, { to: 1.0001, color: ROSE }];
const zoneColor = (u: number) => (ZONES.find((z) => u < z.to) ?? ZONES[3]).color;

const FACTOR_ICON: Record<string, LucideIcon> = { utilization: GaugeIcon, interest: Percent, payments: CalendarCheck2, overdraft: Landmark, no_card: CreditCard };
const STATUS = {
  good: { tile: "bg-emerald-500/10 text-emerald-600 dark:text-emerald-400", pill: "bg-emerald-500/10 text-emerald-700 dark:text-emerald-300", bar: "bg-emerald-500", en: "On track", zh: "保持得好" },
  watch: { tile: "bg-sky-500/10 text-sky-600 dark:text-sky-400", pill: "bg-sky-500/10 text-sky-700 dark:text-sky-300", bar: "bg-sky-500", en: "Keep an eye", zh: "留意" },
  act: { tile: "bg-amber-500/10 text-amber-600 dark:text-amber-400", pill: "bg-amber-500/15 text-amber-800 dark:text-amber-300", bar: "bg-amber-500", en: "Needs action", zh: "需要处理" },
} as const;

/** Card faces: a calm gradient picked from the card's name, so each card keeps its colour. */
const FACES = [
  "from-[#1e3a8a] via-[#1d4ed8] to-[#0ea5e9]",
  "from-[#064e3b] via-[#047857] to-[#10b981]",
  "from-[#3b0764] via-[#6d28d9] to-[#a855f7]",
  "from-[#0f172a] via-[#1e293b] to-[#475569]",
  "from-[#7c2d12] via-[#c2410c] to-[#f59e0b]",
  "from-[#831843] via-[#be185d] to-[#f472b6]",
];
const face = (s: string) => FACES[[...s].reduce((h, ch) => (h * 31 + ch.charCodeAt(0)) >>> 0, 7) % FACES.length];

function utilLabel(u: number, zh: boolean) {
  if (u < 0.1) return zh ? "非常好" : "Excellent";
  if (u < 0.3) return zh ? "良好" : "Good";
  if (u < 0.5) return zh ? "偏高" : "High";
  return zh ? "很高" : "Very high";
}

export default function CreditHealthNext({ d, zh, onAsk }: { d: Overview; zh: boolean; onAsk: (q: string) => void }) {
  const c: Credit | undefined = d.credit;
  const cur = d.currency;
  if (!c) return null;
  const L = (en: string, cn_: string) => (zh ? cn_ : en);
  const good = c.factors.filter((f) => f.status === "good").length;
  return (
    <div className="max-w-4xl space-y-6" data-testid="credit-health" data-design="next">
      {/* Hero: how much of the card limits is in use */}
      {c.utilization !== null ? (
        <BlurFade>
          <section aria-label={L("Card limits used", "信用卡额度使用率")}
            className="relative overflow-hidden rounded-[28px] bg-[#0a2540] px-6 pb-6 pt-7 text-white shadow-[0_20px_50px_-20px_rgba(10,37,64,0.55)] ring-1 ring-white/10 sm:px-10 sm:pt-9">
            <div aria-hidden="true" className="pointer-events-none absolute -left-24 -top-24 size-72 rounded-full bg-emerald-400/25 blur-3xl" />
            <div aria-hidden="true" className="pointer-events-none absolute -bottom-28 -right-16 size-80 rounded-full bg-indigo-500/25 blur-3xl" />
            <div aria-hidden="true" className="pointer-events-none absolute inset-0 opacity-[0.07] [background-image:radial-gradient(#fff_1px,transparent_1px)] [background-size:16px_16px]" />
            <BorderBeam duration={9} from="#34d399" to="#60a5fa" />
            <div className="relative grid items-center gap-6 sm:grid-cols-[1fr_minmax(0,300px)]">
              <div className="order-2 sm:order-1">
                <span className="inline-flex items-center gap-1.5 rounded-full bg-white/10 px-2.5 py-1 text-xs font-medium text-white/80 ring-1 ring-white/15">
                  <span className="size-1.5 rounded-full" style={{ background: zoneColor(c.utilization) }} />{utilLabel(c.utilization, zh)}
                </span>
                <h2 className="mt-3 text-[15px] font-medium text-white/70">{L("Card limits used", "信用卡额度用了")}</h2>
                <p className="mt-1 text-sm leading-relaxed text-white/70">
                  {zh ? <><b className="font-semibold text-white">{money(c.total_balance_cents, cur)}</b> 欠款，总额度 <b className="font-semibold text-white">{money(c.total_limit_cents, cur)}</b></>
                    : <><b className="font-semibold text-white">{money(c.total_balance_cents, cur)}</b> owed on <b className="font-semibold text-white">{money(c.total_limit_cents, cur)}</b> of limits</>}
                </p>
                <ul className="mt-5 grid max-w-sm grid-cols-3 gap-2 text-[11px] text-white/60">
                  {[["0–10%", L("Best", "最好"), EMERALD], ["10–30%", L("Fine", "还行"), SKY], ["30%+", L("Weighs on a score", "拉低信用分"), AMBER]].map(([r, t, col]) => (
                    <li key={r} className="rounded-xl bg-white/[0.06] px-2.5 py-2 ring-1 ring-white/10">
                      <span className="flex items-center gap-1.5 font-semibold text-white/85"><span className="size-1.5 rounded-full" style={{ background: col }} />{r}</span>
                      <span className="mt-0.5 block leading-snug">{t}</span>
                    </li>
                  ))}
                </ul>
              </div>
              <div className="relative order-1 mx-auto w-full max-w-[300px] text-white/70 sm:order-2">
                <Gauge value={c.utilization} zones={ZONES} marks={[0.1, 0.3]} />
                <div className="absolute inset-x-0 bottom-0 text-center">
                  <p className="figure text-[56px] leading-none text-white" data-testid="credit-utilization">{pct(c.utilization)}</p>
                  <p className="mt-1 text-xs text-white/60">{L("of your limits", "的额度")}</p>
                </div>
              </div>
            </div>
          </section>
        </BlurFade>
      ) : null}

      {/* What to do next */}
      {c.actions.length > 0 && (
        <BlurFade delay={0.06}>
          <section className="rounded-3xl bg-card p-5 shadow-[0_1px_2px_rgba(10,37,64,0.06),0_8px_24px_-12px_rgba(10,37,64,0.12)] ring-1 ring-border sm:p-6">
            <h2 className="text-base font-semibold">{L("What to do next", "下一步怎么做")}</h2>
            <ol className="relative mt-4 space-y-4 before:absolute before:bottom-3 before:left-[13px] before:top-3 before:w-px before:bg-border">
              {c.actions.map((a, i) => (
                <li key={i} className="relative flex gap-3.5">
                  <span className="relative z-10 grid size-7 shrink-0 place-items-center rounded-full bg-gradient-to-br from-emerald-400 to-teal-600 text-xs font-semibold text-white shadow-sm ring-4 ring-card">{i + 1}</span>
                  <span className="pt-1 text-sm leading-relaxed">{zh ? a.text_zh : a.text}</span>
                </li>
              ))}
            </ol>
          </section>
        </BlurFade>
      )}

      {/* The check-up: one tile per factor */}
      <BlurFade delay={0.1}>
        <section>
          <div className="mb-3 flex items-end justify-between gap-3">
            <div>
              <h2 className="text-base font-semibold">{L("Your check-up", "体检结果")}</h2>
              <p className="mt-0.5 text-sm text-muted-foreground">{zh ? `${c.factors.length} 项里有 ${good} 项状态良好` : `${good} of ${c.factors.length} in good shape`}</p>
            </div>
            <div className="flex gap-1" aria-hidden="true">
              {c.factors.map((f) => <span key={f.id} className={cn("h-6 w-1.5 rounded-full", STATUS[f.status as keyof typeof STATUS].bar)} />)}
            </div>
          </div>
          <ul className={cn("grid gap-3 sm:grid-cols-2", c.factors.length % 3 === 0 && "lg:grid-cols-3")}>
            {c.factors.map((f, i) => {
              const s = STATUS[f.status as keyof typeof STATUS];
              const Icon = FACTOR_ICON[f.id] ?? CreditCard;
              return (
                <BlurFade key={f.id} delay={0.12 + i * 0.05} className="h-full">
                  <li className="flex h-full gap-4 rounded-3xl bg-card p-4 shadow-[0_1px_2px_rgba(10,37,64,0.06),0_8px_24px_-12px_rgba(10,37,64,0.12)] ring-1 ring-border transition-shadow hover:shadow-[0_1px_2px_rgba(10,37,64,0.06),0_16px_32px_-12px_rgba(10,37,64,0.2)] sm:flex-col sm:p-5" data-status={f.status}>
                    <div className="flex shrink-0 items-start justify-between gap-3">
                      <span className={cn("grid size-11 place-items-center rounded-2xl", s.tile)}><Icon className="size-5" strokeWidth={2} /></span>
                      <span className={cn("hidden rounded-full px-2.5 py-1 text-[11px] font-semibold sm:inline", s.pill)}>{zh ? s.zh : s.en}</span>
                    </div>
                    <div className="min-w-0">
                      <span className={cn("mb-1.5 inline-block rounded-full px-2 py-0.5 text-[11px] font-semibold sm:hidden", s.pill)}>{zh ? s.zh : s.en}</span>
                      <p className="text-[15px] font-semibold leading-snug">{zh ? f.title_zh : f.title}</p>
                      <p className="mt-1 text-sm leading-relaxed text-muted-foreground">{zh ? f.detail_zh : f.detail}</p>
                    </div>
                  </li>
                </BlurFade>
              );
            })}
          </ul>
        </section>
      </BlurFade>

      {/* Card by card, drawn as cards */}
      {c.cards.length > 0 && (
        <BlurFade delay={0.16}>
          <section>
            <h2 className="mb-3 text-base font-semibold">{L("Card by card", "逐张信用卡")}</h2>
            <ul className="-mx-4 flex snap-x snap-mandatory gap-4 overflow-x-auto px-4 pb-2 [scrollbar-width:none] sm:mx-0 sm:grid sm:grid-cols-[repeat(auto-fill,minmax(280px,1fr))] sm:overflow-visible sm:px-0 lg:grid-cols-[repeat(auto-fill,minmax(280px,340px))] [&::-webkit-scrollbar]:hidden">
              {c.cards.map((r) => {
                const col = r.utilization !== null ? zoneColor(r.utilization) : "#94a3b8";
                const tip = r.status === "high" && worth(r.pay_to_fair_cents, r.limit_cents) ? (zh ? `再还 ${money(r.pay_to_fair_cents ?? 0, cur)} 降到 30% 以下` : `Pay ${money(r.pay_to_fair_cents ?? 0, cur)} to get under 30%`)
                  : r.status === "fair" && worth(r.pay_to_good_cents, r.limit_cents) ? (zh ? `再还 ${money(r.pay_to_good_cents ?? 0, cur)} 降到 10% 以下` : `Pay ${money(r.pay_to_good_cents ?? 0, cur)} to get under 10%`)
                  : r.utilization !== null ? (r.utilization < 0.1 ? L("In the best range", "在最好的区间") : L("Under 30%, fine", "低于 30%，没问题")) : L("The bank didn't share this card's limit.", "银行没有提供这张卡的额度。");
                return (
                  <li key={r.id} className="w-[82%] shrink-0 snap-center sm:w-auto">
                    <div className={cn("relative aspect-[1.586] overflow-hidden rounded-[22px] bg-gradient-to-br p-5 text-white shadow-[0_18px_40px_-18px_rgba(10,37,64,0.6)] ring-1 ring-white/15", face(r.name))}>
                      <div aria-hidden="true" className="pointer-events-none absolute -right-10 -top-16 size-48 rounded-full bg-white/15 blur-2xl" />
                      <div aria-hidden="true" className="pointer-events-none absolute inset-0 bg-[linear-gradient(115deg,transparent_40%,rgba(255,255,255,0.12)_50%,transparent_60%)]" />
                      <div className="relative flex h-full flex-col">
                        <div className="flex items-start justify-between gap-3">
                          <span className="min-w-0 truncate text-sm font-semibold">{r.name}</span>
                          <Wifi className="size-4 shrink-0 rotate-90 opacity-80" aria-hidden="true" />
                        </div>
                        <span aria-hidden="true" className="mt-3 h-7 w-10 rounded-md bg-gradient-to-br from-amber-200 to-amber-400 opacity-90 shadow-inner" />
                        <div className="mt-auto flex items-end justify-between gap-3">
                          <div>
                            <p className="text-[11px] uppercase tracking-wide text-white/60" aria-hidden="true">{r.mask ? `•••• ${r.mask}` : ""}</p>
                            <p className="figure mt-0.5 text-[28px] leading-none">{money(r.balance_cents, cur)}</p>
                            <p className="mt-1 text-xs text-white/70">{r.limit_cents ? (zh ? `额度 ${money(r.limit_cents, cur)}` : `of ${money(r.limit_cents, cur)}`) : L("Limit not shared", "额度未提供")}</p>
                          </div>
                          {r.utilization !== null && <span className="rounded-full bg-black/20 p-1 backdrop-blur"><Ring value={r.utilization} color={col} size={46}><span className="text-white">{pct(r.utilization)}</span></Ring></span>}
                        </div>
                      </div>
                    </div>
                    <p className="mt-2.5 flex items-center gap-2 px-1 text-sm text-muted-foreground"><span className="size-2 shrink-0 rounded-full" style={{ background: col }} />{tip}</p>
                  </li>
                );
              })}
            </ul>
          </section>
        </BlurFade>
      )}

      <BlurFade delay={0.2}>
        <div className="flex gap-3 rounded-2xl bg-muted/60 p-4 text-xs leading-relaxed text-muted-foreground">
          <Info className="mt-0.5 size-4 shrink-0" />
          <p>{zh ? c.note_zh : c.note}</p>
        </div>
        <span className="ask-glow mt-5 inline-flex rounded-full">
          <button type="button" onClick={() => onAsk(zh ? "怎么提高我的信用分？" : "How do I improve my credit score?")}
            className="inline-flex h-11 items-center gap-2.5 rounded-full bg-background px-5 text-sm font-medium transition-transform active:scale-[0.98]">
            <span className="ai-orb size-5" aria-hidden="true" />{L("Ask about my credit", "用 Ask 问问我的信用")}
          </button>
        </span>
      </BlurFade>
    </div>
  );
}
