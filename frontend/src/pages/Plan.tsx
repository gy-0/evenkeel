import { BRAND } from "@/brand";
import { goPlus } from "@/plus";
import { useEffect, useMemo, useState } from "react";
import { Compass, Landmark, Umbrella } from "lucide-react";
import { Button } from "@/components/ui/button";
import type { GoalSpec, Overview, SafeSettings, SafeToSpend } from "@/api";
import type { CardProfile } from "@/cards";
import ActionPlanCard from "@/components/ActionPlanCard";
import CardMoments from "@/components/CardMoments";
import CardPicks from "@/components/CardPicks";
import CreditHealth from "@/components/CreditHealth";
import TaxPackPanel from "@/components/TaxPackPanel";
import WealthOffersHub from "@/components/WealthOffersHub";
import { PLAN_VIEWS, PageHeader, PageHeaderOverride, SubNav, type PlanView, type Tab } from "@/components/AppShell";
import { LifeSandbox } from "@/pages/Planner";
import Goals from "@/components/Goals";
import PaneTabs, { PanePanel } from "@/components/PaneTabs";
import { setAsideParts } from "@/components/Today";
import { Odometer } from "@/components/motion";
import { day, money } from "@/format";
import { useLang } from "@/i18n";
import { planningAvailable } from "@/lib/balanceCoverage";
import { DEFAULT_TAX_RATE, safeHeading } from "@/safe";
import { cn } from "@/lib/utils";

const GOAL_CATS = new Set(["FOOD_AND_DRINK", "GENERAL_MERCHANDISE", "ENTERTAINMENT", "TRAVEL", "TRANSPORTATION", "PERSONAL_CARE"]);
function suggestGoals(d: Overview): GoalSpec[] {
  const existing = new Set((d.goals ?? []).map((g) => g.category));
  return d.spending.categories
    .filter((c) => GOAL_CATS.has(c.id) && !existing.has(c.id) && Math.max(c.prior_avg_cents, c.cents) >= 8_000)
    .slice(0, 3)
    .map((c) => {
      const base = c.prior_avg_cents > 0 ? c.prior_avg_cents : c.cents;
      // Round to a clean $25 or $50 cap near the user's usual spend.
      const step = base >= 30_000 ? 5_000 : 2_500;
      const cents = Math.max(5_000, Math.round(base / step) * step);
      return { kind: "cap", category: c.id, subcategory: null, cents, label: c.name };
    });
}

/** Each Plan view's own panes, one job each; the first is the default and has no hash. */
const PLAN_PANES: Record<PlanView, { id: string; en: string; zh: string }[]> = {
  now: [{ id: "moves", en: "Money moves", zh: "该做的事" }, { id: "cards", en: "Cards", zh: "信用卡" }],
  track: [{ id: "goals", en: "Goals", zh: "目标" }, { id: "credit", en: "Credit", zh: "信用" }],
  whatif: [{ id: "sandbox", en: "Life sandbox", zh: "人生沙盘" }, { id: "debt", en: "Debt & idle cash", zh: "还债与闲钱" }, { id: "assumptions", en: "Assumptions", zh: "假设" }],
};


