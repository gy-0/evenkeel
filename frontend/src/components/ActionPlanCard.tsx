import { ArrowRight, X } from "lucide-react";
import { SplitHeroHeader } from "@/components/kit";
import { track } from "@/analytics";
import type { MoneyAction, Overview } from "@/api";
import type { Tab } from "@/components/AppShell";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { money } from "@/format";
import { useAppLang } from "@/i18n";
import { cn } from "@/lib/utils";
import { MorphingDialog, MorphingDialogContainer, MorphingDialogContent, MorphingDialogReveal, MorphingDialogTrigger, useMorphingDialogClose } from "@/components/fx/MorphingDialog";

const SURFACE_TAB: Record<string, Tab> = { planner: "plan/whatif#debt", recurring: "money/bills", activity: "money/transactions", review: "money/months" };

export type MoveHandlers = { onTab: (t: Tab) => void; onRecurring?: (key: string) => void; onCategory?: (catName: string) => void };

/** Opens the evidence behind a money move: its bill, its category, or its place in Plan. */
export function openMove(a: MoneyAction, { onTab, onRecurring, onCategory }: MoveHandlers) {
  if (a.surface === "recurring" && onRecurring) { onRecurring(a.target); return; }
  if (a.kind === "bank_fees" && onCategory) { onCategory(a.target); return; }
  if (a.kind === "card_switch") { onTab("plan/now#cards"); return; }
  onTab(SURFACE_TAB[a.surface] ?? "plan/whatif");
  if (a.surface === "planner") {
    const id = a.kind === "debt" ? "planner-debt" : "planner-idle-cash";
    requestAnimationFrame(() => requestAnimationFrame(() => document.getElementById(id)?.scrollIntoView({ behavior: "smooth", block: "start" })));
  }
}

/** Every money move, ranked by what it's worth in a year. Today shows only the first; Plan shows them all. */
export default function ActionPlanCard({ d, onTab, onAsk, onRecurring, onCategory, limit, className }: {
  d: Overview; onTab: (t: Tab) => void; onAsk?: (q: string) => void; onRecurring?: (key: string) => void; onCategory?: (catName: string) => void; limit?: number; className?: string;
}) {
  const [lang] = useAppLang();
  const zh = lang === "zh";
  const plan = d.review?.actions;
  if (!plan?.items.length) return null;
  const items = limit ? plan.items.slice(0, limit) : plan.items;
  const maxYearly = Math.max(...items.map((a) => a.yearly_cents), 1);
  return (
    <section aria-label={zh ? "下一步最省钱的行动" : "Next best money moves"} className={cn("surface overflow-hidden rounded-[26px]", className)}>
      <div className="border-b border-border/60 bg-card px-5 pb-5 pt-5 sm:px-7 sm:pt-6">
        <SplitHeroHeader
          label={<h2 className="micro">{zh ? "下一步最该做的几件事" : "Your next best money moves"}</h2>}
          figure={<p className="hero-metric text-emerald-700 dark:text-emerald-300">{money(plan.total_yearly_cents, d.currency)}<span className="ml-1 text-[15px] font-normal tracking-normal text-muted-foreground">/{zh ? "年" : "yr"}</span></p>}
          status={<span className="inline-flex items-center rounded-full bg-emerald-500/12 px-3 py-1 text-[13px] font-semibold text-emerald-700 dark:text-emerald-300">{zh ? `${items.length} 件事` : `${items.length} ${items.length === 1 ? "move" : "moves"}`}</span>}
          statusNote={<span className="text-muted-foreground">{zh ? "一年可能的影响" : "Potential yearly impact"}</span>} />
        <p className="mt-3 max-w-xl text-[13px] leading-5 text-muted-foreground">
          {zh ? "按一年能省下或多赚的钱排序，全部来自你的真实余额、利率和账单记录。" : "Ranked by annual impact, using only your real balances, rates and recurring history."}
        </p>
      </div>

      <ol className="divide-y divide-[var(--border)] border-t border-[var(--border)]">
        {items.map((a, i) => (
          <li key={a.id} onClickCapture={() => track("move_opened", { kind: a.kind, yearly: Math.round(a.yearly_cents / 100) })}>
            <MorphingDialog>
              <MorphingDialogTrigger className="group flex w-full items-start gap-4 px-5 py-4 text-left transition-colors hover:bg-foreground/[0.025] sm:px-7" label={zh ? a.title_zh : a.title}>
                <span className="tnum mt-0.5 flex size-6 shrink-0 items-center justify-center rounded-full bg-[var(--tab-active)] text-[12px] font-medium text-[var(--acc)]">{i + 1}</span>
                <span className="min-w-0 flex-1">
                  <span className="flex items-start justify-between gap-3">
                    <span className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1">
                      <span data-vt="title" className="font-medium leading-snug">{zh ? a.title_zh : a.title}</span>
                      {a.confidence !== "high" && <Badge variant="outline" className="text-[10px] font-medium text-muted-foreground">{zh ? "估算" : "estimate"}</Badge>}
                    </span>
                    <span data-vt="amount" className="tnum shrink-0 whitespace-nowrap text-[15px] font-medium text-[var(--acc)]">{money(a.yearly_cents, d.currency)}<span className="ml-0.5 text-[11px] font-normal text-[var(--ink-2)]">/{zh ? "年" : "yr"}</span></span>
                  </span>
                  <span className="mt-1 block max-w-3xl text-[13px] leading-5 text-muted-foreground">{zh ? a.detail_zh : a.detail}</span>
                  {/* The bar is the ranking made visible: $872 against $60 is a length difference before it is a number. */}
                  <span className="mt-2.5 block h-[3px] w-full overflow-hidden rounded-full bg-[var(--recessed)]" aria-hidden="true">
                    <span className="block h-full rounded-full bg-[var(--acc)]/70" style={{ width: `${Math.max(4, (a.yearly_cents / maxYearly) * 100)}%` }} />
                  </span>
                </span>
                <ArrowRight className="mt-0.5 size-4 shrink-0 text-[var(--ink-3)] transition-transform group-hover:translate-x-0.5" strokeWidth={1.5} />
              </MorphingDialogTrigger>
              <MorphingDialogContainer>
                <MorphingDialogContent labelledBy={`move-${a.id}`} className="w-full max-w-lg rounded-[26px] bg-card p-6 text-foreground shadow-[var(--shadow-float)] ring-1 ring-border sm:p-7">
                  <MoveDetail a={a} zh={zh} cur={d.currency} onGo={() => openMove(a, { onTab, onRecurring, onCategory })}
                    onAsk={onAsk ? () => onAsk(zh ? a.ask_zh ?? a.ask : a.ask) : undefined} />
                </MorphingDialogContent>
              </MorphingDialogContainer>
            </MorphingDialog>
          </li>
        ))}
      </ol>

      <div className="flex flex-wrap items-center justify-between gap-3 border-t px-5 py-4 text-xs leading-5 text-muted-foreground sm:px-7">
        <p>{zh ? "估算不是承诺：债务利息会随余额下降，利率和价格也可能变化。" : "Estimates, not promises: debt interest falls as balances fall; APY and prices can change."}</p>
        {onAsk && (
          <Button size="sm" variant="outline" className="h-8 rounded-full"
            onClick={() => onAsk(zh ? items[0].ask_zh ?? "根据我的真实账户，先做什么最省钱？" : items[0].ask || "Based on my real accounts, which money move should I do first?")}>
            <span className="ai-orb size-3.5" aria-hidden="true" />{zh ? "问问怎么做" : "Ask how to do it"}
          </Button>
        )}
      </div>
    </section>
  );
}

