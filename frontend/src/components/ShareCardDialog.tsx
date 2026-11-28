import { BRAND, SITE } from "@/brand";
import { useState } from "react";
import { Check, Download, Eye, EyeOff, Share2 } from "lucide-react";
import type { MonthlyBrief, Overview } from "@/api";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { money, month } from "@/format";
import { useAppLang } from "@/i18n";
import { cn } from "@/lib/utils";

type Palette = "navy" | "ivory" | "aurora";

const THEMES: Record<Palette, {
  name: string; nameZh: string; bg: string; fg: string; muted: string; accent: string; chip: string;
  canvasBg: [string, string]; canvasFg: string; canvasMuted: string; canvasAccent: string; canvasCard: string;
}> = {
  navy: {
    name: "Deep Navy", nameZh: "深海蓝",
    bg: "bg-gradient-to-br from-[#07182b] via-[#0a2540] to-[#0f3448] text-white",
    fg: "text-white", muted: "text-white/65", accent: "text-emerald-300", chip: "bg-white/10 text-white/90",
    canvasBg: ["#07182b", "#0f3448"], canvasFg: "#ffffff", canvasMuted: "rgba(255,255,255,0.65)", canvasAccent: "#6ee7b7", canvasCard: "rgba(255,255,255,0.08)",
  },
  ivory: {
    name: "Editorial", nameZh: "纸感米白",
    bg: "bg-gradient-to-br from-[#fbfaf7] to-[#f1efe9] text-[#0a2540] border",
    fg: "text-[#0a2540]", muted: "text-[#5b6b82]", accent: "text-emerald-700", chip: "bg-[#0a2540]/8 text-[#0a2540]",
    canvasBg: ["#fbfaf7", "#f1efe9"], canvasFg: "#0a2540", canvasMuted: "#5b6b82", canvasAccent: "#047857", canvasCard: "rgba(10,37,64,0.05)",
  },
  aurora: {
    name: "Aurora", nameZh: "极光翠",
    bg: "bg-gradient-to-br from-[#042326] via-[#06373a] to-[#0d4d44] text-white",
    fg: "text-white", muted: "text-emerald-100/70", accent: "text-emerald-300", chip: "bg-emerald-300/15 text-emerald-100",
    canvasBg: ["#042326", "#0d4d44"], canvasFg: "#ffffff", canvasMuted: "rgba(209,250,229,0.7)", canvasAccent: "#6ee7b7", canvasCard: "rgba(255,255,255,0.08)",
  },
};