/** Plan: what to keep aside (cushion and taxes), what to aim for (goals), and what to do next (debt, idle cash, every move). */
export default function Plan({ pane: asked, onPane, d, safe, settings, onSettings, view, onView, onGoal, onRemoveGoal, onAsk, onTab, onRecurring, onCategory, cardProfile, profileKey, onCardProfile, planner }: {
  pane: string | null; onPane: (pane: string | null) => void;
  d: Overview; safe: SafeToSpend | null; settings: SafeSettings; onSettings: (s: SafeSettings) => Promise<void> | void; view: PlanView; onView: (v: PlanView) => void;
  onGoal: (g: GoalSpec) => void; onRemoveGoal: (i: number) => void; onAsk: (q: string) => void; onTab: (t: Tab) => void;
  onRecurring?: (key: string) => void; onCategory?: (catName: string) => void; planner: React.ReactNode;
  cardProfile?: CardProfile; profileKey?: number; onCardProfile?: (p: CardProfile) => Promise<void> | void;
}) {
  const { zh } = useLang();
  const kicker = zh ? "规划" : "Plan";
  const item = PLAN_VIEWS.find((v) => v.id === view)!;
  const suggestions = useMemo(() => suggestGoals(d), [d]);
  const first = PLAN_PANES[view][0].id;
  const pane = PLAN_PANES[view].some((p) => p.id === asked) ? asked! : first;
  const setPane = (id: string) => onPane(id === first ? null : id);
  const picks = d.card_picks?.cards.length ?? 0;
  const badges: Record<string, string | null> = {
    moves: d.review?.actions?.items.length ? String(d.review.actions.items.length) : null,
    cards: picks ? String(picks) : null,
    goals: d.goals?.length ? String(d.goals.length) : null,
  };
  const tabs = (
    <PaneTabs label={zh ? `${item.zh}的部分` : `${item.label} sections`} testId="plan-panes" value={pane} onChange={setPane}
      panes={PLAN_PANES[view].map((p) => ({ id: p.id, label: zh ? p.zh : p.en, badge: badges[p.id] ?? null }))} />
  );
  const panel = (id: string, body: React.ReactNode) => pane === id && body;
  const order = PLAN_PANES[view].map((p) => p.id);
  return (
    <div>
      <SubNav label={zh ? "规划的分类" : "Plan sections"} items={PLAN_VIEWS} value={view} onChange={onView} />
      {/* The segmented control already names the view: its heading is for screen readers, so the tab row
          sits right under it instead of a second, larger copy of the same words. */}
      <PageHeaderOverride.Provider value={{ kicker, title: zh ? item.zh : item.label }}>
      <PanePanel value={view} order={PLAN_VIEWS.map((v) => v.id)} labelled={false}>
      {view === "now" && (
        <>
          {/* The answer-first landing: the year's impact is the hero, the ranked moves are the substance,
              and the card offers follow as the moves' most valuable destination — commercial content behind
              real data, never ahead of it. */}
          <PageHeader kicker={kicker} title={zh ? item.zh : item.label}
            description={zh ? "按一年能省下或多赚的钱排序，全部来自你的真实余额、利率和账单。点开任意一条，看它背后的数字。"
              : "Ranked by what each is worth in a year, using only your real balances, rates and bills. Open one to see the numbers behind it."} />
          {tabs}
          <PanePanel value={pane} order={order}>
          {panel("moves", <>
            <ActionPlanCard d={d} onTab={onTab} onAsk={onAsk} onRecurring={onRecurring} onCategory={onCategory} />
            {!d.review?.actions?.items.length && <p className="mb-8 text-sm text-muted-foreground">{zh ? "暂时没有值得做的调整。" : "No moves worth making right now."}</p>}
          </>)}
          {panel("cards", <div className="space-y-10">
            <CardMoments d={d} zh={zh} />
            <CardPicks d={d} zh={zh} cardProfile={cardProfile} profileKey={profileKey} onCardProfile={onCardProfile} />
            <WealthOffersHub d={d} zh={zh} />
          </div>)}
          </PanePanel>
        </>
      )}
      {view === "track" && (
        <>
          {/* The report card: are the month's caps holding, and what does the credit file look like —
              both are the same question, "how am I doing". */}
          <PageHeader kicker={kicker} title={zh ? item.zh : item.label}
            description={zh ? "目标进度和信用体检——这个月做得怎么样，一眼两清。" : "Goals and credit — the month's report card at a glance."} />
          {tabs}
          <PanePanel value={pane} order={order}>
          {panel("goals", <Goals goals={d.goals ?? []} suggestions={suggestions} cur={d.currency} onAdd={onGoal} onRemove={onRemoveGoal}
            onAsk={() => onAsk(zh ? "帮我给外出吃饭设一个每月上限" : "Help me set a monthly cap for eating out")} />)}
          {panel("credit", <CreditHealth d={d} zh={zh} onAsk={onAsk} />)}
          </PanePanel>
        </>
      )}
      {view === "whatif" && !planningAvailable(d) && <p className="py-5 text-sm text-muted-foreground">{zh ? "账户余额不全，暂时无法模拟现金规划。" : "Cash simulations need complete balances; some aren't available yet."}</p>}
      {view === "whatif" && safe && planningAvailable(d) && (
        <>
          {/* The future tense: the life sandbox first (answers before knobs), then the two payoff tools,
              and the cushion-and-tax assumptions at the bottom where settings belong — they are the baseline
              every simulation starts from. */}
          <PageHeader kicker={kicker} title={zh ? item.zh : item.label}
            description={zh ? "把一个人生决定摊开 24 个月看：换房、买车、休假、涨薪；再看看债怎么还最省。基于你真实的收支，不是拍脑袋的假设。"
              : "A life decision stretched over 24 months — the move, the car, the sabbatical — then the fastest way out of debt. Built on your real income and spending, not guesses."} />
          {tabs}
          <PanePanel value={pane} order={order}>
          {panel("sandbox", <WhatIf d={d} onAsk={onAsk} zh={zh} />)}
          {panel("debt", <PageHeaderOverride.Provider value={{ kicker, title: zh ? "还债与闲钱" : "Debt & idle cash",
              description: zh ? "闲在支票账户里的钱放到哪里更值，先还哪笔债最省利息。" : "Where idle checking cash earns more, and which debt to pay first to save the most interest." }}>
              {planner}
            </PageHeaderOverride.Provider>)}
          {panel("assumptions", <div className="space-y-10">
            <div>
              <h2 className="mb-1 type-h2">{zh ? "你的假设" : "Your assumptions"}</h2>
              <p className="mb-6 max-w-xl text-sm leading-6 text-muted-foreground">
                {zh ? "安全垫和自雇税是所有计算的基线。这里改了，“今天”的数字和沙盘模拟都会跟着变。" : "The cushion and self-employment tax are the baseline for every simulation here. Change them and Today changes too."}
              </p>
              <CushionTaxes d={d} safe={safe} settings={settings} onSettings={onSettings} zh={zh} />
            </div>
            <TaxPackPanel d={d} zh={zh} onAsk={onAsk} />
          </div>)}
          </PanePanel>
        </>
      )}
      </PanePanel>
      </PageHeaderOverride.Provider>
    </div>
  );
}

