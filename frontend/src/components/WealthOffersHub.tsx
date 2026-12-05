import { ArrowUpRight, Gift, Globe2, Landmark, ShieldCheck, Sparkles, TrendingUp } from "lucide-react";
import type { Overview } from "@/api";
import { BRAND } from "@/brand";
import { PartnerTag } from "@/components/ApplyButton";
import MerchantLogo from "@/components/MerchantLogo";
import { Odometer } from "@/components/motion";
import { money } from "@/format";
import { cn } from "@/lib/utils";

/** Triple-engine monetization showcase grounded 100% in the household's real ledger:
 *  1. High-Yield Cash & Cross-Border FX partner accounts (valued on real idle checking/savings balances)
 *  2. Everyday Merchant Gift-Card & Cashback Perks (valued on trailing 12-month merchant spend)
 *  With plain FTC/Canadian commercial disclosure and tracked attribution redirects. */
export default function WealthOffersHub({
  d,
  zh,
  mode = "full",
  onTabCards,
}: {
  d: Overview;
  zh: boolean;
  mode?: "full" | "yield" | "perks";
  onTabCards?: () => void;
}) {
  const cur = d.currency;
  const yo = d.yield_offers;
  const perks = d.perks;
  const L = (en: string, cnText: string) => (zh ? cnText : en);

  const yieldGain = yo?.best_extra_yearly_cents ?? 0;
  const perksGain = perks?.total_yearly_savings_cents ?? 0;
  const cardGain = d.card_picks?.bt_pick?.savings_cents ?? d.card_picks?.foregone_annual_cents ?? 0;
  const leakGain = d.review?.leaks?.total_yearly_cents ?? 0;
  const totalAnnualGain = yieldGain + perksGain + cardGain + leakGain;
  const plusRoi = totalAnnualGain > 0 ? Math.max(1, Math.round(totalAnnualGain / 7999)) : 0;

  if (!yo && !perks) return null;

  return (
    <div className="space-y-8" data-testid="wealth-offers-hub">
      {mode === "full" && totalAnnualGain > 0 && (
        <section className="pass-card overflow-hidden p-5 sm:p-6" aria-label={L("Annual wealth unlock", "年度真实收益与省钱总览")}>
          <div className="flex flex-wrap items-end justify-between gap-4">
            <div className="min-w-0">
              <p className="pass-label inline-flex items-center gap-1.5 text-[12px] font-medium">
                <Sparkles className="size-3.5" aria-hidden="true" />
                {L(`${BRAND} Wealth Engine · Built from your real ledger`, `${BRAND} 收益引擎 · 全部基于你的真实账本计算`)}
              </p>
              <p className="figure tnum mt-1.5 text-[clamp(30px,5vw,44px)] leading-none">
                +<Odometer value={money(totalAnnualGain, cur)} />
                <span className="ml-1.5 font-sans text-[14px] font-normal tracking-normal opacity-80">{L("/year unlocked", "/年可多赚与省下")}</span>
              </p>
            </div>
            {plusRoi >= 2 && (
              <div className="pass-glass rounded-2xl px-4 py-2.5 text-right">
                <p className="pass-label text-[11px] font-medium">{L("Self-funding Plus value", "Plus 年费回本倍数")}</p>
                <p className="tnum mt-0.5 text-[16px] font-semibold">
                  {plusRoi}× <span className="text-[12px] font-normal opacity-80">{L("annual fee ($79.99)", "年费（$79.99）")}</span>
                </p>
              </div>
            )}
          </div>

          <dl className="pass-rule mt-4 grid grid-cols-2 gap-3 border-t pt-4 sm:grid-cols-4">
            <div>
              <dt className="pass-label text-[11.5px]">{L("High-yield cash", "闲钱生息")}</dt>
              <dd className="tnum mt-1 text-[17px] font-semibold">+{money(yieldGain, cur)}</dd>
            </div>
            <div className="pass-rule border-l pl-3">
              <dt className="pass-label text-[11.5px]">{L("Card rewards / 0% APR", "信用卡返现/省息")}</dt>
              <dd className="tnum mt-1 text-[17px] font-semibold">
                {onTabCards ? (
                  <button type="button" onClick={onTabCards} className="underline decoration-current/35 underline-offset-4 hover:decoration-current">
                    +{money(cardGain, cur)}
                  </button>
                ) : `+${money(cardGain, cur)}`}
              </dd>
            </div>
            <div className="pass-rule border-l pl-3 max-sm:border-l-0 max-sm:pl-0">
              <dt className="pass-label text-[11.5px]">{L("Merchant perks", "商户礼品卡折扣")}</dt>
              <dd className="tnum mt-1 text-[17px] font-semibold">+{money(perksGain, cur)}</dd>
            </div>
            <div className="pass-rule border-l pl-3">
              <dt className="pass-label text-[11.5px]">{L("Leak rescue", "订阅与漏财止损")}</dt>
              <dd className="tnum mt-1 text-[17px] font-semibold">+{money(leakGain, cur)}</dd>
            </div>
          </dl>
        </section>
      )}

      {(mode === "full" || mode === "yield") && yo && yo.offers.length > 0 && (
        <section aria-labelledby="yield-offers-heading" className="space-y-4" data-testid="yield-offers-section">
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <div>
              <h2 id="yield-offers-heading" className="flex items-center gap-2 text-[17px] font-semibold tracking-[-0.015em]">
                <Landmark className="size-4 text-[var(--acc)]" aria-hidden="true" />
                {L("High-yield cash & cross-border accounts", "高息现金与跨境多币种账户")}
              </h2>
              <p className="mt-1 text-[13px] text-muted-foreground">
                {yo.eligible_cash_cents > 0
                  ? L(
                      `${money(yo.eligible_cash_cents, cur)} in low-yield checking/savings (avg ${yo.current_apy_pct}% APY) after keeping a ${money(yo.checking_buffer_cents, cur)} checking buffer.`,
                      `保留 ${money(yo.checking_buffer_cents, cur)} 日常支票缓冲后，仍有 ${money(yo.eligible_cash_cents, cur)} 闲钱（当前均息 ${yo.current_apy_pct}%）可升级高息账户。`,
                    )
                  : L(
                      "Compare zero-fee high-yield cash accounts and mid-market multi-currency FX accounts.",
                      "对比零月费高息储蓄账户与中间价跨境多币种账户，随时准备就绪。",
                    )}
              </p>
            </div>
          </div>

          <p className="text-[12px] leading-relaxed text-muted-foreground" data-testid="yield-disclosure">
            {L(
              `Partner offers are marked and weighed alongside your net yield gain. Opening a link takes you to the provider’s site; ${BRAND} may earn a referral fee at no cost to you.`,
              `合作产品已标注“合作”并在排序中综合考虑用户净收益与商业合作。点击会跳转至机构官网，${BRAND} 可能获得合作分成，不向你收取任何额外费用。`,
            )}
          </p>

          <ul className="grid gap-4 md:grid-cols-2">
            {yo.offers.map((o) => {
              const isFx = o.kind === "fx";
              return (
                <li
                  key={o.id}
                  data-offer={o.id}
                  className="surface flex flex-col justify-between gap-4 rounded-[22px] p-5 transition-shadow hover:shadow-[var(--shadow-raise)]"
                >
                  <div className="flex items-start justify-between gap-3">
                    <div className="flex min-w-0 items-center gap-3">
                      <MerchantLogo name={o.provider} logo={o.logo} size="md" />
                      <div className="min-w-0">
                        <p className="flex flex-wrap items-center gap-1.5 text-[15px] font-semibold leading-snug text-foreground">
                          <span className="truncate">{zh ? o.name_zh : o.name}</span>
                          {o.partner && <PartnerTag zh={zh} />}
                        </p>
                        <p className="mt-0.5 flex items-center gap-1.5 text-[12px] text-muted-foreground">
                          {isFx ? <Globe2 className="size-3 text-[var(--acc)]" aria-hidden="true" /> : <ShieldCheck className="size-3 text-emerald-600 dark:text-emerald-400" aria-hidden="true" />}
                          <span className="truncate">{zh ? o.protection_zh : o.protection_en}</span>
                        </p>
                      </div>
                    </div>
                    <div className="shrink-0 text-right">
                      <span className={cn(
                        "tnum inline-flex items-baseline rounded-full px-2.5 py-1 text-[13px] font-semibold",
                        isFx ? "bg-[var(--tab-active)] text-[var(--acc)]" : "bg-emerald-500/12 text-emerald-700 dark:text-emerald-300",
                      )}>
                        {isFx ? L("Mid-market FX", "中间价汇率") : `${o.apy_pct.toFixed(2)}% APY`}
                      </span>
                    </div>
                  </div>

                  <p className="text-[13px] leading-relaxed text-muted-foreground">{zh ? o.pitch_zh : o.pitch_en}</p>

                  <div className="flex flex-wrap items-center justify-between gap-3 border-t border-border/60 pt-3.5">
                    <div>
                      {!isFx && o.extra_yearly_cents > 0 ? (
                        <p className="tnum text-[17px] font-semibold text-emerald-600 dark:text-emerald-400">
                          +{money(o.extra_yearly_cents, cur)}
                          <span className="ml-1 text-[12px] font-normal text-muted-foreground">{L("/yr extra interest", "/年多赚利息")}</span>
                        </p>
                      ) : (
                        <p className="text-[12.5px] font-medium text-muted-foreground">
                          {isFx ? L("USD · CAD · CNY · 0 wire markup", "美元 · 加元 · 人民币 · 省 ~2.5% 汇损") : L("$0 monthly fee", "零月费 · 随时转入转出")}
                        </p>
                      )}
                    </div>
                    <a
                      href={`/api/offers/go/${o.id}?surface=plan_yield`}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="press inline-flex h-9 items-center gap-1.5 rounded-full bg-foreground px-4 text-[13px] font-medium text-background transition-colors hover:bg-foreground/90"
                    >
                      {isFx ? L("Open FX account", "了解跨境账户") : L("Earn more", "去开户生息")}
                      <ArrowUpRight className="size-3.5" aria-hidden="true" />
                    </a>
                  </div>
                </li>
              );
            })}
          </ul>
        </section>
      )}

      {(mode === "full" || mode === "perks") && perks && perks.items.length > 0 && (
        <section aria-labelledby="merchant-perks-heading" className="space-y-4" data-testid="merchant-perks-section">
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <div>
              <h2 id="merchant-perks-heading" className="flex items-center gap-2 text-[17px] font-semibold tracking-[-0.015em]">
                <Gift className="size-4 text-[var(--acc)]" aria-hidden="true" />
                {L("Everyday merchant savings & gift-card perks", "你的常消费商户 · 专属礼品卡立省")}
              </h2>
              <p className="mt-1 text-[13px] text-muted-foreground">
                {L(
                  `Matched to ${money(perks.matched_spend_12m_cents, cur)} you actually spent over the last 12 months — save ${money(perks.total_yearly_savings_cents, cur)}/yr automatically.`,
                  `根据你过去 12 个月在这几家商户真实消费的 ${money(perks.matched_spend_12m_cents, cur)} 精准匹配，每年可立省 ${money(perks.total_yearly_savings_cents, cur)}。`,
                )}
              </p>
            </div>
            <span className="tnum inline-flex items-center gap-1 rounded-full bg-emerald-500/12 px-3 py-1 text-[12.5px] font-semibold text-emerald-700 dark:text-emerald-300">
              <TrendingUp className="size-3.5" aria-hidden="true" />
              +{money(perks.total_yearly_savings_cents, cur)}{L("/yr", "/年")}
            </span>
          </div>

          <p className="text-[12px] leading-relaxed text-muted-foreground" data-testid="perks-disclosure">
            {L(
              `Checkout happens on the partner or merchant site — ${BRAND} never processes gift-card payments. Partner perks are disclosed and may earn ${BRAND} a commission.`,
              `礼品卡购买均在合作方或商户官网完成，${BRAND} 不经手资金。合作折扣已明示，${BRAND} 可能从中获得合作分成。`,
            )}
          </p>

          <ul className="grid gap-3.5 sm:grid-cols-2 lg:grid-cols-3">
            {perks.items.map((item) => (
              <li
                key={item.id}
                data-perk={item.id}
                className="surface flex flex-col justify-between gap-3.5 rounded-[22px] p-4 transition-shadow hover:shadow-[var(--shadow-raise)] sm:p-5"
              >
                <div className="flex items-start justify-between gap-2.5">
                  <div className="flex min-w-0 items-center gap-2.5">
                    <MerchantLogo name={item.merchant} logo={item.logo} size="sm" />
                    <div className="min-w-0">
                      <p className="truncate text-[14.5px] font-semibold text-foreground">{zh ? item.merchant_zh : item.merchant}</p>
                      <p className="tnum text-[12px] text-muted-foreground">
                        {L(`${money(item.spend_12m_cents, cur)} · ${item.txn_count} charges`, `近一年 ${money(item.spend_12m_cents, cur)} · ${item.txn_count} 笔`)}
                      </p>
                    </div>
                  </div>
                  <span className="tnum shrink-0 rounded-full bg-[var(--tab-active)] px-2.5 py-0.5 text-[12px] font-semibold text-[var(--acc)]">
                    −{item.discount_pct}%
                  </span>
                </div>

                <p className="text-[12.5px] leading-relaxed text-muted-foreground">{zh ? item.how_zh : item.how_en}</p>

                <div className="flex items-center justify-between gap-2 border-t border-border/60 pt-3">
                  <span className="tnum text-[15px] font-semibold text-emerald-600 dark:text-emerald-400">
                    +{money(item.yearly_savings_cents, cur)}
                    <span className="ml-0.5 text-[11.5px] font-normal text-muted-foreground">{L("/yr", "/年")}</span>
                  </span>
                  <a
                    href={`/api/perks/go/${item.id}?surface=plan_perks`}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="press inline-flex h-8 items-center gap-1 rounded-full bg-[var(--recessed)] px-3 text-[12px] font-medium text-foreground transition-colors hover:bg-[var(--acc)] hover:text-white"
                  >
                    {L("Get perk", "领折扣卡")}
                    <ArrowUpRight className="size-3" aria-hidden="true" />
                  </a>
                </div>
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}
