import { useEffect, useState } from "react";
import { BRAND, SITE } from "@/brand";
import { track } from "@/analytics";
import { ArrowUpRight, BadgeCheck, ChevronDown, Plane, Sparkles } from "lucide-react";
import type { CardPick, Overview } from "@/api";
import ApplyButton from "@/components/ApplyButton";
import type { CardProfile } from "@/cards";
import { BlurFade } from "@/components/fx/BlurFade";
import MerchantLogo from "@/components/MerchantLogo";
import { money } from "@/format";
import { cn } from "@/lib/utils";

/** Card recommendations valued on the household's real spending. Every figure comes from the server's arithmetic
 *  on their transactions; applications use the existing issuer/referral gateway. */

const TIER_LABEL: Record<string, { en: string; zh: string }> = {
  excellent: { en: "Excellent credit", zh: "信用极好" },
  good: { en: "Good credit", zh: "信用良好" },
  fair: { en: "Fair credit", zh: "信用一般" },
  limited: { en: "Limited history", zh: "信用记录较短" },
  newcomer: { en: "Newcomer friendly", zh: "新移民友好" },
  secured: { en: "Secured", zh: "押金卡" },
  student: { en: "Student", zh: "学生卡" },
};

function ApplicationNote({ zh }: { zh: boolean }) {
  // Honest as of today: no issuer pays us anything, so there is nothing to hide — only what a click does.
  // The day a referral link exists this sentence must change before the link does.
  return <p className="text-xs leading-relaxed text-muted-foreground">{zh
    ? "申请在发卡行自己的官网完成；点开链接不会提交申请，也不代表获批。点击仅用于计数，" + BRAND + " 目前不从任何申请获得收入；若未来某个链接产生推荐费，会在这里标明，排序从不跟着钱走。"
    : "You apply on the issuer’s own site; opening a link does not submit an application or mean you’re approved. Clicks are counted, and " + BRAND + " earns nothing from any application today; if a link ever earns a referral fee it will say so here, and money never moves the ranking."}</p>;
}

function MatcherInvite({ zh }: { zh: boolean }) {
  const [state, setState] = useState<"idle" | "copied" | "manual">("idle");
  // Never derive an invitation from the location: matcher queries can contain spend or debt.
  const url = SITE + (zh ? "/zh/cards" : "/cards");
  const text = (zh ? "按自己的日常消费比较信用卡：" : "Compare cards for your own everyday spending: ") + url;
  async function copy() {
    try { await navigator.clipboard.writeText(text); setState("copied"); }
    catch { setState("manual"); }
  }
  return <aside className="mt-5 border-t pt-4 text-sm">
    <p className="font-medium">{zh ? "邀请朋友自己配卡" : "Invite a friend to find their own card"}</p>
    <p className="mt-1 text-xs text-muted-foreground">{zh ? "只分享公开配卡工具，不含推荐码、你的消费或配卡结果。" : "Share the public matcher without a referral code, your spending or your results."}</p>
    <button type="button" onClick={copy} className="mt-2 rounded-full border px-3 py-1.5 font-medium">{zh ? "复制邀请" : "Copy invitation"}</button>
    <span role="status" className="ml-2 text-xs">{state === "copied" ? (zh ? "已复制" : "Copied") : state === "manual" ? (zh ? "请手动复制下方邀请。" : "Copy the invitation below.") : ""}</span>
    {state === "manual" && <p className="mt-2 select-all break-words">{text}</p>}
  </aside>;
}

