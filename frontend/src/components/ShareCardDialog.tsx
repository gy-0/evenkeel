import { useLayoutEffect, useMemo, useRef, useState } from "react";
import { Download, Link } from "lucide-react";
import { BRAND, SITE } from "@/brand";
import type { MonthlyBrief, Overview } from "@/api";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { money, month } from "@/format";
import { useAppLang } from "@/i18n";

// Never derive the invitation URL from location: it may contain filters or a private route.
const INVITE = SITE + "/";
type Card = { kicker: string; title: string; badge?: string; stats: { label: string; value: string; tone?: "pos" | "ink" }[]; footer: string };

function invitation(zh: boolean): Card {
  return zh
    ? {
        kicker: "跨行总账 · 月度简报",
        title: "所有的钱，都在一处。",
        badge: "支持演示体验 · 无需连卡",
        stats: [
          { label: "统一视图", value: "多银行一屏", tone: "ink" },
          { label: "消费与转账", value: "自动分离", tone: "pos" },
          { label: "跨境支持", value: "USD · CAD · CNY", tone: "ink" },
        ],
        footer: "用真实演示账本体验跨行月结与私人 CFO",
      }
    : {
        kicker: "UNIFIED LEDGER · MONTHLY BRIEF",
        title: "Try a monthly brief",
        badge: "Interactive demo · No bank needed",
        stats: [
          { label: "Unified view", value: "Multi-bank", tone: "ink" },
          { label: "Transfers", value: "Auto-separated", tone: "pos" },
          { label: "Cross-border", value: "USD · CAD · CNY", tone: "ink" },
        ],
        footer: "Explore a unified cross-bank ledger & monthly close",
      };
}

function personal(brief: MonthlyBrief, cur: string, zh: boolean): Card {
  const amount = (n: number) => money(n, cur, true);
  const saveRate = brief.income_cents > 0 ? Math.round((brief.net_cents / brief.income_cents) * 100) : null;
  return {
    kicker: zh ? "跨行月结凭证" : "MONTHLY CLOSE PASS",
    title: month(brief.month, false) + (brief.partial ? (zh ? " · 本月至今" : " · MTD") : ""),
    badge: saveRate !== null && saveRate > 0 ? (zh ? `储蓄率 ${saveRate}%` : `${saveRate}% saved`) : undefined,
    stats: [
      { label: zh ? "收入" : "Income", value: amount(brief.income_cents), tone: "ink" },
      { label: zh ? "支出" : "Spending", value: amount(brief.spending_cents), tone: "ink" },
      { label: zh ? "净结余" : "Net kept", value: (brief.net_cents > 0 ? "+" : "") + amount(brief.net_cents), tone: brief.net_cents >= 0 ? "pos" : "ink" },
    ],
    footer: zh ? "每笔数字均由程序根据已入账流水核对" : "Every figure verified deterministically from posted ledger rows",
  };
}

