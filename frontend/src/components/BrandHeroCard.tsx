import { useEffect, useRef, useState } from "react";
import { motion } from "motion/react";
import type { Lang } from "@/copy";
import { EASE_OUT } from "@/lib/motion";
import { cn } from "@/lib/utils";
import MerchantLogo from "./MerchantLogo";
import { Odometer } from "./motion";
import type { Kind } from "./storyHistory";

/**
 * The hero's one picture: five banks' accounts arriving in a single smoked-glass ledger and adding up to one number.
 * Balances are the Maya demo household's (a snapshot of the same synthetic ledger the demo opens), and the total
 * is computed from the rows below it, so the card can never show a sum its own lines don't support.
 * The landing's scroll story (LandingScene) tells the same household's story from these same rows.
 */
type Row = { bank: string; domain: string; name: Record<Lang, string>; kind: Record<Lang, string>; type: Kind; cents: number; tint: string };

export const ROWS: Row[] = [
  { bank: "Chase", domain: "chase.com", name: { en: "Total Checking", zh: "Total Checking" }, kind: { en: "Checking", zh: "支票账户" }, type: "checking", cents: 7452075, tint: "#3b82f6" },
  { bank: "Ally", domain: "ally.com", name: { en: "High Yield Savings", zh: "高息储蓄" }, kind: { en: "Savings", zh: "储蓄账户" }, type: "savings", cents: 1840000, tint: "#a855f7" },
  { bank: "Fidelity", domain: "fidelity.com", name: { en: "SEP IRA", zh: "SEP IRA" }, kind: { en: "Retirement", zh: "退休账户" }, type: "retirement", cents: 3215000, tint: "#34d399" },
  { bank: "Fidelity", domain: "fidelity.com", name: { en: "Individual Brokerage", zh: "个人证券账户" }, kind: { en: "Investments", zh: "投资" }, type: "brokerage", cents: 860000, tint: "#6ee7b7" },
  { bank: "American Express", domain: "americanexpress.com", name: { en: "Blue Cash Preferred", zh: "Blue Cash Preferred" }, kind: { en: "Credit card", zh: "信用卡" }, type: "card", cents: -78052, tint: "#60a5fa" },
  { bank: "Nelnet", domain: "nelnet.com", name: { en: "Direct Loan", zh: "学生贷款" }, kind: { en: "Student loan", zh: "学生贷款" }, type: "loan", cents: -1420000, tint: "#f59e0b" },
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
  const [hoveredIdx, setHoveredIdx] = useState<number | null>(null);
  const totalAbs = ROWS.reduce((s, r) => s + Math.abs(r.cents), 0);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const io = new IntersectionObserver(([e]) => { if (e.isIntersecting) { setGo(true); io.disconnect(); } }, { threshold: 0.3 });
    io.observe(el);
    return () => io.disconnect();
  }, []);
  useEffect(() => { if (!go) return; const id = window.setTimeout(() => setSummed(true), 260 + ROWS.length * 110); return () => window.clearTimeout(id); }, [go]);

  return (
    <div ref={ref} className="hero-card-wrap mx-auto w-full max-w-[460px]" data-testid="hero-accounts">
      <div className="hero-card dusk-glass">
        <div className="hero-card-head border-b border-white/[0.08] text-xs text-white/70">
          <span className="inline-flex items-center gap-2 rounded-full bg-white/[0.08] px-2.5 py-1 text-[11.5px] font-medium text-white/90 ring-1 ring-white/[0.1]">
            <span className="size-1.5 rounded-full bg-[var(--dusk-dot)]" aria-hidden="true" />
            {zh ? `${BANKS} 家银行 · ${ROWS.length} 个账户` : `${BANKS} banks · ${ROWS.length} accounts`}
          </span>
          <span className="text-[11.5px] text-white/60">{zh ? "演示家庭 · Maya" : "Demo household · Maya"}</span>
        </div>
        <div className="hero-card-body pb-4 text-white">
          <div className="flex items-baseline justify-between gap-3">
            <div>
              <p className="text-[12.5px] font-medium text-white/65">{zh ? "净资产" : "Net worth"}</p>
              <p className="hero-amount mt-1 text-[40px] text-white sm:text-[44px]">
                {summed ? <Odometer value={usd(net)} /> : <span className="text-white/25">$0.00</span>}
              </p>
            </div>
            <div className="text-right text-[12px] leading-relaxed text-white/65">
              <div>{zh ? "资产" : "Assets"} <span className="tnum font-medium text-white/95">{usd(assets)}</span></div>
              <div>{zh ? "负债" : "Debts"} <span className="tnum font-medium text-white/80">{usd(debts)}</span></div>
            </div>
          </div>

          {/* Each bank keeps its colour in the bar: many sources, one balance. Hovering syncs bar & account row. */}
          <div className="mt-4 flex h-2 gap-[3px] overflow-hidden rounded-full bg-white/[0.06]" aria-hidden="true">
            {ROWS.map((r, i) => (
              <motion.span key={i}
                onMouseEnter={() => setHoveredIdx(i)}
                onMouseLeave={() => setHoveredIdx(null)}
                className="h-full cursor-pointer rounded-full transition-opacity duration-150"
                style={{ background: r.tint, flexGrow: Math.abs(r.cents) }}
                initial={{ scaleX: 0, opacity: 0 }}
                animate={go ? { scaleX: 1, opacity: hoveredIdx !== null && hoveredIdx !== i ? 0.25 : r.cents < 0 ? 0.65 : 1 } : {}}
                transition={{ duration: 0.55, ease: EASE_OUT, delay: hoveredIdx === null ? 0.25 + i * 0.11 : 0 }} />
            ))}
          </div>

          <ul className="mt-4 divide-y divide-white/[0.08]">
            {ROWS.map((r, i) => {
              const lit = hoveredIdx === i;
              const pct = Math.max(1, Math.round((Math.abs(r.cents) / totalAbs) * 100));
              return (
                <motion.li key={r.name.en}
                  onMouseEnter={() => setHoveredIdx(i)}
                  onMouseLeave={() => setHoveredIdx(null)}
                  className={cn("flex items-center gap-3 rounded-xl px-2 -mx-2 py-2.5 transition-colors duration-150", lit && "bg-white/[0.08]")}
                  initial={{ opacity: 0, y: 8 }}
                  animate={go ? { opacity: hoveredIdx !== null && !lit ? 0.62 : 1, y: 0 } : {}}
                  transition={{ duration: 0.45, ease: EASE_OUT, delay: hoveredIdx === null ? 0.08 + i * 0.08 : 0 }}>
                  <MerchantLogo name={r.bank} logo={`/api/logo/${r.domain}`} size="sm" className="ring-1 ring-white/15" />
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-[13.5px] font-medium text-white/95">{r.name[lang]}</span>
                    <span className="block text-[11.5px] text-white/55">{r.bank} · {r.kind[lang]}{lit ? ` · ${pct}%` : ""}</span>
                  </span>
                  <span className={cn("tnum text-[13.5px] font-medium", r.cents < 0 ? "text-white/65" : "text-white/95")}>{usd(r.cents)}</span>
                </motion.li>
              );
            })}
          </ul>
        </div>
      </div>
    </div>
  );
}
