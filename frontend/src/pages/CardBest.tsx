import { useEffect, useMemo, useState } from "react";
import { motion } from "motion/react";
import { ArrowUpRight, Plane } from "lucide-react";
import { postJson, type CardPick } from "@/api";
import { track } from "@/analytics";
import { BRAND } from "@/brand";
import ApplyButton, { ApplyDisclosure, PartnerTag, partnerFirst } from "@/components/ApplyButton";
import CardShell from "@/components/CardShell";
import CountrySwitch from "@/components/CountrySwitch";
import MerchantLogo from "@/components/MerchantLogo";
import { money } from "@/format";
import { cn } from "@/lib/utils";

/** The comparison pages: which card pays most on one kind of spending. Not a listicle —
 *  every row is the catalogue engine's answer for a household that spends a believable amount
 *  on this one category, and the visitor can change the amount to their own. */

type MatchResult = {
  country: "us" | "ca";
  foregone_annual_cents: number;
  cards: CardPick[];
  best_year1: string | null;
  best_ongoing: string | null;
  best_no_fee: string | null;
};

const BUCKETS: Record<string, { en: string; zh: string; def: number; note_en: string; note_zh: string }> = {
  groceries: { en: "groceries", zh: "食品杂货", def: 800, note_en: "Supermarkets and food stores. Big-box and warehouse clubs often code differently — card fine print decides.", note_zh: "超市和食品店。大型商超和仓储店的商户类别常常不同——卡片细则说了算。" },
  dining: { en: "dining out", zh: "外出吃饭", def: 400, note_en: "Restaurants, coffee shops, delivery. Some cards count delivery with dining, some don't.", note_zh: "餐厅、咖啡、外卖。有的卡把外卖算作餐饮，有的不算。" },
  gas: { en: "gas", zh: "加油", def: 200, note_en: "Fuel and EV charging where the card counts it.", note_zh: "加油，以及卡片认可的充电消费。" },
  travel: { en: "travel", zh: "旅行", def: 500, note_en: "Flights, hotels and the rest. Hotel and airline cards often pay best only when booked direct.", note_zh: "机票、酒店等。酒店卡和航司卡往往只有官网直订才有高倍积分。" },
  transit: { en: "transit", zh: "交通出行", def: 150, note_en: "Transit, rideshare, parking and tolls.", note_zh: "公交、打车、停车和过路费。" },
  streaming: { en: "streaming", zh: "流媒体", def: 60, note_en: "Streaming subscriptions, where the card lists them.", note_zh: "流媒体订阅，以卡片列明的服务为准。" },
  entertainment: { en: "entertainment", zh: "娱乐", def: 150, note_en: "Movies, concerts, tickets.", note_zh: "电影、演出、门票。" },
  shopping: { en: "shopping", zh: "购物", def: 400, note_en: "General shopping beyond the other categories.", note_zh: "其他类别之外的日常购物。" },
  drugstore: { en: "drugstores", zh: "药妆", def: 100, note_en: "Pharmacies and drugstores.", note_zh: "药房和药妆店。" },
  rent: { en: "rent", zh: "房租", def: 1800, note_en: "Rent by card. Most cards charge a fee that eats the rewards; the rare exceptions matter here.", note_zh: "刷卡付房租。多数卡的手续费会吃掉返现，少数例外在这里格外重要。" },
  other: { en: "everything else", zh: "其他所有消费", def: 1500, note_en: "The flat-rate question: with no bonus category in play, which card's base rate wins?", note_zh: "基础返现之争：没有加成类别时，谁的基础比例最高？" },
};