function roundRect(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

// Download exactly these pixels. Airy cool-blue perforated pass aesthetic (never warm cream paper).
function draw(canvas: HTMLCanvasElement, card: Card) {
  const ctx = canvas.getContext("2d");
  if (!ctx) return false;
  const W = canvas.width, H = canvas.height;

  // Cool airy-blue sky backdrop
  const bg = ctx.createLinearGradient(0, 0, W, H);
  bg.addColorStop(0, "#EBF3FE");
  bg.addColorStop(0.55, "#F5F9FF");
  bg.addColorStop(1, "#DCEAFE");
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, W, H);

  // Sculpted white pass card with cool-blue top band
  const mx = 52, my = 46, cw = W - mx * 2, ch = H - my * 2;
  ctx.save();
  ctx.shadowColor = "rgba(32, 74, 158, 0.14)";
  ctx.shadowBlur = 44;
  ctx.shadowOffsetY = 20;
  roundRect(ctx, mx, my, cw, ch, 34);
  ctx.fillStyle = "#FFFFFF";
  ctx.fill();
  ctx.restore();

  // Clip inside card for blue luminous top header band
  ctx.save();
  roundRect(ctx, mx, my, cw, ch, 34);
  ctx.clip();

  const headerH = 264;
  const headGrad = ctx.createLinearGradient(mx, my, mx + cw, my + headerH);
  headGrad.addColorStop(0, "#2457BD");
  headGrad.addColorStop(0.6, "#2F6AE0");
  headGrad.addColorStop(1, "#5B94F2");
  ctx.fillStyle = headGrad;
  ctx.fillRect(mx, my, cw, headerH);

  // Subtle luminous top sheen
  const glow = ctx.createRadialGradient(mx + cw * 0.85, my + 20, 10, mx + cw * 0.85, my + 20, 320);
  glow.addColorStop(0, "rgba(255, 255, 255, 0.24)");
  glow.addColorStop(1, "rgba(255, 255, 255, 0)");
  ctx.fillStyle = glow;
  ctx.fillRect(mx, my, cw, headerH);

  // Brand mark + kicker in header
  ctx.fillStyle = "rgba(248, 250, 255, 0.88)";
  ctx.font = "600 24px -apple-system, BlinkMacSystemFont, 'SF Pro Text', sans-serif";
  ctx.fillText(BRAND, mx + 48, my + 68);

  if (card.badge) {
    ctx.font = "600 20px -apple-system, BlinkMacSystemFont, 'SF Pro Text', sans-serif";
    const bw = ctx.measureText(card.badge).width + 36;
    roundRect(ctx, mx + cw - 48 - bw, my + 40, bw, 42, 21);
    ctx.fillStyle = "rgba(255, 255, 255, 0.20)";
    ctx.fill();
    ctx.fillStyle = "#FFFFFF";
    ctx.fillText(card.badge, mx + cw - 48 - bw + 18, my + 68);
  }

  ctx.fillStyle = "rgba(235, 243, 254, 0.78)";
  ctx.font = "500 18px -apple-system, BlinkMacSystemFont, 'SF Pro Text', sans-serif";
  ctx.fillText(card.kicker, mx + 48, my + 128);

  ctx.fillStyle = "#FFFFFF";
  ctx.font = "500 52px -apple-system, BlinkMacSystemFont, 'SF Pro Display', 'PingFang SC', sans-serif";
  ctx.fillText(card.title, mx + 48, my + 202, cw - 96);

  // 3-column tabular stats strip on crisp white surface
  const colW = (cw - 96) / card.stats.length;
  card.stats.forEach((st, idx) => {
    const sx = mx + 48 + idx * colW;
    if (idx > 0) {
      ctx.fillStyle = "rgba(15, 23, 42, 0.08)";
      ctx.fillRect(sx - 18, my + headerH + 46, 1, 96);
    }
    ctx.fillStyle = "#6E7B8F";
    ctx.font = "500 21px -apple-system, BlinkMacSystemFont, 'PingFang SC', sans-serif";
    ctx.fillText(st.label, sx, my + headerH + 74, colW - 24);

    ctx.fillStyle = st.tone === "pos" ? "#15803D" : "#111622";
    ctx.font = "600 38px -apple-system, BlinkMacSystemFont, 'SF Pro Display', sans-serif";
    ctx.fillText(st.value, sx, my + headerH + 130, colW - 24);
  });

  // Perforated ticket line + footer
  const perfY = my + ch - 92;
  ctx.save();
  ctx.setLineDash([8, 8]);
  ctx.strokeStyle = "rgba(47, 106, 224, 0.24)";
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(mx + 24, perfY);
  ctx.lineTo(mx + cw - 24, perfY);
  ctx.stroke();
  ctx.restore();

  ctx.fillStyle = "#6E7B8F";
  ctx.font = "500 20px -apple-system, BlinkMacSystemFont, 'PingFang SC', sans-serif";
  ctx.fillText(card.footer, mx + 48, perfY + 52, cw - 360);

  ctx.fillStyle = "#2F6AE0";
  ctx.font = "600 20px -apple-system, BlinkMacSystemFont, sans-serif";
  const urlW = ctx.measureText(INVITE).width;
  ctx.fillText(INVITE, mx + cw - 48 - urlW, perfY + 52);

  ctx.restore();

  // Ticket side notches
  ctx.fillStyle = "#E4EEFD";
  for (const nx of [mx, mx + cw]) {
    ctx.beginPath();
    ctx.arc(nx, my + ch - 92, 14, 0, Math.PI * 2);
    ctx.fill();
  }
  return true;
}

