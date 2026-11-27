import { ArrowRight, Sparkles } from "lucide-react";
import type { MoneyAction, Overview } from "@/api";
import type { Tab } from "@/components/AppShell";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { money } from "@/format";
import { useAppLang } from "@/i18n";
import { cn } from "@/lib/utils";
import { useNext } from "@/design";
import { MorphingDialog, MorphingDialogContainer, MorphingDialogContent, MorphingDialogReveal, MorphingDialogTrigger, useMorphingDialogClose } from "@/components/fx/MorphingDialog";

const SURFACE_TAB: Record<string, Tab> = { planner: "plan/debt", recurring: "money/bills", activity: "money/transactions", review: "money/months" };

export type MoveHandlers = { onTab: (t: Tab) => void; onRecurring?: (key: string) => void; onCategory?: (catName: string) => void };

/** Opens the evidence behind a money move: its bill, its category, or its place in Plan. */
export function openMove(a: MoneyAction, { onTab, onRecurring, onCategory }: MoveHandlers) {
  if (a.surface === "recurring" && onRecurring) { onRecurring(a.target); return; }
  if (a.kind === "bank_fees" && onCategory) { onCategory(a.target); return; }
  onTab(SURFACE_TAB[a.surface] ?? "plan/debt");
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
  const next = useNext();
  if (!plan?.items.length) return null;
  const items = limit ? plan.items.slice(0, limit) : plan.items;
  return (
    <section aria-label={zh ? "下一步最省钱的行动" : "Next best money moves"} className={cn("overflow-hidden rounded-3xl bg-[#0a2540] text-white shadow-[0_18px_50px_rgba(10,37,64,0.18)]", className)}>
      <div className="flex flex-wrap items-end justify-between gap-4 px-5 pt-5 sm:px-6">
        <div>
          <h2 className="font-display text-[30px] leading-none tracking-[-0.01em]">{zh ? "下一步最该做的几件事" : "Your next best money moves"}</h2>
          <p className="mt-2 max-w-xl text-sm leading-6 text-white/62">
            {zh ? "按一年能省下或多赚的钱排序，全部来自你的真实余额、利率和账单记录。" : "Ranked by annual impact, using only your real balances, rates and recurring history."}
          </p>
        </div>
        <div className={next ? "w-full border-t border-white/10 pt-4" : "text-right"}>
          <p className={next ? "text-[13px] text-white/55" : "text-xs font-medium text-emerald-200/80"}>{zh ? "一年可能的影响" : "Potential yearly impact"}</p>
          <p className={cn("tnum font-display leading-none", next ? "mt-1 text-[44px] text-white" : "text-4xl text-emerald-300")}>{money(plan.total_yearly_cents, d.currency)}</p>
        </div>
      </div>

      <ol className="mt-5 divide-y divide-white/10 border-t border-white/10">
        {items.map((a, i) => (
          <li key={a.id}>
            {next ? (
              <MorphingDialog>
                <MorphingDialogTrigger className="group flex w-full items-start gap-4 px-5 py-4 text-left transition-colors hover:bg-white/[0.045] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-300 focus-visible:ring-inset sm:px-6" label={zh ? a.title_zh : a.title}>
              <span className={cn("tnum mt-0.5 flex size-6 shrink-0 items-center justify-center rounded-full text-[12px] font-semibold", next ? "bg-white/12 text-white ring-1 ring-white/15" : "mt-1 size-7 bg-emerald-300 text-sm text-[#0a2540]")}>{i + 1}</span>
              <span className="min-w-0 flex-1">
                <span className="flex flex-wrap items-center gap-x-2 gap-y-1">
                  <span className="font-medium text-white">{zh ? a.title_zh : a.title}</span>
                  {a.confidence !== "high" && <Badge className="border-white/15 bg-white/10 text-[10px] font-medium text-white/62">{zh ? "估算" : "estimate"}</Badge>}
                </span>
                <span className="mt-1 block max-w-3xl text-sm leading-6 text-white/58">{zh ? a.detail_zh : a.detail}</span>
              </span>
              <span className="flex shrink-0 items-center gap-3">
                {next ? (
                  <span className="tnum whitespace-nowrap text-[15px] font-semibold text-white">{money(a.yearly_cents, d.currency)}<span className="ml-0.5 text-[12px] font-normal text-white/45">/{zh ? "年" : "yr"}</span></span>
                ) : (
                  <span className="text-right">
                    <span className="tnum block whitespace-nowrap font-semibold text-emerald-200">{money(a.yearly_cents, d.currency)}</span>
                    <span className="text-xs text-white/45">/{zh ? "年" : "yr"}</span>
                  </span>
                )}
                <ArrowRight className={cn("size-4 transition-transform group-hover:translate-x-0.5", next ? "text-white/40" : "text-emerald-200")} />
              </span>
                </MorphingDialogTrigger>
                <MorphingDialogContainer>
                  <MorphingDialogContent labelledBy={`move-${a.id}`} className="w-full max-w-lg rounded-[28px] bg-[linear-gradient(160deg,var(--acc-deep),color-mix(in_oklch,var(--acc-deep)_78%,black))] p-6 text-white shadow-2xl">
                    <MoveDetail a={a} zh={zh} cur={d.currency} onGo={() => openMove(a, { onTab, onRecurring, onCategory })}
                      onAsk={onAsk ? () => onAsk(zh ? a.ask_zh ?? a.ask : a.ask) : undefined} />
                  </MorphingDialogContent>
                </MorphingDialogContainer>
              </MorphingDialog>
            ) : (
            <button type="button" onClick={() => openMove(a, { onTab, onRecurring, onCategory })}
              className="group flex w-full items-start gap-4 px-5 py-4 text-left transition-colors hover:bg-white/[0.045] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-300 focus-visible:ring-inset sm:px-6">
              <span className={cn("tnum mt-0.5 flex size-6 shrink-0 items-center justify-center rounded-full text-[12px] font-semibold", next ? "bg-white/12 text-white ring-1 ring-white/15" : "mt-1 size-7 bg-emerald-300 text-sm text-[#0a2540]")}>{i + 1}</span>
              <span className="min-w-0 flex-1">
                <span className="flex flex-wrap items-center gap-x-2 gap-y-1">
                  <span className="font-medium text-white">{zh ? a.title_zh : a.title}</span>
                  {a.confidence !== "high" && <Badge className="border-white/15 bg-white/10 text-[10px] font-medium text-white/62">{zh ? "估算" : "estimate"}</Badge>}
                </span>
                <span className="mt-1 block max-w-3xl text-sm leading-6 text-white/58">{zh ? a.detail_zh : a.detail}</span>
              </span>
              <span className="flex shrink-0 items-center gap-3">
                {next ? (
                  <span className="tnum whitespace-nowrap text-[15px] font-semibold text-white">{money(a.yearly_cents, d.currency)}<span className="ml-0.5 text-[12px] font-normal text-white/45">/{zh ? "年" : "yr"}</span></span>
                ) : (
                  <span className="text-right">
                    <span className="tnum block whitespace-nowrap font-semibold text-emerald-200">{money(a.yearly_cents, d.currency)}</span>
                    <span className="text-xs text-white/45">/{zh ? "年" : "yr"}</span>
                  </span>
                )}
                <ArrowRight className={cn("size-4 transition-transform group-hover:translate-x-0.5", next ? "text-white/40" : "text-emerald-200")} />
              </span>
            </button>
            )}
          </li>
        ))}
      </ol>

      <div className="flex flex-wrap items-center justify-between gap-3 px-5 py-4 text-xs leading-5 text-white/48 sm:px-6">
        <p>{zh ? "估算不是承诺：债务利息会随余额下降，利率和价格也可能变化。" : "Estimates, not promises: debt interest falls as balances fall; APY and prices can change."}</p>
        {onAsk && (
          <Button size="sm" variant="outline" className="h-8 rounded-full border-white/15 bg-white/5 text-white hover:bg-white/10 hover:text-white"
            onClick={() => onAsk(zh ? items[0].ask_zh ?? "根据我的真实账户，先做什么最省钱？" : items[0].ask || "Based on my real accounts, which money move should I do first?")}>
            {next ? <span className="ai-orb size-3.5" aria-hidden="true" /> : <Sparkles className="size-3.5 text-emerald-300" />}{zh ? "问问怎么做" : "Ask how to do it"}
          </Button>
        )}
      </div>
    </section>
  );
}

