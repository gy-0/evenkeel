import { useState } from "react";
import { ArrowRight, ArrowUp, BookOpenText, Sparkles, X } from "lucide-react";
import type { Overview, Recurring, SafeToSpend } from "@/api";
import { PullToRefresh } from "@/components/fx/PullToRefresh";
import { useNext } from "@/design";
import { NeedsYou, attentionItems, type NeedItem } from "@/components/Planning";
import { DayRibbon, SafeBreakdown, SafeHero, useSheetSide } from "@/components/Today";
import { openMove } from "@/components/ActionPlanCard";
import { Button } from "@/components/ui/button";
import { Reveal } from "@/components/motion";
import { today, type Tab } from "@/components/AppShell";
import { money, month } from "@/format";
import { ASK_EXAMPLES_ZH, useAppLang } from "@/i18n";
import { cn } from "@/lib/utils";

const recurringKey = (r: Recurring) => `${r.account_id}|${r.merchant}`;
const MONTH_CARD = "plainsight.month-card.v1";

function greeting(zh: boolean) {
  const h = new Date().getHours();
  const en = h < 5 ? "Good evening" : h < 12 ? "Good morning" : h < 18 ? "Good afternoon" : "Good evening";
  return zh ? ({ "Good morning": "早上好", "Good afternoon": "下午好", "Good evening": "晚上好" } as Record<string, string>)[en] : en;
}

const ASK_EXAMPLES = ["Can I afford a $1,199 iPhone right now?", "What bills are due in the next 2 weeks?", "What am I paying for subscriptions?", "How am I doing financially?"];

/**
 * Today: one number (what's safe to spend before money comes in next), the next two weeks, at most three
 * things that want a decision, and a way to ask. Everything else lives in Money and Plan.
 */
