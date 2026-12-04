import { coverage, planningAvailable } from "@/lib/balanceCoverage";
import { BRAND } from "@/brand";
import { useState } from "react";
import { AlertTriangle, ArrowRight, ArrowUp, BookOpenText, CalendarClock, ChevronDown, ChevronRight, CreditCard, Crown, ReceiptText, ShieldCheck, Sparkles, WalletCards, X } from "lucide-react";
import type { Overview, Recurring, SafeToSpend } from "@/api";
import { PullToRefresh } from "@/components/fx/PullToRefresh";
import NeedsYou, { attentionItems, type NeedItem } from "@/components/NeedsYou";
import { DayRibbon, SafeBreakdown, useSheetSide } from "@/components/Today";
import SafeHero from "@/components/SafeHero";
import { openMove } from "@/components/ActionPlanCard";
import { Button } from "@/components/ui/button";
import BankLedger from "@/components/BankLedger";
import CfoBrief from "@/components/CfoBrief";
import { type Tab } from "@/components/AppShell";
import { day, money, month } from "@/format";
import { ASK_EXAMPLES_ZH, useAppLang } from "@/i18n";
import { cn } from "@/lib/utils";

const recurringKey = (r: Recurring) => `${r.account_id}|${r.merchant}`;
const MONTH_CARD = "plainsight.month-card.v1";

const ASK_EXAMPLES = ["Can I afford a $1,199 iPhone right now?", "What bills are due in the next 2 weeks?", "What am I paying for subscriptions?", "How am I doing financially?"];

