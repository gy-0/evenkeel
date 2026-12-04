import { Fragment, useEffect, useId, useLayoutEffect, useMemo, useRef, useState, type CSSProperties, type RefObject } from "react";
import { Lock } from "lucide-react";
import type { Lang } from "@/copy";
import { BRAND } from "@/brand";
import { cn } from "@/lib/utils";
import { ROWS, usd } from "./BrandHeroCard";
import MerchantLogo from "./MerchantLogo";
import { Odometer } from "./motion";
import { STORY_DAYS, storyHistory } from "./storyHistory";
import "./LandingScene.css";

/**
 * The landing's scroll story, between the hero and Ask. The picture is the product doing its one job, scrubbed by
 * scroll and reversible: five banks' apps, each with a lonely balance behind its own login (act 1), fly into one
 * ledger whose total adds up row by row as each lands (act 2), and that ledger becomes six months of net worth with
 * a dot that walks to today while every bank's share shows on one strip (act 3). Every figure comes from the hero
 * card's demo rows (ROWS) or from daily balances worked back from them, so nothing on screen is a typed-in sum.
 * The words sit in normal flow; with reduced motion each act is drawn once, in its finished state, next to its words.
 */
type Panel = { id: string; eyebrow: string; title: string; body: string };
const PANELS: Record<Lang, Panel[]> = {
  en: [
    { id: "pieces", eyebrow: "01 · Today", title: "Your money lives in pieces.", body: "Pay lands at one bank. Rent leaves from another. The card bill waits at a third. Checking means five logins." },
    { id: "one-place", eyebrow: `02 · ${BRAND}`, title: "Pulled into one place.", body: "Every account, card and loan in one list, refreshed from your banks. One number for what you own and what you owe." },
    { id: "over-time", eyebrow: "03 · Every day after", title: "Watch the whole picture move.", body: "Net worth by the day, every bank on one line. See the month that went sideways without opening a single bank app." },
  ],
  zh: [
    { id: "pieces", eyebrow: "01 · 现在", title: "钱散在好几个地方。", body: "工资进一家银行，房租从另一家扣，信用卡账单又在第三家。想看一眼，得登录五次。" },
    { id: "one-place", eyebrow: `02 · ${BRAND}`, title: "汇成一处。", body: "每个账户、每张卡、每笔贷款汇成一张清单，直接从银行刷新。你有多少、欠多少，一个数字说清。" },
    { id: "over-time", eyebrow: "03 · 以后每一天", title: "看清全局怎么变。", body: "净资产按天画出来，所有银行在一条线上。哪个月走偏了，不用打开任何一个银行 App 也看得见。" },
  ],
};

const WORDS = {
  en: {
    label: "How your money comes together", netWorth: "Net worth", assets: "Assets", debts: "Debts", today: "Today",
    tag: (b: number, a: number) => `${b} banks · ${a} accounts`,
    hints: ["Face ID required", "Enter your passcode", "Session expired", "Verify it’s you", "Sign in to continue"],
    date: (d: Date) => `${["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"][d.getMonth()]} ${d.getDate()}`,
    alt: (net: string) => `Six accounts at Chase, Ally, Fidelity, American Express and Nelnet, each behind its own login, gather into one list that adds up to a net worth of ${net}, then show that net worth day by day for six months.`,
  },
  zh: {
    label: "钱怎么汇到一处", netWorth: "净资产", assets: "资产", debts: "负债", today: "今天",
    tag: (b: number, a: number) => `${b} 家银行 · ${a} 个账户`,
    hints: ["需要面容 ID", "请输入密码", "登录已过期", "请验证身份", "请先登录"],
    date: (d: Date) => `${d.getMonth() + 1}月${d.getDate()}日`,
    alt: (net: string) => `Chase、Ally、Fidelity、American Express、Nelnet 的六个账户，各自要单独登录；它们汇成一张清单，加起来净资产 ${net}，再按天画出过去六个月的净资产。`,
  },
};