/** The cushion slider and the "I pay my own taxes" switch, beside the live formula they change. */
function CushionTaxes({ d, safe, settings, onSettings, zh }: { d: Overview; safe: SafeToSpend; settings: SafeSettings; onSettings: (s: SafeSettings) => Promise<void> | void; zh: boolean }) {
  const cur = d.currency;
  const card = "rounded-3xl bg-card p-5 [box-shadow:var(--shadow-card)] sm:p-6";
  const tile = (Icon: typeof Umbrella, tone: string) => <span className={cn("mr-3 grid size-9 shrink-0 place-items-center rounded-[10px]", tone)}><Icon className="size-5" /></span>;
  const [months, setMonths] = useState(safe.cushion_months);
  useEffect(() => setMonths(safe.cushion_months), [safe.cushion_months]);
  const selfEmployed = settings.tax?.self_employed ?? safe.self_employed;
  const savedRate = settings.tax?.rate_pct ?? (safe.tax_rate_pct || DEFAULT_TAX_RATE);
  const [rate, setRate] = useState(String(savedRate));
  useEffect(() => setRate(String(savedRate)), [savedRate]);
  const [saving, setSaving] = useState(false);
  // One month of essentials, in cents, from the cushion the calculation used (or the six-month profile).
  const perMonth = safe.essentials_cents > 0 ? safe.essentials_cents : safe.cushion_months > 0 ? Math.round(safe.cushion_cents / safe.cushion_months) : d.review?.profile.essentials_cents ?? 0;
  const cushion = months === safe.cushion_months ? safe.cushion_cents : Math.round(perMonth * months);
  const preview = safe.cash_cents - safe.bills_cents - safe.tax_cents - cushion;
  // The slider previews instantly; the saved setting (and the server's own calculation) follows half a second later.
  useEffect(() => {
    if (months === safe.cushion_months) return;
    const t = window.setTimeout(async () => { setSaving(true); await onSettings({ cushion_months: months }); setSaving(false); }, 500);
    return () => window.clearTimeout(t);
  }, [months]); // eslint-disable-line react-hooks/exhaustive-deps
  const saveTax = async (on: boolean, pct: number) => {
    setSaving(true);
    await onSettings({ tax: { self_employed: on, rate_pct: Math.min(60, Math.max(0, Math.round(pct))) } });
    setSaving(false);
  };
  const rows: [string, string, number][] = [
    ["cash", zh ? "现在能用的现金" : "Cash you can use today", safe.cash_cents],
    ["bills", zh ? `${day(safe.until, false)}前要付的账单` : `Bills due before ${day(safe.until, false)}`, -safe.bills_cents],
    ...(selfEmployed || safe.tax_cents > 0 ? [["tax", zh ? "留给税" : "Taxes set aside", -safe.tax_cents] as [string, string, number]] : []),
    ["cushion", zh ? `安全垫（${months} 个月）` : `Cushion (${months} ${months === 1 ? "month" : "months"})`, -cushion],
  ];
  const suggested = safe.irregular ? (zh ? "你的收入每月起伏较大，建议留 2–3 个月。" : "Your income varies month to month, so 2–3 months is a sensible cushion.")
    : (zh ? "收入稳定的话，1 个月通常就够了。" : "With steady income, one month is usually enough.");
  return (
    <div className="grid gap-10 lg:grid-cols-[minmax(0,1fr)_minmax(0,420px)] lg:gap-14">
      <div className={"space-y-4"}>
        <section aria-label={zh ? "安全垫" : "Cushion"} className={card}>
          <div className={cn("flex justify-between gap-4", "items-center")}>
            <h2 className="flex items-center text-[17px] font-medium">{tile(Umbrella, "bg-muted text-foreground/75")}{zh ? "安全垫" : "Cushion"}</h2>
            <p className="tnum text-sm text-muted-foreground"><b className="font-medium text-foreground">{money(cushion, cur)}</b></p>
          </div>
          <p className="mt-1 text-sm text-muted-foreground">{zh ? "万一收入断了，必需开支（房租、水电、保险、买菜、交通）能撑几个月。" : "How many months of essentials (rent, utilities, insurance, groceries, transport) to keep in case income stops."}</p>
          <div className="mt-5 flex items-center gap-4">
            <input type="range" min={0} max={6} step={0.5} value={months} onChange={(e) => setMonths(Number(e.target.value))}
              aria-label={zh ? "安全垫月数" : "Cushion in months"} aria-valuetext={zh ? `${months} 个月` : `${months} months`}
              className={cn("h-2 flex-1 cursor-pointer appearance-none rounded-full bg-muted accent-[oklch(0.2_0_0)]", "range-next")}
              style={{ "--fill": `${(months / 6) * 100}%` } as React.CSSProperties} />
            <span className="tnum w-24 shrink-0 text-right font-display text-[28px] leading-none">{months}<span className="ml-1 font-sans text-sm text-muted-foreground">{zh ? "个月" : months === 1 ? "month" : "months"}</span></span>
          </div>
          <p className="mt-3 flex flex-wrap items-center gap-x-2 text-xs text-muted-foreground">
            <span>{safe.cushion_source === "user" ? (zh ? "这是你自己设的月数。" : "You chose this.") : (zh ? "自动设置。" : "Set automatically.")} {suggested}</span>
            {safe.cushion_source === "user" && <button type="button" onClick={() => onSettings({ cushion_months: undefined })} className="font-medium text-positive underline-offset-4 hover:underline">{zh ? "改回自动" : "Back to automatic"}</button>}
          </p>
        </section>

        <section aria-label={zh ? "税" : "Taxes"} className={card}>
          <div className="flex items-start justify-between gap-6">
            <div className={"flex"}>
              {tile(Landmark, "bg-muted text-foreground/75")}
              <div>
              <h2 className="text-[17px] font-medium">{zh ? "我自己交税" : "I pay my own taxes"}</h2>
              <p className="mt-1 text-sm text-muted-foreground">{zh ? `自由职业、1099 或个体经营：收入到账时没有预扣税，${BRAND} 先替你把税留出来。` : `Freelance, 1099 or self-employed: no tax is withheld when you're paid, so ${BRAND} sets it aside first.`}</p>
              </div>
            </div>
            <button type="button" role="switch" aria-checked={selfEmployed} aria-label={zh ? "我自己交税" : "I pay my own taxes"} onClick={() => saveTax(!selfEmployed, Number(rate) || DEFAULT_TAX_RATE)}
              className={cn("relative mt-1 inline-flex h-6 w-11 shrink-0 items-center rounded-full transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring", selfEmployed ? "bg-foreground" : "bg-muted-foreground/30")}>
              <span className={cn("inline-block size-5 rounded-full bg-white shadow transition-transform", selfEmployed ? "translate-x-5.5" : "translate-x-0.5")} />
            </button>
          </div>
          {safe.self_employed_source === "detected" && <p className="mt-3 text-xs text-muted-foreground">{zh ? "我们在你的记录里看到了预缴税款，所以自动打开了。" : "Turned on because your history shows estimated tax payments."}</p>}
          {safe.tax_held_cents > 0 && <p className="mt-2 text-xs text-muted-foreground">{zh ? `已经有 ${money(safe.tax_held_cents, cur)} 存在报税专用账户里，这部分不再重复扣。` : `${money(safe.tax_held_cents, cur)} already sits in a tax savings account, so it isn't counted twice.`}</p>}
          {selfEmployed && (
            <form className="mt-5 flex flex-wrap items-center gap-3" onSubmit={(e) => { e.preventDefault(); saveTax(true, Number(rate)); }}>
              <label htmlFor="tax-rate" className="whitespace-nowrap text-sm">{zh ? "预留税率" : "Set aside"}</label>
              <div className="relative">
                <input id="tax-rate" inputMode="numeric" value={rate} onChange={(e) => setRate(e.target.value.replace(/[^\d]/g, "").slice(0, 2))}
                  onBlur={() => Number(rate) !== savedRate && saveTax(true, Number(rate) || 0)}
                  className="tnum h-9 w-20 rounded-lg border bg-background pl-3 pr-7 text-right text-sm outline-none focus-visible:ring-2 focus-visible:ring-ring" />
                <span className="pointer-events-none absolute right-2.5 top-1/2 -translate-y-1/2 text-sm text-muted-foreground">%</span>
              </div>
              <span className="text-xs text-muted-foreground">{zh ? "收入的百分比，含联邦、州和自雇税。不确定就用 25%。" : "of income, federal, state and self-employment together. Not sure? 25% is a safe start."}</span>
            </form>
          )}
        </section>
      </div>

      <section aria-label={zh ? "能放心花的算式" : "Safe to spend, worked out"} className="surface relative h-fit overflow-hidden rounded-[26px] p-6 sm:p-7 lg:sticky lg:top-20">
        <p className="text-sm font-medium text-muted-foreground">{safeHeading(safe, zh)}</p>
        <p className={cn("hero-metric mt-2 text-emerald-700 dark:text-emerald-300", preview < 0 && "text-amber-600")} data-testid="plan-safe">
          <Odometer value={money(preview, cur)} />
        </p>
        <ol className="mt-5 divide-y border-y text-sm">
          {rows.map(([k, label, cents], i) => (
            <li key={k} data-part={k} data-cents={cents} className="flex items-baseline gap-3 py-2.5">
              <span className="w-3 text-muted-foreground" aria-hidden="true">{i === 0 ? "" : "−"}</span>
              <span className="flex-1">{label}</span>
              <span className="tnum whitespace-nowrap font-medium">{money(Math.abs(cents), cur, true)}</span>
            </li>
          ))}
          <li data-part="safe" data-cents={preview} className="flex items-baseline gap-3 py-3">
            <span className="w-3 text-muted-foreground" aria-hidden="true">=</span>
            <span className="flex-1 font-semibold">{zh ? "能放心花" : "Safe to spend"}</span>
            <span className="tnum whitespace-nowrap font-semibold text-emerald-700 dark:text-emerald-300">{preview < 0 ? "−" : ""}{money(Math.abs(preview), cur, true)}</span>
          </li>
        </ol>
        <p className="mt-3 text-xs text-muted-foreground" aria-live="polite">
          {saving ? (zh ? "正在重新计算…" : "Recalculating…") : (zh ? `已留好：${setAsideParts({ ...safe, cushion_cents: cushion }, cur, zh).join(" · ")}` : `Set aside: ${setAsideParts({ ...safe, cushion_cents: cushion }, cur, zh).join(" · ")}`)}
        </p>
      </section>
    </div>
  );
}