export default function Home({ d, safe, onTab, hidden, onAsk, onCategory, onRecurring, onMoneyIn, onSyncDismissed, onRefresh }: {
  d: Overview; safe: SafeToSpend; onTab: (t: Tab) => void; hidden: string[]; onAsk: (q: string) => void; onRefresh?: () => Promise<unknown>;
  onCategory?: (catName: string) => void; onRecurring?: (key: string) => void; onMoneyIn?: () => void; onSyncDismissed?: (keys: string[]) => void;
}) {
  const [lang] = useAppLang();
  const next = useNext();
  const zh = lang === "zh";
  const cur = d.currency;
  const upcoming = d.upcoming.filter((r) => !hidden.includes(recurringKey(r)));
  const missing = d.source.missing ?? [];
  const unknown = (d.source.kind === "csv" && !d.source.balance_known) || (missing.length > 0 && d.counts.accounts === 0);
  const [sheet, setSheet] = useState(false);
  const side = useSheetSide();
  const who = (d.source.kind === "account" ? d.member?.name : (zh ? d.source.persona?.name_zh : undefined) ?? d.source.persona?.name)?.split(/[,，]/)[0]?.trim();
  const name = who && who !== "Plainsight member" ? who : null;

  const onCta = (cta: string) => {
    if (cta === "review_income") onMoneyIn?.();   // Activity filtered to money in: confirm each one in its sheet
  };
  const move = d.review?.actions?.items[0];
  const needs: NeedItem[] = [
    ...attentionItems(d.attention ?? [], zh, onCta),
    ...(move ? [{
      key: `move:${move.id}`, kind: "move", icon: Sparkles, tone: "bg-emerald-50 text-emerald-700 dark:bg-emerald-400/10 dark:text-emerald-300",
      title: zh ? move.title_zh : move.title,
      body: zh ? `最值得做的一件事，一年约 ${money(move.yearly_cents, cur)}。` : `Your best money move, worth about ${money(move.yearly_cents, cur)} a year.`,
      onOpen: () => openMove(move, { onTab, onRecurring, onCategory }), cents: move.yearly_cents, unit: "year" as const,
    }] : []),
  ];

  const body = (
    <div className="space-y-10">
      <p className="kicker">{today()}<span className="px-1.5">·</span>{greeting(zh)}{name ? (zh ? `，${name}` : `, ${name}`) : ""}</p>

      {unknown ? (
        <div>
          <h1 className="font-display text-[40px] leading-none">{zh ? "暂时拿不到余额。" : "Balances aren't available right now."}</h1>
          <p className="mt-3 text-muted-foreground">{zh ? "银行恢复连接后，这里会显示能放心花多少。" : "Once your bank answers again, what's safe to spend shows here."}</p>
        </div>
      ) : (
        <div className="-mt-4 grid grid-cols-[minmax(0,1fr)] gap-10 lg:grid-cols-[minmax(0,1fr)_minmax(0,400px)] lg:gap-x-14">
          <div className="lg:col-start-1 lg:row-start-1"><SafeHero s={safe} cur={cur} zh={zh} onOpen={() => setSheet(true)} /></div>
          <Reveal delay={60} className="lg:col-span-2 lg:row-start-2">
            <DayRibbon d={d} zh={zh} onBills={() => onTab("money/bills")}
              onBill={(label) => { const r = upcoming.find((u) => u.merchant === label); if (r && onRecurring) onRecurring(recurringKey(r)); else onTab("money/bills"); }} />
          </Reveal>
          <div className="space-y-4 lg:col-start-2 lg:row-start-1 lg:pt-1">
            <MonthCard d={d} zh={zh} onOpen={() => onTab("money/months")} />
            <NeedsYou items={needs} cur={cur} memberDismissed={d.member ? (d.prefs as { dismissed_attention?: string[] } | undefined)?.dismissed_attention : undefined} onSyncDismissed={onSyncDismissed} />
          </div>
        </div>
      )}

      {!unknown && <AskEntry zh={zh} onAsk={onAsk} />}

      {!unknown && <SafeBreakdown s={safe} cur={cur} zh={zh} open={sheet} onOpenChange={setSheet} side={side}
        onPlan={() => { setSheet(false); onTab("plan/cushion"); }} onBills={() => { setSheet(false); onTab("money/bills"); }} />}
    </div>
  );
  return next && onRefresh ? <PullToRefresh onRefresh={onRefresh} label={zh ? "正在刷新" : "Refreshing"}>{body}</PullToRefresh> : body;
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
        className="group flex w-full items-center gap-3 rounded-2xl border border-emerald-500/25 bg-emerald-50/60 px-4 py-3.5 pr-12 text-left transition-colors hover:bg-emerald-50 dark:bg-emerald-400/10">
        <span className="flex size-9 shrink-0 items-center justify-center rounded-xl bg-white text-emerald-700 dark:bg-white/10 dark:text-emerald-300"><BookOpenText className="size-4" /></span>
        <span className="min-w-0 flex-1 text-sm font-medium">{zh ? `你的${month(last, true)}回顾` : `Your ${new Date(Date.UTC(y, m - 2, 1)).toLocaleDateString("en-US", { month: "long", timeZone: "UTC" })} in review`}</span>
        <ArrowRight className="size-4 text-emerald-700 transition-transform group-hover:translate-x-0.5 dark:text-emerald-300" />
      </button>
      <button type="button" onClick={dismiss} aria-label={zh ? "关闭月度回顾" : "Dismiss the month in review"} className="absolute right-2 top-1/2 -translate-y-1/2 rounded-md p-1.5 text-muted-foreground hover:bg-muted"><X className="size-4" /></button>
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
        <h2 className="text-[15px] font-medium">Ask Plainsight</h2>
      </div>
      <form className="ask-glow rounded-2xl" onSubmit={(e) => { e.preventDefault(); send(q); }}>
        <div className="relative flex items-center gap-2 rounded-2xl border bg-white py-2 pl-4 pr-2 shadow-[0_1px_2px_rgba(0,0,0,0.04),0_8px_24px_-8px_rgba(16,80,60,0.18)] dark:bg-card">
          <Sparkles className="size-4 shrink-0 text-brand" />
          <input value={q} onChange={(e) => setQ(e.target.value)} maxLength={300} aria-label={zh ? "问一个问题" : "Ask a question"} autoComplete="off" enterKeyHint="send"
            placeholder={zh ? "关于你的钱，随便问…" : "Ask anything about your money…"} className="min-w-0 flex-1 bg-transparent py-2 text-base outline-none placeholder:text-muted-foreground" />
          <Button type="submit" size="icon" className="size-9 shrink-0 rounded-xl" disabled={!q.trim()} aria-label={zh ? "提问" : "Ask"}><ArrowUp /></Button>
        </div>
      </form>
      <div className="mt-3 flex flex-wrap gap-2">
        {examples.map((s) => (
          <button key={s} type="button" onClick={() => send(s)} className={cn("chip rounded-full border bg-background px-3 py-1.5 text-xs text-muted-foreground transition-colors hover:border-primary/40 hover:bg-accent hover:text-accent-foreground")}>{s}</button>
        ))}
      </div>
    </section>
  );
}
