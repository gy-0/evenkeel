import { useEffect, useRef } from "react";
import type { MonthlyBrief } from "@/api";
import { BRAND } from "@/brand";
import { day, money, month } from "@/format";
import { cn } from "@/lib/utils";
import { Odometer } from "@/components/motion";
import Tilt from "react-parallax-tilt";

type Line = { key: string; label: string; cents: number; sign?: "+" | "−" };

/**
 * The month as a till receipt: money in, what went out in three lines, what was kept.
 * Every line is a field of the backend's month brief, so in − out = kept to the cent (the receipt test checks it).
 * It prints the way a till does: the paper rises out of the slot header first, at a steady feed with a quick start
 * and stop, the print head glowing while it runs; then it is torn off and settles. Nothing moves under reduced motion.
 * Picking another month does not reprint: the same paper stays, each amount rolls to the new month's figure, lines
 * that stay slide to their new places, and lines only the new month has fade in after half the move.
 */
export default function MonthReceipt({ m, cur, zh, asOf, leaksYearly }: { m: MonthlyBrief; cur: string; zh: boolean; asOf: string; leaksYearly: number }) {
  const L = (en: string, cn: string) => (zh ? cn : en);
  const out: Line[] = [
    { key: "essentials", label: L("Essentials", "必需开支"), cents: m.essentials_cents, sign: "−" },
    { key: "flexible", label: L("Flexible", "弹性开支"), cents: m.flexible_cents, sign: "−" },
    ...(m.tax_fees_cents > 0 ? [{ key: "tax", label: L("Taxes & fees", "税和手续费"), cents: m.tax_fees_cents, sign: "−" as const }] : []),
  ];
  const amt = (l: Line) => (l.sign === "−" && l.cents ? "−" : "") + money(l.cents, cur, true);
  const kept = m.net_cents;
  const top = m.top_charges.slice(0, 3);
  // Figures land as printed on the first print; after a month switch they roll from what was on the paper.
  const first = useRef(m.month);
  const switched = useRef(false);
  if (m.month !== first.current) switched.current = true;
  const roll = switched.current;
  const shortDate = (iso: string) => (zh ? `${Number(iso.slice(5, 7))}/${Number(iso.slice(8, 10))}` : `${iso.slice(5, 7)}/${iso.slice(8, 10)}`);

  return (
    <Tilt tiltMaxAngleX={5} tiltMaxAngleY={7} perspective={1000} glareEnable glareMaxOpacity={0.12} scale={1.015} transitionSpeed={450}>
    <figure className="receipt-feed" aria-label={L(`Receipt for ${month(m.month, false)}`, `${month(m.month, false)}月结小票`)} data-testid="month-receipt">
      <Printer page={m.month}>
          <header className="text-center">
            <p className="receipt-brand">{BRAND}</p>
            <p>{L("Monthly close", "月结")} · {month(m.month, false)}{m.partial && L(" · so far", " · 进行中")}</p>
          </header>
          <hr className="receipt-rule" />
          <dl className="space-y-1">
            <Row label={L("Money in", "收入")} value={money(m.income_cents, cur, true)} cents={m.income_cents} k="income" roll={roll} />
            {out.map((l) => <Row key={l.key} label={l.label} value={amt(l)} cents={-l.cents} k={l.key} roll={roll} />)}
          </dl>
          <hr className="receipt-rule receipt-rule-double" />
          <dl className="space-y-1">
            {m.partial
              ? <Row strong label={L("Spent so far", "目前已花")} value={money(m.spending_cents, cur, true)} k="spent" roll={roll} />
              : <Row strong label={kept >= 0 ? L("Kept", "存下") : L("Short", "超支")} value={(kept < 0 ? "−" : "") + money(Math.abs(kept), cur, true)} cents={kept} k="kept" roll={roll} />}
            {m.savings_rate !== null && !m.partial && <>
              <Row label={L("Savings rate", "储蓄率")} value={`${m.savings_rate < 0 ? "−" : ""}${Math.abs(m.savings_rate)}%`} k="rate" roll={roll} />
              {m.savings_rate > 0 && <p data-line="per100" className="text-right opacity-70">{L(`$${Math.round(m.savings_rate)} of every $100 stayed`, `每进账 $100 留下 $${Math.round(m.savings_rate)}`)}</p>}
            </>}
            {m.net_worth_delta_cents !== null && <Row label={L("Net worth", "净资产变化")} value={(m.net_worth_delta_cents >= 0 ? "+" : "−") + money(Math.abs(m.net_worth_delta_cents), cur, true)} k="networth" roll={roll} />}
          </dl>
          {top.length > 0 && <>
            <hr className="receipt-rule" />
            <p className="mb-1">{L("Largest charges", "最大的几笔")}</p>
            <ul className="space-y-1">
              {top.map((t) => <li key={t.id} data-line={t.id} className="flex gap-2"><span className="shrink-0 opacity-70">{shortDate(t.date)}</span><span className="min-w-0 flex-1 truncate">{t.merchant}</span><span className="shrink-0">{money(t.amount_cents, cur, true)}</span></li>)}
            </ul>
          </>}
          {leaksYearly > 0 && <>
            <hr className="receipt-rule" />
            <Row label={L("Slipping away, per year", "悄悄流走 / 年")} value={money(leaksYearly, cur)} k="leaks" />
          </>}
          <hr className="receipt-rule" />
          <Barcode seed={m.month + m.net_cents} />
          <p className="mt-2 text-center opacity-70">{L("Printed", "打印于")} {day(asOf)}</p>
      </Printer>
    </figure>
    </Tilt>
  );
}