function CardRow({ c, cur, zh, highlight, maxYear1 = 0 }: { c: CardPick; cur: string; zh: boolean; highlight?: boolean; maxYear1?: number }) {
  const year1 = c.value_year1_cents;
  const blocked = c.ineligible ?? [];
  return (
    <li className={cn("flex items-start gap-3.5 px-4 py-4 sm:px-5", highlight && "bg-foreground/[0.025]", blocked.length > 0 && "opacity-55")}>
      <MerchantLogo name={c.issuer} logo={c.logo} size="md" />
      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-baseline gap-x-2">
          <p className="text-[15px] font-medium leading-tight">{c.name}</p>
          {highlight && !blocked.length && (
            <span className="inline-flex items-center gap-1 rounded-full bg-foreground px-1.5 py-0.5 text-[10px] font-semibold text-background">
              <BadgeCheck className="size-2.5" />{zh ? "首年最划算" : "first-year best value"}
            </span>
          )}
          {blocked.includes("income") && c.min_income_cents && (
            <span className="text-[11px] text-[var(--warning)]">
              {zh ? `需要年收入 ${money(c.min_income_cents, cur)}` : `needs ${money(c.min_income_cents, cur)}/yr income`}
            </span>
          )}
          {blocked.includes("credit") && (
            <span className="text-[11px] text-[var(--warning)]">{zh ? "需要更深的信用记录" : "needs an established file"}</span>
          )}
        </div>
        <p className="mt-0.5 text-[12.5px] text-muted-foreground">
          {c.issuer}
          {TIER_LABEL[c.credit_tier] ? ` · ${zh ? TIER_LABEL[c.credit_tier].zh : TIER_LABEL[c.credit_tier].en}` : ""}
          {c.annual_fee_cents ? ` · ${zh ? "年费" : "fee"} ${money(c.annual_fee_cents, cur)}` : ` · ${zh ? "免年费" : "no annual fee"}`}
          {c.fx_fee_pct === 0 && (
            <span className="ml-1 inline-flex items-center gap-0.5 align-middle">
              <Plane className="size-3" aria-hidden />{zh ? "无外币手续费" : "no FX fee"}
            </span>
          )}
        </p>
        {c.reason_en && <p className="mt-1 text-[12.5px] leading-snug text-muted-foreground">{zh ? c.reason_zh : c.reason_en}</p>}
        {c.welcome && c.welcome_bonus_cents > 0 && (
          <p className="mt-1 inline-flex items-center gap-1 text-[12.5px] text-foreground/90">
            <Sparkles className="size-3" aria-hidden />
            {zh
              ? `开卡奖励约 ${money(c.welcome_bonus_cents, cur)}（${c.welcome.months} 个月内消费满 ${money(c.welcome.spend_cents, cur)}——按你的节奏够得着）`
              : `welcome bonus ≈ ${money(c.welcome_bonus_cents, cur)} (spend ${money(c.welcome.spend_cents, cur)} in ${c.welcome.months} mo — your pace reaches it)`}
          </p>
        )}
        {c.points_at_cash_floor && (
          <p className="mt-1 text-[12px] text-muted-foreground">
            {zh
              ? "你的消费几乎没有旅行类——这里的积分按现金保底价值计算；真拿去换机票酒店会更多。"
              : "Your spending barely touches travel — points are counted at their cash floor here; they're worth more redeemed for trips."}
          </p>
        )}
        {c.welcome && !c.welcome_bonus_cents && c.welcome.bonus_cents > 0 && (
          <p className="mt-1 text-[12px] text-muted-foreground">
            {zh
              ? `开卡奖励 ${money(c.welcome.bonus_cents, cur)} 需在 ${c.welcome.months} 个月内消费满 ${money(c.welcome.spend_cents, cur)}——按你现在的节奏达不到，这里没有算入。`
              : `The ${money(c.welcome.bonus_cents, cur)} welcome bonus needs ${money(c.welcome.spend_cents, cur)} of spend in ${c.welcome.months} mo — out of reach at your pace, so it isn't counted here.`}
          </p>
        )}
      </div>
      <div className="shrink-0 text-right">
        <p className={cn("tnum text-[17px] font-semibold", year1 > 0 ? "text-positive" : "text-muted-foreground")} data-testid={`card-value-${c.id}`}>
          {year1 > 0 ? `+${money(year1, cur)}` : money(year1, cur)}
        </p>
        {/* the comparison is a length before it is a number: +$1,749 against +$1,190 shows as a longer bar
            before either figure is read */}
        {maxYear1 > 0 && year1 > 0 && (
          <span className="ml-auto mt-1 block h-[3px] w-20 overflow-hidden rounded-full bg-foreground/8" aria-hidden="true">
            <span className="block h-full rounded-full bg-[var(--chart-1)]" style={{ width: `${Math.max(8, (year1 / maxYear1) * 100)}%` }} />
          </span>
        )}
        <p className="mt-1 text-[11px] text-muted-foreground">{zh ? "第一年" : "first year"}</p>
        <p className="tnum mt-1 text-[12.5px] text-muted-foreground">
          {c.value_annual_cents > 0 ? `+${money(c.value_annual_cents, cur)}` : money(c.value_annual_cents, cur)}
          <span className="text-[11px]">{zh ? "／以后每年" : "/yr after"}</span>
        </p>
        {blocked.length === 0 && (
          <div className="mt-2 flex justify-end">
            <ApplyButton cardId={c.id} surface="picks" zh={zh} size="sm" />
          </div>
        )}
      </div>
    </li>
  );
}