export default function CardBest({ lang, bucket }: { lang: "en" | "zh"; bucket: string | null }) {
  useEffect(() => { track("best_page"); }, []);
  const zh = lang === "zh";
  const [country, setCountry] = useState<"us" | "ca">("us");
  const [amount, setAmount] = useState<number>(bucket ? BUCKETS[bucket]?.def ?? 500 : 500);
  const [out, setOut] = useState<MatchResult | null>(null);
  const [busy, setBusy] = useState(false);

  const b = bucket ? BUCKETS[bucket] : null;
  const cur = country === "us" ? "USD" : "CAD";
  const matcher = zh ? "/zh/cards" : "/cards";

  useEffect(() => { setAmount(bucket ? BUCKETS[bucket]?.def ?? 500 : 500); setOut(null); }, [bucket]);

  useEffect(() => {
    if (!bucket || !b) return;
    // Zero or empty input means "no question asked", not an error: keep whatever answer is on screen.
    if (amount <= 0) return;
    // Debounce keystrokes into one question: a burst of digits is one amount, and the public rate
    // limit is finite. Mid-edit the previous answer stays visible rather than vanishing.
    let cancelled = false;
    const t = setTimeout(() => {
      setBusy(true);
      postJson<MatchResult>("/api/cards/match", { country, buckets: { [bucket]: amount }, credit_tier: null, newcomer: false })
        .then((r) => { if (!cancelled) setOut(r); })
        .catch(() => { /* keep the last good answer on screen; a transient failure is not a wipe */ })
        .finally(() => { if (!cancelled) setBusy(false); });
    }, 500);
    return () => { cancelled = true; clearTimeout(t); };
  }, [bucket, country, amount, b]);

  const ranked = useMemo(() => {
    if (!out) return [];
    // for a single-category question the ongoing year is the honest ranking — welcome bonuses are a one-time story
    // (partner cards keep the server's lead; see partnerFirst)
    return [...out.cards].sort(partnerFirst((c) => c.value_annual_cents));
  }, [out]);
  // "best" names the highest yearly value, which is not necessarily the first row once partners lead
  const bestId = ranked.reduce<CardPick | null>((m, c) => (!m || c.value_annual_cents > m.value_annual_cents ? c : m), null)?.id;

  if (!bucket) {
    // the index of comparisons
    return (
      <CardShell zh={zh} langLink={zh ? window.location.pathname.replace(/^\/zh/, "") : `/zh${window.location.pathname}`}>
        <h1 className="font-display text-[36px] leading-[1.05] sm:text-[48px]">{zh ? "各类消费，哪张卡最划算？" : "Which card pays most, by category?"}</h1>
        <p className="mt-4 max-w-xl text-[16px] leading-relaxed text-muted-foreground">
          {zh ? "每一类消费都是一个不同的问题。选一类，看真实规则算出来的答案。" : "Every category is a different question. Pick one and see what the real rules compute."}
        </p>
        <ul className="mt-8 grid gap-3 sm:grid-cols-2">
          {Object.entries(BUCKETS).map(([key, v]) => (
            <li key={key}>
              <a href={`${zh ? "/zh" : ""}/cards/best/${key}`}
                className="flex items-center justify-between rounded-2xl border bg-card px-5 py-4 transition-colors hover:border-foreground/30">
                <span className="font-medium">{zh ? `${v.zh}最划算的卡` : `Best for ${v.en}`}</span>
                <ArrowUpRight className="size-4 text-muted-foreground" />
              </a>
            </li>
          ))}
        </ul>
      </CardShell>
    );
  }
  if (!b) return null;

  return (
    <CardShell zh={zh} langLink={zh ? window.location.pathname.replace(/^\/zh/, "") : `/zh${window.location.pathname}`}>
      <motion.div initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }}>
        <p className="kicker">{zh ? "按真实规则计算" : "computed with real rules"}</p>
        <h1 className="mt-2 font-display text-[34px] leading-[1.05] sm:text-[46px]">
          {zh ? `${b.zh}消费，哪张卡最划算？` : `Best credit card for ${b.en}`}
        </h1>
        <p className="mt-3 max-w-xl text-[15px] leading-relaxed text-muted-foreground">{zh ? b.note_zh : b.note_en}</p>
      </motion.div>

      <div className="mt-6 flex flex-wrap items-center gap-3">
        <CountrySwitch country={country} onChange={setCountry} zh={zh} />
        <label className="flex items-center gap-2 rounded-xl border bg-card px-3 py-1.5">
          <span className="text-sm text-muted-foreground">{zh ? "每月这类消费" : "Monthly spend"}</span>
          <span className="text-muted-foreground/70">$</span>
          <input aria-label={zh ? "每月消费" : "monthly spend"} type="text" inputMode="numeric" value={amount || ""} data-testid="best-amount"
            onChange={(e) => setAmount(Number(e.target.value.replace(/[^0-9]/g, "").slice(0, 6) || 0))}
            className="tnum h-8 w-20 bg-transparent text-base outline-none" />
        </label>
      </div>

      <div className="mt-8" data-testid="best-results">
        {busy && !out && <p className="text-sm text-muted-foreground">{zh ? "正在计算…" : "Running the numbers…"}</p>}
        {out && ranked.length > 0 && (
          <>
            <ul className="divide-y overflow-hidden rounded-2xl border bg-card">
              {ranked.slice(0, 8).map((c, i) => (
                <li key={c.id} className={cn("flex items-center gap-3.5 px-4 py-4 sm:px-5", (c.ineligible?.length ?? 0) > 0 && "opacity-55")}>
                  <span className="tnum w-6 text-sm text-muted-foreground">{i + 1}</span>
                  <MerchantLogo name={c.issuer} logo={c.logo} size="sm" />
                  <div className="min-w-0 flex-1">
                    <p className="text-[15px] font-medium leading-snug [display:-webkit-box] [-webkit-line-clamp:2] [-webkit-box-orient:vertical] overflow-hidden">
                      <a href={`${zh ? "/zh" : ""}/cards/${c.id}`} className="hover:underline underline-offset-2">{c.name}</a>
                    </p>
                    {(c.id === bestId || c.annual_fee_cents === 0 || c.partner) && (
                      <p className="mt-1 flex gap-1.5">
                        {c.partner && <PartnerTag zh={zh} />}
                        {c.id === bestId && <span className="rounded-full bg-foreground px-2 py-0.5 text-[10px] font-semibold text-background">{zh ? "最划算" : "best"}</span>}
                        {c.annual_fee_cents === 0 && c.id !== bestId && <span className="rounded-full bg-muted px-2 py-0.5 text-[10px] font-semibold text-muted-foreground">{zh ? "免年费" : "no fee"}</span>}
                      </p>
                    )}
                    <p className="mt-0.5 text-[12.5px] leading-snug text-muted-foreground">
                      {zh ? c.reason_zh : c.reason_en}
                      {c.fx_fee_pct === 0 && <span className="ml-1.5 inline-flex items-center gap-0.5 align-middle"><Plane className="size-3" />{zh ? "无外币手续费" : "no FX fee"}</span>}
                    </p>
                  </div>
                  <div className="shrink-0 text-right">
                    <p className="tnum text-lg font-medium">{money(c.value_annual_cents, cur)}</p>
                    <p className="text-[11px] text-muted-foreground">{zh ? `每年净值${c.annual_fee_cents ? `（已扣年费）` : ""}` : "net per year"}</p>
                    {(c.ineligible?.length ?? 0) === 0 && (
                      <div className="mt-1.5 flex justify-end">
                        <ApplyButton cardId={c.id} surface="best" zh={zh} size="sm" />
                      </div>
                    )}
                  </div>
                </li>
              ))}
            </ul>
            <div className="mt-6 rounded-2xl border bg-foreground p-5 text-background sm:p-6">
              <p className="font-display text-xl leading-snug">{zh ? "你的消费不止这一类。" : "Your spending is more than one category."}</p>
              <p className="mt-2 text-sm leading-relaxed opacity-80">
                {zh
                  ? `单看${b.zh}的答案和综合所有消费后的答案往往不同。填上你全部的每月消费，${BRAND} 按每张卡的完整规则算出总账。`
                  : `The best card for ${b.en} alone is often not the best overall. Type in your whole monthly spending and ${BRAND} runs every card's full rules on the total.`}
              </p>
              <a href={matcher} className="mt-4 inline-flex h-11 items-center gap-1.5 rounded-full bg-background px-5 text-sm font-medium text-foreground transition-transform hover:scale-[1.02]">
                {zh ? "算我的总账" : "Run my full numbers"}<ArrowUpRight className="size-4" />
              </a>
            </div>
            <p className="mt-5 text-xs leading-relaxed text-muted-foreground">
              {zh
                ? `按每月 $${amount.toLocaleString("en-US")} 的${b.zh}消费计算，展示每张卡扣掉年费后的年度净值。返现比例、年度上限和细则取自发行方公开条款。`
                : `Computed at $${amount.toLocaleString("en-US")}/mo of ${b.en}, showing each card's yearly net after its fee. Rates, caps and exclusions follow the issuers' published terms.`}
            </p>
            <ApplyDisclosure zh={zh} className="mt-2" />
          </>
        )}
      </div>
    </CardShell>
  );
}
