import { useEffect, useMemo, useRef, useState } from "react";
import { motion } from "motion/react";
import { ArrowLeft, ArrowUpRight, Plane, Share2 } from "lucide-react";
import { postJson, type CardPick } from "@/api";
import { track } from "@/analytics";
import { BRAND } from "@/brand";
import { Brand } from "@/components/Brand";
import PurchaseWallet from "@/components/PurchaseWallet";
import ApplyButton, { ApplyDisclosure } from "@/components/ApplyButton";
import CountrySwitch from "@/components/CountrySwitch";
import MerchantLogo from "@/components/MerchantLogo";
import { Button } from "@/components/ui/button";
import { money } from "@/format";
import { cn } from "@/lib/utils";

/** The public card matcher: a visitor types in what they spend, the catalogue's own engine answers.
 *  Nothing is stored and no account is needed — the honest estimate is the invitation, and the
 *  exact answer lives behind connecting a bank. Every figure comes back from the server in integer cents. */

type MatchResult = {
  country: "us" | "ca";
  foregone_annual_cents: number;
  cards: CardPick[];
  best_year1: string | null;
  best_ongoing: string | null;
  best_no_fee: string | null;
  monthly_buckets: Record<string, number>;
  bt_pick?: { id: string; name: string; issuer: string; intro_months: number; fee_pct: number; fee_cents: number;
    savings_cents: number; note: string; logo: string | null; apply_url: string | null } | null;
};

const BUCKETS: { key: string; en: string; zh: string; hint_en: string; hint_zh: string }[] = [
  { key: "groceries", en: "Groceries", zh: "食品杂货", hint_en: "supermarkets", hint_zh: "超市买菜" },
  { key: "dining", en: "Dining out", zh: "外出吃饭", hint_en: "restaurants, coffee", hint_zh: "餐厅、咖啡" },
  { key: "gas", en: "Gas & fuel", zh: "加油", hint_en: "filling up", hint_zh: "加油" },
  { key: "travel", en: "Travel", zh: "旅行", hint_en: "flights, hotels", hint_zh: "机票、酒店" },
  { key: "rent", en: "Rent", zh: "房租", hint_en: "if you pay it by card", hint_zh: "如果刷卡付房租" },
  { key: "other", en: "Everything else", zh: "其他消费", hint_en: "shopping, bills, the rest", hint_zh: "购物、账单等其余花销" },
];

const TIERS = [
  { key: "", en: "Not sure", zh: "不确定" },
  { key: "excellent", en: "Excellent (740+)", zh: "极好（740+）" },
  { key: "good", en: "Good (670–739)", zh: "良好（670–739）" },
  { key: "fair", en: "Fair (580–669)", zh: "一般（580–669）" },
  { key: "limited", en: "Limited history", zh: "记录较短" },
];

const fmtDollars = (n: number) => n.toLocaleString("en-US");

function BucketField({ label, hint, value, onChange, zh }: { label: string; hint: string; value: number; onChange: (n: number) => void; zh: boolean }) {
  return (
    <label className="block">
      <span className="flex min-w-0 flex-wrap items-baseline justify-between gap-x-2 text-sm">
        <span className="font-medium">{label}</span>
        {/* The hint wraps instead of truncating (truncation hid "restaurants, coffee" entirely on a phone)
            and never stretches the track: break-words lets it split anywhere, so even the longest hint
            fits the column instead of pushing the page past the viewport. */}
        <span className="min-w-0 max-w-full break-words text-right text-xs text-muted-foreground">{hint}</span>
      </span>
      <div className="mt-1.5 flex items-center rounded-xl border border-input bg-card px-3 shadow-[0_1px_2px_oklch(0.2_0.006_70/0.05)] transition-[border-color,box-shadow] focus-within:border-foreground focus-within:ring-[3px] focus-within:ring-foreground/10">
        <span className="text-muted-foreground/70">$</span>
        <input aria-label={label} type="text" inputMode="numeric" autoComplete="off" value={value ? fmtDollars(value) : ""} placeholder="0"
          onChange={(e) => onChange(Number(e.target.value.replace(/[^0-9]/g, "").slice(0, 6) || 0))}
          className="tnum h-11 w-full bg-transparent px-1.5 text-base outline-none" />
        <span className="shrink-0 text-xs text-muted-foreground/70">{zh ? "/月" : "/mo"}</span>
      </div>
    </label>
  );
}

