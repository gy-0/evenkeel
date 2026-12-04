import { useMemo, useState } from "react";
import { ArrowRight, Check, ChevronDown, Scissors, Sparkles, TrendingUp } from "lucide-react";
import type { Overview } from "@/api";
import { Odometer } from "@/components/motion";
import { type Tab } from "@/components/AppShell";
import { money } from "@/format";
import { cn } from "@/lib/utils";

/** Personal CFO Executive Brief + playable subscription/burn-rate cut simulator.
 *  Every dollar figure is derived strictly from integer cents in the backend overview. */
export default function CfoBrief({ d, zh, onTab, onAsk }: {
  d: Overview;
  zh: boolean;
  onTab: (t: Tab) => void;
  onAsk: (q: string) => void;
}) {
  const cur = d.currency;
  const prof = d.review?.profile;
  const leaksYearly = d.review?.leaks?.total_yearly_cents ?? 0;
  const idleYearly = d.review?.optimize?.idle_cash?.missed_yearly_cents ?? 0;
  const cardYearly = d.card_picks?.bt_pick?.savings_cents ?? d.card_picks?.foregone_annual_cents ?? 0;
  const totalOpportunityCents = leaksYearly + idleYearly + cardYearly;

  const subs = useMemo(
    () =>
      [...(d.recurring ?? [])]
        .filter((r) => r.monthly_cents > 0)
        .sort((a, b) => (a.kind === "subscription" ? 0 : 1) - (b.kind === "subscription" ? 0 : 1) || b.monthly_cents - a.monthly_cents)
        .slice(0, 6),
    [d.recurring],
  );

  const [openSim, setOpenSim] = useState(false);
  const [cutKeys, setCutKeys] = useState<string[]>([]);

  const keyOf = (r: Overview["recurring"][number]) => `${r.account_id}|${r.merchant}`;
  const toggleCut = (k: string) =>
    setCutKeys((prev) => (prev.includes(k) ? prev.filter((x) => x !== k) : [...prev, k]));

  const cutMonthlyCents = useMemo(
    () => subs.filter((r) => cutKeys.includes(keyOf(r))).reduce((s, r) => s + r.monthly_cents, 0),
    [subs, cutKeys],
  );
  const cutYearlyCents = cutMonthlyCents * 12;
  const essentialsMonthly = prof?.essentials_cents ?? 0;
  const extraRunwayDays = essentialsMonthly > 0 ? Math.round((cutYearlyCents / essentialsMonthly) * 30) : 0;

  const cushionMonths = prof?.cushion_months ?? null;
  const runwayTone =
    cushionMonths === null
      ? "text-foreground"
      : cushionMonths >= 6
        ? "text-positive"
        : cushionMonths >= 3
          ? "text-foreground"
          : "text-warning";

  if (totalOpportunityCents <= 0 && subs.length === 0 && cushionMonths === null) return null;

  const selectedNames = subs.filter((r) => cutKeys.includes(keyOf(r))).map((r) => r.merchant);

  return (
    <section aria-label={zh ? "个人 CFO 简报" : "Personal CFO brief"} className="surface overflow-hidden rounded-[24px]" data-testid="cfo-brief">
      <div className="p-5 sm:p-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <span className="inline-flex size-7 items-center justify-center rounded-full bg-[var(--tab-active)] text-[var(--acc)]">
              <Sparkles className="size-3.5" aria-hidden="true" />
            </span>
            <div>
              <h2 className="text-[14px] font-semibold tracking-[-0.01em] text-foreground">
                {zh ? "个人 CFO 简报" : "Personal CFO brief"}
              </h2>
              <p className="text-[11.5px] text-muted-foreground">
                {zh ? "基于你真实账本自动算出的可优化价值与现金跑道" : "Live annual upside & cash runway from your real ledger"}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => onAsk(zh ? "以我的个人 CFO 身份给我一份本周财务简报：我最该立刻做的 2 件事是什么？" : "Act as my personal CFO and give me a weekly brief: what are the top 2 moves I should make right now?")}
            className="inline-flex items-center gap-1.5 rounded-full border border-border bg-card px-3.5 py-1.5 text-[12px] font-medium text-foreground transition-colors hover:border-[var(--acc)]/40 hover:text-[var(--acc)]"
          >
            <span className="ai-orb size-3" aria-hidden="true" />
            {zh ? "生成本周 CFO 简报" : "Run CFO brief"}
          </button>
        </div>

        <dl className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-3">
          <div className="rounded-2xl bg-[var(--recessed)]/75 px-4 py-3.5">
            <dt className="flex items-center gap-1.5 text-[11.5px] text-muted-foreground">
              <TrendingUp className="size-3.5 text-positive" aria-hidden="true" />
              {zh ? "可解锁年度价值" : "Annual upside spotted"}
            </dt>
            <dd className="figure tnum mt-1.5 text-[24px] leading-none text-positive">
              +<Odometer value={money(totalOpportunityCents, cur)} />
              <span className="ml-1 text-[12px] font-normal text-muted-foreground">{zh ? "/年" : "/yr"}</span>
            </dd>
            <p className="mt-1.5 text-[11px] text-muted-foreground">
              {zh ? "含可省支出、闲钱收益与办卡/省息空间" : "Leaks, idle cash yield & card/interest upside"}
            </p>
          </div>

          <div className="rounded-2xl bg-[var(--recessed)]/75 px-4 py-3.5">
            <dt className="text-[11.5px] text-muted-foreground">{zh ? "现金安全跑道" : "Cash runway"}</dt>
            <dd className={cn("figure tnum mt-1.5 text-[24px] leading-none", runwayTone)}>
              {cushionMonths !== null ? `${cushionMonths.toFixed(1)}` : "—"}
              <span className="ml-1 text-[12px] font-normal text-muted-foreground">{zh ? "个月必需开支" : "mo essentials"}</span>
            </dd>
            <p className="mt-1.5 text-[11px] text-muted-foreground">
              {cushionMonths !== null && cushionMonths < 3
                ? (zh ? "建议优先把缓冲垫补到 3 个月以上" : "Building toward a 3+ month cushion comes first")
                : (zh ? "按近 6 个月真实必要支出测算" : "Measured against your 6-month real essentials")}
            </p>
          </div>

          <button
            type="button"
            onClick={() => onTab("plan/now")}
            className="group flex flex-col justify-between rounded-2xl bg-[var(--recessed)]/75 px-4 py-3.5 text-left transition-colors hover:bg-[var(--tab-active)]/60"
          >
            <dt className="flex items-center justify-between text-[11.5px] text-muted-foreground">
              <span>{zh ? "待执行最优动作" : "Top priority move"}</span>
              <ArrowRight className="size-3.5 transition-transform group-hover:translate-x-0.5 group-hover:text-[var(--acc)]" aria-hidden="true" />
            </dt>
            <dd className="mt-1.5 line-clamp-2 text-[14px] font-semibold leading-snug text-foreground">
              {d.review?.actions?.items?.[0]
                ? (zh ? d.review.actions.items[0].title_zh : d.review.actions.items[0].title)
                : (zh ? "查看完整行动与办卡方案" : "Open full action & card plan")}
            </dd>
            <p className="mt-1 text-[11px] font-medium text-[var(--acc)]">
              {zh ? "进入规划执行 →" : "Open Plan →"}
            </p>
          </button>
        </dl>
      </div>

      {/* Playable "What if I cut these recurring charges?" simulator */}
      {subs.length > 0 && (
        <div className="border-t border-border/80 bg-card/50">
          <button
            type="button"
            onClick={() => setOpenSim((v) => !v)}
            aria-expanded={openSim}
            data-testid="cfo-cut-toggle"
            className="flex w-full items-center justify-between gap-3 px-5 py-3.5 text-left text-[13px] font-medium text-foreground transition-colors hover:bg-[var(--recessed)]/45 sm:px-6"
          >
            <span className="flex items-center gap-2">
              <Scissors className="size-3.5 text-[var(--acc)]" aria-hidden="true" />
              {zh ? "砍订阅 / 降固定支出实时沙盘" : "Interactive recurring-cut simulator"}
              {cutMonthlyCents > 0 && (
                <span className="tnum rounded-full bg-positive/12 px-2 py-0.5 text-[11px] font-semibold text-positive">
                  +{money(cutYearlyCents, cur)}{zh ? "/年" : "/yr"}
                </span>
              )}
            </span>
            <ChevronDown className={cn("size-4 text-muted-foreground transition-transform duration-200", openSim && "rotate-180")} aria-hidden="true" />
          </button>

          {openSim && (
            <div className="border-t border-border/70 px-5 pb-5 pt-4 sm:px-6" data-testid="cfo-cut-panel">
              <p className="text-[12px] text-muted-foreground">
                {zh ? "勾选任意固定扣款，实时算出一年能多留多少钱、现金跑道拉长多少天：" : "Toggle any recurring charge to see the exact yearly savings and extra cash runway:"}
              </p>
              <div className="mt-3 grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-3">
                {subs.map((r) => {
                  const k = keyOf(r);
                  const active = cutKeys.includes(k);
                  return (
                    <button
                      key={k}
                      type="button"
                      aria-pressed={active}
                      onClick={() => toggleCut(k)}
                      className={cn(
                        "flex items-center justify-between gap-2.5 rounded-2xl border px-3.5 py-2.5 text-left transition-all",
                        active
                          ? "border-positive/45 bg-positive/8 text-foreground shadow-2xs"
                          : "border-border bg-card text-foreground hover:border-[var(--acc)]/35",
                      )}
                    >
                      <div className="flex min-w-0 items-center gap-2.5">
                        <span className={cn(
                          "grid size-5 shrink-0 place-items-center rounded-full border transition-colors",
                          active ? "border-positive bg-positive text-white" : "border-border bg-muted/40",
                        )}>
                          {active && <Check className="size-3" aria-hidden="true" />}
                        </span>
                        <div className="min-w-0">
                          <p className="truncate text-[13px] font-medium">{r.merchant}</p>
                          <p className="text-[11px] text-muted-foreground">{r.kind === "subscription" ? (zh ? "订阅" : "Subscription") : (zh ? "固定账单" : "Bill")}</p>
                        </div>
                      </div>
                      <span className="tnum shrink-0 text-[13px] font-semibold">
                        {money(r.monthly_cents, cur)}<span className="text-[10.5px] font-normal text-muted-foreground">{zh ? "/月" : "/mo"}</span>
                      </span>
                    </button>
                  );
                })}
              </div>

              <div className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-2xl bg-[var(--recessed)]/80 px-4 py-3">
                <div className="flex flex-wrap items-baseline gap-x-5 gap-y-1">
                  <div>
                    <span className="text-[11px] text-muted-foreground">{zh ? "每月释放" : "Freed monthly"} </span>
                    <span className="tnum text-[16px] font-semibold text-positive">+{money(cutMonthlyCents, cur)}</span>
                  </div>
                  <div>
                    <span className="text-[11px] text-muted-foreground">{zh ? "一年多存" : "Saved yearly"} </span>
                    <span className="tnum text-[16px] font-semibold text-positive">+{money(cutYearlyCents, cur)}</span>
                  </div>
                  {extraRunwayDays > 0 && (
                    <div>
                      <span className="text-[11px] text-muted-foreground">{zh ? "跑道延长" : "Extra runway"} </span>
                      <span className="tnum text-[15px] font-semibold text-foreground">+{extraRunwayDays}{zh ? " 天" : " days"}</span>
                    </div>
                  )}
                </div>
                {selectedNames.length > 0 && (
                  <button
                    type="button"
                    onClick={() => onAsk(
                      zh
                        ? `如果我停掉 ${selectedNames.join("、")}（每月省下 ${money(cutMonthlyCents, cur)}），未来两年我的现金和还债进度会怎样变化？`
                        : `If I cancel ${selectedNames.join(", ")} (saving ${money(cutMonthlyCents, cur)}/mo), how does that change my cash and debt over the next 24 months?`,
                    )}
                    className="inline-flex items-center gap-1.5 rounded-full bg-primary px-3.5 py-1.5 text-[12px] font-medium text-primary-foreground transition-transform hover:scale-[1.02]"
                  >
                    <span className="ai-orb size-3" aria-hidden="true" />
                    {zh ? "在 Ask 推演 24 个月效果" : "Simulate 24m in Ask"}
                  </button>
                )}
              </div>
            </div>
          )}
        </div>
      )}
    </section>
  );
}
