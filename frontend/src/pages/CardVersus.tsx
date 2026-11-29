import { useEffect, useState } from "react";
import { motion } from "motion/react";
import { ArrowUpRight, Plane } from "lucide-react";
import { getJson } from "@/api";
import { track } from "@/analytics";
import { BUCKET_LABEL, pct, TIER_LABEL, type CardTerms } from "@/cardlib";
import ApplyButton, { ApplyDisclosure } from "@/components/ApplyButton";
import CardShell from "@/components/CardShell";
import MerchantLogo from "@/components/MerchantLogo";
import { money } from "@/format";
import { cn } from "@/lib/utils";

/** Two cards head to head, line by line. The page never declares a winner — which card pays more
 *  depends on the visitor's own spending, and pretending otherwise is the listicle disease this site
 *  exists to cure. The honest verdict is one tap away: run the matcher with your real numbers. */

type Terms = CardTerms;

/** One row of the table: the same fact pulled from both cards, side by side. A dash is the honest
 *  answer when a card simply doesn't play in a category — never a zero, because 0% would be a lie. */
function Row({ label, a, b, betterA, betterB }: { label: string; a: React.ReactNode; b: React.ReactNode; betterA?: boolean; betterB?: boolean }) {
  return (
    <div className="grid grid-cols-[minmax(0,5.5rem)_minmax(0,1fr)_minmax(0,1fr)] items-baseline gap-x-3 px-4 py-3 sm:grid-cols-[minmax(0,9rem)_minmax(0,1fr)_minmax(0,1fr)] sm:px-5">
      <p className="text-[12.5px] leading-snug text-muted-foreground">{label}</p>
      <p className={cn("tnum text-[14px] font-medium leading-snug", betterA && "text-foreground", !betterA && betterB && "text-muted-foreground")}>{a}</p>
      <p className={cn("tnum text-[14px] font-medium leading-snug", betterB && "text-foreground", betterA && !betterB && "text-muted-foreground")}>{b}</p>
    </div>
  );
}