function renderPng(params: {
  palette: Palette; zh: boolean; hideAmounts: boolean; cur: string; brief: MonthlyBrief; d: Overview;
}): string {
  const { palette, zh, hideAmounts, cur, brief, d } = params;
  const t = THEMES[palette];
  const rev = d.review!;
  const hi = rev.highlights;
  const W = 1080, H = 1350;
  const c = document.createElement("canvas");
  c.width = W; c.height = H;
  const ctx = c.getContext("2d")!;

  const grad = ctx.createLinearGradient(0, 0, W, H);
  grad.addColorStop(0, t.canvasBg[0]);
  grad.addColorStop(1, t.canvasBg[1]);
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, W, H);

  // Subtle top-right radial glow
  const glow = ctx.createRadialGradient(W * 0.85, H * 0.12, 20, W * 0.85, H * 0.12, 520);
  glow.addColorStop(0, "rgba(52,211,153,0.22)");
  glow.addColorStop(1, "rgba(52,211,153,0)");
  ctx.fillStyle = glow;
  ctx.fillRect(0, 0, W, H);

  const pad = 84;
  // Brand & Month header
  ctx.fillStyle = t.canvasAccent;
  ctx.font = "600 24px 'Instrument Sans', system-ui, sans-serif";
  ctx.fillText(zh ? `${BRAND} · 月度简报` : `${BRAND} · Money brief`, pad, 108);
  ctx.fillStyle = t.canvasMuted;
  ctx.textAlign = "right";
  ctx.fillText(month(brief.month, false), W - pad, 108);
  ctx.textAlign = "left";

  // Archetype headline
  const archetype = hi ? (zh ? hi.archetype_zh : hi.archetype) : (zh ? "财务体检卡" : "Money snapshot");
  ctx.fillStyle = t.canvasFg;
  ctx.font = "400 76px 'Instrument Serif', Georgia, serif";
  ctx.fillText(archetype, pad, 212);

  // Hero metric (privacy-safe ratio vs real dollars)
  const sr = rev.profile.savings_rate;
  const heroLabel = hideAmounts
    ? (zh ? "近 6 个月平均储蓄率" : "6-month savings rate")
    : (zh ? `${month(brief.month, false)} 净结余` : `Kept in ${month(brief.month, false)}`);
  const heroVal = hideAmounts
    ? (sr !== null ? `${sr}%` : "—")
    : `${brief.net_cents >= 0 ? "+" : "−"}${money(Math.abs(brief.net_cents), cur)}`;

  ctx.fillStyle = t.canvasMuted;
  ctx.font = "600 22px 'Instrument Sans', system-ui, sans-serif";
  ctx.fillText(heroLabel, pad, 326);
  // The accent color means "good"; a negative savings rate or a month in the red reads in the plain ink instead —
  // honest without scolding.
  const heroNegative = hideAmounts ? (sr !== null && sr < 0) : brief.net_cents < 0;
  ctx.fillStyle = heroNegative ? t.canvasFg : t.canvasAccent;
  ctx.font = "400 132px 'Instrument Serif', Georgia, serif";
  ctx.fillText(heroVal, pad, 462);

  // 3 stat tiles
  const stats = [
    {
      k: zh ? "现金应急缓冲" : "Cash cushion",
      v: rev.profile.cushion_months !== null ? `${rev.profile.cushion_months} ${zh ? "个月" : "mo"}` : "—",
    },
    {
      k: zh ? "订阅数量" : "Subscriptions",
      v: `${hi?.subscriptions_count ?? 0}`,
    },
    {
      k: hideAmounts ? (zh ? "必需开支占比" : "Share on essentials") : (zh ? "隐形年化漏水" : "Silent leaks"),
      v: hideAmounts
        ? `${Math.round((rev.profile.essentials_cents / Math.max(rev.profile.income_cents || rev.profile.spending_cents, 1)) * 100)}%`
        : `${money(rev.leaks.total_yearly_cents, cur)}${zh ? "/年" : "/yr"}`,
    },
  ];
  const cardW = (W - pad * 2 - 40) / 3;
  stats.forEach((s, idx) => {
    const x = pad + idx * (cardW + 20);
    const y = 540;
    ctx.fillStyle = t.canvasCard;
    ctx.beginPath();
    ctx.roundRect(x, y, cardW, 180, 24);
    ctx.fill();
    ctx.fillStyle = t.canvasMuted;
    ctx.font = "600 20px 'Instrument Sans', system-ui, sans-serif";
    ctx.fillText(s.k, x + 28, y + 54);
    ctx.fillStyle = t.canvasFg;
    ctx.font = "400 58px 'Instrument Serif', Georgia, serif";
    ctx.fillText(s.v, x + 28, y + 132);
  });

  // Top frequented spots (privacy-safe counts!)
  ctx.fillStyle = t.canvasMuted;
  ctx.font = "600 22px 'Instrument Sans', system-ui, sans-serif";
  ctx.fillText(zh ? "过去一年最常光顾" : "Most visited this past year", pad, 820);
  const spots = hi?.top_spots ?? [];
  spots.slice(0, 3).forEach((s, idx) => {
    const y = 860 + idx * 102;
    ctx.fillStyle = t.canvasCard;
    ctx.beginPath();
    ctx.roundRect(pad, y, W - pad * 2, 82, 20);
    ctx.fill();
    ctx.fillStyle = t.canvasFg;
    ctx.font = "600 30px 'Instrument Sans', system-ui, sans-serif";
    ctx.fillText(`${idx + 1}.  ${s.merchant}`, pad + 32, y + 52);
    ctx.fillStyle = t.canvasAccent;
    ctx.textAlign = "right";
    ctx.font = "600 28px 'Instrument Sans', system-ui, sans-serif";
    ctx.fillText(hideAmounts ? `${s.count}×` : `${s.count}× · ${money(s.total_cents, cur)}`, W - pad - 32, y + 52);
    ctx.textAlign = "left";
  });

  // Footer watermark
  ctx.fillStyle = t.canvasMuted;
  ctx.font = "500 22px 'Instrument Sans', system-ui, sans-serif";
  ctx.fillText(hideAmounts ? (zh ? "隐私脱敏模式 · 仅展示比例与次数" : "Privacy-safe snapshot · balances hidden") : new URL(SITE).host, pad, H - 72);
  ctx.textAlign = "right";
  ctx.fillStyle = t.canvasFg;
  ctx.font = "600 24px 'Instrument Sans', system-ui, sans-serif";
  ctx.fillText(new URL(SITE).host, W - pad, H - 72);
  return c.toDataURL("image/png");
}

