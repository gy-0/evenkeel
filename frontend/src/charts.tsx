import { useEffect, useRef, useState } from "react";
import type { Month, Scenario } from "./api";
import { day, money, month } from "./format";

const W = 720;
const H = 240;
const PAD = { l: 56, r: 12, t: 12, b: 28 };

export function ticks(max: number, min = 0): number[] {
  const span = Math.max(1, max - min);
  const raw = span / 4;
  const mag = 10 ** Math.floor(Math.log10(raw));
  const step = [1, 2, 2.5, 5, 10].map((m) => m * mag).find((s) => s >= raw) ?? raw;
  const out: number[] = [];
  for (let v = Math.floor(min / step) * step; v <= max + step / 2; v += step) out.push(v);
  return out;
}

export function compact(cents: number, currency: string): string {
  const v = cents / 100;
  const p = currency === "CAD" ? "C$" : "$";
  if (Math.abs(v) >= 1000) return (v < 0 ? "-" : "") + p + (Math.abs(v) / 1000).toFixed(Math.abs(v) >= 10000 ? 0 : 1) + "k";
  return (v < 0 ? "-" : "") + p + Math.abs(Math.round(v));
}

export function BacktestChart({ months, paycheckMonthly, currency }: { months: Month[]; paycheckMonthly: number; currency: string }) {
  const [hover, setHover] = useState<number | null>(null);
  const data = months.filter((m) => m.paychecks > 0 || m.net_cents > 0);
  const max = Math.max(paycheckMonthly * 1.2, ...data.map((m) => m.net_cents), 1);
  const ys = ticks(max);
  const top = ys[ys.length - 1];
  const iw = W - PAD.l - PAD.r;
  const ih = H - PAD.t - PAD.b;
  const bw = iw / data.length;
  const y = (v: number) => PAD.t + ih - (v / top) * ih;
  const lineY = y(paycheckMonthly);
  const h = hover !== null ? data[hover] : null;
  return (
    <figure className="chart">
      <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label="Monthly after-tax income compared with the fixed paycheck">
        {ys.map((v) => (
          <g key={v}>
            <line x1={PAD.l} x2={W - PAD.r} y1={y(v)} y2={y(v)} className="grid" />
            <text x={PAD.l - 8} y={y(v) + 4} className="axis" textAnchor="end">{compact(v, currency)}</text>
          </g>
        ))}
        {data.map((m, i) => {
          const short = m.net_cents < paycheckMonthly;
          const x = PAD.l + i * bw + bw * 0.18;
          return (
            <g key={m.month} onMouseEnter={() => setHover(i)} onMouseLeave={() => setHover(null)}>
              <rect x={PAD.l + i * bw} y={PAD.t} width={bw} height={ih} fill="transparent" />
              <rect x={x} y={y(m.net_cents)} width={bw * 0.64} height={Math.max(0, PAD.t + ih - y(m.net_cents))} rx={4} className={m.partial ? "bar partial" : short ? "bar short" : "bar"} />
              <text x={PAD.l + i * bw + bw / 2} y={H - 8} className="axis" textAnchor="middle">{month(m.month)}</text>
            </g>
          );
        })}
        <line x1={PAD.l} x2={W - PAD.r} y1={lineY} y2={lineY} className="payline" />
        <text x={W - PAD.r} y={lineY - 6} className="paylabel" textAnchor="end">Fixed paycheck {compact(paycheckMonthly, currency)}/mo</text>
      </svg>
      <figcaption>
        {h ? (
          <span><b>{month(h.month, false)}</b>{h.partial ? " (partial month)" : ""}: {money(h.net_cents, currency)} came in after tax · you paid yourself {money(h.paid_cents, currency)} · buffer ended at {money(h.buffer_end_cents, currency)}</span>
        ) : (
          <span><i className="swatch bar" /> after-tax income <i className="swatch short" /> months below the paycheck <i className="swatch partial" /> partial month, not counted <i className="swatch line" /> fixed paycheck</span>
        )}
      </figcaption>
    </figure>
  );
}

export function RunwayChart({ a, b, currency, pay }: { a: Scenario; b: Scenario; currency: string; pay: number }) {
  const all = [...a.series, ...b.series].map((p) => p.buffer_cents);
  const max = Math.max(...all, pay);
  const min = Math.min(0, ...all);
  const ys = ticks(max, min);
  const lo = Math.min(ys[0], min);
  const hi = Math.max(ys[ys.length - 1], max);
  const iw = W - PAD.l - PAD.r;
  const ih = H - PAD.t - PAD.b;
  const n = Math.max(a.series.length, b.series.length);
  const x = (i: number) => PAD.l + (i / Math.max(1, n - 1)) * iw;
  const y = (v: number) => PAD.t + ih - ((v - lo) / (hi - lo)) * ih;
  const path = (s: Scenario) => s.series.map((p, i) => `${i ? "L" : "M"}${x(i).toFixed(1)},${y(p.buffer_cents).toFixed(1)}`).join(" ");
  const labelEvery = Math.ceil(n / 6);
  const same = a.monthly_income_cents === b.monthly_income_cents;
  return (
    <figure className="chart">
      <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label="Buffer after each future paycheck under two income scenarios">
        {ys.map((v) => (
          <g key={v}>
            <line x1={PAD.l} x2={W - PAD.r} y1={y(v)} y2={y(v)} className={v === 0 ? "grid zero" : "grid"} />
            <text x={PAD.l - 8} y={y(v) + 4} className="axis" textAnchor="end">{compact(v, currency)}</text>
          </g>
        ))}
        {a.series.map((p, i) => (i % labelEvery === 0 ? <text key={p.date} x={x(i)} y={H - 8} className="axis" textAnchor="middle">{day(p.date, false)}</text> : null))}
        {!same && <path d={path(b)} className="run slow" />}
        <path d={path(a)} className={same ? "run slow" : "run none"} />
      </svg>
      <figcaption>
        {same ? (
          <span><i className="swatch slow" /> no new income. Your slowest months brought in nothing, so the cautious case is the same.</span>
        ) : (<>
        <i className="swatch slow" /> income like your slow months ({money(b.monthly_income_cents, currency)}/mo) <i className="swatch none" /> no new income at all
        </>)}
      </figcaption>
    </figure>
  );
}