export default function Home({ d, safe, onTab, onInstitution, onTransaction, hidden, onAsk, onCategory, onRecurring, onMoneyIn, onSyncDismissed, checkingBanks = false, onRefresh }: {
  onInstitution: (id: string) => void; onTransaction: (id: string, account: string) => void;
  d: Overview; safe: SafeToSpend | null; onTab: (t: Tab) => void; hidden: string[]; onAsk: (q: string) => void; checkingBanks?: boolean; onRefresh?: () => Promise<unknown>;
  onCategory?: (catName: string) => void; onRecurring?: (key: string) => void; onMoneyIn?: () => void; onSyncDismissed?: (keys: string[]) => void;
}) {
  const [lang] = useAppLang();
  const zh = lang === "zh";
  const cur = d.currency;
  const upcoming = d.upcoming.filter((r) => !hidden.includes(recurringKey(r)));
  const unknown = coverage(d).status === "unavailable";
  const planningKnown = !!safe && !unknown && planningAvailable(d);
  const [sheet, setSheet] = useState(false);
  const side = useSheetSide();
  const onCta = (cta: string) => {
    if (cta === "review_income") onMoneyIn?.();   // Activity filtered to money in: confirm each one in its sheet
  };
  const move = d.review?.actions?.items[0];
  const needs: NeedItem[] = [
    ...attentionItems(d.attention ?? [], zh, onCta),
    ...(move ? [{
      key: `move:${move.id}`, kind: "move",
      title: zh ? move.title_zh : move.title,
      body: zh ? `最值得做的一件事，一年约 ${money(move.yearly_cents, cur)}。` : `Your best money move, worth about ${money(move.yearly_cents, cur)} a year.`,
      onOpen: () => openMove(move, { onTab, onRecurring, onCategory }), cents: move.yearly_cents, unit: "year" as const,
    }] : []),
  ];

  const [dismissedRadar, setDismissedRadar] = useState<string[]>([]);
  const radarSignals: { id: string; tone: "warn" | "neg" | "acc"; badge: string; title: string; detail: string; onAction: () => void; cta: string }[] = [];
  const ytdInterest = d.credit?.interest_ytd_cents ?? 0;
  if (ytdInterest > 0) {
    radarSignals.push({
      id: "interest-bleed",
      tone: "neg",
      badge: zh ? "正在产生利息" : "Interest alert",
      title: zh ? `今年已付信用卡利息 ${money(ytdInterest, cur)}` : `${money(ytdInterest, cur)} paid in card interest this year`,
      detail: zh ? "调出还债沙盘与 0% APR 止血方案" : "Open payoff simulator & 0% APR options",
      onAction: () => onTab("plan/whatif#debt"),
      cta: zh ? "去止血" : "Fix now",
    });
  }
  const util = d.credit?.utilization ?? null;
  if (util !== null && util >= 0.3) {
    const pct = Math.round(util * 100);
    radarSignals.push({
      id: "high-util",
      tone: "warn",
      badge: zh ? "额度预警" : "Utilization",
      title: zh ? `信用卡额度使用率已达 ${pct}%` : `Card utilization is at ${pct}%`,
      detail: zh ? "降到 30% 以下有助于保护信用分" : "Bringing it under 30% helps protect your credit score",
      onAction: () => onTab("plan/track#credit"),
      cta: zh ? "看信用体检" : "View credit",
    });
  }
  if (safe?.shortfall) {
    radarSignals.push({
      id: "shortfall",
      tone: "neg",
      badge: zh ? "现金缺口" : "Cash shortfall",
      title: zh ? `下次进账前账单超出可用现金 ${money(-safe.cents, cur)}` : `Upcoming bills exceed cash by ${money(-safe.cents, cur)}`,
      detail: zh ? "先保住必需账单，点开核对明细" : "Cover essentials first — tap to inspect the breakdown",
      onAction: () => setSheet(true),
      cta: zh ? "看明细" : "Inspect",
    });
  }
  const leakCount = d.review?.leaks?.items?.length ?? 0;
  if (leakCount > 0 && radarSignals.length < 3) {
    const leakTotal = d.review?.leaks?.total_yearly_cents ?? 0;
    radarSignals.push({
      id: "leaks",
      tone: "acc",
      badge: zh ? "省钱雷达" : "Money radar",
      title: zh ? `发现 ${leakCount} 处可省开支/涨价项` : `${leakCount} recurring leaks or hikes spotted`,
      detail: leakTotal > 0 ? (zh ? `一年约可省下 ${money(leakTotal, cur)}` : `Worth about ${money(leakTotal, cur)}/yr`) : (zh ? "点开逐条确认是否退订" : "Review which charges to cut"),
      onAction: () => onTab("money/months"),
      cta: zh ? "去排查" : "Review",
    });
  }
  const activeRadar = radarSignals.filter((s) => !dismissedRadar.includes(s.id)).slice(0, 3);

  const body = (
    <div className="space-y-7 sm:space-y-10">
      {d.source.kind === "account" && onRefresh && <div className="flex flex-wrap items-center justify-between gap-2 border-b pb-3 text-sm"><span className="text-muted-foreground">{zh ? "银行提供的数据可能有延迟。" : "Your bank may report changes with a delay."}</span><Button variant="outline" size="sm" disabled={checkingBanks} onClick={onRefresh}>{checkingBanks ? (zh ? "正在检查…" : "Checking…") : (zh ? "检查银行更新" : "Check for bank updates")}</Button></div>}
      <BankLedger d={d} zh={zh} unknown={unknown} onInstitution={onInstitution} onTransaction={onTransaction} onTab={onTab} />
      <CfoBrief d={d} zh={zh} onTab={onTab} onAsk={onAsk} />

      {/* Proactive Money Radar: surface high-signal interest, utilization, shortfall & leak alerts automatically */}
      {activeRadar.length > 0 && (
        <section aria-label={zh ? "主动盯钱雷达" : "Proactive money radar"} className="space-y-2.5" data-testid="money-radar">
          <div className="flex items-center justify-between">
            <h2 className="flex items-center gap-1.5 text-xs font-semibold text-muted-foreground">
              <AlertTriangle className="size-3.5 text-warning" aria-hidden="true" />
              {zh ? "盯钱雷达 · 发现值得马上处理的事" : "Money radar · worth acting on now"}
            </h2>
          </div>
          <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-3">
            {activeRadar.map((sig) => (
              <div key={sig.id} className="surface flex items-start justify-between gap-3 rounded-[20px] p-3.5">
                <button type="button" onClick={sig.onAction} className="min-w-0 flex-1 text-left">
                  <span className={cn(
                    "inline-flex rounded-full px-2 py-0.5 text-[10.5px] font-medium",
                    sig.tone === "neg" ? "bg-negative/12 text-negative" : sig.tone === "warn" ? "bg-warning/15 text-warning" : "bg-[var(--tab-active)] text-[var(--acc)]",
                  )}>{sig.badge}</span>
                  <p className="mt-1.5 text-[13.5px] font-semibold leading-snug text-foreground">{sig.title}</p>
                  <p className="mt-0.5 text-[12px] text-muted-foreground">{sig.detail}</p>
                  <span className="mt-2 inline-flex items-center gap-1 text-[12px] font-medium text-[var(--acc)]">
                    {sig.cta}<ArrowRight className="size-3" aria-hidden="true" />
                  </span>
                </button>
                <button type="button" onClick={() => setDismissedRadar((prev) => [...prev, sig.id])} aria-label={zh ? "忽略提醒" : "Dismiss alert"}
                  className="rounded-full p-1 text-muted-foreground hover:bg-muted hover:text-foreground">
                  <X className="size-3.5" aria-hidden="true" />
                </button>
              </div>
            ))}
          </div>
        </section>
      )}

      {/* High-frequency financial cockpit: surface Safe-to-Spend, Next bill & Best card directly on Today */}
      {(planningKnown || upcoming.length > 0) && (
        <section aria-label={zh ? "高频速览" : "Quick pulse"} className="grid grid-cols-1 gap-3 sm:grid-cols-3" data-testid="today-pulse-strip">
          {planningKnown && safe && (
            <button type="button" onClick={() => setSheet(true)}
              className="surface press group flex flex-col justify-between rounded-[22px] p-4 text-left transition-all duration-200 hover:-translate-y-0.5 hover:shadow-[var(--shadow-raise)]">
              <div className="flex items-center justify-between gap-2">
                <span className="inline-flex items-center gap-1.5 text-xs font-medium text-muted-foreground">
                  <ShieldCheck className="size-3.5 text-emerald-600" aria-hidden="true" />
                  {zh ? "今日可放心花" : "Safe to spend"}
                </span>
                <ChevronRight className="size-3.5 text-muted-foreground transition-transform group-hover:translate-x-0.5 group-hover:text-[var(--acc)]" aria-hidden="true" />
              </div>
              <p className="figure tnum mt-2 text-[26px] leading-none">{money(safe.cents, cur)}</p>
              <p className="mt-1.5 text-[11.5px] text-muted-foreground group-hover:text-[var(--acc)]">
                {zh ? "已预留账单与缓冲金 →" : "Bills & cushion reserved →"}
              </p>
            </button>
          )}
          {upcoming[0] && (
            <button type="button" onClick={() => onTab("money/bills")}
              className="surface press group flex flex-col justify-between rounded-[22px] p-4 text-left transition-all duration-200 hover:-translate-y-0.5 hover:shadow-[var(--shadow-raise)]">
              <div className="flex items-center justify-between gap-2">
                <span className="inline-flex items-center gap-1.5 text-xs font-medium text-muted-foreground">
                  <CalendarClock className="size-3.5 text-[var(--acc)]" aria-hidden="true" />
                  {zh ? "下笔待扣账单" : "Next upcoming bill"}
                </span>
                <span className="tnum rounded-full bg-[var(--acc-soft)] px-2 py-0.5 text-[10.5px] font-medium text-[var(--acc)]">
                  {day(upcoming[0].next_date, false)}
                </span>
              </div>
              <p className="figure tnum mt-2 text-[26px] leading-none">{money(upcoming[0].amount_cents, cur)}</p>
              <p className="mt-1.5 truncate text-[11.5px] text-muted-foreground group-hover:text-[var(--acc)]">
                {upcoming[0].merchant} →
              </p>
            </button>
          )}
          <button type="button" onClick={() => onTab("plan/now#cards")}
            className="surface press group flex flex-col justify-between rounded-[22px] p-4 text-left transition-all duration-200 hover:-translate-y-0.5 hover:shadow-[var(--shadow-raise)]">
            <div className="flex items-center justify-between gap-2">
              <span className="inline-flex items-center gap-1.5 text-xs font-medium text-muted-foreground">
                <CreditCard className="size-3.5 text-[var(--acc)]" aria-hidden="true" />
                {zh ? "刷哪张卡最划算" : "Best card to swipe"}
              </span>
              <ChevronRight className="size-3.5 text-muted-foreground transition-transform group-hover:translate-x-0.5 group-hover:text-[var(--acc)]" aria-hidden="true" />
            </div>
            <p className="mt-2 text-[17px] font-semibold leading-snug tracking-[-0.02em]">
              {zh ? "返现与 0% APR 组合" : "Rewards & 0% APR picks"}
            </p>
            <p className="mt-1.5 text-[11.5px] text-muted-foreground group-hover:text-[var(--acc)]">
              {zh ? "按你的真实消费匹配 →" : "Matched to your real spend →"}
            </p>
          </button>
        </section>
      )}

      {d.source.kind !== "csv" && d.transactions.length > 0 && <section aria-labelledby="close-link-title">
        <button type="button" onClick={() => onTab("money/months")} className="surface press group flex w-full items-center gap-4 rounded-[22px] p-4 text-left transition-all duration-200 hover:-translate-y-0.5 hover:shadow-[var(--shadow-raise)] sm:p-5">
          <span className="grid size-11 shrink-0 place-items-center rounded-2xl bg-[var(--acc-soft)] text-[var(--acc)] ring-1 ring-[var(--acc)]/15"><ReceiptText className="size-5" strokeWidth={1.6} aria-hidden="true" /></span>
          <span className="min-w-0 flex-1"><h2 id="close-link-title" className="text-[16px] font-medium">{zh ? "跨行月结" : "Monthly close"}</h2>
            <span className="mt-0.5 block text-[13px] leading-5 text-muted-foreground">{zh ? "按月核对流水，把消费、转账和信用卡还款分开。" : "Review a month across banks, with spending, transfers and card payments kept separate."}</span></span>
          <span className="hidden shrink-0 items-center gap-1 rounded-full bg-[var(--acc-soft)] px-3 py-1.5 text-xs font-medium text-[var(--acc)] transition-colors group-hover:bg-[var(--acc)] group-hover:text-white sm:inline-flex">
            {zh ? "打开月结" : "Open"}<ChevronRight className="size-3.5 transition-transform group-hover:translate-x-0.5" strokeWidth={2} aria-hidden="true" />
          </span>
          <ChevronRight className="size-4 shrink-0 text-[var(--acc)] transition-transform group-hover:translate-x-0.5 sm:hidden" strokeWidth={1.75} aria-hidden="true" />
        </button>
      </section>}
      {planningKnown && <details className="group/planning surface rounded-[22px] px-4 transition-all duration-200 hover:shadow-[var(--shadow-raise)] open:border-transparent open:bg-transparent open:px-0 open:shadow-none sm:px-5 sm:open:px-0" data-testid="cash-planning">
        <summary className="flex cursor-pointer list-none items-center gap-4 py-4 [&::-webkit-details-marker]:hidden sm:py-5">
          <span className="grid size-11 shrink-0 place-items-center rounded-2xl bg-[var(--acc-soft)] text-[var(--acc)] ring-1 ring-[var(--acc)]/15"><WalletCards className="size-5" strokeWidth={1.6} aria-hidden="true" /></span>
          <span className="min-w-0 flex-1"><span className="block text-[16px] font-medium">{zh ? "现金规划" : "Cash planning"}</span>
            <span className="mt-0.5 block text-[13px] leading-5 text-muted-foreground">{safe.provisional ? (zh ? "预测为估算值，可展开查看依据" : "Planning estimates · view assumptions") : (zh ? "可支配金额、近期账单和待办事项" : "Safe to spend, upcoming bills and decisions")}</span></span>
          <span className="hidden shrink-0 items-center gap-1 rounded-full bg-[var(--recessed)] px-3 py-1.5 text-xs font-medium text-foreground/80 transition-colors group-hover/planning:bg-[var(--acc-soft)] group-hover/planning:text-[var(--acc)] sm:inline-flex">
            <span className="group-open/planning:hidden">{zh ? "展开查看" : "Expand"}</span>
            <span className="hidden group-open/planning:inline">{zh ? "收起" : "Collapse"}</span>
            <ChevronDown aria-hidden="true" strokeWidth={2} className="size-3.5 transition-transform group-open/planning:rotate-180" />
          </span>
          <ChevronDown aria-hidden="true" strokeWidth={1.75} className="size-5 shrink-0 text-[var(--acc)] transition-transform group-open/planning:rotate-180 sm:hidden" />
        </summary>
        <div className="mb-5 mt-1 grid grid-cols-[minmax(0,1fr)] gap-5 lg:grid-cols-[minmax(0,1fr)_minmax(0,380px)]">
          <div className="order-1 lg:order-none lg:col-start-1 lg:row-start-1"><SafeHero s={safe} cur={cur} zh={zh} onOpen={() => setSheet(true)} /></div>
          <div className="order-3 lg:order-none lg:col-span-2 lg:row-start-2">
            <DayRibbon d={d} zh={zh} onBills={() => onTab("money/bills")} onCard={() => onTab("plan/track#credit")}
              onBill={(label) => { const r = upcoming.find((u) => u.merchant === label); if (r && onRecurring) onRecurring(recurringKey(r)); else onTab("money/bills"); }} />
          </div>
          <div className="order-2 space-y-4 lg:order-none lg:col-start-2 lg:row-start-1 lg:pt-1">
            <MonthCard d={d} zh={zh} onOpen={() => onTab("money/months")} />
            <NeedsYou items={needs} cur={cur} memberDismissed={d.member ? (d.prefs as { dismissed_attention?: string[] } | undefined)?.dismissed_attention : undefined} onSyncDismissed={onSyncDismissed} />
          </div>
        </div>
        <div className="mt-6"><AskEntry zh={zh} onAsk={onAsk} /></div>
      </details>}

      {d.member?.plan !== "plus" && (
        <section aria-label={zh ? `${BRAND} Plus 会员` : `${BRAND} Plus`}
          className="surface overflow-hidden rounded-[24px] p-5 sm:p-6">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div className="min-w-0 flex-1">
              <span className="inline-flex items-center gap-1.5 rounded-full bg-amber-500/12 px-2.5 py-0.5 text-[11px] font-semibold text-amber-700 dark:text-amber-300">
                <Crown className="size-3" aria-hidden="true" />
                {BRAND} Plus
              </span>
              <h2 className="mt-2 text-[17px] font-semibold tracking-[-0.02em]">
                {zh ? "24 个月现金流预测 · 无限 Ask · 月结归档" : "24-month forecasts · Unlimited Ask · Monthly ZIP"}
              </h2>
            </div>
            <Button onClick={() => onTab("plan/whatif")} className="shrink-0 rounded-full">
              {zh ? "体验推演" : "Explore Plus"} <ArrowRight className="size-4" aria-hidden="true" />
            </Button>
          </div>
        </section>
      )}

      {planningKnown && <SafeBreakdown s={safe} cur={cur} zh={zh} open={sheet} onOpenChange={setSheet} side={side}
        onPlan={() => { setSheet(false); onTab("plan/whatif#assumptions"); }} onBills={() => { setSheet(false); onTab("money/bills"); }} />}
    </div>
  );
  return onRefresh ? <PullToRefresh onRefresh={onRefresh} label={zh ? "正在刷新" : "Refreshing"}>{body}</PullToRefresh> : body;
}

