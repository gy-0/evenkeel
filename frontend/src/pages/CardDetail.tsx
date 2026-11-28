import { useEffect, useState } from "react";
import { motion } from "motion/react";
import { ArrowLeft, ArrowUpRight, BadgeCheck, Plane, ShieldAlert } from "lucide-react";
import { getJson } from "@/api";
import { BRAND } from "@/brand";
import { Brand } from "@/components/Brand";
import MerchantLogo from "@/components/MerchantLogo";
import { money } from "@/format";
import { cn } from "@/lib/utils";

/** One card's public terms, laid out honestly: what it earns, what it costs, the caps and traps
 *  the marketing page mentions in footnote 12. The answer to "is it right for me" is never generic —
 *  it depends on spending, so every page ends at the matcher. */

type Terms = {
  id: string; country: "us" | "ca"; name: string; issuer: string; network: string;
  annual_fee_cents: number; fx_fee_pct: number; reward_kind: string; credit_tier: string;
  base_rate_pct: number; point_value_cents: number | null; min_income_cents: number | null;
  earn: { bucket: string; rate_pct: number; cap_annual_cents: number | null; note?: string }[];
  welcome: { bonus_cents: number; spend_cents: number; months: number; fee_waived_year1?: boolean; note?: string } | null;
  notes: string; exclusions: string; newcomer_notes: string;
  logo: string | null; website: string | null; confidence: string;
};

/** Percentages print the way the issuer writes them: 3.75 keeps its decimals, 4 stays 4. */
const pct = (n: number) => `${Math.round(n * 100) / 100}%`;

const BUCKET_LABEL: Record<string, { en: string; zh: string }> = {
  groceries: { en: "Groceries", zh: "食品杂货" }, dining: { en: "Dining out", zh: "外出吃饭" },
  gas: { en: "Gas & fuel", zh: "加油" }, transit: { en: "Transit", zh: "交通出行" },
  travel: { en: "Travel", zh: "旅行" }, streaming: { en: "Streaming", zh: "流媒体" },
  entertainment: { en: "Entertainment", zh: "娱乐" }, shopping: { en: "Shopping", zh: "购物" },
  drugstore: { en: "Drugstore", zh: "药妆" }, rent: { en: "Rent", zh: "房租" }, other: { en: "Everything else", zh: "其他消费" },
};

const TIER_LABEL: Record<string, { en: string; zh: string }> = {
  excellent: { en: "excellent credit", zh: "极好信用" }, good: { en: "good credit", zh: "良好信用" },
  fair: { en: "fair credit", zh: "一般信用" }, limited: { en: "limited history", zh: "较短记录" },
  newcomer: { en: "newcomer friendly", zh: "新移民友好" }, secured: { en: "secured", zh: "押金卡" }, student: { en: "student", zh: "学生卡" },
};

export default function CardDetail({ lang, cardId }: { lang: "en" | "zh"; cardId: string }) {
  const zh = lang === "zh";
  const [t, setT] = useState<Terms | null>(null);
  const [missing, setMissing] = useState(false);
  useEffect(() => {
    getJson<Terms>(`/api/cards/terms/${cardId}`).then(setT).catch(() => setMissing(true));
  }, [cardId]);

  const cur = t?.country === "ca" ? "CAD" : "USD";
  const home = zh ? "/zh" : "/";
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
    <div className={cn("min-h-dvh bg-background text-foreground", zh && "lang-zh")}>
      <header className="sticky top-0 z-40 border-b border-border bg-background/80 backdrop-blur-xl">
        <div className="mx-auto flex h-16 max-w-4xl items-center justify-between px-5 sm:px-8">
          <a href={home} aria-label={BRAND}><Brand /></a>
          <div className="flex items-center gap-4 text-sm">
            <a href={zh ? `/cards/${t.id}` : `/zh/cards/${t.id}`} className="text-muted-foreground hover:text-foreground">{zh ? "EN" : "中文"}</a>
            <a href={matcher} className="flex items-center gap-1 text-muted-foreground hover:text-foreground"><ArrowLeft className="size-4" />{zh ? "匹配器" : "Matcher"}</a>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-4xl px-5 pb-24 sm:px-8">
        <motion.section initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} className="pt-10 sm:pt-14">
          <div className="flex items-start gap-4">
            <MerchantLogo name={t.issuer} logo={t.logo} size="xl" />
            <div className="min-w-0">
              <p className="kicker">{zh ? "卡片条款速览" : "Card terms, plainly"}</p>
              <h1 className="mt-1 font-display text-[34px] leading-[1.05] tracking-[-0.015em] sm:text-[46px]">{t.name}</h1>
              <p className="mt-2 text-[15px] text-muted-foreground">
                {t.issuer} · {t.network}
                {TIER_LABEL[t.credit_tier] && ` · ${zh ? "适合" : "for"} ${zh ? TIER_LABEL[t.credit_tier].zh : TIER_LABEL[t.credit_tier].en}`}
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
            {t.welcome.note && <p className="mt-1.5 text-sm text-muted-foreground">{t.welcome.note}</p>}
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
                  {e.note && <p className="mt-0.5 text-[13px] leading-snug text-muted-foreground">{e.note}</p>}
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
          {t.point_value_cents != null && (
            <p className="mt-3 text-[13px] text-muted-foreground">
              {zh ? `积分按现金保底价值每点 ${Math.round(t.point_value_cents * 100) / 100} 美分计` : `Points valued at their cash floor of ${Math.round(t.point_value_cents * 100) / 100}¢ each`}
            </p>
          )}
        </section>

        {(t.notes || t.exclusions) && (
          <section className="mt-8">
            <h2 className="font-display text-2xl">{zh ? "值得知道的细节" : "The fine print that matters"}</h2>
            <div className="mt-4 space-y-3">
              {t.notes && <p className="rounded-2xl border bg-card px-5 py-4 text-[15px] leading-relaxed">{t.notes}</p>}
              {t.exclusions && <p className="rounded-2xl border border-dashed px-5 py-4 text-[14px] leading-relaxed text-muted-foreground">{t.exclusions}</p>}
            </div>
          </section>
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
            {t.website && (
              <a href={t.website} target="_blank" rel="noreferrer" className="inline-flex h-11 items-center gap-1.5 rounded-full border border-background/30 px-5 text-sm opacity-90 transition-opacity hover:opacity-100">
                {zh ? "发行方官网" : "Issuer's site"}<ArrowUpRight className="size-4" />
              </a>
            )}
          </div>
          <p className="mt-4 text-xs opacity-60">
            {zh ? "我们不收银行的推荐费。去发行方官网申请——顺序只按对你的划算程度排。" : "We take no placement fees. Apply on the issuer's own site — the order here is only about what pays you most."}
          </p>
        </section>

        <p className="mt-8 text-xs leading-relaxed text-muted-foreground">
          {zh
            ? `条款为发卡方公开信息，截至我们最近一次核对。数字按公开规则计算，不构成申请建议；最终条款以发行方为准。${BRAND} 是只读应用，无法替你申请任何卡。`
            : `Terms are the issuer's public information as of our last check. Figures follow published rules and are no application advice; the issuer's own terms govern. ${BRAND} is read-only and cannot apply for anything.`}
        </p>
      </main>
    </div>
  );
}
