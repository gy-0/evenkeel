import { coverage, planningAvailable } from "@/lib/balanceCoverage";
import { BRAND } from "@/brand";
import { useState } from "react";
import { ArrowRight, ArrowUp, BookOpenText, CalendarClock, ChevronDown, ChevronRight, ReceiptText, Sparkles, WalletCards, X } from "lucide-react";
import type { Overview, Recurring, SafeToSpend } from "@/api";
import { PullToRefresh } from "@/components/fx/PullToRefresh";
import NeedsYou, { attentionItems, type NeedItem } from "@/components/NeedsYou";
import { DayRibbon, SafeBreakdown, useSheetSide } from "@/components/Today";
import SafeHero from "@/components/SafeHero";
import { openMove } from "@/components/ActionPlanCard";
import MerchantLogo from "@/components/MerchantLogo";
import { Button } from "@/components/ui/button";
import BankLedger from "@/components/BankLedger";
import CfoBrief from "@/components/CfoBrief";
import CompanionGreeting from "@/components/CompanionGreeting";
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

  const body = (
    <div className="space-y-6 sm:space-y-8">
      {d.source.kind === "account" && onRefresh && <div className="flex flex-wrap items-center justify-between gap-2 border-b pb-3 text-sm"><span className="text-muted-foreground">{zh ? "银行提供的数据可能有延迟。" : "Your bank may report changes with a delay."}</span><Button variant="outline" size="sm" disabled={checkingBanks} onClick={onRefresh}>{checkingBanks ? (zh ? "正在检查…" : "Checking…") : (zh ? "检查银行更新" : "Check for bank updates")}</Button></div>}
      <CompanionGreeting d={d} safe={safe} planningKnown={planningKnown} zh={zh} onAsk={onAsk} />
      <BankLedger d={d} zh={zh} unknown={unknown} onInstitution={onInstitution} onTransaction={onTransaction} onTab={onTab} />
      <CfoBrief d={d} safe={safe} planningKnown={planningKnown} zh={zh} onTab={onTab} onAsk={onAsk} onOpenSafe={() => setSheet(true)} />

      {/* Live 2-column Bento strip: Monthly Pulse + Upcoming 14-day Bills (replaces empty full-width banner) */}
      {d.source.kind !== "csv" && d.transactions.length > 0 && (() => {
        const latestMonth = d.review?.months?.[0];
        const inc = latestMonth?.income_cents ?? 0;
        const spd = latestMonth?.spending_cents ?? 0;
        const net = inc - spd;
        const totalVol = Math.max(inc + spd, 1);
        const incPct = Math.round((inc / totalVol) * 100);
        const nextBills = upcoming.slice(0, 3);
        const billsSum = upcoming.reduce((s, r) => s + Math.abs(r.amount_cents), 0);
        return (
          <div className="grid gap-5 lg:grid-cols-2">
            <section aria-labelledby="close-link-title" className="h-full">
              <button
                type="button"
                onClick={() => onTab("money/months")}
                className="surface press group flex h-full w-full flex-col justify-between gap-4 rounded-[24px] p-5 text-left transition-colors motion-reduce:transition-none duration-200 hover:-translate-y-0.5 hover:shadow-[var(--shadow-raise)] sm:p-6"
              >
                <div className="flex items-center justify-between gap-3">
                  <div className="flex min-w-0 items-center gap-3">
                    <span className="grid size-10 shrink-0 place-items-center rounded-2xl bg-[var(--acc-soft)] text-[var(--acc)] ring-1 ring-[var(--acc)]/15">
                      <ReceiptText className="size-4.5" strokeWidth={1.7} aria-hidden="true" />
                    </span>
                    <div className="min-w-0">
                      <h2 id="close-link-title" className="text-[15.5px] font-semibold tracking-[-0.015em]">
                        {zh ? "跨行月结" : "Monthly close"}
                      </h2>
                      <p className="text-[12px] text-muted-foreground">
                        {latestMonth ? month(latestMonth.month, false) : (zh ? "按月核对收支与转账" : "Income, spend & transfers")}
                      </p>
                    </div>
                  </div>
                  <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-[var(--acc-soft)] px-3 py-1 text-[12px] font-medium text-[var(--acc)] transition-colors group-hover:bg-[var(--acc)] group-hover:text-white">
                    {zh ? "打开月结" : "Open"}
                    <ChevronRight className="size-3.5 transition-transform group-hover:translate-x-0.5" strokeWidth={2} aria-hidden="true" />
                  </span>
                </div>

                {latestMonth ? (
                  <div className="space-y-3">
                    <dl className="grid grid-cols-3 gap-2.5">
                      <div className="rounded-xl bg-emerald-500/[0.06] px-3 py-2 ring-1 ring-emerald-500/15">
                        <dt className="text-[11px] font-medium text-emerald-700 dark:text-emerald-300">{zh ? "收入" : "In"}</dt>
                        <dd className="tnum mt-0.5 text-[15px] font-semibold text-foreground">{money(inc, cur)}</dd>
                      </div>
                      <div className="rounded-xl bg-[var(--recessed)]/65 px-3 py-2 ring-1 ring-border/60">
                        <dt className="text-[11px] font-medium text-muted-foreground">{zh ? "开支" : "Out"}</dt>
                        <dd className="tnum mt-0.5 text-[15px] font-semibold text-foreground">{money(spd, cur)}</dd>
                      </div>
                      <div className={cn("rounded-xl px-3 py-2 ring-1", net >= 0 ? "bg-[var(--acc)]/[0.06] ring-[var(--acc)]/15" : "bg-rose-500/[0.06] ring-rose-500/15")}>
                        <dt className="text-[11px] font-medium text-muted-foreground">{zh ? "净结余" : "Net"}</dt>
                        <dd className={cn("tnum mt-0.5 text-[15px] font-semibold", net >= 0 ? "text-emerald-600 dark:text-emerald-400" : "text-rose-600 dark:text-rose-400")}>
                          {net > 0 ? "+" : ""}{money(net, cur)}
                        </dd>
                      </div>
                    </dl>
                    <div className="space-y-2">
                      <div className="flex items-center justify-between text-[12px] text-muted-foreground">
                        <span>{zh ? "收支占比" : "Income vs spending"}</span>
                        <span className="tnum">{inc > 0 ? `${incPct}% ${zh ? "入" : "in"}` : (zh ? "本月尚无入账收入" : "No income posted yet")}</span>
                      </div>
                      <div className="flex h-2.5 w-full gap-0.5 overflow-hidden rounded-full bg-[var(--recessed)] p-0.5" aria-hidden="true">
                        {inc > 0 && <span className="h-full rounded-full bg-emerald-500" style={{ width: `${Math.max(incPct, 4)}%` }} />}
                        {spd > 0 && <span className="h-full rounded-full bg-[var(--acc)]" style={{ width: `${Math.max(100 - incPct, 4)}%` }} />}
                      </div>
                    </div>
                  </div>
                ) : (
                  <p className="text-[13px] leading-relaxed text-muted-foreground">
                    {zh ? "按月核对已入账流水，把消费、转账和信用卡还款清晰分开。" : "Review a month across banks, with spending, transfers and card payments kept separate."}
                  </p>
                )}
              </button>
            </section>

            <section aria-label={zh ? "近期账单" : "Upcoming bills"} className="h-full">
              <div className="surface flex h-full flex-col justify-between gap-4 rounded-[24px] p-5 sm:p-6">
                <div className="flex items-center justify-between gap-3">
                  <div className="flex min-w-0 items-center gap-3">
                    <span className="grid size-10 shrink-0 place-items-center rounded-2xl bg-amber-500/12 text-amber-600 ring-1 ring-amber-500/20 dark:text-amber-300">
                      <CalendarClock className="size-4.5" strokeWidth={1.7} aria-hidden="true" />
                    </span>
                    <div className="min-w-0">
                      <h2 className="text-[15.5px] font-semibold tracking-[-0.015em]">{zh ? "近期账单" : "Upcoming bills"}</h2>
                      <p className="tnum text-[12px] text-muted-foreground">
                        {upcoming.length > 0
                          ? (zh ? `${upcoming.length} 笔待扣 · 共 ${money(billsSum, cur)}` : `${upcoming.length} due soon · ${money(billsSum, cur)}`)
                          : (zh ? "近期暂无即将扣款的固定账单" : "No recurring bills due soon")}
                      </p>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => onTab("money/bills")}
                    className="inline-flex shrink-0 items-center gap-1 rounded-full bg-[var(--recessed)] px-3 py-1 text-[12px] font-medium text-foreground/80 transition-colors hover:bg-[var(--acc-soft)] hover:text-[var(--acc)]"
                  >
                    {zh ? "全部账单" : "All bills"}
                    <ChevronRight className="size-3.5" strokeWidth={2} aria-hidden="true" />
                  </button>
                </div>

                {nextBills.length > 0 ? (
                  <ul className="divide-y divide-border/60">
                    {nextBills.map((r) => (
                      <li key={recurringKey(r)}>
                        <button
                          type="button"
                          onClick={() => (onRecurring ? onRecurring(recurringKey(r)) : onTab("money/bills"))}
                          className="-mx-2 flex w-[calc(100%+1rem)] items-center justify-between gap-3 rounded-xl px-2 py-2 text-left transition-colors hover:bg-[var(--recessed)]/60"
                        >
                          <div className="flex min-w-0 items-center gap-2.5">
                            <MerchantLogo name={r.merchant} logo={r.logo} size="sm" className="size-7 shrink-0" />
                            <div className="min-w-0">
                              <p className="truncate text-[13.5px] font-medium text-foreground">{r.merchant}</p>
                              <p className="text-[11.5px] text-muted-foreground">{day(r.next_date, false)}</p>
                            </div>
                          </div>
                          <span className="tnum shrink-0 text-[13.5px] font-semibold text-foreground">{money(Math.abs(r.amount_cents), cur)}</span>
                        </button>
                      </li>
                    ))}
                  </ul>
                ) : (
                  <p className="text-[13px] text-muted-foreground">
                    {zh ? "所有即将到期的订阅与账单都会自动汇总到这里。" : "Upcoming subscriptions and recurring bills will appear here automatically."}
                  </p>
                )}
              </div>
            </section>
          </div>
        );
      })()}

      {planningKnown && <details className="group/planning surface overflow-hidden rounded-[24px] transition-colors motion-reduce:transition-none duration-200 hover:shadow-[var(--shadow-raise)]" data-testid="cash-planning">
        <summary className="flex cursor-pointer list-none items-center gap-4 px-5 py-4 [&::-webkit-details-marker]:hidden sm:px-6 sm:py-4.5">
          <span className="grid size-10 shrink-0 place-items-center rounded-2xl bg-[var(--acc-soft)] text-[var(--acc)] ring-1 ring-[var(--acc)]/15"><WalletCards className="size-4.5" strokeWidth={1.7} aria-hidden="true" /></span>
          <span className="min-w-0 flex-1"><span className="block text-[15.5px] font-semibold tracking-[-0.015em]">{zh ? "现金规划与两周曲线" : "Cash planning"}</span>
            <span className="mt-0.5 block text-[12.5px] text-muted-foreground">{safe.provisional ? (zh ? "预测为估算值，可展开查看依据" : "Planning estimates · view assumptions") : (zh ? "展开查看可支配拆分、未来两周日历曲线与待办" : "Safe to spend breakdown, 14-day timeline & decisions")}</span></span>
          <span className="hidden shrink-0 items-center gap-1 rounded-full bg-[var(--recessed)] px-3 py-1.5 text-xs font-medium text-foreground/80 transition-colors group-hover/planning:bg-[var(--acc-soft)] group-hover/planning:text-[var(--acc)] sm:inline-flex">
            <span className="group-open/planning:hidden">{zh ? "展开查看" : "Expand"}</span>
            <span className="hidden group-open/planning:inline">{zh ? "收起" : "Collapse"}</span>
            <ChevronDown aria-hidden="true" strokeWidth={2} className="size-3.5 transition-transform group-open/planning:rotate-180" />
          </span>
          <ChevronDown aria-hidden="true" strokeWidth={1.75} className="size-5 shrink-0 text-[var(--acc)] transition-transform group-open/planning:rotate-180 sm:hidden" />
        </summary>
        <div className="space-y-6 border-t border-border/60 bg-[var(--recessed)]/30 p-5 sm:p-6">
          <div className="grid grid-cols-[minmax(0,1fr)] gap-5 lg:grid-cols-[minmax(0,1fr)_minmax(0,360px)]">
            <div className="min-w-0"><SafeHero s={safe} cur={cur} zh={zh} onOpen={() => setSheet(true)} /></div>
            <div className="min-w-0 space-y-4">
              <MonthCard d={d} zh={zh} onOpen={() => onTab("money/months")} />
              <NeedsYou items={needs} cur={cur} memberDismissed={d.member ? (d.prefs as { dismissed_attention?: string[] } | undefined)?.dismissed_attention : undefined} onSyncDismissed={onSyncDismissed} />
            </div>
          </div>
          <div className="min-w-0 overflow-hidden rounded-[22px] bg-card p-4 shadow-xs ring-1 ring-border/60 sm:p-5">
            <DayRibbon d={d} zh={zh} onBills={() => onTab("money/bills")} onCard={() => onTab("plan/track#credit")}
              onBill={(label) => { const r = upcoming.find((u) => u.merchant === label); if (r && onRecurring) onRecurring(recurringKey(r)); else onTab("money/bills"); }} />
          </div>
          <AskEntry zh={zh} onAsk={onAsk} />
        </div>
      </details>}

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
