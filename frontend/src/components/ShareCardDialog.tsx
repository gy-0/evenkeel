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
type Card = { title: string; lines: string[] };
function invitation(zh: boolean): Card {
  return zh ? { title: "来看看月度简报", lines: ["用演示账户体验跨行流水。", "无需连接自己的银行。"] }
    : { title: "Try a monthly brief", lines: ["Explore a ledger across banks with demo data.", "No bank connection needed."] };
}
function personal(brief: MonthlyBrief, cur: string, zh: boolean): Card {
  const amount = (n: number) => money(n, cur, true);
  return { title: month(brief.month, false) + (brief.partial ? (zh ? " · 本月至今" : " · month to date") : ""),
    lines: [
      (zh ? "收入：" : "Income: ") + amount(brief.income_cents),
      (zh ? "支出：" : "Spending: ") + amount(brief.spending_cents),
      (zh ? "结余：" : "Net: ") + amount(brief.net_cents),
    ] };
}

// Download exactly these pixels. No DOM scraping, offscreen report or second export template.
function draw(canvas: HTMLCanvasElement, card: Card) {
  const ctx = canvas.getContext("2d");
  if (!ctx) return false;
  const W = canvas.width, H = canvas.height, pad = 64;
  ctx.fillStyle = "#faf9f6"; ctx.fillRect(0, 0, W, H);
  ctx.fillStyle = "#22211e";
  const text = (value: string, y: number, font: string) => {
    ctx.font = font;
    ctx.fillText(value, pad, y, W - 2 * pad);
  };
  text(BRAND, 92, "600 38px system-ui, sans-serif");
  ctx.fillRect(pad, 124, W - 2 * pad, 2);
  text(card.title, 246, "normal 74px Georgia, serif");
  card.lines.forEach((line, i) => text(line, 344 + i * 66, "normal 36px system-ui, sans-serif"));
  ctx.fillRect(pad, H - 112, W - 2 * pad, 2);
  text(INVITE, H - 52, "normal 32px system-ui, sans-serif");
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
        <DialogDescription>{zh ? "公开邀请链接不含你的财务信息。你也可以把下方预览另存为图片。" : "The public invitation link contains no financial details. You can also save the preview below as an image."}</DialogDescription>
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
      a.click(); setStatus(zh ? "已请求下载图片。" : "Image download requested.");
    } catch { setStatus(zh ? "无法下载图片。你仍可复制公开链接。" : "The image could not be downloaded. You can still copy the public link."); }
  };
  return <>
    <label className="flex min-h-11 cursor-pointer items-start gap-3 py-1">
      <input type="checkbox" checked={optedIn} onChange={e => { setConsent(e.target.checked ? { source: d, brief } : null); setStatus(""); }}
        className="mt-1 size-4 shrink-0 accent-foreground" aria-labelledby="share-consent" aria-describedby="share-disclosure" />
      <span><span id="share-consent" className="font-medium">{zh ? "在图片中加入所选月份的收支" : "Include monthly totals in the image"}</span>
        <span id="share-disclosure" className="mt-1 block text-sm text-muted-foreground">{zh ? "图片会显示所选月份、收入、支出和结余，不含商家或账户名称。" : "Shows the selected month, income, spending and net. No merchants or account names."}</span></span>
    </label>
    <canvas ref={canvas} width={1080} height={650} className="block h-auto w-full rounded-xl border" role="img"
      aria-label={[BRAND, card.title, ...card.lines, INVITE].join(" · ")} />
    {!available && <p className="text-sm text-muted-foreground">{zh ? "此浏览器无法生成预览。你仍可复制公开链接。" : "Image preview unavailable. You can still copy the public link."}</p>}
    <div className="flex flex-wrap gap-2">
      <Button onClick={copy} className="min-h-10 flex-1"><Link aria-hidden="true" />{zh ? "复制公开邀请链接" : "Copy public link"}</Button>
      <Button variant="outline" disabled={!available} onClick={download} className="min-h-10 flex-1"><Download aria-hidden="true" />{zh ? "下载图片" : "Download image"}</Button>
    </div>
    <p role="status" className="break-all text-sm text-muted-foreground empty:hidden">{status}</p>
  </>;
}