/** The whole question lives in the URL (?c=us&g=500&d=200&o=1200&t=good&b=3000) so a shared link re-asks it. */
function readUrl(): { country: "us" | "ca"; tier: string; spend: Record<string, number>; balance: number; asked: boolean } {
  const q = new URLSearchParams(window.location.search);
  const spend: Record<string, number> = { groceries: 500, dining: 200, other: 1200 };
  let asked = false;
  const keys: Record<string, string> = { g: "groceries", d: "dining", f: "gas", v: "travel", r: "rent", o: "other" };
  for (const [short, bucket] of Object.entries(keys)) {
    const v = Number(q.get(short));
    if (v > 0 && v < 100000) { spend[bucket] = Math.round(v); asked = true; }
  }
  const tier = TIERS.some((t) => t.key === q.get("t")) ? (q.get("t") ?? "") : "";
  const b = Number(q.get("b"));
  const balance = b > 0 && b <= 1000000 ? Math.round(b) : 0;
  return { country: q.get("c") === "ca" ? "ca" : "us", tier, spend, balance, asked };
}

export default function CardMatch({ lang }: { lang: "en" | "zh" }) {
  useEffect(() => { track("match_page"); }, []);
  const zh = lang === "zh";
  const initial = useMemo(readUrl, []);
  const [country, setCountry] = useState<"us" | "ca">(initial.country);
  const [tier, setTier] = useState(initial.tier);
  const [spend, setSpend] = useState<Record<string, number>>(initial.spend);
  const [balance, setBalance] = useState(initial.balance);
  const [copied, setCopied] = useState(false);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const [out, setOut] = useState<MatchResult | null>(null);
  const [horizon, setHorizon] = useState<"first" | "ongoing">("first");
  const ongoing = horizon === "ongoing";
  const cur = (out?.country ?? country) === "us" ? "USD" : "CAD";
  const total = Object.values(spend).reduce((a, b) => a + b, 0);

  const writeUrl = () => {
    const keys: Record<string, string> = { groceries: "g", dining: "d", gas: "f", travel: "v", rent: "r", other: "o" };
    const q = new URLSearchParams();
    q.set("c", country);
    if (tier) q.set("t", tier);
    if (balance > 0) q.set("b", String(balance));
    for (const [bucket, short] of Object.entries(keys)) if (spend[bucket] > 0) q.set(short, String(spend[bucket]));
    window.history.replaceState(null, "", `${window.location.pathname}?${q}`);
  };

  const resultsRef = useRef<HTMLDivElement | null>(null);
  const firstRun = useRef(true);
  const runSeq = useRef(0);
  const run = async () => {
    const seq = ++runSeq.current;
    setBusy(true); setErr("");
    try {
      const buckets = Object.fromEntries(Object.entries(spend).filter(([, v]) => v > 0));
      const res = await postJson<MatchResult>("/api/cards/match", { country, buckets, credit_tier: tier || null, newcomer: false, balance_dollars: balance || null });
      if (seq !== runSeq.current) return; // a newer question is already in flight
      track("match_run", { country });
      const wasFirst = firstRun.current;
      firstRun.current = false;
      setOut(res);
      writeUrl();
      // On a phone the results land below the form: the first reveal scrolls to them,
      // and an explicit button press always does. Live re-runs while editing stay silent —
      // scrolling the page out from under the visitor's thumbs would be the worse sin.
      if (wasFirst && window.innerWidth < 768 && initial.asked) setTimeout(() => resultsRef.current?.scrollIntoView({ behavior: "smooth", block: "start" }), 60);
    } catch (e) {
      if (seq === runSeq.current) setErr(zh ? "暂时算不出来，请稍后再试。" : "The matcher couldn't answer just now. Try again in a moment.");
    } finally { if (seq === runSeq.current) setBusy(false); }
  };

  // The match is live: editing any input re-asks the question after a short pause, so the answer
  // can never go silently stale behind the visitor's back. The debounce keeps one keystroke burst
  // to one request, well inside the public rate limit.
  const runRef = useRef(run);
  runRef.current = run;
  useEffect(() => {
    const total = Object.values(spend).reduce((a, b) => a + b, 0);
    if (total <= 0) { setOut(null); return; }
    const t = setTimeout(() => void runRef.current(), firstRun.current ? 250 : 700);
    return () => clearTimeout(t);
  }, [spend, country, tier, balance]); // eslint-disable-line react-hooks/exhaustive-deps

  const share = async () => {
    // Phones share into apps, not clipboards: the native sheet reaches WeChat/iMessage/WhatsApp in one tap.
    // Desktop and any failure fall back to the clipboard, which is already a courtesy — the url in the
    // bar carries the question either way.
    const url = window.location.href;
    if (navigator.share) {
      try {
        await navigator.share({ url, title: document.title });
        track("match_shared");
        return;
      } catch (err) {
        if ((err as DOMException)?.name === "AbortError") return; // the user closed the sheet — not a failure
      }
    }
    try {
      await navigator.clipboard.writeText(url);
      setCopied(true);
      track("match_shared");
      setTimeout(() => setCopied(false), 2000);
    } catch { /* clipboard is a courtesy; the url in the bar already carries the question */ }
  };

  const best = out?.cards.find((c) => c.id === (ongoing ? out.best_ongoing : out.best_year1)) ?? out?.cards[0];
  const alternatives = (out?.cards ?? []).filter((card) => card.id !== best?.id);
  if (ongoing) alternatives.sort((a, b) => b.value_annual_cents - a.value_annual_cents);
  const home = zh ? "/zh" : "/";

  return (
    <div className={cn("min-h-dvh bg-background text-foreground", zh && "lang-zh")}>
      <header className="sticky top-0 z-40 border-b border-border bg-background/80 backdrop-blur-xl">
        <div className="mx-auto flex h-16 max-w-5xl items-center justify-between px-5 sm:px-8">
          <a href={home} aria-label={BRAND}><Brand /></a>
          <div className="flex items-center gap-4 text-sm">
            <a href={zh ? "/cards" : "/zh/cards"} className="text-muted-foreground hover:text-foreground">{zh ? "EN" : "中文"}</a>
            <a href={home} className="flex items-center gap-1 text-muted-foreground hover:text-foreground"><ArrowLeft className="size-4" />{zh ? "回到主页" : "Home"}</a>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-5xl px-5 pb-24 sm:px-8">
        <section className="pt-12 sm:pt-16">
          <motion.p initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} className="kicker">
            {zh ? "免费工具 · 不用注册" : "Free tool · no account needed"}
          </motion.p>
          <motion.h1 initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.05 }}
            className="mt-3 max-w-3xl font-display text-[40px] leading-[1.02] tracking-[-0.015em] sm:text-[56px]">
            {zh ? "你的消费，配哪张信用卡？" : "Which credit card fits your spending?"}
          </motion.h1>
          <motion.p initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.1 }}
            className="mt-4 max-w-xl text-[17px] leading-relaxed text-muted-foreground">
            {zh
              ? "填上你每月大概的消费，我们用真实卡片的全部规则——返现比例、年度上限、年费、开卡奖励——算出每张卡每年能为你带回多少钱。"
              : "Type in your rough monthly spending. We run the full rules of every real card — reward rates, annual caps, fees, welcome offers — and show what each one would pay you back in a year."}
          </motion.p>
        </section>

        <PurchaseWallet zh={zh} initialCountry={initial.country} />

        <section className="mt-10 grid gap-8 lg:grid-cols-[1fr_1.1fr]">
          {/* min-w-0 on both tracks: without it a grid item refuses to shrink below its content's
              min-content width, so the wider of the two columns stretched both tracks past the
              phone viewport (448px on a 390px screen) — flex items inside can truncate, but only
              once the track itself is allowed to shrink. */}
          <div className="surface h-fit min-w-0 p-5 sm:p-7">
            <CountrySwitch country={country} onChange={setCountry} zh={zh} />

            <div className="mt-5 grid grid-cols-2 gap-4">
              {BUCKETS.map((b) => (
                <BucketField key={b.key} label={zh ? b.zh : b.en} hint={zh ? b.hint_zh : b.hint_en} zh={zh}
                  value={spend[b.key] || 0} onChange={(n) => setSpend({ ...spend, [b.key]: n })} />
              ))}
            </div>
            <p className="mt-3 text-xs text-muted-foreground">
              {zh ? `每月合计约 $${fmtDollars(total)}` : `About $${fmtDollars(total)} a month`}
            </p>

            <div className="mt-5">
              <p className="text-sm font-medium">{zh ? "你的信用状况" : "Your credit"}</p>
              <div className="mt-2 flex flex-wrap gap-2">
                {TIERS.map((t) => (
                  <button key={t.key} type="button" onClick={() => setTier(t.key)}
                    className={cn("h-8 rounded-full px-3 text-xs font-medium transition-colors",
                      tier === t.key ? "bg-foreground text-background" : "bg-muted text-muted-foreground hover:text-foreground")}>
                    {zh ? t.zh : t.en}
                  </button>
                ))}
              </div>
            </div>

            {/* The balance question is what lets a visitor carrying debt meet the card that stops the
                interest — the most valuable answer the catalogue has for them, and the apply click the
                business most needs. Empty means pays in full, and nothing about the reward maths changes. */}
            <div className="mt-5">
              <label className="block">
                <span className="flex min-w-0 flex-wrap items-baseline justify-between gap-x-2 text-sm">
                  <span className="font-medium">{zh ? "每月还不完的欠款" : "A balance you carry month to month"}</span>
                  <span className="min-w-0 max-w-full break-words text-right text-xs text-muted-foreground">{zh ? "全额还清就留空" : "leave empty if you pay in full"}</span>
                </span>
                <div className="mt-1.5 flex items-center rounded-xl border border-input bg-card px-3 shadow-[0_1px_2px_oklch(0.2_0.006_70/0.05)] transition-[border-color,box-shadow] focus-within:border-foreground focus-within:ring-[3px] focus-within:ring-foreground/10">
                  <span className="text-muted-foreground/70">$</span>
                  <input aria-label={zh ? "每月还不完的欠款" : "A balance you carry month to month"} type="text" inputMode="numeric" autoComplete="off"
                    value={balance ? fmtDollars(balance) : ""} placeholder="0" data-testid="match-balance"
                    onChange={(e) => setBalance(Number(e.target.value.replace(/[^0-9]/g, "").slice(0, 7) || 0))}
                    className="tnum h-11 w-full bg-transparent px-1.5 text-base outline-none" />
                </div>
              </label>
            </div>

            <Button className="mt-6 h-12 w-full rounded-full text-[15px]" disabled={busy || total <= 0} onClick={run} data-testid="match-run">
              {busy ? (zh ? "正在计算…" : "Running the numbers…") : (zh ? "算出我的卡" : "Match my cards")}
            </Button>
            {err && <p className="mt-3 text-sm text-[var(--warning)]">{err}</p>}
            <p className="mt-3 text-xs leading-relaxed text-muted-foreground">
              {zh
                ? `这是估算：数字基于你填的消费。连接银行后，${BRAND} 按你的真实交易精确计算——而且会盯着你的消费变化，随时更新。`
                : `This is an estimate on what you typed. Connect your bank and ${BRAND} computes the exact answer from your real transactions — and keeps it current as your spending moves.`}
            </p>
          </div>

          <div className="min-w-0 scroll-mt-20" ref={resultsRef}>
            {out && best ? (
              <motion.div initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} data-testid="match-results">
                {out.bt_pick && (
                  <div className="mb-4 rounded-2xl border bg-card" data-testid="match-bt-pick">
                    <div className="px-5 py-4">
                      <div className="flex items-start gap-4">
                        <MerchantLogo name={out.bt_pick.issuer} logo={out.bt_pick.logo} size="md" />
                        <div className="min-w-0 flex-1">
                          <p className="text-[13px] font-medium text-muted-foreground">
                            {zh ? "先把利息停下" : "First, stop the interest"}
                          </p>
                          <p className="mt-1 flex flex-wrap items-baseline gap-x-2">
                            <span className="tnum figure text-[26px] leading-none text-positive">{money(out.bt_pick.savings_cents, cur)}</span>
                            <span className="text-[12.5px] text-muted-foreground">
                              {zh ? "省下利息（已扣除转账手续费）" : "of interest saved, after the transfer fee"}
                            </span>
                          </p>
                        </div>
                      </div>
                      <p className="mt-2.5 text-[13px] leading-snug">
                        {zh
                          ? `把欠款转到 ${out.bt_pick.name}：0% 利息 ${out.bt_pick.intro_months} 个月，利息立刻停下，欠款按自己的节奏还。新消费照常刷下面的卡、每月全额还清即可。`
                          : `Move the balance to the ${out.bt_pick.name}: 0% interest for ${out.bt_pick.intro_months} months — the interest stops today and the balance shrinks on your schedule. The picks below still earn on new spending you clear each month.`}
                      </p>
                      {out.bt_pick.note && (
                        <p className="mt-1 text-[12px] text-muted-foreground">{out.bt_pick.note}</p>
                      )}
                      <div className="mt-3">
                        <ApplyButton cardId={out.bt_pick.id} surface="match-bt" zh={zh} />
                      </div>
                    </div>
                  </div>
                )}
                <div className="rounded-2xl border bg-card p-5 sm:p-6">
                  <fieldset>
                    <legend className="text-base font-medium">{zh ? "你想比较哪段时间？" : "When do you want the most value?"}</legend>
                    <div className="mt-2 flex flex-wrap gap-2">
                      {(["first", "ongoing"] as const).map((period) => (
                        <label key={period} className="cursor-pointer">
                          <input type="radio" name="reward-period" value={period} checked={horizon === period}
                            onChange={() => setHorizon(period)} className="peer sr-only" />
                          <span className="inline-flex min-h-10 items-center rounded-full bg-muted px-4 text-sm peer-checked:bg-foreground peer-checked:text-background peer-focus-visible:ring-2 peer-focus-visible:ring-ring peer-focus-visible:ring-offset-2">
                            {period === "first" ? (zh ? "第一年" : "First year") : (zh ? "之后每年" : "Later years")}
                          </span>
                        </label>
                      ))}
                    </div>
                  </fieldset>
                  <p className="mt-4 text-sm text-muted-foreground" role="status">
                    {ongoing ? (zh ? "不含开卡奖励，按每年扣除年费后的价值排名。" : "Ranked by yearly value after fees, without welcome bonuses.")
                      : (zh ? "按首年净值排名，计入按你的消费可拿到的开卡奖励。" : "Ranked by first-year value, including welcome bonuses your spending qualifies for.")}
                  </p>
                  <div className="mt-3 flex items-start gap-3.5">
                    <MerchantLogo name={best.issuer} logo={best.logo} size="lg" />
                    <div className="min-w-0 flex-1">
                      <p className="text-lg font-medium leading-tight">
                        <a href={`${zh ? "/zh" : ""}/cards/${best.id}`} className="hover:underline underline-offset-2">{best.name}</a>
                      </p>
                      <p className="mt-0.5 text-sm text-muted-foreground">
                        {best.issuer}{best.annual_fee_cents ? ` · ${zh ? "年费" : "fee"} ${money(best.annual_fee_cents, cur)}` : ` · ${zh ? "免年费" : "no annual fee"}`}
                        {best.fx_fee_pct === 0 && <span className="ml-1.5 inline-flex items-center gap-0.5 align-middle"><Plane className="size-3" />{zh ? "无外币手续费" : "no FX fee"}</span>}
                      </p>
                      <p className="mt-1 text-[13px] text-muted-foreground">{zh ? best.reason_zh : best.reason_en}</p>
                      <p className="mt-2 text-xs text-muted-foreground">{ongoing
                        ? (zh ? `首年 ${money(best.value_year1_cents, cur)}` : `First year: ${money(best.value_year1_cents, cur)}`)
                        : (zh ? `之后每年 ${money(best.value_annual_cents, cur)}` : `Later years: ${money(best.value_annual_cents, cur)}/yr`)}
                      </p>
                    </div>
                    <div className="shrink-0 text-right">
                      <p className="figure text-[34px] leading-none">{money(ongoing ? best.value_annual_cents : best.value_year1_cents, cur)}</p>
                      <p className="mt-1 text-xs text-muted-foreground">{ongoing ? (zh ? "之后每年净值" : "ongoing yearly net value") : (zh ? "第一年净值" : "first-year net value")}</p>
                      <div className="mt-2.5 flex justify-end">
                        {best.ineligible?.length ? <span className="max-w-28 text-xs text-muted-foreground">{zh ? "可能不符合申请条件" : "May not meet requirements"}</span> : <ApplyButton cardId={best.id} surface="match-hero" zh={zh} size="sm" />}
                      </div>
                    </div>
                  </div>
                  {out.foregone_annual_cents > 100 && (
                    <p className="mt-4 rounded-xl bg-muted/60 px-4 py-3 text-sm leading-relaxed" data-testid="match-foregone">
                      {zh
                        ? `不含开卡奖励，长期净值最高的卡比普通 1% 返现卡每年多约 ${money(out.foregone_annual_cents, cur)}。`
                        : `Without welcome bonuses, the best ongoing card beats a flat 1% card by about ${money(out.foregone_annual_cents, cur)} a year.`}
                    </p>
                  )}
                </div>

                <ul className="mt-4 divide-y overflow-hidden rounded-2xl border bg-card">
                  {alternatives.slice(0, 5).map((c) => (
                    <li key={c.id} className={cn("flex items-center gap-3.5 px-4 py-3.5 sm:px-5", (c.ineligible?.length ?? 0) > 0 && "opacity-55")}>
                      <MerchantLogo name={c.issuer} logo={c.logo} size="sm" />
                      <div className="min-w-0 flex-1">
                        <p className="text-[15px] font-medium leading-snug [display:-webkit-box] [-webkit-line-clamp:2] [-webkit-box-orient:vertical] overflow-hidden">
                          <a href={`${zh ? "/zh" : ""}/cards/${c.id}`} className="hover:underline underline-offset-2">{c.name}</a>
                          {c.id === out.best_no_fee && <span className="ml-2 rounded-full bg-muted px-2 py-0.5 text-[10px] font-semibold text-muted-foreground">{zh ? "最佳免年费" : "best no-fee"}</span>}
                          {c.ineligible?.includes("credit") && <span className="ml-2 text-[11px] text-[var(--warning)]">{zh ? "信用要求可能不符" : "credit requirement"}</span>}
                          {c.ineligible?.includes("income") && <span className="ml-2 text-[11px] text-[var(--warning)]">{zh ? "收入要求未达" : "income requirement"}</span>}
                        </p>
                        <p className="text-xs text-muted-foreground">{zh ? c.reason_zh : c.reason_en}</p>
                      </div>
                      <div className="shrink-0 text-right">
                        <p className="tnum text-[15px] font-medium">{money(ongoing ? c.value_annual_cents : c.value_year1_cents, cur)}</p>
                        <p className="text-[11px] text-muted-foreground">{ongoing ? (zh ? `首年 ${money(c.value_year1_cents, cur)}` : `first year ${money(c.value_year1_cents, cur)}`) : (zh ? `之后每年 ${money(c.value_annual_cents, cur)}` : `then ${money(c.value_annual_cents, cur)}/yr`)}</p>
                        {(c.ineligible?.length ?? 0) === 0 && (
                          <div className="mt-1.5 flex justify-end">
                            <ApplyButton cardId={c.id} surface="match" zh={zh} size="sm" />
                          </div>
                        )}
                      </div>
                    </li>
                  ))}
                </ul>

                <div className="mt-6 rounded-2xl border bg-foreground p-5 text-background sm:p-6" data-testid="match-cta">
                  <p className="font-display text-xl leading-snug">
                    {zh ? "这是估算。你的真实数字呢？" : "That's the estimate. What's your real number?"}
                  </p>
                  <p className="mt-2 text-sm leading-relaxed opacity-80">
                    {zh
                      ? `连接银行后，${BRAND} 用你真实的交易算这笔账——精确到每一类消费，还会把账单、税和安全垫一起算好。只读，随时删除。`
                      : `Connect your bank and ${BRAND} does this math on your real transactions — exact to each spending category, with your bills, taxes and cushion worked out too. Read-only, deletable anytime.`}
                  </p>
                  <div className="mt-4 flex flex-wrap gap-3">
                    <a href={`${home}?signup`} onClick={() => track("match_signup_clicked")} className="inline-flex h-11 items-center gap-1.5 rounded-full bg-background px-5 text-sm font-medium text-foreground transition-transform hover:scale-[1.02]">
                      {zh ? "免费开始" : "Start free"}<ArrowUpRight className="size-4" />
                    </a>
                    <button type="button" onClick={share} data-testid="match-share"
                      className="inline-flex h-11 items-center gap-1.5 rounded-full border border-background/30 px-5 text-sm opacity-90 transition-opacity hover:opacity-100">
                      <Share2 className="size-4" />{copied ? (zh ? "链接已复制" : "Link copied") : (zh ? "分享这个结果" : "Share this answer")}
                    </button>
                  </div>
                </div>

                <p className="mt-5 text-xs leading-relaxed text-muted-foreground">
                  {zh
                    ? "数字按卡片公开条款计算：返现比例、年度上限、年费和当前的开卡奖励。开卡奖励按你填的消费速度判断能否拿到。我们不收银行的推荐费——排名只看哪张卡对你最划算。"
                    : "Figures follow each card's published terms: reward rates, annual caps, fees and the current welcome offer, with the bonus counted only when your typed-in pace reaches it. We take no placement fees from banks — the ranking is only about what pays you most."}
                </p>
                <ApplyDisclosure zh={zh} className="mt-2" />
              </motion.div>
            ) : (
              <div className="flex h-full min-h-40 items-center justify-center rounded-2xl border border-dashed text-center">
                <p className="max-w-xs px-6 text-sm leading-relaxed text-muted-foreground">
                  {zh ? "填好左边的消费，这里会出现每张卡每年能为你带回多少钱。" : "Fill in your spending on the left and each card's yearly payback appears here."}
                </p>
              </div>
            )}
          </div>
        </section>
      </main>

      <footer className="border-t">
        <div className="mx-auto flex max-w-5xl flex-wrap items-center justify-between gap-3 px-5 py-6 text-sm text-muted-foreground sm:px-8">
          <Brand />
          <div className="flex gap-5">
            <a href={home} className="hover:text-foreground">{zh ? "主页" : "Home"}</a>
            <a href={zh ? "/zh/privacy" : "/privacy"} className="hover:text-foreground">{zh ? "隐私" : "Privacy"}</a>
            <a href={zh ? "/zh/terms" : "/terms"} className="hover:text-foreground">{zh ? "条款" : "Terms"}</a>
          </div>
        </div>
      </footer>
    </div>
  );
}