export default function CardPicks({ d, zh, cardProfile, profileKey, onCardProfile }: {
  d: Overview; zh: boolean;
  cardProfile?: CardProfile; profileKey?: number; onCardProfile?: (p: CardProfile) => Promise<void> | void;
}) {
  const [showAll, setShowAll] = useState(false);
  const picks = d.card_picks;
  const hasPicks = !!(picks && picks.cards.length);
  useEffect(() => { if (hasPicks) track("card_picks_viewed", { country: picks?.country ?? null }); }, [hasPicks]); // eslint-disable-line react-hooks/exhaustive-deps
  if (!hasPicks) return null;
  const cur = d.currency;
  const L = (en: string, cn_: string) => (zh ? cn_ : en);
  const best = picks.cards[0];
  const ongoing = picks.cards.find(c => c.id === picks.best_ongoing);
  const gain = picks.foregone_annual_cents;
  const interest = (d.credit?.interest_ytd_cents ?? 0) > 0;
  const market = picks.country === "ca" ? "Canada" : "the US";
  void profileKey;
  const tier = cardProfile?.credit_tier;
  const newcomer = !!cardProfile?.newcomer;
  const TIERS: { id: "limited" | "fair" | "good" | "excellent"; en: string; zh_: string }[] = [
    { id: "limited", en: "just starting", zh_: "刚开始建立" },
    { id: "fair", en: "fair", zh_: "一般" },
    { id: "good", en: "good", zh_: "良好" },
    { id: "excellent", en: "excellent", zh_: "很好" },
  ];

  return (
    <BlurFade delay={0.1}>
      <section data-testid="card-picks" aria-label={L("Cards worth more on your spending", "按你的消费更划算的信用卡")}>
        <div className="mb-3 flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
          <h2 className="text-[15px] font-semibold">{L("Cards worth more on your spending", "按你的消费更划算的信用卡")}</h2>
          <p className="text-[12.5px] text-muted-foreground">
            {L(`valued on your last ${picks.months_observed} month${picks.months_observed === 1 ? "" : "s"} of real spending`,
               `按你最近 ${picks.months_observed} 个月的真实消费计算`)}
          </p>
        </div>

        {interest && picks.bt_pick && (
          <div className="surface mb-4 overflow-hidden" data-testid="bt-pick">
            <div className="px-5 py-4">
              <div className="flex items-start gap-4">
                <MerchantLogo name={picks.bt_pick.issuer} logo={picks.bt_pick.logo} size="md" />
                <div className="min-w-0 flex-1">
                  {/* the savings figure leads: this is the one card whose entire purpose is the reader's exact
                      situation, and its value is server-computed from the interest they already pay */}
                  <p className="text-[13px] font-medium text-muted-foreground">
                    {zh ? "先把利息停下" : "First, stop the interest"}
                  </p>
                  <p className="mt-1 flex flex-wrap items-baseline gap-x-2">
                    <span className="tnum figure text-[26px] leading-none text-positive">{money(picks.bt_pick.savings_cents, cur)}</span>
                    <span className="text-[12.5px] text-muted-foreground">
                      {zh ? `省下利息（已扣除转账手续费）` : `of interest saved, after the transfer fee`}
                    </span>
                  </p>
                </div>
              </div>
              <p className="mt-2.5 text-[13px] leading-snug">
                {zh
                  ? `把欠款转到 ${picks.bt_pick.name}：0% 利息 ${picks.bt_pick.intro_months} 个月，是否获批及适用的转账条款以发卡行为准。新消费照常刷下面的卡、每月全额还清即可。`
                  : `Move the balance to the ${picks.bt_pick.name}: 0% interest for ${picks.bt_pick.intro_months} months, subject to approval and the issuer’s transfer terms. The picks below still earn on new spending you clear each month.`}
              </p>
              {picks.bt_pick.note && (
                <p className="mt-1 text-[12px] text-muted-foreground">{picks.bt_pick.note}</p>
              )}
              <div className="mt-3">
                <ApplicationNote zh={zh} />
                <ApplyButton cardId={picks.bt_pick.id} surface="bt_pick" zh={zh} />
              </div>
            </div>
          </div>
        )}
        {interest && !picks.bt_pick && (
          <p className="mb-3 rounded-lg border border-[var(--warning)]/30 bg-[var(--warning)]/[0.06] px-3.5 py-2.5 text-[13px] leading-relaxed">
            {L("You paid card interest this year — a 0% intro-APR balance-transfer card stops the interest while you pay the balance down, and the picks below still earn on new spending you clear each month.",
               "你今年付过信用卡利息——0% 余额转账卡能让利息立刻停下，欠款慢慢还；下面的卡照常为你的日常新消费赚钱（每月全额还清即可）。")}
          </p>
        )}

        {ongoing && !ongoing.ineligible?.length && gain != null && (
          <div className="surface mb-4 px-5 py-4" data-testid="ongoing-comparison">
            <p className="text-sm font-medium">{ongoing.name}</p>
            <p className="mt-1 text-[15px]">{L(
              "Estimated yearly rewards after fees: " + money(ongoing.value_annual_cents, cur),
              "预计每年扣除年费后的奖励：" + money(ongoing.value_annual_cents, cur))}</p>
            <p className="mt-1 text-sm text-muted-foreground">{gain > 0
              ? L("About " + money(gain, cur) + " more per year than a flat 1% card, excluding welcome bonuses.", "不含开卡奖励，比固定 1% 返现卡每年约多 " + money(gain, cur) + "。")
              : L("Without welcome bonuses, this does not beat a flat 1% card.", "不含开卡奖励，这张卡的净收益没有超过固定 1% 返现卡。")}</p>
            {gain > 0 && <div className="mt-3 space-y-2">
              <ApplicationNote zh={zh} />
              <ApplyButton cardId={ongoing.id} surface="picks_ongoing" zh={zh} />
            </div>}
          </div>
        )}

        {onCardProfile && (
          <div className="mb-4 flex flex-wrap items-center gap-x-4 gap-y-2 text-[12.5px]" data-testid="card-profile">
            <span className="text-muted-foreground">{L("Your credit is", "你的信用")}</span>
            <span className="inline-flex flex-wrap gap-1" role="group" aria-label={L("Your credit standing", "你的信用状况")}>
              {TIERS.map((t) => (
                <button key={t.id} type="button"
                  onClick={() => onCardProfile({ credit_tier: tier === t.id ? undefined : t.id })}
                  aria-pressed={tier === t.id}
                  className={cn("press rounded-full border px-2.5 py-1 leading-none transition-colors",
                    tier === t.id ? "border-foreground bg-foreground text-background" : "border-border text-muted-foreground hover:text-foreground")}>
                  {zh ? t.zh_ : t.en}
                </button>
              ))}
            </span>
            <button type="button" onClick={() => onCardProfile({ newcomer: !newcomer })} aria-pressed={newcomer}
              className={cn("press rounded-full border px-2.5 py-1 leading-none transition-colors",
                newcomer ? "border-foreground bg-foreground text-background" : "border-border text-muted-foreground hover:text-foreground")}>
              {L("new to the country", "刚来到这个国家")}
            </button>
          </div>
        )}

        <div className="mb-2"><ApplicationNote zh={zh} /></div>
        <ul className="surface divide-y divide-border overflow-hidden">
          {(showAll ? picks.cards : picks.cards.slice(0, 4)).map((c) => (
            <CardRow key={c.id} c={c} cur={cur} zh={zh} highlight={c.id === best.id} maxYear1={Math.max(...picks.cards.map((x) => x.value_year1_cents), 1)} />
          ))}
        </ul>
        {picks.cards.length > 4 && (
          <button type="button" onClick={() => setShowAll((s) => !s)}
            className="press mt-2 inline-flex items-center gap-1 text-[12.5px] font-medium text-muted-foreground hover:text-foreground">
            <ChevronDown className={cn("size-3.5 transition-transform", showAll && "rotate-180")} aria-hidden />
            {showAll
              ? L("Show fewer", "收起")
              : L(`${picks.cards.length - 4} more card${picks.cards.length - 4 === 1 ? "" : "s"}, valued the same way`, `还有 ${picks.cards.length - 4} 张卡，同样按你的消费算过`)}
          </button>
        )}

        {picks.newcomer_picks.length > 0 && picks.show_newcomer !== false && (
          <div className="mt-5">
            <h3 className="mb-2 text-[13.5px] font-medium">
              {L(`New to ${market}? Start here`, `刚来${picks.country === "ca" ? "加拿大" : "美国"}？从这些开始`)}
            </h3>
            <ul className="surface divide-y divide-border overflow-hidden">
              {picks.newcomer_picks.map((c) => (
                <li key={c.id} className="flex items-start gap-3.5 px-4 py-3.5 sm:px-5">
                  <MerchantLogo name={c.issuer} logo={c.logo} size="sm" />
                  <div className="min-w-0 flex-1">
                    <p className="text-[14px] font-medium leading-tight">{c.name}</p>
                    <p className="mt-0.5 text-[12.5px] leading-snug text-muted-foreground">
                      {(zh && c.newcomer_notes_zh) ? c.newcomer_notes_zh : c.newcomer_notes}
                    </p>
                  </div>
                </li>
              ))}
            </ul>
          </div>
        )}

        <p className="mt-3 text-[12px] leading-relaxed text-muted-foreground">
          {L("Estimates from how your spending is labelled by the bank; categories like warehouse clubs may not earn the grocery rate. Points are counted at conservative cash values. Approval and exact terms are up to the issuer — check the issuer's page before applying.",
             "估算是按银行给你消费的分类算的；仓储超市等商户可能拿不到食品杂货的高返现。积分按保守现金价值计算。批卡和具体条款以发卡行为准——申请前请到发卡行官网核实。")}
          {picks.thin_history && (
            <span className="mt-1 block">
              {L("Only a short history is linked, so treat these as rough.", "目前只连了很短的历史记录，估算结果仅供参考。")}
            </span>
          )}
          {best.website && (
            <a href={best.website} target="_blank" rel="noreferrer" className="mt-1.5 inline-flex items-center gap-1 font-medium text-foreground underline decoration-foreground/25 underline-offset-4 hover:decoration-foreground">
              {zh ? "去发卡行官网核对条款" : "Check terms on the issuer's site"}<ArrowUpRight className="size-3" />
            </a>
          )}
        </p>
        <MatcherInvite zh={zh} />
      </section>
    </BlurFade>
  );
}