/** One app per bank; Fidelity holds two of the six accounts, so its card carries two balances. */
const BANKS = ROWS.reduce<{ bank: string; domain: string; tint: string; rows: number[] }[]>((out, r, i) => {
  const b = out.find((x) => x.bank === r.bank);
  if (b) b.rows.push(i);
  else out.push({ bank: r.bank, domain: r.domain, tint: r.tint, rows: [i] });
  return out;
}, []);
const NET = ROWS.reduce((s, r) => s + r.cents, 0);

/** Where everything sits, in the picture's own units; the picture is scaled to fit its box. */
type Geo = {
  VW: number; VH: number; compact: boolean;
  cardW: number; head: number; line: number; foot: number; amt1: number; amt2: number; total: number;
  scatter: { x: number; y: number; r: number; depth: number }[];
  f: { x: number; y: number; w: number; h: number; pad: number; rowsTop: number; rowH: number; stripY: number; chartY: number; chartH: number; strip3: number; legendY: number };
};
const WIDE: Geo = {
  VW: 560, VH: 620, compact: false, cardW: 196, head: 48, line: 62, foot: 36, amt1: 27, amt2: 16, total: 50,
  scatter: [{ x: 18, y: 46, r: -6, depth: 0.8 }, { x: 336, y: 8, r: 5, depth: 0.4 }, { x: 314, y: 246, r: -3, depth: 1 }, { x: 6, y: 300, r: 4, depth: 0.55 }, { x: 176, y: 468, r: -5, depth: 0.7 }],
  f: { x: 60, y: 70, w: 440, h: 480, pad: 24, rowsTop: 156, rowH: 52, stripY: 132, chartY: 160, chartH: 196, strip3: 392, legendY: 414 },
};
const COMPACT: Geo = {
  VW: 350, VH: 470, compact: true, cardW: 160, head: 42, line: 54, foot: 30, amt1: 23, amt2: 15, total: 38,
  scatter: [{ x: 2, y: 8, r: -5, depth: 0.8 }, { x: 188, y: 0, r: 5, depth: 0.4 }, { x: 184, y: 150, r: -3, depth: 1 }, { x: 0, y: 168, r: 4, depth: 0.55 }, { x: 94, y: 340, r: -4, depth: 0.7 }],
  f: { x: 4, y: 24, w: 342, h: 422, pad: 18, rowsTop: 132, rowH: 46, stripY: 114, chartY: 132, chartH: 162, strip3: 322, legendY: 340 },
};

const clamp01 = (x: number) => Math.min(1, Math.max(0, x));
const seg = (p: number, a: number, b: number) => clamp01((p - a) / (b - a));
const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
const inOut = (t: number) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);
const out4 = (t: number) => 1 - Math.pow(1 - t, 4); // the curve of EASE_OUT, as a function of scroll
const bankT = (p: number, i: number) => seg(p, 0.08 + i * 0.05, 0.22 + i * 0.05); // act 1 → 2, one bank after another
const cardH = (g: Geo, n: number) => g.head + n * g.line + g.foot;

type Driver = RefObject<((p: number) => void) | null>;

