import { useEffect, useRef, useState } from "react";
import { motion } from "motion/react";
import type { Lang } from "@/copy";
import { EASE_OUT } from "@/lib/motion";
import { cn } from "@/lib/utils";
import MerchantLogo from "./MerchantLogo";
import { Odometer } from "./motion";
import type { Kind } from "./storyHistory";

/**
 * The hero's one picture: five banks' accounts arriving in a single list and adding up to one number.
 * Balances are the Maya demo household's (a snapshot of the same synthetic ledger the demo opens), and the total
 * is computed from the rows below it, so the card can never show a sum its own lines don't support.
 * The landing's scroll story (LandingScene) tells the same household's story from these same rows.
 */
type Row = { bank: string; domain: string; name: Record<Lang, string>; kind: Record<Lang, string>; type: Kind; cents: number; tint: string };

export const ROWS: Row[] = [
  { bank: "Chase", domain: "chase.com", name: { en: "Total Checking", zh: "Total Checking" }, kind: { en: "Checking", zh: "支票账户" }, type: "checking", cents: 7452075, tint: "#117aca" },
  { bank: "Ally", domain: "ally.com", name: { en: "High Yield Savings", zh: "高息储蓄" }, kind: { en: "Savings", zh: "储蓄账户" }, type: "savings", cents: 1840000, tint: "#8a3b97" },
  { bank: "Fidelity", domain: "fidelity.com", name: { en: "SEP IRA", zh: "SEP IRA" }, kind: { en: "Retirement", zh: "退休账户" }, type: "retirement", cents: 3215000, tint: "#4a8a2c" },
  { bank: "Fidelity", domain: "fidelity.com", name: { en: "Individual Brokerage", zh: "个人证券账户" }, kind: { en: "Investments", zh: "投资" }, type: "brokerage", cents: 860000, tint: "#6fae4a" },
  { bank: "American Express", domain: "americanexpress.com", name: { en: "Blue Cash Preferred", zh: "Blue Cash Preferred" }, kind: { en: "Credit card", zh: "信用卡" }, type: "card", cents: -78052, tint: "#2e77d0" },
  { bank: "Nelnet", domain: "nelnet.com", name: { en: "Direct Loan", zh: "学生贷款" }, kind: { en: "Student loan", zh: "学生贷款" }, type: "loan", cents: -1420000, tint: "#e0782f" },
];

export const usd = (cents: number) => (cents < 0 ? "−" : "") + "$" + (Math.abs(cents) / 100).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const BANKS = new Set(ROWS.map((r) => r.bank)).size;

export default function BrandHeroCard({ lang }: { lang: Lang }) {
  const zh = lang === "zh";
  const net = ROWS.reduce((s, r) => s + r.cents, 0);
  const assets = ROWS.filter((r) => r.cents > 0).reduce((s, r) => s + r.cents, 0);
  const debts = -ROWS.filter((r) => r.cents < 0).reduce((s, r) => s + r.cents, 0);

  // The total only counts up once the rows have landed, so the eye reads "these, therefore this".
  const ref = useRef<HTMLDivElement>(null);
  const [go, setGo] = useState(false);
  const [summed, setSummed] = useState(false);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const io = new IntersectionObserver(([e]) => { if (e.isIntersecting) { setGo(true); io.disconnect(); } }, { threshold: 0.3 });
    io.observe(el);
    return () => io.disconnect();
  }, []);
  useEffect(() => { if (!go) return; const id = window.setTimeout(() => setSummed(true), 260 + ROWS.length * 110); return () => window.clearTimeout(id); }, [go]);

  return (
    <div ref={ref} className="hero-card-wrap mx-auto w-full max-w-[440px]" data-testid="hero-accounts">
      <div className="hero-card">
        <div className="hero-card-head text-xs text-muted-foreground">
          <span className="flex items-center gap-2">
            <span className="relative flex size-2"><span className="absolute inline-flex size-full animate-ping rounded-full bg-positive/60" /><span className="relative inline-flex size-2 rounded-full bg-positive" /></span>
            {zh ? `${BANKS} 家银行 · ${ROWS.length} 个账户` : `${BANKS} banks · ${ROWS.length} accounts`}
          </span>
          <span>{zh ? "演示家庭 · Maya" : "Demo household · Maya"}</span>
        </div>
        <div className="hero-card-body pb-4">
          <p className="text-sm font-semibold">{zh ? "净资产" : "Net worth"}</p>
          <p className="hero-amount mt-2 text-[52px] sm:text-[60px]">
            {summed ? <Odometer value={usd(net)} /> : <span className="text-muted-foreground/30">$0.00</span>}
          </p>
          <p className="mt-2 text-[12.5px] text-muted-foreground">
            {zh ? <>资产 <span className="tnum text-foreground">{usd(assets)}</span> · 负债 <span className="tnum text-foreground">{usd(debts)}</span></>
              : <>Assets <span className="tnum text-foreground">{usd(assets)}</span> · Debts <span className="tnum text-foreground">{usd(debts)}</span></>}
          </p>

          {/* Each bank keeps its colour in the bar: many sources, one balance. */}
          <div className="mt-4 flex h-1.5 gap-[3px] overflow-hidden rounded-full" aria-hidden="true">
            {ROWS.map((r, i) => (
              <motion.span key={i} className="h-full rounded-full" style={{ background: r.tint, flexGrow: Math.abs(r.cents) }}
                initial={{ scaleX: 0, opacity: 0 }} animate={go ? { scaleX: 1, opacity: r.cents < 0 ? 0.45 : 1 } : {}}
                transition={{ duration: 0.7, ease: EASE_OUT, delay: 0.25 + i * 0.11 }} />
            ))}
          </div>

          <ul className="mt-4 divide-y divide-border/70">
            {ROWS.map((r, i) => (
              <motion.li key={r.name.en} className="flex items-center gap-3 py-2.5"
                initial={{ opacity: 0, x: i % 2 ? 28 : -28, filter: "blur(6px)" }}
                animate={go ? { opacity: 1, x: 0, filter: "blur(0px)" } : {}}
                transition={{ duration: 0.6, ease: EASE_OUT, delay: 0.1 + i * 0.11 }}>
                <MerchantLogo name={r.bank} logo={`/api/logo/${r.domain}`} size="sm" />
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-[13.5px] font-medium">{r.name[lang]}</span>
                  <span className="block text-[11.5px] text-muted-foreground">{r.bank} · {r.kind[lang]}</span>
                </span>
                <span className={cn("tnum text-[13.5px] font-medium", r.cents < 0 && "text-muted-foreground")}>{usd(r.cents)}</span>
              </motion.li>
            ))}
          </ul>
        </div>
      </div>
    </div>
  );
}
