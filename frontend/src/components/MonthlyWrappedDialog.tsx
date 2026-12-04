import { useState } from "react";
import { Check, Copy, Flame, ShieldCheck, Sparkles, TrendingUp, Trophy } from "lucide-react";
import type { Overview } from "@/api";
import { BRAND } from "@/brand";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { money, month } from "@/format";
import { cn } from "@/lib/utils";

export default function MonthlyWrappedDialog({
  d,
  zh,
  open,
  onOpenChange,
  onAsk,
}: {
  d: Overview;
  zh: boolean;
  open: boolean;
  onOpenChange: (o: boolean) => void;
  onAsk: (q: string) => void;
}) {
  const [copied, setCopied] = useState(false);
  const cur = d.currency;
  const months = d.review?.months ?? [];
  // Prefer the most recent completed month (index 1) if current month has very few days, else index 0
  const m = months.length > 1 && (months[0]?.income_cents ?? 0) === 0 ? months[1] : months[0];
  if (!m) return null;

  const inc = m.income_cents ?? 0;
  const spd = m.spending_cents ?? 0;
  const net = inc - spd;
  const saveRate = inc > 0 ? Math.round((net / inc) * 100) : null;
  const interestYtd = d.credit?.interest_ytd_cents ?? 0;
  const hasCards = d.accounts.some((a) => a.group === "credit");
  const nwChange = d.net_worth?.change_cents ?? 0;
  const savedLog = d.prefs?.savings_log ?? [];
  const loggedYearly = savedLog.reduce((s, x) => s + (x.yearly_cents || 0), 0);
  const monthLabel = month(m.month, false);

  const headline =
    net > 0
      ? zh
        ? `${monthLabel}，你稳稳守住了 ${money(net, cur)}`
        : `In ${monthLabel}, you kept ${money(net, cur)}`
      : nwChange > 0
        ? zh
          ? `过去一年，你的净资产增长了 +${money(nwChange, cur)}`
          : `Your net worth grew +${money(nwChange, cur)} this year`
        : zh
          ? `${monthLabel}财务回顾已就绪`
          : `Your ${monthLabel} money story`;

  const wins: { icon: typeof Trophy; label: string; tone: string }[] = [];
  if (saveRate !== null && saveRate > 0) {
    wins.push({
      icon: Trophy,
      label: zh ? `储蓄率 ${saveRate}%` : `${saveRate}% saved`,
      tone: "border-emerald-500/25 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300",
    });
  }
  if (hasCards && interestYtd === 0) {
    wins.push({
      icon: ShieldCheck,
      label: zh ? "今年零信用卡利息" : "Zero card interest YTD",
      tone: "border-emerald-500/25 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300",
    });
  }
  if (nwChange > 0) {
    wins.push({
      icon: TrendingUp,
      label: zh ? `净资产 +${money(nwChange, cur)}` : `Net worth +${money(nwChange, cur)}`,
      tone: "border-[var(--acc)]/25 bg-[var(--acc)]/10 text-[var(--acc)]",
    });
  }
  if (loggedYearly > 0) {
    wins.push({
      icon: Flame,
      label: zh ? `已锁定省钱 ${money(loggedYearly, cur)}/年` : `${money(loggedYearly, cur)}/yr saved`,
      tone: "border-amber-500/25 bg-amber-500/10 text-amber-700 dark:text-amber-300",
    });
  }

  const copySummary = async () => {
    const text = zh
      ? `${BRAND} ${monthLabel}财务小结：储蓄率 ${saveRate ?? 0}%${hasCards && interestYtd === 0 ? " · 零信用卡利息" : ""}${loggedYearly > 0 ? ` · 年度已锁定省钱 ${money(loggedYearly, cur)}` : ""}。`
      : `${BRAND} ${monthLabel} recap: ${saveRate !== null ? `${saveRate}% saved` : "month closed"}${hasCards && interestYtd === 0 ? " · $0 card interest" : ""}${loggedYearly > 0 ? ` · ${money(loggedYearly, cur)}/yr saved` : ""}.`;
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      /* ignore */
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        data-testid="monthly-wrapped-dialog"
        className="max-w-md overflow-hidden rounded-[28px] border border-white/80 bg-card p-0 shadow-[var(--shadow-float)]"
      >
        <div className="bg-gradient-to-br from-[var(--acc)]/[0.14] via-sky-500/[0.06] to-emerald-500/[0.10] px-6 pb-5 pt-6">
          <DialogHeader className="text-left">
            <div className="mb-2 inline-flex w-fit items-center gap-1.5 rounded-full bg-card/85 px-3 py-1 text-[11.5px] font-medium text-[var(--acc)] shadow-xs ring-1 ring-black/5">
              <Sparkles className="size-3.5" aria-hidden="true" />
              {zh ? `${monthLabel} · 财务小确幸` : `${monthLabel} · Money wrapped`}
            </div>
            <DialogTitle className="text-[22px] font-semibold leading-snug tracking-[-0.02em] text-foreground">
              {headline}
            </DialogTitle>
          </DialogHeader>

          <dl className="mt-5 grid grid-cols-3 gap-2.5">
            <div className="rounded-2xl bg-card/85 px-3 py-2.5 shadow-xs ring-1 ring-black/5">
              <dt className="text-[11px] text-muted-foreground">{zh ? "收入" : "Income"}</dt>
              <dd className="tnum mt-0.5 text-[15px] font-semibold text-foreground">{money(inc, cur)}</dd>
            </div>
            <div className="rounded-2xl bg-card/85 px-3 py-2.5 shadow-xs ring-1 ring-black/5">
              <dt className="text-[11px] text-muted-foreground">{zh ? "开支" : "Spent"}</dt>
              <dd className="tnum mt-0.5 text-[15px] font-semibold text-foreground">{money(spd, cur)}</dd>
            </div>
            <div className="rounded-2xl bg-card/85 px-3 py-2.5 shadow-xs ring-1 ring-black/5">
              <dt className="text-[11px] text-muted-foreground">{zh ? "净结余" : "Kept"}</dt>
              <dd className={cn("tnum mt-0.5 text-[15px] font-semibold", net >= 0 ? "text-emerald-600 dark:text-emerald-400" : "text-rose-600 dark:text-rose-400")}>
                {net > 0 ? "+" : ""}{money(net, cur)}
              </dd>
            </div>
          </dl>
        </div>

        <div className="space-y-4 px-6 pb-6 pt-5">
          {wins.length > 0 && (
            <div className="space-y-2">
              <p className="text-[12px] font-medium text-muted-foreground">{zh ? "值得为你鼓掌的亮点" : "Wins worth celebrating"}</p>
              <div className="flex flex-wrap gap-2">
                {wins.map((w) => {
                  const Icon = w.icon;
                  return (
                    <span
                      key={w.label}
                      className={cn("inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-[12px] font-medium", w.tone)}
                    >
                      <Icon className="size-3.5 shrink-0" aria-hidden="true" />
                      {w.label}
                    </span>
                  );
                })}
              </div>
            </div>
          )}

          <p className="text-[13px] leading-relaxed text-muted-foreground">
            {net >= 0
              ? zh
                ? "节奏非常稳。不用给自己太大压力，保持这个习惯，下个月继续替你盯紧每一笔账单和利息。"
                : "Steady rhythm. No guilt, no guesswork — I’ll keep watching upcoming bills and card interest for you next month."
              : zh
                ? "这个月有几笔大额支出，没关系——我已经帮你算好下个月可省的空间，随时可以一起调一下节奏。"
                : "A heavier month happens — I’ve already mapped out easy ways to build back cushion next month whenever you’re ready."}
          </p>

          <div className="flex flex-wrap items-center gap-2 pt-1">
            <Button
              className="flex-1 rounded-full"
              onClick={() => {
                onOpenChange(false);
                onAsk(
                  zh
                    ? `帮我复盘一下 ${monthLabel} 的收支表现，给我 2 条下个月最轻松的省钱建议`
                    : `Review my ${monthLabel} cash flow and give me 2 easy wins for next month`,
                );
              }}
            >
              <span className="ai-orb size-3.5" aria-hidden="true" />
              {zh ? "让伙伴帮我复盘" : `Review with ${BRAND}`}
            </Button>
            <Button variant="outline" className="rounded-full" onClick={copySummary}>
              {copied ? <Check className="size-3.5 text-emerald-600" /> : <Copy className="size-3.5" />}
              {copied ? (zh ? "已复制脱敏摘要" : "Copied") : (zh ? "分享战绩" : "Share")}
            </Button>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}
