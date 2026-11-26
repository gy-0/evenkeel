import { useEffect, useRef, useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import MerchantLogo from "./MerchantLogo";
import { getJson } from "@/api";
import { cn } from "@/lib/utils";

type HeroRow = { bank: string; domain: string | null; name: string; mask: string; cents: number };
export type Snapshot = { as_of: string; currency: string; net_cents: number; safe_cents: number; due_30_cents: number; subscriptions_monthly_cents: number; accounts: HeroRow[]; forecast_low_cents: number; forecast_low_date: string; paycheck_cents: number; paycheck_schedule: string; subscriptions: { merchant: string; logo?: string | null; next_date: string; amount_cents: number; price_change?: { from_cents: number; to_cents: number; date: string } | null }[] };

/** The core promise, played once: five banks' accounts land in one list and add up to one number. The small
 * fallback below is replaced by a live server-side Maya snapshot, so the marketing example cannot drift from the demo. */
const FALLBACK_ROWS: HeroRow[] = [
  { bank: "Chase", domain: "chase.com", name: "Total Checking", mask: "0042", cents: 4957177 },
  { bank: "Ally Bank", domain: "ally.com", name: "High Yield Savings", mask: "4412", cents: 1840000 },
  { bank: "American Express", domain: "americanexpress.com", name: "Blue Cash Preferred", mask: "8821", cents: -65639 },
  { bank: "Fidelity", domain: "fidelity.com", name: "SEP IRA", mask: "3307", cents: 3215000 },
  { bank: "Fidelity", domain: "fidelity.com", name: "Individual Brokerage", mask: "3310", cents: 860000 },
  { bank: "Nelnet", domain: "nelnet.com", name: "Direct Loan", mask: "0915", cents: -1420000 },
];
const FALLBACK_STATS = { safe_cents: 6525952, due_30_cents: 271225, subscriptions_monthly_cents: 12796 };
let snapshotRequest: Promise<Snapshot> | null = null;
const fmt = (c: number, cents = true) => (c < 0 ? "−" : "") + "$" + (Math.abs(c) / 100).toLocaleString("en-US", { minimumFractionDigits: cents ? 2 : 0, maximumFractionDigits: cents ? 2 : 0 });

function useCount(target: number, ms = 700) {
  const [v, setV] = useState(target);
  const from = useRef(target);
  useEffect(() => {
    const a = from.current, t0 = performance.now();
    let raf = 0;
    const step = (now: number) => {
      const k = Math.min(1, (now - t0) / ms), e = 1 - Math.pow(1 - k, 4);
      const x = Math.round(a + (target - a) * e);
      from.current = x; setV(x);
      if (k < 1) raf = requestAnimationFrame(step);
    };
    raf = requestAnimationFrame(step);
    return () => cancelAnimationFrame(raf);
  }, [target, ms]);
  return v;
}

export function useDemoSnapshot() {
  const [snapshot, setSnapshot] = useState<Snapshot | null>(null);
  useEffect(() => {
    let live = true;
    snapshotRequest ??= getJson<Snapshot>("/api/demo_snapshot/maya");
    snapshotRequest.then((s) => { if (live) setSnapshot(s); }).catch(() => { /* the static fallback remains a close, clearly synthetic example */ });
    return () => { live = false; };
  }, []);
  return snapshot;
}

export default function HeroAccounts({ className, lang = "en" }: { className?: string; lang?: "en" | "zh" }) {
  const zh = lang === "zh";
  const [n, setN] = useState(0);
  const snapshot = useDemoSnapshot();
  const [visible, setVisible] = useState(false);
  const [ready, setReady] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const io = new IntersectionObserver(([e]) => {
      if (!e.isIntersecting) return;
      io.disconnect();
      setVisible(true);
    }, { threshold: 0.3 });
    if (root.current) io.observe(root.current);
    return () => io.disconnect();
  }, []);
  // Play the sequence once the live snapshot is in, so the numbers never swap mid-count-up;
  // if the API is slow, start with the fallback after 900ms rather than leaving the card empty.
  useEffect(() => { if (snapshot) setReady(true); }, [snapshot]);
  useEffect(() => { const t = window.setTimeout(() => setReady(true), 900); return () => window.clearTimeout(t); }, []);
  useEffect(() => {
    if (!visible || !ready) return;
    let id = 0;
    const tick = (k: number) => { setN(k); if (k < rows.length) id = window.setTimeout(() => tick(k + 1), k === 0 ? 500 : 520); };
    tick(0);
    return () => window.clearTimeout(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [visible, ready]);
  // Ascending by balance: debts land first — acknowledged, but never the finale —
  // and the sequence ends on the strongest asset, so the hero closes on a high note.
  const rows = [...(snapshot?.accounts ?? FALLBACK_ROWS)].sort((a, b) => a.cents - b.cents);
  const stats = snapshot ?? FALLBACK_STATS;
  // The headline rolls from zero straight to the final net worth the moment the first account lands.
  // It deliberately does not track partial sums: debts arrive among the rows and a number that climbs
  // to a peak and then falls reads as loss, ending the hero on a downbeat.
  const total = useCount(n > 0 ? rows.reduce((s, r) => s + r.cents, 0) : 0, 1800);
  const banks = new Set(rows.slice(0, n).map((r) => r.bank)).size;
  const done = n === rows.length;
  return (
    <div ref={root} className={cn("relative w-full", className)} aria-label="Six accounts at five banks adding up to one net worth">
      <div className="overflow-hidden rounded-[22px] border border-white/80 bg-white/90 shadow-float backdrop-blur-xl">
        <div className="px-6 pb-4 pt-5">
          <p className="flex items-center justify-between text-xs text-[#5b6b82]">
            <span>{zh ? "净资产" : "Net worth"}</span>
            <span className="tnum">{zh ? `${banks} 家银行 · ${n} 个账户` : `${banks} ${banks === 1 ? "bank" : "banks"} · ${n} ${n === 1 ? "account" : "accounts"}`}</span>
          </p>
          <p className="tnum mt-1 font-display text-[46px] leading-none tracking-[-0.02em]">{fmt(total, false)}</p>
        </div>
        <ul className="border-t border-[#e3e8ee]/80">
          <AnimatePresence initial={false}>
            {rows.slice(0, n).map((r) => (
              <motion.li key={r.mask} layout initial={{ opacity: 0, height: 0, y: -8 }} animate={{ opacity: 1, height: "auto", y: 0 }}
                transition={{ duration: 0.45, ease: [0.25, 1, 0.5, 1] }} className="border-b border-[#e3e8ee]/60 last:border-b-0">
                <div className="flex items-center gap-3 px-6 py-3">
                  <MerchantLogo name={r.bank} logo={r.domain ? `/api/logo/${r.domain}` : undefined} size="sm" />
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-medium">{r.name}</p>
                    <p className="text-xs text-[#5b6b82]">{r.bank} •• {r.mask}</p>
                  </div>
                  <span className={cn("tnum text-sm font-semibold", r.cents < 0 && "text-[#5b6b82]")}>{fmt(r.cents)}</span>
                </div>
              </motion.li>
            ))}
          </AnimatePresence>
          {n === 0 && <li className="px-6 py-10 text-center text-sm text-[#8792a2]">{zh ? "正在连接你的银行…" : "Connecting your banks…"}</li>}
        </ul>
        <motion.div initial={false} animate={{ opacity: done ? 1 : 0, height: done ? "auto" : 0 }} transition={{ duration: 0.4, ease: [0.25, 1, 0.5, 1] }}
          className="grid grid-cols-3 gap-3 overflow-hidden border-t border-[#e3e8ee]/80 bg-[#f8fafc] text-xs">
          {(zh
            ? [["可安全花", fmt(stats.safe_cents, false)], ["30 天内账单", fmt(stats.due_30_cents, false)], ["订阅", fmt(stats.subscriptions_monthly_cents, false) + "/月"]]
            : [["Safe to spend", fmt(stats.safe_cents, false)], ["Bills, 30 days", fmt(stats.due_30_cents, false)], ["Subscriptions", fmt(stats.subscriptions_monthly_cents, false) + "/mo"]]
          ).map(([k, v]) => (
            <div key={k} className="px-4 py-3.5 sm:px-6"><p className="text-[#5b6b82]">{k}</p><p className="tnum mt-0.5 text-sm font-semibold">{v}</p></div>
          ))}
        </motion.div>
      </div>
    </div>
  );
}
