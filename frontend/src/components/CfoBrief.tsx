import { useEffect, useMemo, useState } from "react";
import { AlertTriangle, ArrowRight, Check, ChevronDown, Scissors, ShieldCheck, Sparkles, Trash2, TrendingUp, X, Zap } from "lucide-react";
import { postJson, type Overview, type SafeToSpend, type SavingsEntry } from "@/api";
import { Odometer } from "@/components/motion";
import { type Tab } from "@/components/AppShell";
import { money } from "@/format";
import { cn } from "@/lib/utils";

const LOCAL_SAVINGS_KEY = "plainsight.savings_log.v1";

function loadLocalSavings(): SavingsEntry[] {
  try {
    const raw = localStorage.getItem(LOCAL_SAVINGS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.filter((x) => x && typeof x.id === "string" && typeof x.yearly_cents === "number") : [];
  } catch {
    return [];
  }
}

function saveLocalSavings(entries: SavingsEntry[]) {
  try {
    localStorage.setItem(LOCAL_SAVINGS_KEY, JSON.stringify(entries.slice(-50)));
  } catch {
    // ignore storage errors
  }
}

/** Unified Personal CFO Command Center:
 *  - Executive ROI / Verified Money Saved + Safe to Spend + Cash Runway
 *  - Inline high-signal Money Radar (interest bleed, utilization >= 30%, shortfall, leaks)
 *  - 0.1s "Before You Spend" instant decision check
 *  - Playable recurring-cut simulator with 1-click persistent savings logging */
export default function CfoBrief({ d, safe, planningKnown, zh, onTab, onAsk, onOpenSafe }: {
  d: Overview;
  safe: SafeToSpend | null;
  planningKnown: boolean;
  zh: boolean;
  onTab: (t: Tab) => void;
  onAsk: (q: string) => void;
  onOpenSafe: () => void;
}) {
  const cur = d.currency;
  const prof = d.review?.profile;
  const leaksYearly = d.review?.leaks?.total_yearly_cents ?? 0;
  const idleYearly = d.review?.optimize?.idle_cash?.missed_yearly_cents ?? 0;
  const cardYearly = d.card_picks?.bt_pick?.savings_cents ?? d.card_picks?.foregone_annual_cents ?? 0;
  const totalOpportunityCents = leaksYearly + idleYearly + cardYearly;

  const isMember = Boolean(d.member);
  const [savingsLog, setSavingsLog] = useState<SavingsEntry[]>(() =>
    isMember ? (d.prefs?.savings_log ?? []) : loadLocalSavings(),
  );
  useEffect(() => {
    if (isMember && d.prefs?.savings_log) {
      setSavingsLog(d.prefs.savings_log);
    }
  }, [isMember, d.prefs?.savings_log]);

  const [showLedger, setShowLedger] = useState(false);
  const [dismissedRadar, setDismissedRadar] = useState<string[]>([]);
  const [spendInput, setSpendInput] = useState("");
  const [openSim, setOpenSim] = useState(false);
  const [cutKeys, setCutKeys] = useState<string[]>([]);

  const verifiedSavedCents = useMemo(
    () => savingsLog.reduce((sum, item) => sum + item.yearly_cents, 0),
    [savingsLog],
  );
  const plusAnnualCents = 7999;
  const roiMultiple = verifiedSavedCents > 0 ? Math.max(1, Math.round(verifiedSavedCents / plusAnnualCents)) : 0;

  const persistAddSaving = async (title: string, yearlyCents: number, kind = "subscription") => {
    if (!title || yearlyCents <= 0) return;
    if (savingsLog.some((x) => x.title.toLowerCase() === title.toLowerCase())) return;
    const optimistic: SavingsEntry = { id: `local-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`, title, yearly_cents: yearlyCents, kind, at: Math.floor(Date.now() / 1000) };
    const next = [...savingsLog, optimistic].slice(-50);
    setSavingsLog(next);
    if (isMember) {
      try {
        const data = await postJson<Overview>("/api/me/prefs", { savings_add: { title, yearly_cents: yearlyCents, kind } });
        if (data?.prefs?.savings_log) setSavingsLog(data.prefs.savings_log);
      } catch {
        // keep optimistic state
      }
    } else {
      saveLocalSavings(next);
    }
  };

  const persistRemoveSaving = async (id: string) => {
    const next = savingsLog.filter((x) => x.id !== id);
    setSavingsLog(next);
    if (isMember) {
      try {
        const data = await postJson<Overview>("/api/me/prefs", { savings_remove: id });
        if (data?.prefs?.savings_log) setSavingsLog(data.prefs.savings_log);
      } catch {
        // keep optimistic state
      }
    } else {
      saveLocalSavings(next);
    }
  };

  // Urgent Money Radar signals — compact inline strip inside CFO surface
  const radarSignals: { id: string; tone: "warn" | "neg" | "acc"; badge: string; title: string; onAction: () => void; cta: string }[] = [];
  const ytdInterest = d.credit?.interest_ytd_cents ?? 0;
  if (ytdInterest > 0) {
    radarSignals.push({
      id: "interest-bleed",
      tone: "neg",
      badge: zh ? "正在付息" : "Interest",
      title: zh ? `今年已付卡息 ${money(ytdInterest, cur)}` : `${money(ytdInterest, cur)} card interest YTD`,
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
      title: zh ? `信用卡使用率 ${pct}%（建议 <30%）` : `Card utilization at ${pct}% (target <30%)`,
      onAction: () => onTab("plan/track#credit"),
      cta: zh ? "看信用" : "Credit",
    });
  }
  if (safe?.shortfall) {
    radarSignals.push({
      id: "shortfall",
      tone: "neg",
      badge: zh ? "现金缺口" : "Shortfall",
      title: zh ? `下次进账前账单缺口 ${money(-safe.cents, cur)}` : `Bills exceed cash by ${money(-safe.cents, cur)}`,
      onAction: onOpenSafe,
      cta: zh ? "看明细" : "Inspect",
    });
  }
  const leakCount = d.review?.leaks?.items?.length ?? 0;
  if (leakCount > 0 && radarSignals.length < 3) {
    radarSignals.push({
      id: "leaks",
      tone: "acc",
      badge: zh ? "漏财雷达" : "Leaks",
      title: zh ? `${leakCount} 处可省/涨价项 · 约 ${money(leaksYearly, cur)}/年` : `${leakCount} leaks or hikes · ~${money(leaksYearly, cur)}/yr`,
      onAction: () => onTab("money/months"),
      cta: zh ? "去排查" : "Review",
    });
  }
  const activeRadar = radarSignals.filter((s) => !dismissedRadar.includes(s.id)).slice(0, 3);

  // Instant 0.1s "Before You Spend" check
  const parsedSpendDollars = parseFloat(spendInput.replace(/[^0-9.]/g, ""));
  const spendCents = Number.isFinite(parsedSpendDollars) && parsedSpendDollars > 0 ? Math.round(parsedSpendDollars * 100) : 0;
  const essentialsMonthly = prof?.essentials_cents ?? 0;
  const afterSafeCents = planningKnown && safe ? safe.cents - spendCents : null;
  const runwayImpactDays = essentialsMonthly > 0 && spendCents > 0 ? Math.max(1, Math.round((spendCents / essentialsMonthly) * 30)) : 0;
  const spendVerdict: "comfortable" | "tight" | "no" | null =
    spendCents <= 0 || afterSafeCents === null
      ? null
      : afterSafeCents >= Math.max(20000, Math.round((safe?.cents ?? 0) * 0.25))
        ? "comfortable"
        : afterSafeCents >= 0
          ? "tight"
          : "no";

  // Playable recurring-cut simulator — filter out non-cuttable obligations (rent, mortgage, tax/IRS, tuition, loans)
  const NON_CUTTABLE = /\b(rent|mortgage|irs|tax|tuition|loan|auto\s*pay|student|child\s*support|hoa|condo\s*fee|property|interest\s*charge|finance\s*charge)\b/i;
  const subs = useMemo(
    () =>
      [...(d.recurring ?? [])]
        .filter((r) => r.monthly_cents > 0 && (r.kind === "subscription" || !NON_CUTTABLE.test(r.merchant)))
        .sort((a, b) => (a.kind === "subscription" ? 0 : 1) - (b.kind === "subscription" ? 0 : 1) || b.monthly_cents - a.monthly_cents)
        .slice(0, 6),
    [d.recurring],
  );
  const keyOf = (r: Overview["recurring"][number]) => `${r.account_id}|${r.merchant}`;
  const toggleCut = (k: string) =>
    setCutKeys((prev) => (prev.includes(k) ? prev.filter((x) => x !== k) : [...prev, k]));
  const selectedSubs = useMemo(() => subs.filter((r) => cutKeys.includes(keyOf(r))), [subs, cutKeys]);
  const cutMonthlyCents = useMemo(() => selectedSubs.reduce((s, r) => s + r.monthly_cents, 0), [selectedSubs]);
  const cutYearlyCents = cutMonthlyCents * 12;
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

  if (totalOpportunityCents <= 0 && subs.length === 0 && cushionMonths === null && !planningKnown) return null;

  return (
    <section aria-label={zh ? "个人 CFO 决策中枢" : "Personal CFO command center"} className="surface overflow-hidden rounded-[24px]" data-testid="cfo-brief">
      {/* Header + 3 executive KPIs */}
      <div className="p-5 sm:p-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <span className="inline-flex size-7 items-center justify-center rounded-full bg-[var(--tab-active)] text-[var(--acc)]">
              <Sparkles className="size-3.5" aria-hidden="true" />
            </span>
            <h2 className="text-[14.5px] font-semibold tracking-[-0.01em] text-foreground">
              {zh ? "个人 CFO 决策中枢" : "Personal CFO"}
            </h2>
            {verifiedSavedCents > 0 && (
              <button
                type="button"
                onClick={() => setShowLedger((v) => !v)}
                className="tnum inline-flex items-center gap-1 rounded-full bg-positive/12 px-2.5 py-0.5 text-[11px] font-semibold text-positive transition-colors hover:bg-positive/20"
              >
                {zh ? `已为你省下 ${money(verifiedSavedCents, cur)}/年` : `Saved ${money(verifiedSavedCents, cur)}/yr`}
                {roiMultiple >= 2 && <span className="opacity-80">· {roiMultiple}× Plus</span>}
              </button>
            )}
          </div>
          <button
            type="button"
            onClick={() => onAsk(zh ? "以我的个人 CFO 身份给我一份本周财务简报：我最该立刻做的 2 件事是什么？" : "Act as my personal CFO and give me a weekly brief: what are the top 2 moves I should make right now?")}
            className="inline-flex items-center gap-1.5 rounded-full border border-border bg-card px-3.5 py-1.5 text-[12px] font-medium text-foreground transition-colors hover:border-[var(--acc)]/40 hover:text-[var(--acc)]"
          >
            <span className="ai-orb size-3" aria-hidden="true" />
            {zh ? "本周 CFO 简报" : "Weekly CFO brief"}
          </button>
        </div>

        <dl className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-3">
          {/* KPI 1: Safe to spend (interactive -> breakdown sheet) */}
          {planningKnown && safe ? (
            <button
              type="button"
              onClick={onOpenSafe}
              className="group rounded-2xl border border-border/60 bg-[var(--recessed)]/55 px-4 py-3.5 text-left transition-colors hover:border-[var(--acc)]/35 hover:bg-[var(--tab-active)]/50"
            >
              <dt className="flex items-center justify-between text-[11.5px] text-muted-foreground">
                <span className="inline-flex items-center gap-1.5">
                  <ShieldCheck className="size-3.5 text-emerald-600" aria-hidden="true" />
                  {zh ? "今日可放心花" : "Safe to spend"}
                </span>
                <ArrowRight className="size-3.5 transition-transform group-hover:translate-x-0.5 group-hover:text-[var(--acc)]" aria-hidden="true" />
              </dt>
              <dd className="figure tnum mt-1.5 text-[24px] leading-none text-foreground">
                <Odometer value={money(safe.cents, cur)} />
              </dd>
              <p className="mt-1.5 text-[11px] text-muted-foreground">
                {zh ? "已扣除待付账单与安全缓冲" : "Bills & safety cushion reserved"}
              </p>
            </button>
          ) : (
            <div className="rounded-2xl border border-border/60 bg-[var(--recessed)]/55 px-4 py-3.5">
              <dt className="text-[11.5px] text-muted-foreground">{zh ? "待执行动作" : "Top move"}</dt>
              <dd className="mt-1.5 line-clamp-2 text-[14px] font-semibold leading-snug">
                {d.review?.actions?.items?.[0] ? (zh ? d.review.actions.items[0].title_zh : d.review.actions.items[0].title) : (zh ? "查看规划" : "Open Plan")}
              </dd>
            </div>
          )}

          {/* KPI 2: Annual Upside / Verified Savings ROI */}
          <button
            type="button"
            onClick={() => (verifiedSavedCents > 0 ? setShowLedger((v) => !v) : onTab("plan/now"))}
            className="group rounded-2xl border border-border/60 bg-[var(--recessed)]/55 px-4 py-3.5 text-left transition-colors hover:border-[var(--acc)]/35 hover:bg-[var(--tab-active)]/50"
          >
            <dt className="flex items-center justify-between text-[11.5px] text-muted-foreground">
              <span className="inline-flex items-center gap-1.5">
                <TrendingUp className="size-3.5 text-positive" aria-hidden="true" />
                {verifiedSavedCents > 0 ? (zh ? "已锁定年度省钱" : "Verified saved") : (zh ? "可解锁年度价值" : "Annual upside")}
              </span>
              <ArrowRight className="size-3.5 transition-transform group-hover:translate-x-0.5 group-hover:text-[var(--acc)]" aria-hidden="true" />
            </dt>
            <dd className="figure tnum mt-1.5 text-[24px] leading-none text-positive">
              +<Odometer value={money(verifiedSavedCents > 0 ? verifiedSavedCents : totalOpportunityCents, cur)} />
              <span className="ml-1 font-sans text-[12px] font-normal tracking-normal text-muted-foreground">{zh ? "/年" : "/yr"}</span>
            </dd>
            <p className="mt-1.5 text-[11px] text-muted-foreground">
              {verifiedSavedCents > 0
                ? (zh ? `另有 ${money(totalOpportunityCents, cur)}/年 待解锁 · 点开明细` : `${money(totalOpportunityCents, cur)}/yr more spotted · view log`)
                : (zh ? "订阅、闲钱生息与省息卡空间" : "Leaks, idle cash & card/interest upside")}
            </p>
          </button>

          {/* KPI 3: Cash Runway */}
          <div className="rounded-2xl border border-border/60 bg-[var(--recessed)]/55 px-4 py-3.5">
            <dt className="text-[11.5px] text-muted-foreground">{zh ? "现金安全跑道" : "Cash runway"}</dt>
            <dd className={cn("figure tnum mt-1.5 text-[24px] leading-none", runwayTone)}>
              {cushionMonths !== null ? `${cushionMonths.toFixed(1)}` : "—"}
              <span className="ml-1.5 font-sans text-[12px] font-normal tracking-normal text-muted-foreground">{zh ? "个月必需开支" : "mo essentials"}</span>
            </dd>
            <p className="mt-1.5 text-[11px] text-muted-foreground">
              {cushionMonths !== null && cushionMonths < 3
                ? (zh ? "优先补齐 3 个月缓冲垫" : "Priority: build toward 3+ months")
                : (zh ? "按近 6 个月真实必要开支测算" : "Based on 6-month real essentials")}
            </p>
          </div>
        </dl>

        {/* Verified Money Saved Ledger (visible & editable) */}
        {showLedger && savingsLog.length > 0 && (
          <div className="mt-3.5 rounded-2xl border border-positive/25 bg-positive/5 p-3.5" data-testid="savings-ledger">
            <div className="flex items-center justify-between gap-2">
              <p className="text-[12px] font-semibold text-positive">
                {zh ? `你的年度省钱战绩（${savingsLog.length} 项）` : `Your verified savings ledger (${savingsLog.length})`}
              </p>
              <button type="button" onClick={() => setShowLedger(false)} className="text-[11px] text-muted-foreground hover:text-foreground">
                {zh ? "收起" : "Hide"}
              </button>
            </div>
            <ul className="mt-2 divide-y divide-positive/15">
              {savingsLog.map((item) => (
                <li key={item.id} className="flex items-center justify-between gap-2 py-1.5 text-[12.5px]">
                  <span className="truncate font-medium text-foreground">{item.title}</span>
                  <div className="flex shrink-0 items-center gap-2">
                    <span className="tnum font-semibold text-positive">+{money(item.yearly_cents, cur)}{zh ? "/年" : "/yr"}</span>
                    <button type="button" onClick={() => persistRemoveSaving(item.id)} aria-label={zh ? "删除记录" : "Remove saved item"}
                      className="rounded p-0.5 text-muted-foreground hover:text-negative">
                      <Trash2 className="size-3.5" aria-hidden="true" />
                    </button>
                  </div>
                </li>
              ))}
            </ul>
          </div>
        )}

        {/* Compact Inline Money Radar (no separate stacked boxes) */}
        {activeRadar.length > 0 && (
          <div className="mt-4 space-y-1.5" data-testid="money-radar">
            {activeRadar.map((sig) => (
              <div key={sig.id} className="flex items-center justify-between gap-2 rounded-xl border border-border/75 bg-card/80 px-3 py-2">
                <button type="button" onClick={sig.onAction} className="flex min-w-0 flex-1 items-center gap-2.5 text-left">
                  <AlertTriangle className={cn("size-3.5 shrink-0", sig.tone === "neg" ? "text-negative" : sig.tone === "warn" ? "text-warning" : "text-[var(--acc)]")} aria-hidden="true" />
                  <span className={cn(
                    "hidden shrink-0 rounded-full px-2 py-0.5 text-[10.5px] font-medium sm:inline-flex",
                    sig.tone === "neg" ? "bg-negative/12 text-negative" : sig.tone === "warn" ? "bg-warning/15 text-warning" : "bg-[var(--tab-active)] text-[var(--acc)]",
                  )}>{sig.badge}</span>
                  <span className="truncate text-[13px] font-medium text-foreground">{sig.title}</span>
                  <span className="ml-auto inline-flex shrink-0 items-center gap-0.5 text-[12px] font-medium text-[var(--acc)]">
                    {sig.cta}<ArrowRight className="size-3" aria-hidden="true" />
                  </span>
                </button>
                <button type="button" onClick={() => setDismissedRadar((prev) => [...prev, sig.id])} aria-label={zh ? "忽略提醒" : "Dismiss alert"}
                  className="rounded-full p-1 text-muted-foreground hover:bg-muted hover:text-foreground">
                  <X className="size-3" aria-hidden="true" />
                </button>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* 0.1s Instant "Before You Spend" Decision Bar */}
      {planningKnown && safe && (
        <div className="border-t border-border/75 bg-[var(--recessed)]/40 px-5 py-3.5 sm:px-6" data-testid="instant-spend-check">
          <div className="flex flex-wrap items-center gap-2.5">
            <label className="flex min-w-[200px] flex-1 items-center gap-2 rounded-full border border-border bg-card px-3.5 py-1.5 text-[13px] focus-within:border-[var(--acc)]">
              <Zap className="size-3.5 shrink-0 text-[var(--acc)]" aria-hidden="true" />
              <span className="sr-only">{zh ? "花前 1 秒测算金额" : "Check a purchase before you spend"}</span>
              <input
                type="text"
                inputMode="decimal"
                value={spendInput}
                onChange={(e) => setSpendInput(e.target.value)}
                placeholder={zh ? "花前 1 秒测算：输入金额（如 450）立刻看能不能买…" : "Before you spend: enter an amount (e.g. 450) for instant impact…"}
                className="w-full bg-transparent text-[13px] text-foreground placeholder:text-muted-foreground/75 focus:outline-none"
              />
              {spendInput && (
                <button type="button" onClick={() => setSpendInput("")} className="text-muted-foreground hover:text-foreground" aria-label={zh ? "清空" : "Clear"}>
                  <X className="size-3.5" aria-hidden="true" />
                </button>
              )}
            </label>
            {spendCents > 0 && spendVerdict && afterSafeCents !== null && (
              <div className="flex flex-wrap items-center gap-2 text-[12.5px]">
                <span className={cn(
                  "rounded-full px-2.5 py-1 font-semibold",
                  spendVerdict === "comfortable" ? "bg-positive/12 text-positive" : spendVerdict === "tight" ? "bg-warning/15 text-warning" : "bg-negative/12 text-negative",
                )}>
                  {spendVerdict === "comfortable"
                    ? (zh ? "可以放心买" : "Comfortable")
                    : spendVerdict === "tight"
                      ? (zh ? "有点紧" : "Tight fit")
                      : (zh ? "超出安全额度" : "Over safe limit")}
                </span>
                <span className="tnum text-muted-foreground">
                  {zh ? `买后剩余 ${money(afterSafeCents, cur)}` : `${money(afterSafeCents, cur)} left`}
                  {runwayImpactDays > 0 ? (zh ? ` · 跑道 -${runwayImpactDays}天` : ` · -${runwayImpactDays}d runway`) : ""}
                </span>
                <button
                  type="button"
                  onClick={() => onAsk(zh ? `我现在买一个 ${money(spendCents, cur)} 的东西合适吗？` : `Can I afford a ${money(spendCents, cur)} purchase right now?`)}
                  className="inline-flex items-center gap-1 font-medium text-[var(--acc)] hover:underline"
                >
                  {zh ? "问 Ask 细节 →" : "Ask details →"}
                </button>
              </div>
            )}
          </div>
        </div>
      )}

      {/* Playable "Cut Recurring & Log Savings" Drawer */}
      {subs.length > 0 && (
        <div className="border-t border-border/75 bg-card/50">
          <button
            type="button"
            onClick={() => setOpenSim((v) => !v)}
            aria-expanded={openSim}
            data-testid="cfo-cut-toggle"
            className="flex w-full items-center justify-between gap-3 px-5 py-3 text-left text-[13px] font-medium text-foreground transition-colors hover:bg-[var(--recessed)]/45 sm:px-6"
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
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-3">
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
                    <span className="text-[11px] text-muted-foreground">{zh ? "每月释放" : "Freed"} </span>
                    <span className="tnum text-[16px] font-semibold text-positive">+{money(cutMonthlyCents, cur)}</span>
                  </div>
                  <div>
                    <span className="text-[11px] text-muted-foreground">{zh ? "一年多存" : "Yearly"} </span>
                    <span className="tnum text-[16px] font-semibold text-positive">+{money(cutYearlyCents, cur)}</span>
                  </div>
                  {extraRunwayDays > 0 && (
                    <div>
                      <span className="text-[11px] text-muted-foreground">{zh ? "跑道" : "Runway"} </span>
                      <span className="tnum text-[15px] font-semibold text-foreground">+{extraRunwayDays}{zh ? " 天" : "d"}</span>
                    </div>
                  )}
                </div>
                {selectedSubs.length > 0 && (
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      data-testid="log-savings-btn"
                      onClick={() => {
                        for (const s of selectedSubs) {
                          void persistAddSaving(zh ? `停掉 ${s.merchant}` : `Cut ${s.merchant}`, s.monthly_cents * 12, "subscription");
                        }
                        setCutKeys([]);
                        setShowLedger(true);
                      }}
                      className="inline-flex items-center gap-1.5 rounded-full bg-positive px-3.5 py-1.5 text-[12px] font-medium text-white transition-transform hover:scale-[1.02]"
                    >
                      <Check className="size-3.5" aria-hidden="true" />
                      {zh ? "记入年度省钱战绩" : "Log as saved"}
                    </button>
                    <button
                      type="button"
                      onClick={() => onAsk(
                        zh
                          ? `如果我停掉 ${selectedSubs.map((s) => s.merchant).join("、")}（每月省下 ${money(cutMonthlyCents, cur)}），未来两年我的现金和还债进度会怎样变化？`
                          : `If I cancel ${selectedSubs.map((s) => s.merchant).join(", ")} (saving ${money(cutMonthlyCents, cur)}/mo), how does that change my cash and debt over the next 24 months?`,
                      )}
                      className="inline-flex items-center gap-1.5 rounded-full border border-border bg-card px-3.5 py-1.5 text-[12px] font-medium text-foreground transition-colors hover:border-[var(--acc)]/40 hover:text-[var(--acc)]"
                    >
                      <span className="ai-orb size-3" aria-hidden="true" />
                      {zh ? "推演 24 个月" : "Simulate 24m in Ask"}
                    </button>
                  </div>
                )}
              </div>
            </div>
          )}
        </div>
      )}
    </section>
  );
}