/** On the first three days of a month: last month, reviewed, one tap away. Dismissed until next month. */
function MonthCard({ d, zh, onOpen }: { d: Overview; zh: boolean; onOpen: () => void }) {
  const [y, m, dd] = d.as_of.split("-").map(Number);
  const last = new Date(Date.UTC(y, m - 2, 1)).toISOString().slice(0, 7);
  const [gone, setGone] = useState(() => { try { return localStorage.getItem(MONTH_CARD) === last; } catch { return false; } });
  if (dd > 3 || gone) return null;
  const dismiss = () => { setGone(true); try { localStorage.setItem(MONTH_CARD, last); } catch { /* ignore */ } };
  return (
    <div className="relative">
      <button type="button" onClick={onOpen} data-testid="month-card"
        className="recessed press group flex w-full items-center gap-3 px-4 py-3.5 pr-12 text-left transition-colors hover:bg-[color-mix(in_oklab,var(--recessed),var(--acc)_5%)]">
        <span className="grid size-9 shrink-0 place-items-center rounded-full bg-card text-[var(--acc)] shadow-[var(--shadow-card)]"><BookOpenText className="size-4" strokeWidth={1.5} /></span>
        <span className="min-w-0 flex-1 text-sm font-medium">{zh ? `你的${month(last, true)}回顾` : `Your ${new Date(Date.UTC(y, m - 2, 1)).toLocaleDateString("en-US", { month: "long", timeZone: "UTC" })} in review`}</span>
        <ArrowRight className="size-4 text-[var(--ink-3)] transition-transform group-hover:translate-x-0.5" strokeWidth={1.5} />
      </button>
      <button type="button" onClick={dismiss} aria-label={zh ? "关闭月度回顾" : "Dismiss the month in review"} className="absolute right-2 top-1/2 grid size-9 -translate-y-1/2 place-items-center rounded-full text-[var(--ink-3)] hover:bg-card hover:text-foreground"><X className="size-4" /></button>
    </div>
  );
}