export default function ShareCardDialog({ open, onOpenChange, d, brief }: {
  open: boolean; onOpenChange: (o: boolean) => void; d: Overview; brief: MonthlyBrief;
}) {
  const [lang] = useAppLang();
  const zh = lang === "zh";
  const cur = d.currency;
  const rev = d.review!;
  const hi = rev.highlights;
  const [palette, setPalette] = useState<Palette>("navy");
  const [hideAmounts, setHideAmounts] = useState(true);
  const [saved, setSaved] = useState(false);

  const t = THEMES[palette];
  const sr = rev.profile.savings_rate;
  const heroNeg = hideAmounts ? (sr !== null && sr < 0) : brief.net_cents < 0;
  const essShare = Math.round((rev.profile.essentials_cents / Math.max(rev.profile.income_cents || rev.profile.spending_cents, 1)) * 100);

  const download = () => {
    const url = renderPng({ palette, zh, hideAmounts, cur, brief, d });
    const a = document.createElement("a");
    a.href = url;
    a.download = `plainsight-brief-${brief.month}${hideAmounts ? "-private" : ""}.png`;
    a.click();
    setSaved(true);
    setTimeout(() => setSaved(false), 2000);
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2 font-display text-3xl font-normal">
            <Share2 className="size-5 text-brand" />{zh ? "生成财务体检分享卡" : "Shareable money snapshot"}
          </DialogTitle>
          <DialogDescription>
            {zh ? "默认隐藏所有真实金额，只展示比例与亮点，本地浏览器直接渲染导出高清图。" : "Exact dollar amounts are hidden by default so you can share safely. Rendered 100% locally in your browser."}
          </DialogDescription>
        </DialogHeader>

        {/* Controls */}
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-1.5" role="group" aria-label={zh ? "卡片主题" : "Card theme"}>
            {(Object.keys(THEMES) as Palette[]).map((p) => (
              <button key={p} type="button" onClick={() => setPalette(p)} aria-pressed={palette === p}
                className={cn("h-7 shrink-0 whitespace-nowrap rounded-full border px-3 text-xs font-medium transition-colors",
                  palette === p ? "bg-foreground text-background dark:bg-emerald-400 dark:text-[#061523]" : "bg-card text-muted-foreground hover:text-foreground")}>
                {zh ? THEMES[p].nameZh : THEMES[p].name}
              </button>
            ))}
          </div>
          <button
            type="button"
            aria-pressed={hideAmounts}
            onClick={() => setHideAmounts((v) => !v)}
            className="inline-flex h-7 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full border bg-card px-3 text-xs font-medium transition-colors hover:bg-muted"
          >
            {hideAmounts ? <EyeOff className="size-3.5 text-brand" /> : <Eye className="size-3.5 text-muted-foreground" />}
            {hideAmounts ? (zh ? "已隐藏金额" : "Amounts hidden") : (zh ? "显示真实金额" : "Showing amounts")}
          </button>
        </div>

        {/* Live Card Preview */}
        <div className={cn("relative overflow-hidden rounded-2xl p-6 shadow-float", t.bg)} aria-label={zh ? "分享卡预览" : "Share card preview"}>
          <div className="flex items-center justify-between text-xs font-semibold">
            <span className={t.accent}>{zh ? `${BRAND} · 月度简报` : `${BRAND} · Money brief`}</span>
            <span className={t.muted}>{month(brief.month, false)}</span>
          </div>

          <p className={cn("mt-3 font-display text-[32px] leading-none", t.fg)}>
            {hi ? (zh ? hi.archetype_zh : hi.archetype) : (zh ? "财务体检卡" : "Money snapshot")}
          </p>

          <div className="mt-5">
            <p className={cn("text-xs font-semibold", t.muted)}>
              {hideAmounts
                ? (zh ? "近 6 个月平均储蓄率" : "6-month savings rate")
                : (zh ? `${month(brief.month, false)} 净结余` : `${month(brief.month, false)} net saved`)}
            </p>
            <p className={cn("figure mt-1 text-[54px]", heroNeg ? t.fg : t.accent)}>
              {hideAmounts ? (sr !== null ? `${sr}%` : "—") : `${brief.net_cents >= 0 ? "+" : "−"}${money(Math.abs(brief.net_cents), cur)}`}
            </p>
          </div>

          <div className="mt-5 grid grid-cols-3 gap-2">
            {[
              [zh ? "现金缓冲" : "Cushion", rev.profile.cushion_months !== null ? `${rev.profile.cushion_months} ${zh ? "月" : "mo"}` : "—"],
              [zh ? "订阅数" : "Subscriptions", String(hi?.subscriptions_count ?? 0)],
              [hideAmounts ? (zh ? "必需占比" : "Essentials") : (zh ? "年化漏水" : "Silent leaks"), hideAmounts ? `${essShare}%` : `${money(rev.leaks.total_yearly_cents, cur)}${zh ? "/年" : "/yr"}`],
            ].map(([k, v]) => (
              <div key={k} className={cn("rounded-xl px-3 py-2.5", t.chip)}>
                <p className={cn("text-[10px]", t.muted)}>{k}</p>
                <p className={cn("figure mt-1 text-[22px]", t.fg)}>{v}</p>
              </div>
            ))}
          </div>

          {hi && hi.top_spots.length > 0 && (
            <div className="mt-5">
              <p className={cn("mb-2 text-xs font-semibold", t.muted)}>
                {zh ? "过去一年最常光顾" : "Most frequented spots"}
              </p>
              <ul className="space-y-1.5">
                {hi.top_spots.slice(0, 3).map((s, idx) => (
                  <li key={s.merchant} className={cn("flex items-center justify-between rounded-lg px-3 py-1.5 text-xs", t.chip)}>
                    <span className="truncate font-medium">{idx + 1}. {s.merchant}</span>
                    <span className={cn("tnum shrink-0 font-semibold", t.accent)}>
                      {hideAmounts ? `${s.count}×` : `${s.count}× · ${money(s.total_cents, cur)}`}
                    </span>
                  </li>
                ))}
              </ul>
            </div>
          )}

          <div className={cn("mt-5 flex items-center justify-between border-t border-current/10 pt-3 text-[10px]", t.muted)}>
            <span>{hideAmounts ? (zh ? "隐私脱敏模式" : "Privacy-safe · balances hidden") : (zh ? "数字由代码精确算到分" : "Verified integer-cent math")}</span>
            <Badge variant="secondary" className={cn("h-5 border-0 text-[10px]", t.chip)}>{new URL(SITE).host}</Badge>
          </div>
        </div>

        <Button className="h-10 w-full rounded-full" onClick={download}>
          {saved ? <><Check className="size-4" />{zh ? "已保存高清 PNG" : "Saved high-res PNG"}</> : <><Download className="size-4" />{zh ? "下载高清分享图 (PNG)" : "Download 2× PNG card"}</>}
        </Button>
      </DialogContent>
    </Dialog>
  );
}