type Props = { open: boolean; onOpenChange: (o: boolean) => void; d: Overview; brief: MonthlyBrief };
export default function ShareCardDialog({ open, onOpenChange, d, brief }: Props) {
  const [lang] = useAppLang();
  const zh = lang === "zh";
  const trigger = useRef<HTMLElement | null>(null);
  return <Dialog open={open} onOpenChange={onOpenChange}>
    <DialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-lg"
      onOpenAutoFocus={() => { trigger.current = document.activeElement instanceof HTMLElement ? document.activeElement : null; }}
      onCloseAutoFocus={e => { if (trigger.current?.isConnected) { e.preventDefault(); trigger.current.focus(); } }}>
      <DialogHeader>
        <DialogTitle className="pr-7 font-display text-3xl font-normal">{zh ? "邀请朋友试用" : "Invite someone to try it"}</DialogTitle>
        <DialogDescription>{zh ? "公开邀请链接不含你的财务信息。你也可以把下方预览另存为高清分享卡。" : "The public invitation link contains no financial details. You can also save the preview below as a share card."}</DialogDescription>
      </DialogHeader>
      {open && <ShareSession d={d} brief={brief} zh={zh} />}
    </DialogContent>
  </Dialog>;
}

function ShareSession({ d, brief, zh }: { d: Overview; brief: MonthlyBrief; zh: boolean }) {
  const [consent, setConsent] = useState<{ source: Overview; brief: MonthlyBrief } | null>(null);
  const [status, setStatus] = useState("");
  const canvas = useRef<HTMLCanvasElement>(null);
  const [available, setAvailable] = useState(false);
  // Bind permission to this opening and this exact snapshot. Refresh or switch sources -> invitation again.
  if (consent && (consent.source !== d || consent.brief !== brief)) { setConsent(null); setStatus(""); }
  const optedIn = consent?.source === d && consent.brief === brief;
  const card = useMemo(() => optedIn ? personal(brief, d.currency, zh) : invitation(zh), [optedIn, brief, d.currency, zh]);
  useLayoutEffect(() => { if (canvas.current) setAvailable(draw(canvas.current, card)); }, [card]);
  const copy = async () => {
    try { await navigator.clipboard.writeText(INVITE); setStatus(zh ? "已复制公开邀请链接。" : "Public invitation link copied."); }
    catch { setStatus(zh ? `请手动复制链接：${INVITE}` : `Copy this public link: ${INVITE}`); }
  };
  const download = () => {
    if (!canvas.current || !available) return;
    try {
      const a = document.createElement("a"); a.href = canvas.current.toDataURL("image/png");
      a.download = `${BRAND.toLowerCase()}-${optedIn ? `brief-${brief.month}` : "invitation"}.png`;
      a.click(); setStatus(zh ? "已请求下载高清分享卡。" : "Image download requested.");
    } catch { setStatus(zh ? "无法下载图片。你仍可复制公开链接。" : "The image could not be downloaded. You can still copy the public link."); }
  };
  return <>
    <label className="flex min-h-11 cursor-pointer items-start gap-3 py-1">
      <input type="checkbox" checked={optedIn} onChange={e => { setConsent(e.target.checked ? { source: d, brief } : null); setStatus(""); }}
        className="mt-1 size-4 shrink-0 accent-foreground" aria-labelledby="share-consent" aria-describedby="share-disclosure" />
      <span><span id="share-consent" className="font-medium">{zh ? "在图片中加入所选月份的收支" : "Include monthly totals in the image"}</span>
        <span id="share-disclosure" className="mt-1 block text-sm text-muted-foreground">{zh ? "图片会显示所选月份、收入、支出和结余，不含商家或账户名称。" : "Shows the selected month, income, spending and net. No merchants or account names."}</span></span>
    </label>
    <canvas ref={canvas} width={1080} height={650} className="block h-auto w-full rounded-2xl border shadow-[var(--shadow-card)]" role="img"
      aria-label={[BRAND, card.title, ...card.stats.map((s) => `${s.label}: ${s.value}`), INVITE].join(" · ")} />
    {!available && <p className="text-sm text-muted-foreground">{zh ? "此浏览器无法生成预览。你仍可复制公开链接。" : "Image preview unavailable. You can still copy the public link."}</p>}
    <div className="flex flex-wrap gap-2">
      <Button onClick={copy} className="min-h-10 flex-1 rounded-full"><Link aria-hidden="true" />{zh ? "复制公开邀请链接" : "Copy public link"}</Button>
      <Button variant="outline" disabled={!available} onClick={download} className="min-h-10 flex-1 rounded-full"><Download aria-hidden="true" />{zh ? "下载图片" : "Download image"}</Button>
    </div>
    <p role="status" className="break-all text-sm text-muted-foreground empty:hidden">{status}</p>
  </>;
}
