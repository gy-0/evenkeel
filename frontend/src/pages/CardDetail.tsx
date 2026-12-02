import { useEffect, useState } from "react";
import { motion } from "motion/react";
import { ArrowUpRight, BadgeCheck, Plane, ShieldAlert } from "lucide-react";
import { getJson } from "@/api";
import { track } from "@/analytics";
import { BRAND } from "@/brand";
import { applyClick, applyHref, ApplyDisclosure, PartnerTag } from "@/components/ApplyButton";
import { BUCKET_LABEL, pct, TIER_LABEL, type CardTerms } from "@/cardlib";
import CardShell from "@/components/CardShell";
import MerchantLogo from "@/components/MerchantLogo";
import { money } from "@/format";

/** One card's public terms, laid out honestly: what it earns, what it costs, the caps and traps
 *  the marketing page mentions in footnote 12. The answer to "is it right for me" is never generic —
 *  it depends on spending, so every page ends at the matcher. */

type Terms = CardTerms & { versus?: { pair: [string, string]; other: string }[] };

export default function CardDetail({ lang, cardId }: { lang: "en" | "zh"; cardId: string }) {
  useEffect(() => { track("detail_page"); }, []);
  const zh = lang === "zh";
  const [t, setT] = useState<Terms | null>(null);
  const [missing, setMissing] = useState(false);
  useEffect(() => {
    getJson<Terms>(`/api/cards/terms/${cardId}`).then(setT).catch(() => setMissing(true));
  }, [cardId]);

  const cur = t?.country === "ca" ? "CAD" : "USD";
  const matcher = zh ? "/zh/cards" : "/cards";

  if (missing) {
    return (
      <div className="flex min-h-dvh flex-col items-center justify-center gap-4 bg-background px-6 text-center">
        <p className="font-display text-2xl">{zh ? "目录里没有这张卡。" : "That card isn't in the catalogue."}</p>
        <a href={matcher} className="text-sm text-muted-foreground underline underline-offset-2 hover:text-foreground">
          {zh ? "去信用卡匹配器" : "To the card matcher"}
        </a>
      </div>
    );
  }
  if (!t) return <div className="min-h-dvh bg-background" />;

  const earns = [...t.earn].sort((a, b) => b.rate_pct - a.rate_pct);
  const topRate = earns[0]?.rate_pct ?? t.base_rate_pct;

  return (
    <CardShell zh={zh} langLink={zh ? `/cards/${t.id}` : `/zh/cards/${t.id}`}>
      <div className="pt-10 sm:pt-14">
        <motion.section initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} className="pt-10 sm:pt-14">
          <div className="flex items-start gap-4">
            <MerchantLogo name={t.issuer} logo={t.logo} size="xl" />
            <div className="min-w-0">
              <p className="kicker">{zh ? "卡片条款速览" : "Card terms, plainly"}</p>
              <h1 className="mt-1 font-display text-[34px] leading-[1.05] tracking-[-0.015em] sm:text-[46px]">{t.name}</h1>
              <p className="mt-2 text-[15px] text-muted-foreground">
                {t.issuer} · {t.network}
                {TIER_LABEL[t.credit_tier] && ` · ${zh ? "适合" : "for"} ${zh ? TIER_LABEL[t.credit_tier].zh : TIER_LABEL[t.credit_tier].en}`}
                {t.partner && <PartnerTag zh={zh} className="ml-2 align-middle" />}
              </p>
            </div>
          </div>

          <div className="mt-8 grid grid-cols-2 gap-3 sm:grid-cols-4">
            {[
              [zh ? "年费" : "Annual fee", t.annual_fee_cents ? money(t.annual_fee_cents, cur) : (zh ? "无" : "None")],
              [zh ? "基础返现" : "Base rate", t.base_rate_pct ? `${pct(t.base_rate_pct)}` : (zh ? "无返现" : "No rewards")],
              [zh ? "最高类别" : "Top category", topRate ? `${pct(topRate)}` : "—"],
              [zh ? "外币手续费" : "Foreign transaction", t.fx_fee_pct === 0 ? (zh ? "无" : "None") : `${pct(t.fx_fee_pct)}`],
            ].map(([label, value]) => (
              <div key={String(label)} className="rounded-2xl border bg-card p-4">
                <p className="text-xs text-muted-foreground">{label}</p>
                <p className="figure mt-1 text-2xl">{value}</p>
              </div>
            ))}
          </div>
        </motion.section>

        {t.welcome && t.welcome.bonus_cents > 0 && (
          <section className="mt-8 rounded-2xl border bg-card p-5 sm:p-6">
            <p className="flex items-center gap-2 text-sm font-medium"><BadgeCheck className="size-4 text-positive" />{zh ? "当前开卡奖励" : "Current welcome offer"}</p>
            <p className="mt-2 font-display text-2xl">
              {money(t.welcome.bonus_cents, cur)}
              <span className="ml-2 text-base font-normal text-muted-foreground">
                {zh ? `${t.welcome.months} 个月内消费满 ${money(t.welcome.spend_cents, cur)}` : `after ${money(t.welcome.spend_cents, cur)} of spending in ${t.welcome.months} months`}
              </span>
            </p>
            {t.welcome.note && <p className="mt-1.5 text-sm text-muted-foreground">{(zh && t.welcome.note_zh) ? t.welcome.note_zh : t.welcome.note}</p>}
            {t.welcome.fee_waived_year1 && <p className="mt-1.5 text-sm text-positive">{zh ? "首年免年费。" : "First-year fee waived."}</p>}
          </section>
        )}

        <section className="mt-8">
          <h2 className="font-display text-2xl">{zh ? "消费怎么返" : "What your spending earns"}</h2>
          <ul className="mt-4 divide-y overflow-hidden rounded-2xl border bg-card">
            {earns.map((e, i) => (
              <li key={i} className="flex items-baseline gap-4 px-4 py-3.5 sm:px-5">
                <span className="tnum w-14 shrink-0 text-lg font-medium">{pct(e.rate_pct)}</span>
                <div className="min-w-0 flex-1">
                  <p className="text-[15px] font-medium">{zh ? BUCKET_LABEL[e.bucket]?.zh ?? e.bucket : BUCKET_LABEL[e.bucket]?.en ?? e.bucket}</p>
                  {e.note && <p className="mt-0.5 text-[13px] leading-snug text-muted-foreground">{(zh && e.note_zh) ? e.note_zh : e.note}</p>}
                  {e.cap_annual_cents != null && (
                    <p className="mt-0.5 flex items-center gap-1 text-[12.5px] text-[var(--warning)]">
                      <ShieldAlert className="size-3.5" />
                      {zh ? `每年上限 ${money(e.cap_annual_cents, cur)}，超出后回到基础比例` : `caps at ${money(e.cap_annual_cents, cur)}/yr, then the base rate`}
                    </p>
                  )}
                </div>
              </li>
            ))}
            <li className="flex items-baseline gap-4 px-4 py-3.5 sm:px-5">
              <span className="tnum w-14 shrink-0 text-lg font-medium text-muted-foreground">{pct(t.base_rate_pct)}</span>
              <p className="text-[15px] text-muted-foreground">{zh ? "其他所有消费（基础比例）" : "Everything else (the base rate)"}</p>
            </li>
          </ul>
          {t.point_value_cents != null && t.point_value_cents > 0 && (
            <p className="mt-3 text-[13px] text-muted-foreground">
              {zh ? `积分按现金保底价值每点 ${Math.round(t.point_value_cents * 100) / 100} 美分计` : `Points valued at their cash floor of ${Math.round(t.point_value_cents * 100) / 100}¢ each`}
            </p>
          )}
        </section>

        {(t.notes || t.exclusions) && (
          <section className="mt-8">
            <h2 className="font-display text-2xl">{zh ? "值得知道的细节" : "The fine print that matters"}</h2>
            <div className="mt-4 space-y-3">
              {t.notes && <p className="rounded-2xl border bg-card px-5 py-4 text-[15px] leading-relaxed">{(zh && t.notes_zh) ? t.notes_zh : t.notes}</p>}
              {t.exclusions && <p className="rounded-2xl border border-dashed px-5 py-4 text-[14px] leading-relaxed text-muted-foreground">{(zh && t.exclusions_zh) ? t.exclusions_zh : t.exclusions}</p>}
            </div>
          </section>
        )}

        {earns.length > 0 && (
          <p className="mt-8 text-sm text-muted-foreground">
            {zh ? "对比：" : "Compare: "}
            {earns.slice(0, 3).map((e, i) => (
              <span key={e.bucket}>
                {i > 0 && " · "}
                <a href={`${zh ? "/zh" : ""}/cards/best/${e.bucket}`} className="underline decoration-foreground/25 underline-offset-2 hover:text-foreground">
                  {zh ? `${BUCKET_LABEL[e.bucket]?.zh ?? e.bucket}最划算的卡` : `best for ${BUCKET_LABEL[e.bucket]?.en ?? e.bucket}`}
                </a>
              </span>
            ))}
          </p>
        )}

        {t.fx_fee_pct === 0 && (
          <p className="mt-6 flex items-center gap-2 text-sm text-muted-foreground">
            <Plane className="size-4" />{zh ? "境外消费不收额外手续费，适合旅行。" : "No extra fee on foreign spending — travel-friendly."}
          </p>
        )}

        <section className="mt-10 rounded-2xl border bg-foreground p-5 text-background sm:p-6">
          <p className="font-display text-xl leading-snug">{zh ? "它适合你的消费吗？" : "Is it right for your spending?"}</p>
          <p className="mt-2 text-sm leading-relaxed opacity-80">
            {zh
              ? `同样一张卡，买菜多的人和旅行多的人拿到的价值完全不同。填上你的消费，${BRAND} 用这张卡的全部规则——上限、年费、开卡奖励——算出它每年能为你带回多少，并和另外几十张卡对比。`
              : `The same card is worth different money to a grocery-heavy household and a frequent traveler. Type in your spending and ${BRAND} runs this card's full rules — caps, fee, welcome offer — against dozens of others.`}
          </p>
          <div className="mt-4 flex flex-wrap gap-3">
            <a href={matcher} className="inline-flex h-11 items-center gap-1.5 rounded-full bg-background px-5 text-sm font-medium text-foreground transition-transform hover:scale-[1.02]">
              {zh ? "算一算" : "Run my numbers"}<ArrowUpRight className="size-4" />
            </a>
            {t.apply_url && (
              <a href={applyHref(t.id, "detail")} target="_blank" rel="noreferrer" onClick={() => applyClick(t.id, "detail")}
                className="inline-flex h-11 items-center gap-1.5 rounded-full border border-background/30 px-5 text-sm opacity-90 transition-opacity hover:opacity-100" data-testid="apply-detail">
                {zh ? "去发行方申请" : "Apply on the issuer's site"}<ArrowUpRight className="size-4" />
              </a>
            )}
          </div>
          <div className="mt-4">
            <ApplyDisclosure zh={zh} invert />
          </div>
        </section>

        {(t.versus?.length ?? 0) > 0 && (
          <section className="mt-8">
            <p className="text-[13px] font-semibold">{zh ? "正面交锋" : "Head to head"}</p>
            <div className="mt-2.5 flex flex-wrap gap-2">
              {t.versus!.map((v) => {
                const pair = v.pair;
                const other = pair[0] === t.id ? pair[1] : pair[0];
                const ordered = [...pair].sort() as [string, string];
                return (
                  <a key={other} href={`${zh ? "/zh" : ""}/cards/${ordered[0]}/vs/${ordered[1]}`}
                    className="rounded-full border bg-card px-3.5 py-1.5 text-[12.5px] transition-colors hover:border-foreground/30">
                    {zh ? "对比" : "vs"} {v.other}
                  </a>
                );
              })}
            </div>
          </section>
        )}

        <p className="mt-8 text-xs leading-relaxed text-muted-foreground">
          {zh
            ? `条款为发卡方公开信息，截至我们最近一次核对。数字按公开规则计算，不构成申请建议；最终条款以发行方为准。${BRAND} 是只读应用，无法替你申请任何卡。`
            : `Terms are the issuer's public information as of our last check. Figures follow published rules and are not application advice; the issuer's own terms govern. ${BRAND} is read-only and cannot apply for anything.`}
        </p>
      </div>
    </CardShell>
  );
}
