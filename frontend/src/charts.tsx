import { useState } from "react";
import type { Month, Scenario } from "./api";
import { day, money, month } from "./format";

const W = 720;
const H = 240;
const PAD = { l: 56, r: 12, t: 12, b: 28 };

function ticks(max: number, min = 0): number[] {
  const span = Math.max(1, max - min);
  const raw = span / 4;
  const mag = 10 ** Math.floor(Math.log10(raw));
  const step = [1, 2, 2.5, 5, 10].map((m) => m * mag).find((s) => s >= raw) ?? raw;
  const out: number[] = [];
  for (let v = Math.floor(min / step) * step; v <= max + step / 2; v += step) out.push(v);
  return out;
}

function compact(cents: number, currency: string): string {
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
