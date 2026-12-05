import { useEffect, useMemo, useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import confetti from "canvas-confetti";
import { ArrowRight, ArrowUpRight, Check, Gift, Landmark, Scissors, ShieldCheck, Trash2, TrendingUp, X, Zap } from "lucide-react";
import { postJson, type Overview, type SafeToSpend, type SavingsEntry } from "@/api";
import { BRAND } from "@/brand";
import MerchantLogo from "@/components/MerchantLogo";
import { Odometer } from "@/components/motion";
import { RulerSlider } from "@/components/RulerSlider";
import { type Tab } from "@/components/AppShell";
import { money } from "@/format";
import { cn } from "@/lib/utils";

const LOCAL_SAVINGS_KEY = "plainsight.savings_log.v1";
type CfoMode = "overview" | "earn" | "spend" | "cut";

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

const NON_CUTTABLE = /\b(rent|mortgage|irs|tax|tuition|loan|auto\s*pay|student|child\s*support|hoa|condo\s*fee|property|interest\s*charge|finance\s*charge)\b/i;

/** Studio-grade Personal CFO cockpit:
 *  Progressive disclosure via spring-animated 3-mode pill switcher:
 *  1) Overview: 3 semantic-color focal figures + compact inline radar
 *  2) Spend check: 0.1s purchase stress-tester with live depletion bar
 *  3) Cut subs: playable subscription trimmer + persistent Verified Savings ledger */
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
  const idleYearly = Math.max(d.review?.optimize?.idle_cash?.missed_yearly_cents ?? 0, d.yield_offers?.best_extra_yearly_cents ?? 0);
  const cardYearly = d.card_picks?.bt_pick?.savings_cents ?? d.card_picks?.foregone_annual_cents ?? 0;
  const perksYearly = d.perks?.total_yearly_savings_cents ?? 0;
  const totalOpportunityCents = leaksYearly + idleYearly + cardYearly + perksYearly;
  const hasEarnOffers = (d.perks?.items?.length ?? 0) > 0 || (d.yield_offers?.offers?.length ?? 0) > 0 || cardYearly > 0;

  const isMember = Boolean(d.member);
  const [savingsLog, setSavingsLog] = useState<SavingsEntry[]>(() =>
    isMember ? (d.prefs?.savings_log ?? []) : loadLocalSavings(),
  );
  useEffect(() => {
    if (isMember && d.prefs?.savings_log) setSavingsLog(d.prefs.savings_log);
  }, [isMember, d.prefs?.savings_log]);

  const [mode, setMode] = useState<CfoMode>("overview");
  const [showLedger, setShowLedger] = useState(false);
  const [dismissedRadar, setDismissedRadar] = useState<string[]>([]);
  const [spendInput, setSpendInput] = useState("450");
  const [cutKeys, setCutKeys] = useState<string[]>([]);

  const verifiedSavedCents = useMemo(
    () => savingsLog.reduce((sum, item) => sum + item.yearly_cents, 0),
    [savingsLog],
  );
  const roiMultiple = verifiedSavedCents > 0 ? Math.max(1, Math.round(verifiedSavedCents / 7999)) : 0;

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
      } catch { /* keep optimistic */ }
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
      } catch { /* keep optimistic */ }
    } else {
      saveLocalSavings(next);
    }
  };

  // High-signal radar items (concise, scannable, color-coded)
  const radarSignals: { id: string; tone: "rose" | "amber" | "blue"; label: string; title: string; onAction: () => void; cta: string }[] = [];
  const ytdInterest = d.credit?.interest_ytd_cents ?? 0;
  if (ytdInterest > 0) {
    radarSignals.push({
      id: "interest-bleed",
      tone: "rose",
      label: zh ? "付息" : "Interest",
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
      tone: "amber",
      label: zh ? "额度" : "Utilization",
      title: zh ? `信用卡使用率 ${pct}%` : `Card utilization ${pct}%`,
      onAction: () => onTab("plan/track#credit"),
      cta: zh ? "看信用" : "Credit",
    });
  }
  if (safe?.shortfall) {
    radarSignals.push({
      id: "shortfall",
      tone: "rose",
      label: zh ? "缺口" : "Shortfall",
      title: zh ? `账单缺口 ${money(-safe.cents, cur)}` : `${money(-safe.cents, cur)} bill shortfall`,
      onAction: onOpenSafe,
      cta: zh ? "看明细" : "Inspect",
    });
  }
  const leakCount = d.review?.leaks?.items?.length ?? 0;
  if (leakCount > 0 && radarSignals.length < 3) {
    radarSignals.push({
      id: "leaks",
      tone: "blue",
      label: zh ? "漏财" : "Leaks",
      title: zh ? `${leakCount} 处可省 · ${money(leaksYearly, cur)}/年` : `${leakCount} leaks · ${money(leaksYearly, cur)}/yr`,
      onAction: () => onTab("money/months"),
      cta: zh ? "排查" : "Review",
    });
  }
  const activeRadar = radarSignals.filter((s) => !dismissedRadar.includes(s.id)).slice(0, 3);

  // Instant 0.1s "Before You Spend" check
  const parsedSpendDollars = parseFloat(spendInput.replace(/[^0-9.]/g, ""));
  const spendCents = Number.isFinite(parsedSpendDollars) && parsedSpendDollars > 0 ? Math.round(parsedSpendDollars * 100) : 0;
  const essentialsMonthly = prof?.essentials_cents ?? 0;
  const afterSafeCents = planningKnown && safe ? safe.cents - spendCents : null;
  const remainingPct = planningKnown && safe && safe.cents > 0 && afterSafeCents !== null
    ? Math.max(0, Math.min(100, Math.round((afterSafeCents / safe.cents) * 100)))
    : 0;
  const runwayImpactDays = essentialsMonthly > 0 && spendCents > 0 ? Math.max(1, Math.round((spendCents / essentialsMonthly) * 30)) : 0;
  const spendVerdict: "comfortable" | "tight" | "no" | null =
    spendCents <= 0 || afterSafeCents === null
      ? null
      : afterSafeCents >= Math.max(20000, Math.round((safe?.cents ?? 0) * 0.25))
        ? "comfortable"
        : afterSafeCents >= 0
          ? "tight"
          : "no";

  // Playable recurring-cut simulator (cancellable subscriptions & discretionary bills only)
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
  const runwayColor =
    cushionMonths === null
      ? "text-foreground"
      : cushionMonths >= 6
        ? "text-emerald-600 dark:text-emerald-400"
        : cushionMonths >= 3
          ? "text-foreground"
          : "text-amber-600 dark:text-amber-400";

  if (totalOpportunityCents <= 0 && subs.length === 0 && cushionMonths === null && !planningKnown) return null;

  const modes: { id: CfoMode; label: string; show: boolean; testId: string }[] = [
    { id: "overview", label: zh ? "概览" : "Overview", show: true, testId: "cfo-tab-overview" },
    { id: "earn", label: zh ? "赚与省" : "Earn & save", show: hasEarnOffers, testId: "cfo-tab-earn" },
    { id: "spend", label: zh ? "花前测算" : "Spend check", show: planningKnown && Boolean(safe), testId: "cfo-tab-spend" },
    { id: "cut", label: zh ? "砍订阅" : "Cut subs", show: subs.length > 0, testId: "cfo-cut-toggle" },
  ];

  return (
    <section aria-label={zh ? "个人 CFO 决策中枢" : "Personal CFO"} className="surface overflow-hidden rounded-[26px]" data-testid="cfo-brief">
      {/* Studio header with spring-animated segmented control */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border/50 px-5 py-3.5 sm:px-6">
        <div className="flex items-center gap-2.5">
          <h2 className="text-[15.5px] font-semibold tracking-[-0.015em] text-foreground">
            {zh ? "个人 CFO" : "Personal CFO"}
          </h2>
          {verifiedSavedCents > 0 && (
            <button
              type="button"
              onClick={() => { setMode("overview"); setShowLedger((v) => !v); }}
              className="tnum inline-flex items-center gap-1 rounded-full bg-emerald-500/12 px-2.5 py-0.5 text-[11px] font-semibold text-emerald-700 transition-colors hover:bg-emerald-500/20 dark:text-emerald-300"
            >
              {zh ? `已省 ${money(verifiedSavedCents, cur)}/年` : `Saved ${money(verifiedSavedCents, cur)}/yr`}
              {roiMultiple >= 2 && <span className="opacity-75">· {roiMultiple}×</span>}
            </button>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex items-center rounded-full bg-[var(--recessed)] p-1" role="tablist">
            {modes.filter((m) => m.show).map((m) => {
              const active = mode === m.id;
              return (
                <button
                  key={m.id}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  data-testid={m.testId}
                  onClick={() => setMode(m.id)}
                  className={cn(
                    "relative rounded-full px-3 py-1 text-[12px] font-medium transition-colors",
                    active ? "text-foreground" : "text-muted-foreground hover:text-foreground",
                  )}
                >
                  {active && (
                    <motion.span
                      layoutId="cfo-mode-pill"
                      transition={{ type: "spring", stiffness: 420, damping: 32 }}
                      className="absolute inset-0 rounded-full bg-card shadow-xs ring-1 ring-black/5 dark:ring-white/10"
                    />
                  )}
                  <span className="relative z-10">{m.label}</span>
                </button>
              );
            })}
          </div>

          <button
            type="button"
            onClick={() => onAsk(zh ? "以我的个人 CFO 身份给我一份本周财务简报：我最该立刻做的 2 件事是什么？" : "Act as my personal CFO and give me a weekly brief: what are the top 2 moves I should make right now?")}
            className="hidden items-center gap-1.5 rounded-full border border-border/80 bg-card px-3 py-1.5 text-[12px] font-medium text-foreground transition-colors hover:border-[var(--acc)]/40 hover:text-[var(--acc)] sm:inline-flex"
          >
            <span className="ai-orb size-3" aria-hidden="true" />
            {zh ? "本周简报" : "Weekly brief"}
          </button>
        </div>
      </div>

      {/* Mode content with smooth spring transition */}
      <div className="p-5 sm:p-6">
        <AnimatePresence mode="wait" initial={false}>
          {mode === "overview" && (
            <motion.div
              key="overview"
              initial={{ opacity: 0, y: 4 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -4 }}
              transition={{ duration: 0.16 }}
              className="space-y-4"
            >
              {/* 3 clean semantic-color focal figures — zero clutter */}
              <dl className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                {planningKnown && safe && (
                  <button
                    type="button"
                    onClick={onOpenSafe}
                    className="group relative overflow-hidden rounded-2xl border border-emerald-500/20 bg-gradient-to-b from-emerald-500/[0.06] to-transparent px-4 py-4 text-left transition-colors motion-reduce:transition-none hover:border-emerald-500/40"
                  >
                    <dt className="flex items-center justify-between text-[12px] font-medium text-emerald-700 dark:text-emerald-300">
                      <span className="inline-flex items-center gap-1.5">
                        <ShieldCheck className="size-3.5" aria-hidden="true" />
                        {zh ? "可放心花" : "Safe to spend"}
                      </span>
                      <ArrowRight className="size-3.5 opacity-60 transition-transform group-hover:translate-x-0.5 group-hover:opacity-100" aria-hidden="true" />
                    </dt>
                    <dd className="figure tnum mt-2 text-[28px] leading-none text-foreground">
                      <Odometer value={money(safe.cents, cur)} />
                    </dd>
                    <p className="mt-1.5 text-[11.5px] text-muted-foreground">
                      {zh ? "已预留账单与缓冲" : "After bills & buffer"}
                    </p>
                  </button>
                )}

                <button
                  type="button"
                  onClick={() => (verifiedSavedCents > 0 ? setShowLedger((v) => !v) : hasEarnOffers ? setMode("earn") : onTab("plan/now"))}
                  className="group relative overflow-hidden rounded-2xl border border-[var(--acc)]/20 bg-gradient-to-b from-[var(--acc)]/[0.06] to-transparent px-4 py-4 text-left transition-colors motion-reduce:transition-none hover:border-[var(--acc)]/40"
                >
                  <dt className="flex items-center justify-between text-[12px] font-medium text-[var(--acc)]">
                    <span className="inline-flex items-center gap-1.5">
                      <TrendingUp className="size-3.5" aria-hidden="true" />
                      {verifiedSavedCents > 0 ? (zh ? "已锁定省钱" : "Verified saved") : (zh ? "年度可赚与省" : "Annual upside")}
                    </span>
                    <ArrowRight className="size-3.5 opacity-60 transition-transform group-hover:translate-x-0.5 group-hover:opacity-100" aria-hidden="true" />
                  </dt>
                  <dd className="figure tnum mt-2 text-[28px] leading-none text-emerald-600 dark:text-emerald-400">
                    +<Odometer value={money(verifiedSavedCents > 0 ? verifiedSavedCents : totalOpportunityCents, cur)} />
                    <span className="ml-1 font-sans text-[12px] font-normal tracking-normal text-muted-foreground">{zh ? "/年" : "/yr"}</span>
                  </dd>
                  <p className="mt-1.5 text-[11.5px] text-muted-foreground">
                    {verifiedSavedCents > 0
                      ? (zh ? "点击查看省钱明细" : "View savings ledger")
                      : (zh ? "生息 · 返现卡 · 礼品卡 · 订阅" : "Yield · cards · perks · leaks")}
                  </p>
                </button>

                <div className={cn(
                  "rounded-2xl border px-4 py-4",
                  cushionMonths !== null && cushionMonths < 3
                    ? "border-amber-500/25 bg-gradient-to-b from-amber-500/[0.06] to-transparent"
                    : "border-border/70 bg-[var(--recessed)]/45",
                )}>
                  <dt className="text-[12px] font-medium text-muted-foreground">{zh ? "现金跑道" : "Cash runway"}</dt>
                  <dd className={cn("figure tnum mt-2 text-[28px] leading-none", runwayColor)}>
                    {cushionMonths !== null ? `${cushionMonths.toFixed(1)}` : "—"}
                    <span className="ml-1.5 font-sans text-[12px] font-normal tracking-normal text-muted-foreground">{zh ? "个月" : "mo"}</span>
                  </dd>
                  <p className="mt-1.5 text-[11.5px] text-muted-foreground">
                    {cushionMonths !== null && cushionMonths < 3
                      ? (zh ? "建议补齐至 3 个月" : "Build toward 3+ mo")
                      : (zh ? "必需开支安全垫" : "Essential buffer")}
                  </p>
                </div>
              </dl>

              {/* Verified Money Saved Ledger (when toggled open) */}
              {showLedger && savingsLog.length > 0 && (
                <div className="rounded-2xl border border-emerald-500/25 bg-emerald-500/[0.05] p-3.5" data-testid="savings-ledger">
                  <div className="flex items-center justify-between gap-2">
                    <p className="text-[12px] font-semibold text-emerald-700 dark:text-emerald-300">
                      {zh ? `年度省钱战绩（${savingsLog.length} 项）` : `Verified savings (${savingsLog.length})`}
                    </p>
                    <button type="button" onClick={() => setShowLedger(false)} className="text-[11px] text-muted-foreground hover:text-foreground">
                      {zh ? "收起" : "Hide"}
                    </button>
                  </div>
                  <ul className="mt-2 divide-y divide-emerald-500/15">
                    {savingsLog.map((item) => (
                      <li key={item.id} className="flex items-center justify-between gap-2 py-1.5 text-[12.5px]">
                        <span className="truncate font-medium text-foreground">{item.title}</span>
                        <div className="flex shrink-0 items-center gap-2">
                          <span className="tnum font-semibold text-emerald-600 dark:text-emerald-400">+{money(item.yearly_cents, cur)}{zh ? "/年" : "/yr"}</span>
                          <button type="button" onClick={() => persistRemoveSaving(item.id)} aria-label={zh ? "删除记录" : "Remove saved item"}
                            className="rounded p-0.5 text-muted-foreground hover:text-rose-600">
                            <Trash2 className="size-3.5" aria-hidden="true" />
                          </button>
                        </div>
                      </li>
                    ))}
                  </ul>
                </div>
              )}

              {/* Compact, color-coded inline Money Radar */}
              {activeRadar.length > 0 && (
                <div className="divide-y divide-border/50 rounded-2xl border border-border/60 bg-card/60" data-testid="money-radar">
                  {activeRadar.map((sig) => (
                    <div key={sig.id} className="flex items-center justify-between gap-2 px-3.5 py-2.5">
                      <button type="button" onClick={sig.onAction} className="flex min-w-0 flex-1 items-center gap-2.5 text-left">
                        <span className={cn(
                          "size-2 shrink-0 rounded-full",
                          sig.tone === "rose" ? "bg-rose-500" : sig.tone === "amber" ? "bg-amber-500" : "bg-[var(--acc)]",
                        )} aria-hidden="true" />
                        <span className={cn(
                          "hidden shrink-0 rounded-full px-2 py-0.5 text-[10.5px] font-semibold sm:inline-flex",
                          sig.tone === "rose"
                            ? "bg-rose-500/12 text-rose-600 dark:text-rose-400"
                            : sig.tone === "amber"
                              ? "bg-amber-500/15 text-amber-700 dark:text-amber-300"
                              : "bg-[var(--tab-active)] text-[var(--acc)]",
                        )}>{sig.label}</span>
                        <span className="truncate text-[13px] font-medium text-foreground">{sig.title}</span>
                        <span className="ml-auto inline-flex shrink-0 items-center gap-0.5 text-[12px] font-semibold text-[var(--acc)]">
                          {sig.cta}<ArrowRight className="size-3" aria-hidden="true" />
                        </span>
                      </button>
                      <button type="button" onClick={() => setDismissedRadar((prev) => [...prev, sig.id])} aria-label={zh ? "忽略提醒" : "Dismiss alert"}
                        className="rounded-full p-1 text-muted-foreground/70 hover:bg-muted hover:text-foreground">
                        <X className="size-3" aria-hidden="true" />
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </motion.div>
          )}

          {mode === "earn" && hasEarnOffers && (
            <motion.div
              key="earn"
              initial={{ opacity: 0, y: 4 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -4 }}
              transition={{ duration: 0.16 }}
              className="space-y-4"
              data-testid="cfo-earn-panel"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="text-[13px] text-muted-foreground">
                  {zh
                    ? `基于你真实余额与过去 12 个月流水，找到每年约 ${money(totalOpportunityCents, cur)} 的增量收益与省钱机会。`
                    : `Found ${money(totalOpportunityCents, cur)}/yr in real yield, card rewards and merchant perks from your ledger.`}
                </p>
                <button
                  type="button"
                  onClick={() => onTab("plan/now#cards")}
                  className="inline-flex items-center gap-1 text-[12.5px] font-semibold text-[var(--acc)] hover:underline"
                >
                  {zh ? "查看全部合作方案" : "Open full wealth hub"}
                  <ArrowRight className="size-3.5" aria-hidden="true" />
                </button>
              </div>

              <div className="grid gap-3 md:grid-cols-2">
                {d.yield_offers?.offers?.[0] && (() => {
                  const topYield = d.yield_offers.offers[0];
                  return (
                    <div className="flex flex-col justify-between gap-3 rounded-2xl border border-emerald-500/20 bg-emerald-500/[0.04] p-4">
                      <div className="flex items-start justify-between gap-3">
                        <div className="flex min-w-0 items-center gap-2.5">
                          <MerchantLogo name={topYield.provider} logo={topYield.logo} size="sm" />
                          <div className="min-w-0">
                            <p className="flex items-center gap-1.5 text-[11px] font-semibold text-emerald-700 dark:text-emerald-300">
                              <Landmark className="size-3" aria-hidden="true" />
                              {zh ? "高息闲钱升级" : "Idle cash yield"}
                            </p>
                            <p className="truncate text-[14px] font-semibold text-foreground">{zh ? topYield.name_zh : topYield.name}</p>
                          </div>
                        </div>
                        <span className="tnum shrink-0 rounded-full bg-emerald-500/15 px-2 py-0.5 text-[12px] font-semibold text-emerald-700 dark:text-emerald-300">
                          {topYield.apy_pct.toFixed(2)}% APY
                        </span>
                      </div>
                      <div className="flex items-center justify-between gap-2">
                        <span className="tnum text-[16px] font-semibold text-emerald-600 dark:text-emerald-400">
                          {topYield.extra_yearly_cents > 0 ? `+${money(topYield.extra_yearly_cents, cur)}${zh ? "/年" : "/yr"}` : (zh ? "零月费高息" : "$0 monthly fee")}
                        </span>
                        <a
                          href={`/api/offers/go/${topYield.id}?surface=cfo_earn`}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="press inline-flex h-8 items-center gap-1 rounded-full bg-foreground px-3.5 text-[12px] font-medium text-background hover:bg-foreground/90"
                        >
                          {zh ? "去开户生息" : "Earn yield"}
                          <ArrowUpRight className="size-3" aria-hidden="true" />
                        </a>
                      </div>
                    </div>
                  );
                })()}

                {(d.perks?.items?.length ?? 0) > 0 && (
                  <div className="flex flex-col justify-between gap-3 rounded-2xl border border-[var(--acc)]/20 bg-[var(--acc)]/[0.04] p-4">
                    <div className="flex items-center justify-between gap-2">
                      <p className="flex items-center gap-1.5 text-[11.5px] font-semibold text-[var(--acc)]">
                        <Gift className="size-3.5" aria-hidden="true" />
                        {zh ? "常消费商户折扣卡" : "Matched merchant perks"}
                      </p>
                      <span className="tnum text-[13px] font-semibold text-emerald-600 dark:text-emerald-400">
                        +{money(perksYearly, cur)}{zh ? "/年" : "/yr"}
                      </span>
                    </div>
                    <ul className="space-y-1.5">
                      {d.perks!.items.slice(0, 2).map((pk) => (
                        <li key={pk.id} className="flex items-center justify-between gap-2 text-[13px]">
                          <span className="flex min-w-0 items-center gap-2">
                            <MerchantLogo name={pk.merchant} logo={pk.logo} size="sm" className="size-5" />
                            <span className="truncate font-medium text-foreground">{zh ? pk.merchant_zh : pk.merchant}</span>
                            <span className="tnum rounded-full bg-[var(--tab-active)] px-1.5 py-0.5 text-[10.5px] font-semibold text-[var(--acc)]">−{pk.discount_pct}%</span>
                          </span>
                          <a
                            href={`/api/perks/go/${pk.id}?surface=cfo_earn`}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="tnum shrink-0 font-semibold text-[var(--acc)] hover:underline"
                          >
                            +{money(pk.yearly_savings_cents, cur)} →
                          </a>
                        </li>
                      ))}
                    </ul>
                  </div>
                )}
              </div>

              <p className="text-[11.5px] text-muted-foreground">
                {zh
                  ? `合作方案按用户净收益与商业合作综合排序；点击会跳转至机构官网，${BRAND} 可能获得合作分成，绝不向你额外收费。`
                  : `Partner offers weigh user value alongside commercial commission; links open on the partner’s site and ${BRAND} may earn a referral fee at no cost to you.`}
              </p>
            </motion.div>
          )}

          {mode === "spend" && planningKnown && safe && (
            <motion.div
              key="spend"
              initial={{ opacity: 0, y: 4 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -4 }}
              transition={{ duration: 0.16 }}
              className="space-y-4"
              data-testid="instant-spend-check"
            >
              <div className="flex flex-wrap items-center gap-2.5">
                <label className="flex min-w-[200px] flex-1 items-center gap-2.5 rounded-2xl border border-border bg-card px-4 py-2.5 focus-within:border-[var(--acc)] focus-within:ring-2 focus-within:ring-[var(--acc)]/15">
                  <Zap className="size-4 shrink-0 text-[var(--acc)]" aria-hidden="true" />
                  <span className="sr-only">{zh ? "输入打算花的金额" : "Enter purchase amount"}</span>
                  <input
                    type="text"
                    inputMode="decimal"
                    value={spendInput}
                    onChange={(e) => setSpendInput(e.target.value)}
                    placeholder={zh ? "输入金额（如 450）立刻看买后余量…" : "Enter amount (e.g. 450) for instant impact…"}
                    className="w-full bg-transparent text-[15px] font-medium text-foreground placeholder:font-normal placeholder:text-muted-foreground/75 focus:outline-none"
                  />
                  {spendInput && (
                    <button type="button" onClick={() => setSpendInput("")} className="text-muted-foreground hover:text-foreground" aria-label={zh ? "清空" : "Clear"}>
                      <X className="size-4" aria-hidden="true" />
                    </button>
                  )}
                </label>
                <div className="flex items-center gap-1.5">
                  {["100", "450", "1200"].map((preset) => (
                    <button
                      key={preset}
                      type="button"
                      onClick={() => setSpendInput(preset)}
                      className={cn(
                        "tnum rounded-full border px-3 py-1.5 text-[12px] font-medium transition-colors",
                        spendInput === preset
                          ? "border-[var(--acc)] bg-[var(--tab-active)] text-[var(--acc)]"
                          : "border-border bg-card text-muted-foreground hover:text-foreground",
                      )}
                    >
                      ${preset}
                    </button>
                  ))}
                </div>
              </div>

              {/* Alder-inspired live narrative promise + precision tactile ruler */}
              {(() => {
                const rulerMaxDollars = Math.max(1000, Math.min(10000, Math.ceil(Math.max(1000, (safe.cents / 100) * 1.15) / 500) * 500));
                const rulerStep = rulerMaxDollars >= 4000 ? 100 : 25;
                const currentDollars = Math.max(0, Math.round(spendCents / 100));
                const tone = spendVerdict ?? "comfortable";
                return (
                  <div className="rounded-2xl border border-border/70 bg-[var(--recessed)]/45 p-4 sm:p-5">
                    <div className="flex flex-wrap items-baseline justify-between gap-2">
                      <motion.p
                        key={`${tone}-${spendCents > 0 ? "on" : "zero"}`}
                        initial={{ opacity: 0.55, y: 2 }}
                        animate={{ opacity: 1, y: 0 }}
                        transition={{ duration: 0.22 }}
                        className="max-w-2xl text-[14.5px] leading-relaxed text-muted-foreground"
                      >
                        {spendCents <= 0 ? (
                          zh ? (
                            <>拖动下方刻度尺或输入任意金额，立刻模拟对 <strong className="font-semibold text-foreground">{money(safe.cents, cur)}</strong> 可放心花额度的影响。</>
                          ) : (
                            <>Drag the ruler below or type any amount to preview its live impact on your <strong className="font-semibold text-foreground">{money(safe.cents, cur)}</strong> safe-to-spend balance.</>
                          )
                        ) : spendVerdict === "comfortable" && afterSafeCents !== null ? (
                          zh ? (
                            <>买下这笔 <strong className="font-semibold text-foreground tnum">{money(spendCents, cur)}</strong> 后，仍剩 <strong className="font-semibold text-emerald-700 dark:text-emerald-300 tnum">{money(afterSafeCents, cur)}</strong> 可放心花，不会动用紧急备用金。</>
                          ) : (
                            <>After spending <strong className="font-semibold text-foreground tnum">{money(spendCents, cur)}</strong>, you still keep <strong className="font-semibold text-emerald-700 dark:text-emerald-300 tnum">{money(afterSafeCents, cur)}</strong> safe to spend without touching your cushion.</>
                          )
                        ) : spendVerdict === "tight" && afterSafeCents !== null ? (
                          zh ? (
                            <>买下这笔 <strong className="font-semibold text-foreground tnum">{money(spendCents, cur)}</strong> 后余量只剩 <strong className="font-semibold text-amber-700 dark:text-amber-300 tnum">{money(afterSafeCents, cur)}</strong>，建议确认近两周无额外大额开支。</>
                          ) : (
                            <>Spending <strong className="font-semibold text-foreground tnum">{money(spendCents, cur)}</strong> leaves <strong className="font-semibold text-amber-700 dark:text-amber-300 tnum">{money(afterSafeCents, cur)}</strong>—tight before your next paycheck.</>
                          )
                        ) : afterSafeCents !== null ? (
                          zh ? (
                            <>这笔 <strong className="font-semibold text-foreground tnum">{money(spendCents, cur)}</strong> 超出当前安全额度 <strong className="font-semibold text-rose-600 dark:text-rose-400 tnum">{money(Math.abs(afterSafeCents), cur)}</strong>，会占用紧急备用金。</>
                          ) : (
                            <>Spending <strong className="font-semibold text-foreground tnum">{money(spendCents, cur)}</strong> exceeds safe-to-spend by <strong className="font-semibold text-rose-600 dark:text-rose-400 tnum">{money(Math.abs(afterSafeCents), cur)}</strong> and dips into your cushion.</>
                          )
                        ) : null}
                      </motion.p>
                      <span className="figure tnum text-[24px] font-semibold leading-none text-foreground">
                        {money(spendCents, cur)}
                      </span>
                    </div>

                    <div className="mt-3.5">
                      <RulerSlider
                        value={Math.min(rulerMaxDollars, currentDollars)}
                        max={rulerMaxDollars}
                        step={rulerStep}
                        tone={tone}
                        label={zh ? "花前测算刻度尺" : "Purchase amount ruler"}
                        formatMark={(v) => (v === 0 ? "$0" : v >= 1000 ? `$${(v / 1000).toFixed(v % 1000 === 0 ? 0 : 1)}k` : `$${v}`)}
                        onChange={(next) => setSpendInput(String(next))}
                      />
                    </div>

                    {spendCents > 0 && spendVerdict && afterSafeCents !== null && (
                      <div className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t border-border/60 pt-3.5">
                        <div className="flex flex-wrap items-center gap-2.5">
                          <span className={cn(
                            "rounded-full px-3 py-1 text-[12px] font-semibold",
                            spendVerdict === "comfortable"
                              ? "bg-emerald-500/15 text-emerald-700 dark:text-emerald-300"
                              : spendVerdict === "tight"
                                ? "bg-amber-500/15 text-amber-700 dark:text-amber-300"
                                : "bg-rose-500/15 text-rose-600 dark:text-rose-400",
                          )}>
                            {spendVerdict === "comfortable"
                              ? (zh ? "可以放心买" : "Comfortable")
                              : spendVerdict === "tight"
                                ? (zh ? "有点紧" : "Tight fit")
                                : (zh ? "超出安全额度" : "Over safe limit")}
                          </span>
                          <span className="tnum text-[13.5px] font-semibold text-foreground">
                            {zh ? `余量 ${remainingPct}%` : `${remainingPct}% left`}
                          </span>
                          {runwayImpactDays > 0 && (
                            <span className="tnum text-[12.5px] text-muted-foreground">
                              {zh ? `· 跑道 -${runwayImpactDays} 天` : `· -${runwayImpactDays}d runway`}
                            </span>
                          )}
                        </div>
                        <button
                          type="button"
                          onClick={() => onAsk(zh ? `我现在买一个 ${money(spendCents, cur)} 的东西合适吗？` : `Can I afford a ${money(spendCents, cur)} purchase right now?`)}
                          className="inline-flex items-center gap-1.5 rounded-full bg-[var(--acc)] px-3.5 py-1.5 text-[12px] font-medium text-white transition-transform hover:scale-[1.02]"
                        >
                          <span className="ai-orb size-3" aria-hidden="true" />
                          {zh ? "让 Ask 深算" : "Ask details"}
                        </button>
                      </div>
                    )}
                  </div>
                );
              })()}
            </motion.div>
          )}

          {mode === "cut" && subs.length > 0 && (
            <motion.div
              key="cut"
              initial={{ opacity: 0, y: 4 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -4 }}
              transition={{ duration: 0.16 }}
              className="space-y-4"
              data-testid="cfo-cut-panel"
            >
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
                        "flex items-center justify-between gap-2.5 rounded-2xl border px-3.5 py-2.5 text-left transition-colors motion-reduce:transition-none",
                        active
                          ? "border-emerald-500/50 bg-emerald-500/[0.08] text-foreground shadow-2xs"
                          : "border-border/80 bg-card text-foreground hover:border-[var(--acc)]/40",
                      )}
                    >
                      <div className="flex min-w-0 items-center gap-2.5">
                        <span className={cn(
                          "grid size-5 shrink-0 place-items-center rounded-full border transition-colors",
                          active ? "border-emerald-500 bg-emerald-500 text-white" : "border-border bg-muted/40",
                        )}>
                          {active && <Check className="size-3" aria-hidden="true" />}
                        </span>
                        <div className="min-w-0">
                          <p className="truncate text-[13px] font-medium">{r.merchant}</p>
                          <p className="text-[11px] text-muted-foreground">{r.kind === "subscription" ? (zh ? "订阅" : "Subscription") : (zh ? "弹性账单" : "Recurring")}</p>
                        </div>
                      </div>
                      <span className="tnum shrink-0 text-[13px] font-semibold">
                        {money(r.monthly_cents, cur)}<span className="text-[10.5px] font-normal text-muted-foreground">{zh ? "/月" : "/mo"}</span>
                      </span>
                    </button>
                  );
                })}
              </div>

              <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-emerald-500/20 bg-emerald-500/[0.05] px-4 py-3">
                <div className="flex flex-wrap items-baseline gap-x-5 gap-y-1">
                  <div>
                    <span className="text-[11.5px] text-muted-foreground">{zh ? "每月释放" : "Freed"} </span>
                    <span className="tnum text-[17px] font-semibold text-emerald-600 dark:text-emerald-400">+{money(cutMonthlyCents, cur)}</span>
                  </div>
                  <div>
                    <span className="text-[11.5px] text-muted-foreground">{zh ? "一年多存" : "Yearly"} </span>
                    <span className="tnum text-[17px] font-semibold text-emerald-600 dark:text-emerald-400">+{money(cutYearlyCents, cur)}</span>
                  </div>
                  {extraRunwayDays > 0 && (
                    <div>
                      <span className="text-[11.5px] text-muted-foreground">{zh ? "跑道" : "Runway"} </span>
                      <span className="tnum text-[15px] font-semibold text-foreground">+{extraRunwayDays}{zh ? " 天" : "d"}</span>
                    </div>
                  )}
                </div>
                {selectedSubs.length > 0 ? (
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      data-testid="log-savings-btn"
                      onClick={() => {
                        for (const s of selectedSubs) {
                          void persistAddSaving(zh ? `停掉 ${s.merchant}` : `Cut ${s.merchant}`, s.monthly_cents * 12, "subscription");
                        }
                        try { confetti({ particleCount: 36, spread: 55, origin: { y: 0.72 }, disableForReducedMotion: true }); } catch { /* ignore */ }
                        setCutKeys([]);
                        setMode("overview");
                        setShowLedger(true);
                      }}
                      className="inline-flex items-center gap-1.5 rounded-full bg-emerald-600 px-3.5 py-1.5 text-[12px] font-semibold text-white transition-transform hover:scale-[1.02] hover:bg-emerald-700"
                    >
                      <Check className="size-3.5" aria-hidden="true" />
                      {zh ? "记入省钱战绩" : "Log as saved"}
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
                ) : (
                  <span className="inline-flex items-center gap-1.5 text-[12px] text-muted-foreground">
                    <Scissors className="size-3.5" aria-hidden="true" />
                    {zh ? "点选上方任意订阅开始模拟" : "Tap any subscription above to simulate"}
                  </span>
                )}
              </div>
            </motion.div>
          )}
        </AnimatePresence>
      </div>
    </section>
  );
}