function useWidth<T extends HTMLElement>(fallback: number) {
  const ref = useRef<T>(null);
  const [w, setW] = useState(fallback);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const ro = new ResizeObserver(([e]) => setW(Math.max(200, Math.round(e.contentRect.width))));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  return [ref, w] as const;
}

/** Net worth by month, drawn at the container's real pixel width so labels stay legible on phones. */
export function NetWorthChart({ history, currency }: { history: { month: string; net_cents: number }[]; currency: string }) {
  const [ref, w] = useWidth<HTMLDivElement>(520);
  const [hover, setHover] = useState<number | null>(null);
  if (history.length < 2) return null;
  const h = 168, pad = { l: 52, r: 10, t: 12, b: 24 };
  const vals = history.map((p) => p.net_cents);
  let lo = Math.min(...vals), hi = Math.max(...vals);
  if (hi === lo) { hi += 10000; lo -= 10000; }
  const ys = ticks(hi, lo);
  const top = ys[ys.length - 1], bottom = ys[0];
  const iw = w - pad.l - pad.r, ih = h - pad.t - pad.b;
  const x = (i: number) => pad.l + (i / (history.length - 1)) * iw;
  const y = (v: number) => pad.t + ih - ((v - bottom) / (top - bottom || 1)) * ih;
  const line = history.map((p, i) => `${i ? "L" : "M"}${x(i).toFixed(1)},${y(p.net_cents).toFixed(1)}`).join(" ");
  const step = Math.max(1, Math.ceil(history.length / Math.max(2, Math.floor(iw / 52))));
  const sel = hover ?? history.length - 1;
  const p = history[sel];
  const tipLeft = Math.min(Math.max(x(sel), pad.l + 56), w - pad.r - 56);
  const pick = (clientX: number, el: Element) => {
    const r = el.getBoundingClientRect();
    const i = Math.round(((clientX - r.left - pad.l) / iw) * (history.length - 1));
    setHover(Math.max(0, Math.min(history.length - 1, i)));
  };
  return (
    <div className="nwchart" ref={ref}>
      <svg width={w} height={h} role="img" aria-label={`Net worth by month, from ${compact(vals[0], currency)} in ${month(history[0].month, false)} to ${compact(vals[vals.length - 1], currency)} now`}
        onPointerMove={(e) => pick(e.clientX, e.currentTarget)} onPointerDown={(e) => pick(e.clientX, e.currentTarget)} onPointerLeave={() => setHover(null)}>
        <defs>
          <linearGradient id="nwfill" x1="0" x2="0" y1="0" y2="1">
            <stop offset="0" stopColor="#9fd9c2" stopOpacity="0.35" />
            <stop offset="1" stopColor="#9fd9c2" stopOpacity="0" />
          </linearGradient>
        </defs>
        {ys.map((v) => (
          <g key={v}>
            <line x1={pad.l} x2={w - pad.r} y1={y(v)} y2={y(v)} className={v === 0 && bottom < 0 ? "nw-grid zero" : "nw-grid"} />
            <text x={pad.l - 8} y={y(v) + 4} textAnchor="end" className="nw-axis">{compact(v, currency)}</text>
          </g>
        ))}
        {history.map((m, i) => (i % step === (history.length - 1) % step) && (
          <text key={m.month} x={x(i)} y={h - 6} textAnchor="middle" className={i === sel ? "nw-axis on" : "nw-axis"}>{month(m.month)}{i === 0 || m.month.endsWith("-01") ? ` ’${m.month.slice(2, 4)}` : ""}</text>
        ))}
        <path d={`${line} L${x(history.length - 1)},${pad.t + ih} L${pad.l},${pad.t + ih} Z`} fill="url(#nwfill)" />
        <path d={line} className="nw-line" />
        <line x1={x(sel)} x2={x(sel)} y1={pad.t} y2={pad.t + ih} className="nw-cursor" />
        <circle cx={x(sel)} cy={y(p.net_cents)} r={5} className="nw-dot" />
      </svg>
      <div className="nw-tip" style={{ left: tipLeft }} aria-hidden="true">
        <span>{month(p.month, false)}</span><b>{money(p.net_cents, currency)}</b>
      </div>
    </div>
  );
}