/** A move, opened in place: what it is worth, why, and the two things to do next. Figures from the server. */
function MoveDetail({ a, zh, cur, onGo, onAsk }: { a: MoneyAction; zh: boolean; cur: string; onGo: () => void; onAsk?: () => void }) {
  const close = useMorphingDialogClose();
  return (
    <div>
      <div className="flex items-start justify-between gap-4">
        <h3 id={`move-${a.id}`} className="text-[19px] font-semibold leading-snug"><span data-vt="title">{zh ? a.title_zh : a.title}</span></h3>
        <button type="button" onClick={close} aria-label={zh ? "关闭" : "Close"} className="grid size-9 shrink-0 place-items-center rounded-full bg-muted text-muted-foreground hover:text-foreground"><X className="size-4" /></button>
      </div>
      <MorphingDialogReveal>
        <p className="mt-5 text-[13px] text-muted-foreground">{zh ? "一年大约" : "Worth about"}</p>
        <p data-vt="amount" className="hero-metric w-fit">{money(a.yearly_cents, cur)}<span className="ml-1 font-sans text-base text-muted-foreground">{zh ? "/年" : "a year"}</span></p>
        <p className="mt-4 text-[15px] leading-relaxed text-foreground/80">{zh ? a.detail_zh : a.detail}</p>
        {a.confidence !== "high" && <p className="mt-2 text-xs text-muted-foreground">{zh ? "这是估算：利率、余额和价格都可能变化。" : "An estimate: rates, balances and prices can change."}</p>}
        <div className="mt-6 flex flex-wrap gap-2">
          <button type="button" onClick={() => { close(); onGo(); }} className="press ink-btn inline-flex h-11 items-center gap-2 rounded-full px-5 text-sm font-semibold">
            {zh ? "去看看" : "Take me there"}<ArrowRight className="size-4" />
          </button>
          {onAsk && <button type="button" onClick={() => { close(); onAsk(); }} className="press inline-flex h-11 items-center gap-2 rounded-full bg-card px-5 text-sm font-medium ring-1 ring-border hover:bg-muted">
            <span className="ai-orb size-4" aria-hidden="true" />{zh ? "问问怎么做" : "Ask how to do it"}
          </button>}
        </div>
      </MorphingDialogReveal>
    </div>
  );
}