export default function CardVersus({ lang, pair }: { lang: "en" | "zh"; pair: [string, string] }) {
  useEffect(() => { track("versus_page"); }, []);
  const zh = lang === "zh";
  const [cards, setCards] = useState<[Terms, Terms] | null>(null);
  const [missing, setMissing] = useState(false);

  useEffect(() => {
    // Canonical order keeps one page per fight: /a/vs/b and /b/vs/a render identically, so a shared
    // link never forks the search engines' picture of which page is the real one. The catalogue itself
    // decides whether the fight exists — a machine-combined pair of valid cards is not a comparison.
    const ordered = [...pair].sort() as [string, string];
    getJson<{ pair: [string, string] }>(`/api/cards/versus/${ordered[0]}/${ordered[1]}`)
      .then(() => Promise.all(ordered.map((id) => getJson<Terms>(`/api/cards/terms/${id}`))))
      .then((r) => setCards(r as [Terms, Terms]))
      .catch(() => setMissing(true));
  }, [pair[0], pair[1]]); // eslint-disable-line react-hooks/exhaustive-deps

  const matcher = zh ? "/zh/cards" : "/cards";

  if (missing) {
    return (
      <div className="flex min-h-dvh flex-col items-center justify-center gap-4 bg-background px-6 text-center">
        <p className="font-display text-2xl">{zh ? "这个对比不在目录里。" : "That comparison isn't in the catalogue."}</p>
        <a href={matcher} className="text-sm text-muted-foreground underline underline-offset-2 hover:text-foreground">
          {zh ? "去信用卡匹配器" : "To the card matcher"}
        </a>
      </div>
    );
  }
  if (!cards) return <div className="min-h-dvh bg-background" />;

  const [a, b] = cards;
  const cur = a.country === "ca" ? "CAD" : "USD";
  const langLink = zh ? `/cards/${pair[0]}/vs/${pair[1]}` : `/zh/cards/${pair[0]}/vs/${pair[1]}`;

  // The union of bonus categories, strongest first, so the earn table reads by what matters most.
  const buckets = Array.from(new Set([...a.earn.map((e) => e.bucket), ...b.earn.map((e) => e.bucket)]))
    .sort((x, y) => {
      const ax = a.earn.find((e) => e.bucket === x)?.rate_pct ?? 0, ay = a.earn.find((e) => e.bucket === y)?.rate_pct ?? 0;
      const bx = b.earn.find((e) => e.bucket === x)?.rate_pct ?? 0, by = b.earn.find((e) => e.bucket === y)?.rate_pct ?? 0;
      return Math.max(ay, by) - Math.max(ax, bx);
    });
  const rate = (c: Terms, bucket: string) => c.earn.find((e) => e.bucket === bucket)?.rate_pct ?? null;
  const cap = (c: Terms, bucket: string) => c.earn.find((e) => e.bucket === bucket)?.cap_annual_cents ?? null;

  const feeRow = { a: a.annual_fee_cents, b: b.annual_fee_cents };
  const welcomeText = (c: Terms) => {
    if (!c.welcome || !c.welcome.bonus_cents) return zh ? "无" : "None";
    const w = c.welcome;
    const months = zh ? `${w.months} 个月内` : `in ${w.months} months`;
    return zh
      ? `刷满 ${money(w.spend_cents, cur)}（${months}）得 ${money(w.bonus_cents, cur)}${w.fee_waived_year1 ? "，首年免年费" : ""}`
      : `${money(w.bonus_cents, cur)} after ${money(w.spend_cents, cur)} ${months}${w.fee_waived_year1 ? ", fee waived year one" : ""}`;
  };

  return (
    <CardShell zh={zh} langLink={langLink}>
      <div className="pt-10 sm:pt-14">
        <motion.section initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }}>
          <p className="kicker">{zh ? "诚实对比 · 不收银行推荐费" : "Compared honestly · no placement fees"}</p>
          <h1 className="mt-2 font-display text-[30px] leading-[1.08] tracking-[-0.015em] sm:text-[42px]">
            {a.name}
            <span className="mx-2 text-muted-foreground/60 sm:mx-3">{zh ? "对比" : "vs"}</span>
            {b.name}
          </h1>
          <p className="mt-3 max-w-xl text-[15px] leading-relaxed text-muted-foreground">
            {zh
              ? "每张卡在每一行各赢各的——真正的答案取决于你的消费结构。条款逐行摆开，总账交给匹配器算。"
              : "Each card wins different rows — the real answer depends on how you spend. The terms, line by line; the bottom line is the matcher's job."}
          </p>
        </motion.section>

        {/* The two contenders, linked through to their full terms. */}
        <div className="mt-8 grid grid-cols-2 gap-3">
          {[a, b].map((c) => (
            <div key={c.id} className="group rounded-2xl border bg-card p-4 transition-colors hover:border-foreground/25 sm:p-5">
              <a href={`${zh ? "/zh" : ""}/cards/${c.id}`} className="block">
                <MerchantLogo name={c.issuer} logo={c.logo} size="md" />
                <p className="mt-3 text-[14.5px] font-medium leading-snug group-hover:underline underline-offset-2">{c.name}</p>
                <p className="mt-1 text-xs text-muted-foreground">
                  {c.issuer}
                  {c.annual_fee_cents ? ` · ${zh ? "年费" : "fee"} ${money(c.annual_fee_cents, cur)}` : ` · ${zh ? "免年费" : "no fee"}`}
                </p>
              </a>
              <div className="mt-3">
                <ApplyButton cardId={c.id} surface="versus" zh={zh} size="sm" />
              </div>
            </div>
          ))}
        </div>

        {/* The line-by-line table. */}
        <div className="mt-6 divide-y overflow-hidden rounded-2xl border bg-card" data-testid="versus-table">
          <div className="grid grid-cols-[minmax(0,5.5rem)_minmax(0,1fr)_minmax(0,1fr)] gap-x-3 bg-muted/50 px-4 py-2.5 sm:grid-cols-[minmax(0,9rem)_minmax(0,1fr)_minmax(0,1fr)] sm:px-5">
            <p />
            <p className="truncate text-[11.5px] font-semibold uppercase tracking-wide text-muted-foreground">{a.name}</p>
            <p className="truncate text-[11.5px] font-semibold uppercase tracking-wide text-muted-foreground">{b.name}</p>
          </div>
          <Row label={zh ? "年费" : "Annual fee"}
            a={a.annual_fee_cents ? money(a.annual_fee_cents, cur) : (zh ? "免年费" : "None")}
            b={b.annual_fee_cents ? money(b.annual_fee_cents, cur) : (zh ? "免年费" : "None")}
            betterA={feeRow.a < feeRow.b} betterB={feeRow.b < feeRow.a} />
          <Row label={zh ? "基础返现" : "Base rate"}
            a={pct(a.base_rate_pct)} b={pct(b.base_rate_pct)}
            betterA={a.base_rate_pct > b.base_rate_pct} betterB={b.base_rate_pct > a.base_rate_pct} />
          {a.point_value_cents != null || b.point_value_cents != null ? (
            <Row label={zh ? "每分价值" : "Point value"}
              a={a.point_value_cents != null ? `${a.point_value_cents}¢` : "—"}
              b={b.point_value_cents != null ? `${b.point_value_cents}¢` : "—"}
              betterA={(a.point_value_cents ?? 0) > (b.point_value_cents ?? 0)} betterB={(b.point_value_cents ?? 0) > (a.point_value_cents ?? 0)} />
          ) : null}
          <Row label={zh ? "开卡奖励" : "Welcome offer"} a={welcomeText(a)} b={welcomeText(b)} />
          {buckets.slice(0, 8).map((bucket) => {
            const ra = rate(a, bucket), rb = rate(b, bucket);
            const capA = cap(a, bucket), capB = cap(b, bucket);
            const fmt = (r: number | null, c: number | null) => {
              if (r == null) return "—";
              const capNote = c ? (zh ? `（年上限 ${money(c, cur)}）` : ` (cap ${money(c, cur)}/yr)`) : "";
              return pct(r) + capNote;
            };
            return (
              <Row key={bucket} label={zh ? BUCKET_LABEL[bucket]?.zh ?? bucket : BUCKET_LABEL[bucket]?.en ?? bucket}
                a={fmt(ra, capA)} b={fmt(rb, capB)}
                betterA={(ra ?? 0) > (rb ?? 0)} betterB={(rb ?? 0) > (ra ?? 0)} />
            );
          })}
          <Row label={zh ? "外币手续费" : "Foreign transaction fee"}
            a={a.fx_fee_pct === 0 ? (zh ? "无" : "None") : pct(a.fx_fee_pct)}
            b={b.fx_fee_pct === 0 ? (zh ? "无" : "None") : pct(b.fx_fee_pct)}
            betterA={a.fx_fee_pct < b.fx_fee_pct} betterB={b.fx_fee_pct < a.fx_fee_pct} />
          <Row label={zh ? "信用要求" : "Credit needed"}
            a={zh ? TIER_LABEL[a.credit_tier]?.zh ?? a.credit_tier : TIER_LABEL[a.credit_tier]?.en ?? a.credit_tier}
            b={zh ? TIER_LABEL[b.credit_tier]?.zh ?? b.credit_tier : TIER_LABEL[b.credit_tier]?.en ?? b.credit_tier} />
          {(a.min_income_cents || b.min_income_cents) ? (
            <Row label={zh ? "收入要求" : "Income requirement"}
              a={a.min_income_cents ? money(a.min_income_cents, cur) : "—"}
              b={b.min_income_cents ? money(b.min_income_cents, cur) : "—"} />
          ) : null}
        </div>

        {/* The fine print, both cards — the rows above are rates; this is what actually decides. */}
        <div className="mt-6 grid gap-4 sm:grid-cols-2">
          {[a, b].map((c) => (
            <div key={c.id} className="rounded-2xl border bg-card p-5">
              <p className="text-[13.5px] font-semibold">{c.name}</p>
              <p className="mt-2 text-[13px] leading-relaxed text-muted-foreground">{(zh && c.notes_zh) ? c.notes_zh : c.notes}</p>
              {c.exclusions && (
                <p className="mt-2 text-[12.5px] leading-relaxed text-muted-foreground">
                  <span className="font-medium text-foreground/80">{zh ? "注意：" : "Watch out: "}</span>{(zh && c.exclusions_zh) ? c.exclusions_zh : c.exclusions}
                </p>
              )}
            </div>
          ))}
        </div>

        {/* The honest verdict: there isn't one until the visitor's spending is in the math. */}
        <div className="mt-6 rounded-2xl border bg-foreground p-5 text-background sm:p-6" data-testid="versus-cta">
          <p className="font-display text-xl leading-snug">
            {zh ? "哪张赢？取决于你的消费。" : "Which one wins? Your spending decides."}
          </p>
          <p className="mt-2 text-sm leading-relaxed opacity-80">
            {zh
              ? "同样是这两张卡，买菜多的人和旅行多的人会得到相反的答案。填上你每月大概的消费，我们用两张卡的完整规则算出总账——免费，不用注册。"
              : "The same two cards answer oppositely for a groceries-heavy household and a travel-heavy one. Type your rough monthly spending and we run both cards' full rules on it — free, no account."}
          </p>
          <a href={matcher} className="mt-4 inline-flex h-11 items-center gap-1.5 rounded-full bg-background px-5 text-sm font-medium text-foreground transition-transform hover:scale-[1.02]">
            {zh ? "算我的账" : "Run my numbers"}<ArrowUpRight className="size-4" />
          </a>
        </div>

        <p className="mt-5 text-xs leading-relaxed text-muted-foreground">
          {zh
            ? "返现比例、年度上限、开卡奖励和除外条款取自发行方公开条款，可能随发行方调整而变化。本站不收银行任何推荐费，对比没有倾向。"
            : "Rates, caps, welcome offers and exclusions follow the issuers' published terms and can change when issuers change them. This site takes no placement fees from banks — the comparison has no thumb on the scale."}
          <ApplyDisclosure zh={zh} className="mt-2" />
          {a.fx_fee_pct === 0 && b.fx_fee_pct !== 0 && (
            <span className="mt-1 flex items-center gap-1"><Plane className="size-3" />{zh ? `${a.name} 境外刷卡不加价。` : `${a.name} charges nothing extra abroad.`}</span>
          )}
        </p>
      </div>
    </CardShell>
  );
}
