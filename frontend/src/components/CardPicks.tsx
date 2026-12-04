import { NewcomerPicks } from "@/components/NewcomerPicks";
import { useEffect, useState } from "react";
import { SITE } from "@/brand";
import { track } from "@/analytics";
import { ArrowUpRight, BadgeCheck, ChevronDown, Plane, Sparkles } from "lucide-react";
import type { CardPick, Overview } from "@/api";
import BtPickHero from "@/components/BtPickHero";
import ApplyButton, { disclosureText, PartnerTag } from "@/components/ApplyButton";
import type { CardProfile } from "@/cards";
import { BlurFade } from "@/components/fx/BlurFade";
import CardFace from "@/components/CardFace";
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
  // Said once, above every apply button in the section: what a click does, and the referral disclosure
  // in the same words every card surface uses.
  return <p className="text-xs leading-relaxed text-muted-foreground" data-testid="referral-disclosure">{zh
    ? "申请在发卡行自己的官网完成；点开链接不会提交申请，也不代表获批。"
    : "You apply on the issuer’s own site; opening a link does not submit an application or mean you’re approved. "}{disclosureText(zh)}</p>;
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

function CardTile({ c, cur, zh, highlight, maxYear1 = 0 }: { c: CardPick; cur: string; zh: boolean; highlight?: boolean; maxYear1?: number }) {
  const year1 = c.value_year1_cents;
  const blocked = c.ineligible ?? [];
  const L = (en: string, cn_: string) => (zh ? cn_ : en);
  return (
    <li className="group surface flex gap-4 p-4 transition-shadow hover:shadow-[var(--shadow-raise)]" data-card={c.id}>
      <a href={`/api/cards/go/${c.id}?surface=picks-art`} target="_blank" rel="noreferrer" className="w-28 shrink-0 self-start sm:w-36" aria-label={L(`Apply for ${c.name}`, `申请 ${c.name}`)}>
        <CardFace name={c.name} issuer={c.issuer} network={c.network} className="w-full" />
      </a>
      <div className="flex min-w-0 flex-1 flex-col gap-2.5">
      <div className="min-w-0">
        {highlight && (
          <span className="mb-1 inline-flex items-center gap-1 rounded-full bg-[var(--tab-active)] px-2 py-0.5 text-[11px] font-medium text-[var(--acc)]">
            <BadgeCheck className="size-3" aria-hidden="true" />{L("first-year best value", "首年最划算")}
          </span>
        )}
        <p className="flex flex-wrap items-center gap-x-2 text-[15px] font-medium leading-snug">{c.name}{c.partner && <PartnerTag zh={zh} />}</p>
        <p className="mt-0.5 flex flex-wrap items-center gap-x-1.5 text-[12.5px] text-muted-foreground">
          <span>{c.annual_fee_cents ? L(`${money(c.annual_fee_cents, cur)} fee`, `年费 ${money(c.annual_fee_cents, cur)}`) : L("No annual fee", "免年费")}</span>
          {TIER_LABEL[c.credit_tier] && <span>· {zh ? TIER_LABEL[c.credit_tier].zh : TIER_LABEL[c.credit_tier].en}</span>}
          {c.fx_fee_pct === 0 && <span className="inline-flex items-center gap-0.5">· <Plane className="size-3" aria-hidden="true" />{L("no FX fee", "无外币手续费")}</span>}
        </p>
        {blocked.includes("income") && c.min_income_cents && <p className="mt-1 text-[12px] text-muted-foreground">{L(`Typical income ${money(c.min_income_cents, cur)}/yr`, `参考年收入 ${money(c.min_income_cents, cur)}`)}</p>}
        {blocked.includes("credit") && <p className="mt-1 text-[12px] text-muted-foreground">{L("Best with established credit", "建议有一定信用记录")}</p>}
      </div>
      <div className="mt-auto">
        <div className="flex flex-wrap items-baseline justify-between gap-x-2 gap-y-0.5">
          <p className={cn("tnum text-[20px] font-medium leading-none", year1 > 0 ? "text-positive" : "text-muted-foreground")} data-testid={`card-value-${c.id}`}>
            {year1 > 0 ? `+${money(year1, cur)}` : money(year1, cur)}
          </p>
          <p className="tnum text-[12px] text-muted-foreground">{L("first year", "第一年")} · {L("then ", "之后每年 ")}{c.value_annual_cents > 0 ? `+${money(c.value_annual_cents, cur)}` : money(c.value_annual_cents, cur)}{L("/yr", "")}</p>
        </div>
        {maxYear1 > 0 && year1 > 0 && (
          // The comparison is a length before it is a number; the pale tail is what the annual fee takes.
          <span className="mt-2 flex h-1.5 w-full overflow-hidden rounded-full bg-[var(--recessed)]" aria-hidden="true">
            <span className={cn("block h-full", highlight ? "bg-[var(--acc)]" : "bg-[var(--acc)]/45")} style={{ width: `${Math.max(4, (year1 / maxYear1) * 100)}%` }} />
            {c.annual_fee_cents > 0 && <span className="block h-full bg-[var(--ink-3)]/40" style={{ width: `${Math.min(40, Math.max(2, (c.annual_fee_cents / maxYear1) * 100))}%` }} />}
          </span>
        )}
        {c.welcome && c.welcome_bonus_cents > 0 && (
          <p className="mt-2 text-[12.5px] leading-snug">
            <Sparkles className="mr-1 inline size-3 align-[-1px] text-positive" aria-hidden="true" />
            {L(`Includes a ≈${money(c.welcome_bonus_cents, cur)} welcome bonus`, `含开卡奖励约 ${money(c.welcome_bonus_cents, cur)}`)}
            <span className="text-muted-foreground"> {L(`(spend ${money(c.welcome.spend_cents, cur)} in ${c.welcome.months} mo)`, `（${c.welcome.months} 个月消费满 ${money(c.welcome.spend_cents, cur)}）`)}</span>
          </p>
        )}
        {c.reason_en && <p className="mt-1 text-[12.5px] text-muted-foreground">{zh ? c.reason_zh : c.reason_en}</p>}
      </div>
      <div className="flex justify-end"><ApplyButton cardId={c.id} surface="picks" zh={zh} size="sm" tone="dark" /></div>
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
  // partner cards can lead the list, so "first-year best value" names the server's winner, not the first row
  const best = picks.cards.find((c) => c.id === picks.best_year1) ?? picks.cards[0];
  const ongoing = picks.cards.find(c => c.id === picks.best_ongoing);
  const gain = picks.foregone_annual_cents;
  const interest = (d.credit?.interest_ytd_cents ?? 0) > 0;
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
        <div className="mb-3"><ApplicationNote zh={zh} /></div>

        {interest && picks.bt_pick && (
          <BtPickHero pick={picks.bt_pick} surface="bt_pick" zh={zh} cur={cur} testid="bt-pick" applicationNote={null} />
        )}
        {interest && !picks.bt_pick && (
          <p className="mb-3 rounded-lg bg-muted px-3.5 py-2.5 text-[13px] leading-relaxed">
            {L("A 0% intro-APR balance-transfer card stops this year's card interest while you pay the balance down; the picks below earn on new spending.",
               "0% 余额转账卡能让今年的信用卡利息立刻停下，欠款慢慢还；下面的卡为你的日常新消费赚钱。")}
          </p>
        )}

        {ongoing && !ongoing.ineligible?.length && gain != null && (
          <div className="recessed mb-4 flex flex-wrap items-end justify-between gap-x-6 gap-y-3 px-5 py-4" data-testid="ongoing-comparison">
            <div className="min-w-0">
              <p className="micro">{L("Best for everyday spending", "日常消费最划算")} · <span className="text-foreground">{ongoing.name}</span></p>
              <p className="tnum mt-1 text-[30px] font-light leading-none tracking-[-0.03em]">{money(ongoing.value_annual_cents, cur)}<span className="ml-1 text-[13px] font-normal tracking-normal text-[var(--ink-2)]">{L("a year after fees", "/年（已扣年费）")}</span></p>
              <p className="mt-2 text-[13px] leading-5 text-[var(--ink-2)]">{gain > 0
                ? L("About " + money(gain, cur) + " more per year than a flat 1% card, excluding welcome bonuses.", "不含开卡奖励，比固定 1% 返现卡每年约多 " + money(gain, cur) + "。")
                : L("Without welcome bonuses, this does not beat a flat 1% card.", "不含开卡奖励，这张卡的净收益没有超过固定 1% 返现卡。")}</p>
            </div>
            {gain > 0 && <div className="shrink-0">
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
                    tier === t.id ? "border-transparent bg-[var(--tab-active)] text-[var(--acc)]" : "border-transparent bg-[var(--recessed)] text-[var(--ink-2)] hover:text-foreground")}>
                  {zh ? t.zh_ : t.en}
                </button>
              ))}
            </span>
            <button type="button" onClick={() => onCardProfile({ newcomer: !newcomer })} aria-pressed={newcomer}
              className={cn("press rounded-full border px-2.5 py-1 leading-none transition-colors",
                newcomer ? "border-transparent bg-[var(--tab-active)] text-[var(--acc)]" : "border-transparent bg-[var(--recessed)] text-[var(--ink-2)] hover:text-foreground")}>
              {L("new to the country", "刚来到这个国家")}
            </button>
          </div>
        )}

        <ul className="grid gap-4 sm:grid-cols-2">
          {(showAll ? picks.cards : picks.cards.slice(0, 4)).map((c) => (
            <CardTile key={c.id} c={c} cur={cur} zh={zh} highlight={c.id === best.id} maxYear1={Math.max(...picks.cards.map((x) => x.value_year1_cents + (x.annual_fee_cents || 0)), 1)} />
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
          <NewcomerPicks picks={picks} zh={zh} />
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