/** The 24-month life-decision sandbox. Full for demo households, visitors and Plus members;
 *  free members see exactly what it would tell them — honestly, with their own baseline — behind the upgrade door. */
function WhatIf({ d, onAsk, zh }: { d: Overview; onAsk: (q: string) => void; zh: boolean }) {
  const member = d.member;
  const freeMember = member?.limits != null;   // a signed-in free member; demo/visitors have no member object at all
  const sandbox = <LifeSandbox d={d} cur={d.currency} zh={zh} prof={d.review?.profile} onAsk={onAsk} />;
  if (!freeMember) return sandbox;
  return (
    <div className="relative overflow-hidden rounded-2xl">
      <div className="pointer-events-none select-none blur-[5px] saturate-[0.7]" aria-hidden="true">{sandbox}</div>
      <div className="absolute inset-0 flex items-center justify-center bg-background/40 backdrop-blur-[2px]">
        <div className="mx-4 max-w-sm rounded-[26px] border bg-card p-6 text-center shadow-[var(--shadow-float)]">
          <Compass className="mx-auto size-8 text-foreground/70" />
          <h3 className="mt-3 font-display text-2xl">{zh ? "假如…是 Plus 的情景模拟" : "What if… is the Plus sandbox"}</h3>
          <p className="mt-2 text-sm leading-relaxed text-muted-foreground">
            {zh
              ? "换更好的公寓、买车、停薪休假三个月：摊开 24 个月，看对净资产的影响。数字全部来自你真实的收支。"
              : "Try a better apartment, a car or a three-month sabbatical, and see 24 months of your net worth. Every figure starts from your real income and spending."}
          </p>
          <Button className="mt-4 w-full rounded-full" onClick={() => { void goPlus("year"); }}>{zh ? "开通 Plus · 每年 $79.99" : "Get Plus · $79.99 a year"}</Button>
          <p className="mt-2 text-xs text-muted-foreground">{zh ? "在 App 里一键取消；数据导出永远免费。" : "Cancel in the app in one tap; your data export is always free."}</p>
        </div>
      </div>
    </div>
  );
}