/** A move, opened in place (preview): what it is worth, why, and the two things to do next. Figures from the server. */
function MoveDetail({ a, zh, cur, onGo, onAsk }: { a: MoneyAction; zh: boolean; cur: string; onGo: () => void; onAsk?: () => void }) {
  const close = useMorphingDialogClose();
  return (
    <div>
      <div className="flex items-start justify-between gap-4">
        <h3 id={`move-${a.id}`} className="text-[19px] font-semibold leading-snug">{zh ? a.title_zh : a.title}</h3>
        <button type="button" onClick={close} aria-label={zh ? "关闭" : "Close"} className="grid size-8 shrink-0 place-items-center rounded-full bg-white/10 text-white/80 hover:bg-white/20">×</button>
      </div>
      <MorphingDialogReveal>
        <p className="mt-5 text-[13px] text-white/60">{zh ? "一年大约" : "Worth about"}</p>
        <p className="figure text-[52px] leading-none">{money(a.yearly_cents, cur)}<span className="ml-1 font-sans text-base text-white/50">{zh ? "/年" : "a year"}</span></p>
        <p className="mt-4 text-[15px] leading-relaxed text-white/80">{zh ? a.detail_zh : a.detail}</p>
        {a.confidence !== "high" && <p className="mt-2 text-xs text-white/55">{zh ? "这是估算：利率、余额和价格都可能变化。" : "An estimate: rates, balances and prices can change."}</p>}
        <div className="mt-6 flex flex-wrap gap-2">
          <button type="button" onClick={() => { close(); onGo(); }} className="press inline-flex h-11 items-center gap-2 rounded-full bg-white px-5 text-sm font-semibold text-[var(--acc-deep)]">
            {zh ? "去看看" : "Take me there"}<ArrowRight className="size-4" />
          </button>
          {onAsk && <button type="button" onClick={() => { close(); onAsk(); }} className="press inline-flex h-11 items-center gap-2 rounded-full bg-white/10 px-5 text-sm font-medium text-white ring-1 ring-white/15 hover:bg-white/15">
            <span className="ai-orb size-4" aria-hidden="true" />{zh ? "问问怎么做" : "Ask how to do it"}
          </button>}
        </div>
      </MorphingDialogReveal>
    </div>
  );
}