/** The stage picture. Live, a scroll driver calls apply(p) every frame; still, it is drawn once at `progress`. */
function Picture({ lang, progress, driver }: { lang: Lang; progress?: number; driver?: Driver }) {
  const w = WORDS[lang];
  const box = useRef<HTMLDivElement>(null);
  const uid = useId().replace(/:/g, "");
  const canvas = useRef<HTMLDivElement>(null);
  const [geo, setGeo] = useState<Geo>(WIDE);
  const [landedBanks, setLandedBanks] = useState(0);
  const el = useRef<Record<string, HTMLElement | SVGElement | null>>({});
  const put = (key: string) => (node: HTMLElement | SVGElement | null) => { el.current[key] = node; };
  const state = useRef({ p: progress ?? 0, ready: false, day: -1, landed: -1, amtW: [] as number[], amtH: 0 });

  const history = useMemo(() => storyHistory(new Date(), ROWS.map((r) => ({ kind: r.type, cents: r.cents }))), []);
  const net = useMemo(() => history.dates.map((_, d) => history.balances.reduce((s, b) => s + b[d], 0)), [history]);
  const f = geo.f, innerW = f.w - 2 * f.pad;
  const chart = useMemo(() => {
    const lo = Math.min(...net), hi = Math.max(...net), H = f.chartH;
    const pts = net.map((v, i) => [(i / (STORY_DAYS - 1)) * innerW, H - 10 - ((v - lo) / (hi - lo)) * (H - 62)] as const);
    const line = pts.map(([x, y], i) => `${i ? "L" : "M"}${x.toFixed(1)} ${y.toFixed(1)}`).join("");
    return { pts, line, area: `${line}L${innerW} ${H}L0 ${H}Z` };
  }, [net, innerW, f.chartH]);

  // Fit: the phone layout below 460px of box, the wide one above; scaled to fill the box and centred.
  useLayoutEffect(() => {
    const b = box.current;
    if (!b) return;
    const fit = () => {
      const { width, height } = b.getBoundingClientRect();
      const g = width < 460 ? COMPACT : WIDE;
      setGeo((old) => (old === g ? old : g));
      const s = Math.min(width / g.VW, height / g.VH, 1.3);
      if (canvas.current) canvas.current.style.transform = `translate(${(width - g.VW * s) / 2}px, ${(height - g.VH * s) / 2}px) scale(${s})`;
    };
    fit();
    const ro = new ResizeObserver(fit);
    ro.observe(b);
    return () => ro.disconnect();
  }, []);

  const apply = (p: number) => {
    const S = state.current;
    S.p = p;
    if (!S.ready) return;
    const E = el.current, g = geo, { f } = g;
    const st = (k: string) => (E[k] as HTMLElement | null)?.style;
    let landed = 0;
    BANKS.forEach((b, i) => {
      const t = bankT(p, i), m = inOut(t), sc = g.scatter[i];
      const h1 = cardH(g, b.rows.length);
      // Act 1: the cards hang at different depths and drift apart a little before they're gathered.
      const drift = (1 - m) * Math.min(p, 0.12) * -260 * sc.depth;
      const x = lerp(sc.x, f.x + f.pad, m);
      const y = lerp(sc.y, f.y + f.rowsTop + b.rows[0] * f.rowH, m) - Math.sin(Math.PI * m) * 22 + drift;
      const lift = 1 + Math.sin(Math.PI * m) * 0.04;
      const bank = st(`bank${i}`);
      if (bank) bank.transform = `translate3d(${x}px, ${y}px, 0) rotate(${sc.r * (1 - out4(t))}deg) scale(${lift})`;
      const bg = st(`bg${i}`);
      if (bg) {
        bg.transform = `scale(${lerp(1, innerW / g.cardW, m)}, ${lerp(1, (b.rows.length * f.rowH) / h1, m)})`;
        bg.opacity = String(1 - seg(t, 0.6, 1));
      }
      const chrome = st(`chrome${i}`);
      if (chrome) chrome.opacity = String(1 - seg(t, 0, 0.3));
      b.rows.forEach((ri, j) => {
        // Act 2 → 3: the rows step out of the way, top to bottom, as the chart comes in.
        const gone = out4(seg(p, 0.57 + ri * 0.012, 0.65 + ri * 0.012));
        const lift3 = -12 * gone, keep = 1 - gone;
        const s2 = lerp(1, g.amt2 / g.amt1, m);
        const top = j * f.rowH;
        const name = st(`name${ri}`), amt = st(`amt${ri}`), logo = st(`logo${ri}`), kind = st(`kind${ri}`);
        if (name) { name.transform = `translate3d(${lerp(16, 44, m)}px, ${lerp(g.head + j * g.line + 10, top + f.rowH / 2 - 17, m) + lift3}px, 0)`; name.opacity = String(keep); }
        if (amt) {
          const aw = S.amtW[ri] ?? 0;
          amt.transform = `translate3d(${lerp(16, innerW - aw * s2, m)}px, ${lerp(g.head + j * g.line + 28, top + (f.rowH - S.amtH * s2) / 2, m) + lift3}px, 0) scale(${s2})`;
          amt.opacity = String(keep);
        }
        const rowIn = String(seg(t, 0.55, 1) * keep);
        if (logo) { logo.transform = `translate3d(0, ${top + (f.rowH - 32) / 2 + lift3}px, 0)`; logo.opacity = rowIn; }
        if (kind) { kind.transform = `translate3d(44px, ${top + f.rowH / 2 + 2 + lift3}px, 0)`; kind.opacity = rowIn; }
        const segEl = st(`seg${ri}`);
        if (segEl) segEl.transform = `scaleX(${out4(seg(t, 0.7, 1))})`;
      });
      if (t >= 0.96) landed++;
    });
    const fin = out4(seg(p, 0.18, 0.4));
    const frame = st("frame");
    if (frame) { frame.opacity = String(fin); frame.transform = `translate3d(${f.x}px, ${f.y + (1 - fin) * 14}px, 0) scale(${0.97 + 0.03 * fin})`; }
    const rowsOut = seg(p, 0.57, 0.66);
    const div = st("dividers");
    if (div) div.opacity = String(1 - rowsOut);
    const strip = st("strip");
    if (strip) strip.transform = `translate3d(0, ${lerp(f.stripY, f.strip3, inOut(seg(p, 0.58, 0.72)))}px, 0)`;
    const chartIn = seg(p, 0.6, 0.72);
    const ch = st("chart"), legend = st("legend");
    if (ch) { ch.opacity = String(chartIn); ch.transform = `translate3d(${f.pad}px, ${f.chartY + (1 - out4(chartIn)) * 16}px, 0)`; }
    if (legend) legend.opacity = String(seg(p, 0.64, 0.76));
    // Act 3: the line unrolls from six months ago to today and the dot rides its tip.
    const k = seg(p, 0.66, 0.97), at = k * (STORY_DAYS - 1);
    const clip = E.clip as SVGRectElement | null;
    if (clip) clip.setAttribute("width", String(k * innerW + 1));
    const i0 = Math.floor(at), i1 = Math.min(STORY_DAYS - 1, i0 + 1), fr = at - i0;
    const dx = lerp(chart.pts[i0][0], chart.pts[i1][0], fr), dy = lerp(chart.pts[i0][1], chart.pts[i1][1], fr);
    const dot = st("dot"), tip = st("tip");
    const shown = String(seg(p, 0.65, 0.68));
    if (dot) { dot.transform = `translate3d(${dx}px, ${dy}px, 0)`; dot.opacity = shown; }
    if (tip) { tip.transform = `translate3d(${Math.min(innerW - 150, Math.max(0, dx - 75))}px, ${dy - 48}px, 0)`; tip.opacity = shown; }
    // The day under the dot: its date, its net worth, and every bank's part of it.
    const day = p < 0.58 ? STORY_DAYS - 1 : Math.round(at);
    if (day !== S.day) {
      S.day = day;
      const tipDate = E.tipDate, tipVal = E.tipVal;
      if (tipDate) tipDate.textContent = day === STORY_DAYS - 1 ? w.today : w.date(history.dates[day]);
      if (tipVal) tipVal.textContent = usd(net[day]);
      if (tipVal) tipVal.setAttribute("data-cents", String(net[day]));
      ROWS.forEach((_, ri) => { const s = st(`seg${ri}`); if (s) s.flexGrow = String(Math.abs(history.balances[ri][day])); });
      BANKS.forEach((b, i) => { const v = E[`lv${i}`]; if (v) v.textContent = usd(b.rows.reduce((s, ri) => s + history.balances[ri][day], 0)); });
    }
    if (landed !== S.landed) { S.landed = landed; setLandedBanks(landed); }
  };
  useEffect(() => { if (driver) driver.current = apply; });

  // Measure the balances once the type has loaded, then draw where scroll already is.
  useLayoutEffect(() => {
    const S = state.current;
    const measure = () => {
      S.amtW = ROWS.map((_, ri) => (el.current[`amt${ri}`] as HTMLElement | null)?.offsetWidth ?? 0);
      S.amtH = (el.current.amt0 as HTMLElement | null)?.offsetHeight ?? 0;
      S.ready = true;
      S.day = -1;
      apply(progress ?? S.p);
    };
    measure();
    let live = true;
    document.fonts?.ready.then(() => { if (live) measure(); });
    return () => { live = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [geo, progress, lang]);

  const landedRows = BANKS.slice(0, landedBanks).flatMap((b) => b.rows);
  const sum = landedRows.reduce((s, ri) => s + ROWS[ri].cents, 0);
  const assets = landedRows.reduce((s, ri) => s + Math.max(0, ROWS[ri].cents), 0);
  const debts = -landedRows.reduce((s, ri) => s + Math.min(0, ROWS[ri].cents), 0);
  const tint = (c: string) => ({ ["--tint" as string]: c }) as CSSProperties;
  const nameW = geo.cardW - 32;

  return (
    <div ref={box} className={cn("story-pic", geo.compact && "is-compact")} role="img" aria-label={w.alt(usd(NET))}>
      <div ref={canvas} className="story-canvas" style={{ width: geo.VW, height: geo.VH }}>
        <div ref={put("frame")} className="story-frame" style={{ width: f.w, height: f.h }}>
          <div className="story-frame__head" style={{ padding: f.pad }}>
            <div className="story-frame__top"><span>{w.netWorth}</span><span>{w.tag(BANKS.length, ROWS.length)}</span></div>
            <div className="story-total" data-testid="story-total" data-cents={sum} style={{ fontSize: geo.total }}><Odometer value={usd(sum)} /></div>
            <div className="story-split">{w.assets} <span className="tnum">{usd(assets)}</span><span aria-hidden="true"> · </span>{w.debts} <span className="tnum">{usd(debts)}</span></div>
          </div>
          <div ref={put("strip")} className="story-strip" style={{ left: f.pad, width: innerW }}>
            {ROWS.map((r, ri) => <span key={ri} ref={put(`seg${ri}`)} className={cn(r.cents < 0 && "is-debt")} style={{ ...tint(r.tint), flexGrow: Math.abs(r.cents) }} />)}
          </div>
          <div ref={put("dividers")} className="story-dividers" style={{ left: f.pad, top: f.rowsTop, width: innerW }}>
            {ROWS.slice(1).map((_, i) => <span key={i} style={{ top: (i + 1) * f.rowH }} />)}
          </div>
          <div ref={put("chart")} className="story-chart" style={{ width: innerW, height: f.chartH }}>
            <svg width={innerW} height={f.chartH} viewBox={`0 0 ${innerW} ${f.chartH}`} aria-hidden="true">
              <defs>
                <clipPath id={`${uid}-clip`}><rect ref={put("clip")} x="-2" y="-20" width="0" height={f.chartH + 40} /></clipPath>
                <linearGradient id={`${uid}-wash`} x1="0" x2="0" y1="0" y2="1"><stop offset="0" stopColor="currentColor" stopOpacity="0.16" /><stop offset="1" stopColor="currentColor" stopOpacity="0" /></linearGradient>
              </defs>
              <line x1="0" x2={innerW} y1={f.chartH - 0.5} y2={f.chartH - 0.5} className="story-chart__base" />
              <g clipPath={`url(#${uid}-clip)`}>
                <path d={chart.area} fill={`url(#${uid}-wash)`} />
                <path d={chart.line} className="story-chart__line" />
              </g>
            </svg>
            <div ref={put("dot")} className="story-dot" />
            <div ref={put("tip")} className="story-tip"><span ref={put("tipDate")} /><span ref={put("tipVal")} className="tnum" data-testid="story-day-value" /></div>
            <div className="story-axis"><span>{w.date(history.dates[0])}</span><span>{w.today}</span></div>
          </div>
          <div ref={put("legend")} className="story-legend" style={{ left: f.pad, top: f.legendY, width: innerW }}>
            {BANKS.map((b, i) => (
              <span key={b.bank} className="story-legend__item"><i style={tint(b.tint)} />{b.bank}<span ref={put(`lv${i}`)} className="tnum" /></span>
            ))}
          </div>
        </div>

        {BANKS.map((b, i) => {
          const h1 = cardH(geo, b.rows.length);
          return (
            <div key={b.bank} ref={put(`bank${i}`)} className="story-bank" style={{ ...tint(b.tint), transformOrigin: `${geo.cardW / 2}px ${h1 / 2}px` }}>
              <div ref={put(`bg${i}`)} className="story-bank__bg" style={{ width: geo.cardW, height: h1 }} />
              <div ref={put(`chrome${i}`)} className="story-bank__chrome" style={{ width: geo.cardW, height: h1 }}>
                <div className="story-bank__head" style={{ height: geo.head }}>
                  <MerchantLogo name={b.bank} logo={`/api/logo/${b.domain}`} size="sm" />
                  <span>{b.bank}</span>
                </div>
                <div className="story-bank__foot" style={{ height: geo.foot }}><Lock aria-hidden="true" />{w.hints[i]}</div>
              </div>
              {b.rows.map((ri) => (
                <Fragment key={ri}>
                  <div ref={put(`logo${ri}`)} className="story-row__logo"><MerchantLogo name={b.bank} logo={`/api/logo/${b.domain}`} size="sm" /></div>
                  <div ref={put(`name${ri}`)} className="story-row__name" style={{ width: nameW }}>{ROWS[ri].name[lang]}</div>
                  <div ref={put(`kind${ri}`)} className="story-row__kind" style={{ width: nameW }}>{b.bank} · {ROWS[ri].kind[lang]}</div>
                  <div ref={put(`amt${ri}`)} className={cn("story-row__amt", ROWS[ri].cents < 0 && "is-debt")} data-testid="story-row" data-cents={ROWS[ri].cents} style={{ fontSize: geo.amt1 }}>{usd(ROWS[ri].cents)}</div>
                </Fragment>
              ))}
            </div>
          );
        })}
      </div>
    </div>
  );
}

function Copy({ panel, lang }: { panel: Panel; lang: Lang }) {
  return (
    <>
      <p className="story-eyebrow">{panel.eyebrow}</p>
      <h2 id={`${panel.id}-title`} className={cn("story-title font-display type-section", lang === "zh" && "font-semibold")}>{panel.title}</h2>
      <p className="story-body">{panel.body}</p>
    </>
  );
}

/** Where each act is finished: act 1 before anything moves, act 2 with every row landed, act 3 with the dot on today. */
const STILL = [0, 0.5, 1];

function LiveStory({ lang }: { lang: Lang }) {
  const root = useRef<HTMLElement>(null);
  const copies = useRef<(HTMLDivElement | null)[]>([]);
  const driver = useRef<((p: number) => void) | null>(null);
  const [act, setAct] = useState(0);
  const [prog, setProg] = useState(0);
  const jumpTo = (i: number) => {
    const s = root.current;
    if (!s) return;
    const vh = window.innerHeight || 1;
    const total = Math.max(1, s.offsetHeight - vh);
    const top = window.scrollY + s.getBoundingClientRect().top + STILL[i] * total;
    window.scrollTo({ top, behavior: "smooth" });
  };
  useEffect(() => {
    let raf = 0;
    let currentP = 0;
    let targetP = 0;
    let lastTs = 0;
    let lastAct = 0;
    let lastBucket = -1;

    const readTarget = () => {
      const s = root.current;
      if (!s) return false;
      const vh = window.innerHeight || 1, r = s.getBoundingClientRect();
      if (r.bottom < -vh || r.top > 2 * vh) return false;
      targetP = clamp01(-r.top / Math.max(1, r.height - vh));
      const tops = copies.current.map((c) => c?.parentElement?.getBoundingClientRect().top ?? 0);
      const [hold, fade] = window.innerWidth < 768 ? [0.05, 0.16] : [0.16, 0.42];
      copies.current.forEach((c, i) => {
        if (!c) return;
        const off = tops[i] / vh;
        c.style.opacity = String(clamp01(1 - (Math.abs(off) - hold) / fade));
        c.style.transform = `translate3d(0, ${off * -36}px, 0)`;
      });
      return true;
    };

    const tick = (ts: number) => {
      raf = 0;
      const inView = readTarget();
      if (!inView) { lastTs = 0; return; }
      const dt = lastTs ? Math.min(48, ts - lastTs) / 16.67 : 1;
      lastTs = ts;
      const diff = targetP - currentP;
      if (Math.abs(diff) > 0.0008) {
        // Rate-limited spring damping: responsive to scroll yet never teleports past the convergence on fast trackpad flicks.
        const step = Math.sign(diff) * Math.min(Math.abs(diff) * 0.14 * dt, 0.019 * dt);
        currentP = clamp01(currentP + step);
        driver.current?.(currentP);
        const nextAct = currentP < 0.28 ? 0 : currentP < 0.72 ? 1 : 2;
        if (nextAct !== lastAct) { lastAct = nextAct; setAct(nextAct); }
        const bucket = Math.round(currentP * 50);
        if (bucket !== lastBucket) { lastBucket = bucket; setProg(currentP); }
        raf = requestAnimationFrame(tick);
      } else {
        currentP = targetP;
        driver.current?.(currentP);
        lastTs = 0;
      }
    };

    const schedule = () => { if (!raf) raf = requestAnimationFrame(tick); };
    window.addEventListener("scroll", schedule, { passive: true });
    window.addEventListener("resize", schedule);
    schedule();
    const late = window.setTimeout(schedule, 400);
    return () => {
      window.removeEventListener("scroll", schedule);
      window.removeEventListener("resize", schedule);
      window.clearTimeout(late);
      if (raf) cancelAnimationFrame(raf);
    };
  }, []);
  const labels = lang === "zh"
    ? ["01 分散各处", "02 汇成一处", "03 全局走势"]
    : ["01 Scattered", "02 Unified", "03 In motion"];
  return (
    <section ref={root} id="story" data-testid="landing-scene" className="story" aria-label={WORDS[lang].label}>
      <div className="story__stage">
        <div className="story__pic-wrap"><Picture lang={lang} driver={driver} /></div>
        <div className="pointer-events-auto absolute bottom-5 left-1/2 z-20 flex -translate-x-1/2 items-center gap-1 rounded-full border border-border/70 bg-card/90 p-1 shadow-[var(--shadow-float)] backdrop-blur-xl">
          {labels.map((label, i) => (
            <button key={label} type="button" onClick={() => jumpTo(i)}
              className={cn(
                "relative overflow-hidden rounded-full px-3 py-1.5 text-[12px] font-medium whitespace-nowrap transition-colors",
                act === i ? "bg-[var(--tab-active)] text-[var(--acc)]" : "text-muted-foreground hover:text-foreground",
              )}>
              {label}
            </button>
          ))}
          <span className="mx-1.5 hidden h-1 w-12 overflow-hidden rounded-full bg-muted sm:block" aria-hidden="true">
            <span className="block h-full rounded-full bg-[var(--acc)] transition-[width] duration-75" style={{ width: `${Math.round(prog * 100)}%` }} />
          </span>
        </div>
      </div>
      <div className="story__panels">
        {PANELS[lang].map((panel, i) => (
          <article key={panel.id} id={panel.id} className="story__panel" aria-labelledby={`${panel.id}-title`}>
            <div ref={(n) => { copies.current[i] = n; }} className="story__copy"><Copy panel={panel} lang={lang} /></div>
          </article>
        ))}
      </div>
    </section>
  );
}

function StillStory({ lang }: { lang: Lang }) {
  return (
    <section id="story" data-testid="landing-scene" className="story story--still" aria-label={WORDS[lang].label}>
      {PANELS[lang].map((panel, i) => (
        <article key={panel.id} id={panel.id} className="story__panel" aria-labelledby={`${panel.id}-title`} data-act={i + 1}>
          <div className="story__copy"><Copy panel={panel} lang={lang} /></div>
          <div className="story__still-pic"><Picture lang={lang} progress={STILL[i]} /></div>
        </article>
      ))}
    </section>
  );
}

export default function LandingScene({ lang }: { lang: Lang }) {
  const [still, setStill] = useState(() => window.matchMedia?.("(prefers-reduced-motion: reduce)").matches ?? false);
  useEffect(() => {
    const mq = window.matchMedia?.("(prefers-reduced-motion: reduce)");
    const on = () => setStill(!!mq?.matches);
    mq?.addEventListener?.("change", on);
    return () => mq?.removeEventListener?.("change", on);
  }, []);
  return still ? <StillStory lang={lang} /> : <LiveStory lang={lang} />;
}
