import { txnAmount, txnCurrency } from "@/lib/balanceCoverage";
import { useEffect, useMemo, useRef, useState } from "react";
import { useScrollFade } from "@/useScrollFade";
import { CalendarDays, Search, SlidersHorizontal, X } from "lucide-react";
import { Sheet, SheetContent, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import type { Overview, Txn } from "@/api";
import { LedgerExport } from "@/components/LedgerExport";
import FlowCompare from "@/components/FlowCompare";
import { PageHeader } from "@/components/AppShell";
import MerchantLogo from "@/components/MerchantLogo";
import CategoryIcon from "@/components/CategoryIcon";
import AccountBadge, { NetworkMark } from "@/components/AccountBadge";
import SpendCalendar from "@/components/SpendCalendar";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { catName, day, money, month } from "@/format";
import { morph, sheetEl } from "@/lib/viewTransition";
import TxnSheet from "@/components/TxnSheet";
import { useLang } from "@/i18n";
import { cn } from "@/lib/utils";
import { txnName } from "@/lib/zh";
import { useTransactionReview, type SaveReview } from "@/lib/transactionReview";

const ALL = "__all";
type KindFilter = "all" | "spending" | "income" | "large" | "transfers";
type TimeFilter = "all" | "this_month" | "last_month" | "last_90" | `${number}-${number}`;
const isMonth = (s: string): s is `${number}-${number}` => /^\d{4}-(0[1-9]|1[0-2])$/.test(s);

// The shell normalizes the address before this lazy page mounts. Read the
// original navigation once; later visits to Transactions start unfiltered.
let usedCloseLink = false;
function initialTimeframe(): TimeFilter {
  if (usedCloseLink) return "all";
  const navigation = performance.getEntriesByType("navigation")[0];
  const query = new URL(navigation?.name || location.href).searchParams;
  const period = query.get("month") ?? "";
  return query.get("tab") === "money/transactions" && isMonth(period) ? period : "all";
}

const isNeutral = (t: Txn) =>
  t.category === "TRANSFER_IN" || t.category === "TRANSFER_OUT" || t.subcategory === "LOAN_PAYMENTS_CREDIT_CARD_PAYMENT";

/** A note Plainsight wrote itself ("Unrecognized · date") reads in the app's language; the user's own notes stay as typed. */
const noteText = (note: string, zh: boolean) => (zh && note.startsWith("Unrecognized") ? note.replace("Unrecognized", "不认识这笔") : note);

function timeRange(tf: TimeFilter, asOf: string): [string | null, string | null] {
  if (tf === "all" || isMonth(tf)) return [null, null];
  const [y, m] = asOf.split("-").map(Number);
  if (tf === "this_month") return [`${y}-${String(m).padStart(2, "0")}-01`, asOf];
  if (tf === "last_month") {
    const py = m === 1 ? y - 1 : y;
    const pm = m === 1 ? 12 : m - 1;
    const lastDay = new Date(Date.UTC(y, m - 1, 0)).getUTCDate();
    return [`${py}-${String(pm).padStart(2, "0")}-01`, `${py}-${String(pm).padStart(2, "0")}-${String(lastDay).padStart(2, "0")}`];
  }
  const start = new Date(new Date(asOf + "T00:00:00Z").getTime() - 89 * 864e5).toISOString().slice(0, 10);
  return [start, asOf];
}

const KIND_CHIPS: { id: KindFilter; label: string; zh: string }[] = [
  { id: "all", label: "All", zh: "全部" },
  { id: "spending", label: "Spending", zh: "支出" },
  { id: "income", label: "Income", zh: "收入" },
  { id: "large", label: "$100+", zh: "$100 以上" },
  { id: "transfers", label: "Transfers", zh: "转账" },
];


export default function Activity({ d, initialMonth, onReview, initialAccount, initialQuery, initialCategory, initialKind, initialTxnId, onCloseTxn, onEdit, onRule, onSignUp, onAsk }: {
  d: Overview; initialMonth?: string | null; onReview?: SaveReview; initialAccount?: string | null; initialQuery?: string | null; initialCategory?: string | null; initialKind?: KindFilter | null;
  initialTxnId?: string | null; onCloseTxn?: () => void;
  onEdit?: (edit: { id: string; category?: string; merchant?: string; note?: string; income?: boolean | null }) => Promise<void>;
  onRule?: (rule: { match: string; category?: string; merchant?: string }) => Promise<void>; onSignUp: (reason?: string) => void; onAsk?: (q: string) => void;
}) {
  const cur = d.currency;
  const { zh, L } = useLang();
  const chipFade = useScrollFade<HTMLDivElement>();
  const [editingId, setEditingId] = useState<string | null>(null);
  // The row that was opened: the details grow out of it and shrink back into it.
  const rowEl = useRef<HTMLElement | null>(null);
  const review = useTransactionReview(d, onReview);
  const rowKey = (t: Txn) => review.key(t) ?? JSON.stringify([t.account_id, t.id]);
  const editing = d.transactions.find(t => editingId ? rowKey(t) === editingId : t.id === initialTxnId && (!initialAccount || t.account_id === initialAccount)) ?? null;
  const [tf, setTf] = useState<TimeFilter>(() => initialMonth && isMonth(initialMonth) ? initialMonth : initialTimeframe());
  useEffect(() => { usedCloseLink = true; }, []);
  const [onlyUnreviewed, setOnlyUnreviewed] = useState(() => tf === "all" && review.enabled && !initialAccount && !initialQuery && !initialCategory && !initialKind && !initialTxnId && d.transactions.some(review.reviewed));
  const [q, setQ] = useState(initialQuery ?? "");
  const [cat, setCat] = useState(initialCategory ?? ALL);
  const [acct, setAcct] = useState(initialAccount ?? ALL);
  const [kind, setKind] = useState<KindFilter>(initialKind ?? "all");
  // Keep an explicitly requested close month selected even if the available history is empty.
  const periods = useMemo(() => [...new Set(d.transactions.map(t => t.date?.slice(0, 7)).filter(isMonth))].sort().reverse(), [d.transactions]);
  const monthOptions = isMonth(tf) && !periods.includes(tf) ? [tf, ...periods] : periods;
  const [limit, setLimit] = useState(60);
  const [confirming, setConfirming] = useState(false);

  const [bank, setBank] = useState(ALL);
  const sources = useMemo(() => {
    const banks = new Map(d.institutions.map(i => [i.id, i]));
    return new Map(d.accounts.map(a => {
      const institution = a.institution_id ? banks.get(a.institution_id) : d.institutions.length === 1 ? d.institutions[0] : undefined;
      // Institution first, but skip it when the account name already carries it ("Chase · Total Checking" + "Total Checking").
    const already = institution && a.name && a.name.toLowerCase().includes(institution.name.toLowerCase().split(" ")[0]);
    return [a.id, { bank: institution, label: [already ? null : institution?.name, a.name, a.mask && `•• ${a.mask}`].filter(Boolean).join(" · ") }];
    }));
  }, [d.accounts, d.institutions]);
  const cats = useMemo(() => Array.from(new Set(d.transactions.map((t) => t.category_name))).sort(), [d]);
  const [startDate, endDate] = useMemo(() => timeRange(tf, d.as_of), [tf, d.as_of]);

  const matches = useMemo(() => {
    const words = q.toLowerCase().trim().split(/\s+/).filter(Boolean);
    return d.transactions.filter((t) => {
      const source = sources.get(t.account_id);
      if (bank !== ALL && source?.bank?.id !== bank) return false;
      if (cat !== ALL && t.category_name !== cat) return false;
      if (acct !== ALL && t.account_id !== acct) return false;
      if (isMonth(tf) && t.date?.slice(0, 7) !== tf) return false;
      if (startDate && t.date < startDate) return false;
      if (endDate && t.date > endDate) return false;
      if (words.length) {
        const text = [t.display_name, t.merchant, t.name, txnName(t, zh), t.account_name, source?.label, t.category_name, catName(t.category_name, zh)].join(" ").toLowerCase();
        if (!words.every(word => text.includes(word))) return false;
      }
      const neutral = isNeutral(t);
      if (kind === "spending" && (neutral || t.amount_cents >= 0)) return false;
      if (kind === "income" && (neutral || t.amount_cents <= 0)) return false;
      if (kind === "large" && (neutral || Math.abs(t.amount_cents) < 10_000)) return false;
      if (kind === "transfers" && !neutral) return false;
      return true;
    });
  }, [d, q, cat, acct, bank, sources, zh, kind, tf, startDate, endDate]);

  const rows = onlyUnreviewed && review.enabled ? matches.filter(t => !review.reviewed(t)) : matches;

  // A calendar tap jumps to that day. If filters hide the day, clear them; if it sits past "Show more", show through it.
  const [jumpTo, setJumpTo] = useState<string | null>(null);
  const pickDay = (date: string) => {
    if (!rows.some(t => t.date === date)) clearFilters();
    setJumpTo(date);
  };
  useEffect(() => {
    if (!jumpTo) return;
    const idx = rows.findIndex(t => t.date === jumpTo);
    if (idx < 0) return;
    const through = idx + rows.filter(t => t.date === jumpTo).length;
    if (through > limit) { setLimit(through + 20); return; }
    const el = document.getElementById(`day-${jumpTo}`);
    el?.scrollIntoView({ behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth", block: "start" });
    (el?.querySelector("li button") as HTMLElement | null)?.focus({ preventScroll: true });
  }, [jumpTo, rows, limit]);

  const groups: [string, Txn[]][] = [];
  for (const t of rows.slice(0, limit)) {
    const last = groups[groups.length - 1];
    if (last && last[0] === t.date) last[1].push(t); else groups.push([t.date, [t]]);
  }

  // Mirrors the "Confirm N deposits" attention item exactly: filed as income, at least $20, in the account
  // currency, within the last 60 days, and nobody has answered yet. Older deposits the bank filed as income
  // stay correctable one sheet at a time, but the banner must match what the attention item counted.
  const unreviewed = useMemo(() => {
    if (!d.corrections) return [];
    const cutoff = new Date(new Date(d.as_of + "T00:00:00Z").getTime() - 60 * 864e5).toISOString().slice(0, 10);
    return rows.filter((t) =>
      t.amount_cents >= 2_000 && t.category === "INCOME" && t.income_override === undefined && !t.pending
      && t.date >= cutoff && (txnCurrency(t,d)) === cur);
  }, [d, cur, rows]);

  const confirmAllIncome = async () => {
    if (!onEdit || !unreviewed.length) return;
    setConfirming(true);
    try {
      for (const t of unreviewed) await onEdit({ id: t.id, income: true });
    } finally { setConfirming(false); }
  };

  const netCur = rows[0] ? txnCurrency(rows[0],d) : null;
  const mixedCurrencies = rows.some(t => txnCurrency(t, d) !== netCur);
  const latestYear = rows[0]?.date.slice(0, 4);
  const filtered = Boolean(onlyUnreviewed || bank !== ALL || q.trim() || cat !== ALL || acct !== ALL || kind !== "all" || tf !== "all");
  const clearFilters = () => { setOnlyUnreviewed(false); setQ(""); setBank(ALL); setCat(ALL); setAcct(ALL); setKind("all"); setTf("all"); setLimit(60); };

  const stats = useMemo(() => {
    const matching = netCur ? rows.filter(t => txnCurrency(t, d) === netCur) : [];
    const out = matching.filter((t) => !isNeutral(t) && t.amount_cents < 0);
    const inc = matching.filter((t) => !isNeutral(t) && t.amount_cents > 0);
    const spent = -out.reduce((s, t) => s + t.amount_cents, 0);
    const earned = inc.reduce((s, t) => s + t.amount_cents, 0);
    const net = matching.reduce((s, t) => s + t.amount_cents, 0);
    return { spent, earned, net };
  }, [rows, d, netCur]);

  const triggerCls = (active: boolean) => cn(
    "h-9 w-full min-w-0 rounded-xl border-transparent px-3 text-xs font-medium shadow-none ring-1 transition-all focus:ring-2 focus:ring-[var(--acc)]/40",
    active
      ? "bg-[var(--acc-soft)] text-[var(--acc)] ring-[var(--acc)]/35 hover:bg-[var(--acc-soft)]"
      : "bg-[var(--recessed)]/85 text-foreground/85 ring-border/60 hover:bg-card hover:ring-[var(--acc)]/35",
  );
  const selBank = (
    <Select value={bank} onValueChange={v => {
      setBank(v); setLimit(60);
      if (v !== ALL && sources.get(acct)?.bank?.id !== v) setAcct(ALL);
    }}>
      <SelectTrigger className={triggerCls(bank !== ALL)} aria-label={L("Institution", "金融机构")}><SelectValue /></SelectTrigger>
      <SelectContent className="rounded-2xl border-white/80 bg-card/95 p-1 shadow-[var(--shadow-float)] backdrop-blur-xl">
        <SelectItem value={ALL} className="rounded-xl">{L("All institutions", "全部机构")}</SelectItem>
        {Array.from(new Map(d.institutions.map(i => [i.id, i])).values()).map(i => (
          <SelectItem key={i.id} value={i.id} className="rounded-xl">
            <span className="inline-flex items-center gap-2">
              <MerchantLogo name={i.name} logo={i.logo} size="sm" className="size-4.5" />
              <span>{i.name}</span>
            </span>
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
  const selCat = (
        <Select value={cat} onValueChange={(v) => { setCat(v); setLimit(60); }}>
          <SelectTrigger className={triggerCls(cat !== ALL)} aria-label={L("Category", "类别")}><SelectValue /></SelectTrigger>
          <SelectContent className="rounded-2xl border-white/80 bg-card/95 p-1 shadow-[var(--shadow-float)] backdrop-blur-xl">
            <SelectItem value={ALL} className="rounded-xl">{L("All categories", "全部类别")}</SelectItem>
            {cats.map((c) => (
              <SelectItem key={c} value={c} className="rounded-xl">
                <span className="inline-flex items-center gap-2">
                  <CategoryIcon category={c} className="size-3.5 text-muted-foreground" />
                  <span>{catName(c, zh)}</span>
                </span>
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
  );
  const selAcct = (
        <Select value={acct} onValueChange={(v) => { setAcct(v); setLimit(60); }}>
          <SelectTrigger className={triggerCls(acct !== ALL)} aria-label={L("Account", "账户")}><SelectValue /></SelectTrigger>
          <SelectContent className="rounded-2xl border-white/80 bg-card/95 p-1 shadow-[var(--shadow-float)] backdrop-blur-xl">
            <SelectItem value={ALL} className="rounded-xl">{L("All accounts", "全部账户")}</SelectItem>
            {d.accounts.filter(a => bank === ALL || sources.get(a.id)?.bank?.id === bank).map((a) => {
              const s = `${sources.get(a.id)?.bank?.name ?? ""} ${a.name}`.toLowerCase();
              const net = s.includes("amex") || s.includes("american express") || s.includes("blue cash") ? "amex"
                : s.includes("mastercard") || s.includes("citi") ? "mastercard"
                : s.includes("visa") || s.includes("sapphire") || a.group === "credit" ? "visa" : "bank";
              return (
                <SelectItem key={a.id} value={a.id} className="rounded-xl">
                  <span className="inline-flex items-center gap-2">
                    <NetworkMark network={net} className="h-4 w-6.5 rounded-[4px]" />
                    <span className="truncate">{sources.get(a.id)?.label}</span>
                  </span>
                </SelectItem>
              );
            })}
          </SelectContent>
        </Select>
  );
  const selTf = (
        <Select value={tf} onValueChange={(v) => { setTf(v as TimeFilter); setLimit(60); }}>
          <SelectTrigger className={triggerCls(tf !== "all")} aria-label={L("Timeframe", "时间范围")}><SelectValue /></SelectTrigger>
          <SelectContent className="rounded-2xl border-white/80 bg-card/95 p-1 shadow-[var(--shadow-float)] backdrop-blur-xl">
            <SelectItem value="all" className="rounded-xl">{L("All dates", "全部时间")}</SelectItem>
            <SelectItem value="this_month" className="rounded-xl">{L("This month", "本月")}</SelectItem>
            <SelectItem value="last_month" className="rounded-xl">{L("Last month", "上个月")}</SelectItem>
            <SelectItem value="last_90" className="rounded-xl">{L("Last 90 days", "最近 90 天")}</SelectItem>
            {monthOptions.map(m => <SelectItem key={m} value={m} className="rounded-xl">{month(m, false)}</SelectItem>)}
          </SelectContent>
        </Select>
  );
  const reviewFilters = (review.enabled && <div className="mb-4 flex flex-wrap items-center gap-x-4 gap-y-1">
        <label className="inline-flex min-h-9 items-center gap-2 text-sm font-medium"><input type="checkbox" className="size-4 accent-foreground" checked={onlyUnreviewed} onChange={e => { setOnlyUnreviewed(e.target.checked); setLimit(60); }} />{L("Only unreviewed", "只看未核对")}</label>
        <p className="text-xs text-muted-foreground">{d.source.kind === "demo" ? L("In the demo, review marks aren't saved.", "演示中的核对记录不会保存。") : L("Review a transaction in its details.", "打开交易详情即可核对。")}</p>
      </div>);
  const [filtersOpen, setFiltersOpen] = useState(false);
  // On a phone the rows start high: the spending calendar waits behind a button in the search row.
  const [calOpen, setCalOpen] = useState(false);
  const activeFilters = [bank !== ALL, cat !== ALL, acct !== ALL, tf !== "all", onlyUnreviewed].filter(Boolean).length;
  const dayLabel = (iso: string) => {
    const asOf = new Date(d.as_of + "T00:00:00"), x = new Date(iso + "T00:00:00");
    const diff = Math.round((asOf.getTime() - x.getTime()) / 864e5);
    if (diff === 0) return L("Today", "今天");
    if (diff === 1) return L("Yesterday", "昨天");
    return day(iso, iso.slice(0, 4) !== latestYear);
  };
  return (
    <div>
      <PageHeader
        title={L("Transactions", "交易明细")}
        description={L("Search by merchant, account or institution.", "按商家、账户或金融机构搜索。")}
      />

      {/* Desktop 2-column split workbench: sticky Calendar + FlowCompare on left, Filter Dock + Transactions on right */}
      <div className="lg:grid lg:grid-cols-[420px_minmax(0,1fr)] lg:items-start lg:gap-7">
        <aside className="lg:sticky lg:top-20 lg:space-y-4">
          {d.transactions.length > 0 && (
            <div id="spend-calendar-slot" className={cn(!calOpen && "hidden sm:block")}>
              <SpendCalendar d={d} zh={zh} neutral={isNeutral} onPick={pickDay} picked={jumpTo} />
            </div>
          )}
          {rows.length > 0 && netCur && !mixedCurrencies && (
            <div className="surface mb-5 rounded-[22px] px-4 py-3.5 lg:mb-0" aria-live="polite" data-testid="txn-summary">
              <FlowCompare inCents={stats.earned} outCents={Math.abs(stats.spent)} currency={netCur} />
            </div>
          )}
        </aside>

        <div className="min-w-0">
      {/* Frosted glass floating search & filter command dock */}
      {(
        <div className="mb-4 rounded-[22px] border border-white/80 bg-card/85 p-2.5 shadow-[var(--shadow-card)] backdrop-blur-xl sm:p-3">
          <div className="flex flex-wrap items-center gap-2">
          <div className="relative min-w-0 flex-1 sm:basis-full">
            <Search className="pointer-events-none absolute left-3.5 top-1/2 size-4 -translate-y-1/2 text-[var(--acc)]/70" />
            <Input type="search" placeholder={L("Search merchants, accounts or banks", "搜索商家、账户或银行")} value={q} onChange={(e) => { setQ(e.target.value); setLimit(60); }} aria-label={L("Search transactions", "搜索交易")} className="h-10 rounded-xl border-transparent bg-[var(--recessed)]/75 pl-10 shadow-none ring-1 ring-border/60 transition-all focus-visible:bg-card focus-visible:ring-2 focus-visible:ring-[var(--acc)]/45" />
          </div>
          <div className="hidden w-full grid-cols-4 gap-2 sm:grid">{selBank}{selAcct}{selCat}{selTf}</div>
          <Button variant="outline" className="h-10 shrink-0 rounded-full px-4 sm:hidden" onClick={() => setFiltersOpen(true)} aria-label={L("Filters", "筛选")}>
            <SlidersHorizontal className="size-4" />{L("Filters", "筛选")}
            {activeFilters > 0 && <span className="ml-0.5 grid size-5 place-items-center rounded-full bg-foreground text-[11px] font-semibold text-background">{activeFilters}</span>}
          </Button>
          {d.transactions.length > 0 && (
            <Button variant="outline" size="icon" className={cn("size-10 shrink-0 rounded-full sm:hidden", calOpen && "border-transparent bg-[var(--tab-active)] text-[var(--acc)] hover:bg-[var(--tab-active)] hover:text-background")}
              onClick={() => setCalOpen(o => !o)} aria-expanded={calOpen} aria-controls="spend-calendar-slot" aria-label={L("Daily spending", "每天花了多少")}>
              <CalendarDays className="size-4" />
            </Button>
          )}
          <Sheet open={filtersOpen} onOpenChange={setFiltersOpen}>
            <SheetContent side="bottom" className="max-h-[85dvh] overflow-y-auto rounded-t-2xl px-5 pb-[calc(1.25rem+env(safe-area-inset-bottom))]">
              <SheetHeader className="px-0"><SheetTitle>{L("Filters", "筛选")}</SheetTitle></SheetHeader>
              <div className="grid gap-3">
                <label className="grid gap-1.5 text-xs text-muted-foreground">{L("Institution", "金融机构")}{selBank}</label>
                <label className="grid gap-1.5 text-xs text-muted-foreground">{L("Category", "类别")}{selCat}</label>
                <label className="grid gap-1.5 text-xs text-muted-foreground">{L("Account", "账户")}{selAcct}</label>
                <label className="grid gap-1.5 text-xs text-muted-foreground">{L("Dates", "时间")}{selTf}</label>
                {reviewFilters}
              </div>
              <div className="mt-5 flex gap-2">
                <Button variant="ghost" className="flex-1 rounded-full" onClick={clearFilters}>{L("Reset", "重置")}</Button>
                <Button className="flex-1 rounded-full" onClick={() => setFiltersOpen(false)}>{zh ? `查看 ${rows.length} 笔` : `Show ${rows.length.toLocaleString()}`}</Button>
              </div>
            </SheetContent>
          </Sheet>
          </div>
        </div>
      )}
      {/* Quick filter chips */}
      <div ref={chipFade.ref} className={cn("-mx-4 mb-3 flex items-center gap-1.5 overflow-x-auto px-4 [scrollbar-width:none] sm:mx-0 sm:px-0 [&::-webkit-scrollbar]:hidden", chipFade.fadeClass)} role="group" aria-label={L("Quick transaction filters", "快速筛选")}>
        {KIND_CHIPS.map((c) => (
          <button
            key={c.id}
            type="button"
            aria-pressed={kind === c.id}
            onClick={() => { setKind(c.id); setLimit(60); }}
            className={cn(
              "h-7 shrink-0 whitespace-nowrap rounded-full px-3 text-xs font-medium transition-colors",
              kind === c.id
                ? cn("obsidian-pill")
                : "border bg-card text-muted-foreground hover:text-foreground",
            )}
          >
            {zh ? c.zh : c.label}
          </button>
        ))}
        {/* preview: clearing filters sits with the filters, not on a line of its own */}
        {filtered && (
          <button type="button" onClick={clearFilters} className="press inline-flex h-7 shrink-0 items-center gap-1 whitespace-nowrap rounded-full px-2.5 text-xs font-medium text-muted-foreground hover:text-foreground">
            <X className="size-3.5" />{L("Clear", "清除")}
          </button>
        )}
      </div>

      <div className="hidden sm:block">{reviewFilters}</div>
      {/* The attention item lands here: confirm the new deposits in one tap instead of one sheet at a time.
          Only in the money-in view, only for members (corrections), and honest about what it does. */}
      {kind === "income" && unreviewed.length > 0 && onEdit && (
        <div className="mb-4 flex flex-wrap items-center gap-x-3 gap-y-2 rounded-2xl border border-border bg-muted px-4 py-3">
          <p className="min-w-0 flex-1 text-sm text-foreground/90">
            {zh
              ? `${unreviewed.length} 笔进账还没确认。银行按自己的方式记账。退款、报销如果被当成收入，能放心花的钱和预留税款都会算多。`
              : `${unreviewed.length} deposit${unreviewed.length !== 1 ? "s are" : " is"} waiting for your answer. Banks file these their own way. If a refund or rebate counts as income, your safe-to-spend and tax set-aside come out too high.`}
          </p>
          <div className="flex items-center gap-2">
            <span className="text-xs text-muted-foreground">{zh ? "逐笔打开可纠正" : "Open any one to correct it"}</span>
            <Button size="sm" className="rounded-full" disabled={confirming} onClick={confirmAllIncome}>
              {confirming ? (zh ? "正在确认…" : "Confirming…") : (zh ? "全部是我的收入" : "They're all income")}
            </Button>
          </div>
        </div>
      )}

      <div className="mb-3 flex items-center justify-between gap-2">
        <span role="status" className="text-sm text-muted-foreground">{zh ? `${rows.length.toLocaleString()} 笔交易` : `${rows.length.toLocaleString()} transaction${rows.length === 1 ? "" : "s"}`}{isMonth(tf) && ` · ${month(tf, false)}`}</span>
        {rows.length > 0 && <LedgerExport rows={rows} d={d} zh={zh} />}
      </div>
      {mixedCurrencies && <p className="mb-4 text-sm text-muted-foreground">{L("Totals are hidden for results in multiple currencies.", "结果包含多种币种，不合并计算总额。")}</p>}
      {rows.length > 0 && !netCur && !mixedCurrencies && <p className="text-sm text-muted-foreground">{L("Currency unknown; totals unavailable.", "币种未知，无法合计。")}</p>}
      <div className={"space-y-5"}>
        {groups.length === 0 && (
          <div className="p-10 text-center text-sm text-muted-foreground">
            <p>{onlyUnreviewed && matches.length ? L("You’ve reviewed every matching transaction.", "符合条件的交易都已核对。") : d.transactions.length ? L("No transactions match.", "没有符合条件的交易。") : L("No transactions yet.", "还没有交易记录。")}</p>
            {d.transactions.length > 0 && filtered && <Button variant="outline" size="sm" className="mt-3 rounded-full" onClick={clearFilters}>{L("Reset filters", "重置筛选")}</Button>}
          </div>
        )}
        {groups.map(([date, ts]) => {
          const firstCur = txnCurrency(ts[0], d);
          const dayCur = ts.every(t => txnCurrency(t, d) === firstCur) ? firstCur : null;
          const dayTotal = dayCur ? ts.reduce((sum, t) => sum + t.amount_cents, 0) : null;
          return (
            <section key={date} id={`day-${date}`} className="scroll-mt-28 lg:scroll-mt-4">
              <h3 className={"sticky top-14 lg:top-[72px] z-10 -mx-1 flex items-baseline justify-between bg-background/90 px-2 py-2 text-xs font-medium text-muted-foreground backdrop-blur transition-[top] duration-300 lg:top-0 [body:has(header[data-hidden])_&]:top-0"}>
                <span className="font-semibold text-foreground">{dayLabel(date)}</span>
                {dayTotal !== null && dayCur && rows[limit]?.date !== date && <span className="tnum normal-case tracking-normal">{dayTotal >= 0 ? "+" : "−"}{money(Math.abs(dayTotal), dayCur, true)}</span>}
              </h3>
              <ul className="surface divide-y divide-border/70 overflow-hidden rounded-[22px]">
                {ts.map((t) => {
                  const neutral = isNeutral(t);
                  const src = sources.get(t.account_id);
                  const acctObj = d.accounts.find((a) => a.id === t.account_id);
                  return (
                    <li key={rowKey(t)} className="transition-colors hover:bg-[var(--recessed)]/55">
                      <button type="button" onClick={(e) => { const row = e.currentTarget; rowEl.current = row; morph(row, () => { review.clearError(); setEditingId(rowKey(t)); }, sheetEl, "open"); }} aria-describedby={`source-${encodeURIComponent(rowKey(t))}`} aria-label={zh ? `打开 ${txnName(t, zh)} 的交易详情` : `Open transaction details for ${txnName(t, zh)}`}
                        className={cn("flex w-full items-center gap-3 rounded-2xl py-3 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring", "px-4 active:bg-muted/60")}>
                        <span data-vt="logo" className="inline-flex shrink-0"><MerchantLogo name={t.display_name || t.merchant || t.name} logo={t.logo} /></span>
                        <span className="min-w-0 flex-1">
                          <span className="block truncate text-sm font-medium"><span data-vt="title">{txnName(t, zh)}</span>{review.enabled && review.reviewed(t) && <Badge variant="outline" className="ml-2">{L("Reviewed", "已核对")}</Badge>}{t.pending && <Badge variant="outline" className="ml-2 h-5 shrink-0 whitespace-nowrap text-[10px]">{L("Pending", "处理中")}</Badge>}</span>
                          <span id={`source-${encodeURIComponent(rowKey(t))}`} className="mt-1 flex flex-wrap items-center gap-1.5 text-xs text-muted-foreground">
                            <AccountBadge name={t.account_name || acctObj?.name || src?.label} bankName={src?.bank?.name} bankLogo={src?.bank?.logo} mask={acctObj?.mask} group={acctObj?.group} compact />
                            <span className="hidden items-center gap-1 sm:inline-flex"><CategoryIcon category={t.category} className="size-3" />{catName(t.category_name, zh)}</span>
                            {(t as Txn & { note?: string }).note ? <span>· {noteText((t as Txn & { note?: string }).note!, zh)}</span> : null}
                            {(t as Txn & { edited?: boolean }).edited ? <span>{L("· edited", "· 已编辑")}</span> : null}
                          </span>
                        </span>
                        <span data-vt="amount" className={cn("figure tnum shrink-0 text-[16px] font-medium", t.amount_cents > 0 && !neutral && "text-positive", neutral && "text-muted-foreground")}>{txnAmount(t,d,zh)}</span>
                      </button>
                    </li>
                  );
                })}
              </ul>
            </section>
          );
        })}
        {rows.length > limit && <div className={"p-1 text-center"}><Button variant="ghost" size="sm" onClick={() => setLimit(limit + 100)}>{L("Show more", "显示更多")}</Button></div>}
      </div>
        </div>
      </div>
      <TxnSheet reviewAction={editing && review.enabled && review.key(editing) && <div className="mt-3 space-y-1 text-left">
        <Button size="sm" variant="outline" disabled={review.busy} onClick={() => review.toggle(editing)}>{review.busy ? L("Saving…", "保存中…") : review.reviewed(editing) ? L("Mark unreviewed", "标为未核对") : L("Mark reviewed", "标为已核对")}</Button>
        {editing.pending && <p className="text-xs text-muted-foreground">{L("When this posts, it will need review again.", "入账后需重新核对。")}</p>}
        {review.failed && <p role="alert" className="text-xs">{L("Couldn’t save the review. Refresh and try again.", "未能保存核对记录，请刷新后重试。")}</p>}
      </div>} t={editing} d={d} onClose={() => morph(sheetEl(), () => { setEditingId(null); onCloseTxn?.(); }, () => rowEl.current?.isConnected ? rowEl.current : null, "close")} onEdit={onEdit} onRule={onRule} onSignUp={onSignUp} onAsk={onAsk}
        onSearch={(text) => { setOnlyUnreviewed(false); setQ(text); setBank(ALL); setCat(ALL); setAcct(ALL); setKind("all"); setTf("all"); setLimit(60); window.scrollTo({ top: 0, behavior: "smooth" }); }} />
    </div>
  );
}