/** Ask, from Today: one line and four examples. The conversation itself opens on the Ask page. */
function AskEntry({ zh, onAsk }: { zh: boolean; onAsk: (q: string) => void }) {
  const [q, setQ] = useState("");
  const examples = zh ? ASK_EXAMPLES_ZH.slice(0, 4) : ASK_EXAMPLES;
  const send = (text: string) => { const t = text.trim(); if (t) { onAsk(t); setQ(""); } };
  return (
    <section aria-label={zh ? "从今天提问" : "Ask from Today"} className="hidden lg:block">
      <div className="mb-3 flex flex-wrap items-center gap-x-2 gap-y-1">
        <span className="ai-orb size-5" aria-hidden="true" />
        <h2 className="text-[15px] font-medium">Ask {BRAND}</h2>
      </div>
      <form className="ask-glow rounded-full" onSubmit={(e) => { e.preventDefault(); send(q); }}>
        <div className="relative flex items-center gap-2 rounded-full bg-card py-1.5 pl-5 pr-1.5 shadow-[var(--shadow-card)] ring-1 ring-border">
          <Sparkles className="size-4 shrink-0 text-muted-foreground" />
          <input value={q} onChange={(e) => setQ(e.target.value)} maxLength={300} aria-label={zh ? "问一个问题" : "Ask a question"} autoComplete="off" enterKeyHint="send"
            placeholder={zh ? "关于你的钱，随便问…" : "Ask anything about your money…"} className="min-w-0 flex-1 bg-transparent py-2 text-base outline-none placeholder:text-muted-foreground" />
          <Button type="submit" size="icon" className="size-10 shrink-0 rounded-full" disabled={!q.trim()} aria-label={zh ? "提问" : "Ask"}><ArrowUp /></Button>
        </div>
      </form>
      <div className="mt-3 flex flex-wrap gap-2">
        {examples.map((s) => (
          <button key={s} type="button" onClick={() => send(s)} className={cn("chip press rounded-full bg-[var(--recessed)] px-3.5 py-2 text-[13px] text-[var(--ink-2)] transition-colors hover:bg-[var(--tab-active)] hover:text-[var(--acc)]")}>{s}</button>
        ))}
      </div>
    </section>
  );
}