/** Feed: a quick start, a steady middle, a quick stop — a motor, not a spring. */
const feed = (t: number) => {
  const a = 0.14, b = 0.82, v = 1 / (1 - a / 2 - (1 - b) / 2);
  if (t < a) return (v * t * t) / (2 * a);
  if (t < b) return v * (a / 2 + (t - a));
  const u = 1 - t;
  return 1 - (v * u * u) / (2 * (1 - b));
};

function Printer({ page, children }: { page: string; children: React.ReactNode }) {
  const win = useRef<HTMLDivElement>(null);
  const paper = useRef<HTMLDivElement>(null);
  const printedOnce = useRef(false);
  useEffect(() => {
    const w = win.current, p = paper.current;
    if (!w || !p || matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    let raf = 0;
    const runFeed = (fast: boolean) => {
      const h = p.offsetHeight;
      const ms = fast ? 520 : Math.min(1650, Math.max(900, h * 2.3));
      const t0 = performance.now();
      w.dataset.printing = "true";
      p.style.transform = `translateY(${h}px)`;
      const step = (now: number) => {
        const t = Math.min(1, (now - t0) / ms);
        p.style.transform = `translateY(${(1 - feed(t)) * h}px)`;
        if (t < 1) { raf = requestAnimationFrame(step); return; }
        delete w.dataset.printing;
        p.style.transform = "";
        p.animate([{ transform: "none" }, { transform: "translateY(-4px) rotate(-0.5deg)" }, { transform: "none" }],
          { duration: 360, easing: "cubic-bezier(.2,.8,.2,1)" });
      };
      raf = requestAnimationFrame(step);
    };
    if (printedOnce.current) {
      // Switching months feeds a crisp fresh receipt straight out of the printer slot — no artificial text sliding.
      runFeed(true);
      return () => cancelAnimationFrame(raf);
    }
    p.style.transform = "translateY(100%)";
    const io = new IntersectionObserver(([e]) => {
      if (!e.isIntersecting) return;
      io.disconnect();
      printedOnce.current = true;
      runFeed(false);
    }, { threshold: 0.2 });
    io.observe(w);
    return () => { io.disconnect(); cancelAnimationFrame(raf); };
  }, [page]);
  return (
    <>
      <div ref={win} className="receipt-window">
        <div ref={paper} className="receipt">{children}</div>
      </div>
      <div className="receipt-slot" aria-hidden="true" />
    </>
  );
}

function Row({ label, value, cents, k, strong = false, roll = false }: { label: string; value: string; cents?: number; k: string; strong?: boolean; roll?: boolean }) {
  // the sign stays put; the figure after it rolls
  const [, sign, figure] = /^([+−]?)(.*)$/.exec(value)!;
  return (
    <div className={cn("flex items-baseline gap-2", strong && "receipt-strong")} data-line={k} data-cents={cents}>
      <dt className="min-w-0 truncate">{label}</dt>
      <span className="receipt-leader" aria-hidden="true" />
      <dd className="shrink-0">{sign}<Odometer value={figure} instant={!roll} /></dd>
    </div>
  );
}

/** Decorative bars, the same for the same month so a reprint looks like a reprint. */
function Barcode({ seed }: { seed: string }) {
  let h = 2166136261;
  for (const ch of seed) h = Math.imul(h ^ ch.charCodeAt(0), 16777619);
  const bars: [number, number][] = [];
  for (let x = 0; x < 200;) { h = Math.imul(h ^ (h >>> 13), 1274126177); const w = 1 + ((h >>> 3) & 3); bars.push([x, w]); x += w + 1 + ((h >>> 7) & 1); }
  return (
    <svg viewBox="0 0 200 36" className="mx-auto h-9 w-full max-w-[220px]" aria-hidden="true" preserveAspectRatio="none">
      {bars.map(([x, w]) => <rect key={x} x={x} y="0" width={w} height="36" fill="currentColor" />)}
    </svg>
  );
}
