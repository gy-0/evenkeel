import { useMemo, useState } from "react";
import { Download, Search, SlidersHorizontal, X } from "lucide-react";
import { Sheet, SheetContent, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import type { Overview, Txn } from "@/api";
import { PageHeader } from "@/components/AppShell";
import MerchantLogo from "@/components/MerchantLogo";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { catName, day, money, pretty } from "@/format";
import TxnSheet from "@/components/TxnSheet";
import { useAppLang } from "@/i18n";
import { cn } from "@/lib/utils";
import { merchantName } from "@/lib/zh";
import { useNext } from "@/design";

const ALL = "__all";
type KindFilter = "all" | "spending" | "income" | "large" | "transfers";
type TimeFilter = "all" | "this_month" | "last_month" | "last_90";

const isNeutral = (t: Txn) =>
  t.category === "TRANSFER_IN" || t.category === "TRANSFER_OUT" || t.subcategory === "LOAN_PAYMENTS_CREDIT_CARD_PAYMENT";

function csvCell(v: string): string {
  const safe = /^[=+\-@\t\r]/.test(v) ? `'${v}` : v;
  return `"${safe.replace(/"/g, '""')}"`;
}

function downloadCsv(rows: Txn[], cur: string, asOf: string) {
  const header = ["Date", "Merchant", "Statement", "Category", "Account", "Amount", "Currency"];
  const lines = [
    header.join(","),
    ...rows.map((t) =>
      [
        t.date,
        pretty(t.merchant || t.name),
        t.name,
        t.category_name,
        t.account_name,
        (t.amount_cents / 100).toFixed(2),
        t.currency || cur,
      ]
        .map((c) => csvCell(String(c)))
        .join(","),
    ),
  ];
  const blob = new Blob([lines.join("\n")], { type: "text/csv;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = `plainsight-transactions-${asOf}.csv`;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/** A note Plainsight wrote itself ("Unrecognized · date") reads in the app's language; the user's own notes stay as typed. */
const noteText = (note: string, zh: boolean) => (zh && note.startsWith("Unrecognized") ? note.replace("Unrecognized", "不认识这笔") : note);

function timeRange(tf: TimeFilter, asOf: string): [string | null, string | null] {
  if (tf === "all") return [null, null];
  const [y, m] = asOf.split("-").map(Number);
  if (tf === "this_month") return [`${y}-${String(m).padStart(2, "0")}-01`, asOf];
  if (tf === "last_month") {
    const py = m === 1 ? y - 1 : y;
    const pm = m === 1 ? 12 : m - 1;
    const lastDay = new Date(Date.UTC(y, m - 1, 0)).getUTCDate();
    return [`${py}-${String(pm).padStart(2, "0")}-01`, `${py}-${String(pm).padStart(2, "0")}-${String(lastDay).padStart(2, "0")}`];
  }
  const start = new Date(new Date(asOf + "T00:00:00Z").getTime() - 90 * 864e5).toISOString().slice(0, 10);
  return [start, asOf];
}

const KIND_CHIPS: { id: KindFilter; label: string; zh: string }[] = [
  { id: "all", label: "All", zh: "全部" },
  { id: "spending", label: "Spending", zh: "支出" },
  { id: "income", label: "Income", zh: "收入" },
  { id: "large", label: "$100+", zh: "$100 以上" },
  { id: "transfers", label: "Transfers", zh: "转账" },
];

export default function Activity({ d, initialAccount, initialQuery, initialCategory, initialKind, onEdit, onRule, onSignUp, onAsk }: {
  d: Overview; initialAccount?: string | null; initialQuery?: string | null; initialCategory?: string | null; initialKind?: KindFilter | null;
  onEdit?: (edit: { id: string; category?: string; merchant?: string; note?: string; income?: boolean | null }) => Promise<void>;
  onRule?: (rule: { match: string; category?: string; merchant?: string }) => Promise<void>; onSignUp: (reason?: string) => void; onAsk?: (q: string) => void;
}) {
  const next = useNext();
  const cur = d.currency;
  const zh = useAppLang()[0] === "zh";
  const L = (en: string, cn: string) => (zh ? cn : en);
  const [editing, setEditing] = useState<Txn | null>(null);
  const [q, setQ] = useState(initialQuery ?? "");
  const [cat, setCat] = useState(initialCategory ?? ALL);
  const [acct, setAcct] = useState(initialAccount ?? ALL);
  const [kind, setKind] = useState<KindFilter>(initialKind ?? "all");
  const [tf, setTf] = useState<TimeFilter>("all");
  const [limit, setLimit] = useState(60);
  const [confirming, setConfirming] = useState(false);

  const cats = useMemo(() => Array.from(new Set(d.transactions.map((t) => t.category_name))).sort(), [d]);
  const [startDate, endDate] = useMemo(() => timeRange(tf, d.as_of), [tf, d.as_of]);

  const rows = useMemo(() => {
    const needle = q.trim().toLowerCase();
    return d.transactions.filter((t) => {
      if (cat !== ALL && t.category_name !== cat) return false;
      if (acct !== ALL && t.account_id !== acct) return false;
      if (startDate && t.date < startDate) return false;
      if (endDate && t.date > endDate) return false;
      if (needle && !(t.merchant || t.name).toLowerCase().includes(needle) && !t.name.toLowerCase().includes(needle)) return false;
      const neutral = isNeutral(t);
      if (kind === "spending" && (neutral || t.amount_cents >= 0)) return false;
      if (kind === "income" && (neutral || t.amount_cents <= 0)) return false;
      if (kind === "large" && (neutral || Math.abs(t.amount_cents) < 10_000)) return false;
      if (kind === "transfers" && !neutral) return false;
      return true;
    });
  }, [d, q, cat, acct, kind, startDate, endDate]);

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
    return d.transactions.filter((t) =>
      t.amount_cents >= 2_000 && t.category === "INCOME" && t.income_override === undefined && !t.pending
      && t.date >= cutoff && (t.currency || cur) === cur);
  }, [d, cur]);

  const confirmAllIncome = async () => {
    if (!onEdit || !unreviewed.length) return;
    setConfirming(true);
    try {
      for (const t of unreviewed) await onEdit({ id: t.id, income: true });
    } finally { setConfirming(false); }
  };

  const netCur = acct !== ALL ? d.accounts.find((a) => a.id === acct)?.currency || cur : cur;
  const latestYear = rows[0]?.date.slice(0, 4);
  const filtered = Boolean(q.trim() || cat !== ALL || acct !== ALL || kind !== "all" || tf !== "all");
  const clearFilters = () => { setQ(""); setCat(ALL); setAcct(ALL); setKind("all"); setTf("all"); setLimit(60); };

  const stats = useMemo(() => {
    const matching = rows.filter((t) => (t.currency || cur) === netCur);
    const out = matching.filter((t) => !isNeutral(t) && t.amount_cents < 0);
    const inc = matching.filter((t) => !isNeutral(t) && t.amount_cents > 0);
    const spent = -out.reduce((s, t) => s + t.amount_cents, 0);
    const earned = inc.reduce((s, t) => s + t.amount_cents, 0);
    const avg = out.length ? Math.round(spent / out.length) : 0;
    const net = matching.reduce((s, t) => s + t.amount_cents, 0);
    return { spent, earned, avg, net, outCount: out.length };
  }, [rows, cur, netCur]);

  const selCat = (
        <Select value={cat} onValueChange={(v) => { setCat(v); setLimit(60); }}>
          <SelectTrigger className="h-9 w-full bg-card sm:w-44" aria-label={L("Category", "类别")}><SelectValue /></SelectTrigger>
          <SelectContent><SelectItem value={ALL}>{L("All categories", "全部类别")}</SelectItem>{cats.map((c) => <SelectItem key={c} value={c}>{catName(c, zh)}</SelectItem>)}</SelectContent>
        </Select>
  );
  const selAcct = (
        <Select value={acct} onValueChange={(v) => { setAcct(v); setLimit(60); }}>
          <SelectTrigger className="h-9 w-full bg-card sm:w-48" aria-label={L("Account", "账户")}><SelectValue /></SelectTrigger>
          <SelectContent><SelectItem value={ALL}>{L("All accounts", "全部账户")}</SelectItem>{d.accounts.map((a) => <SelectItem key={a.id} value={a.id}>{a.name}{a.mask ? ` •• ${a.mask}` : ""}</SelectItem>)}</SelectContent>
        </Select>
  );
  const selTf = (
        <Select value={tf} onValueChange={(v) => { setTf(v as TimeFilter); setLimit(60); }}>
          <SelectTrigger className="col-span-2 h-9 w-full bg-card sm:col-span-1 sm:w-36" aria-label={L("Timeframe", "时间范围")}><SelectValue /></SelectTrigger>
          <SelectContent>
            <SelectItem value="all">{L("All dates", "全部时间")}</SelectItem>
            <SelectItem value="this_month">{L("This month", "本月")}</SelectItem>
            <SelectItem value="last_month">{L("Last month", "上个月")}</SelectItem>
            <SelectItem value="last_90">{L("Last 90 days", "最近 90 天")}</SelectItem>
          </SelectContent>
        </Select>
  );
  const [filtersOpen, setFiltersOpen] = useState(false);
  const activeFilters = [cat !== ALL, acct !== ALL, tf !== "all"].filter(Boolean).length;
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
        description={zh
          ? `${rows.length.toLocaleString()} 笔交易${filtered ? ` · 净额 ${stats.net >= 0 ? "+" : "−"}${money(Math.abs(stats.net), netCur)}` : ""}`
          : `${rows.length.toLocaleString()} transactions${filtered ? ` · net ${stats.net >= 0 ? "+" : "−"}${money(Math.abs(stats.net), netCur)}` : ""}`}
        actions={
          <div className="flex items-center gap-2">
            {filtered && !next && (
              <Button variant="ghost" size="sm" onClick={clearFilters}>
                <X className="size-3.5" />{L("Clear filters", "清除筛选")}
              </Button>
            )}
          </div>
        }
      />

      {/* Search + Category + Account + Timeframe */}
      {/* Search and filters: one row; on a phone the filters open in a sheet */}
      {(
        <div className="mb-3 flex items-center gap-2">
          <div className="relative min-w-0 flex-1">
            <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
            <Input type="search" placeholder={L("Search merchants", "搜索商家")} value={q} onChange={(e) => { setQ(e.target.value); setLimit(60); }} aria-label={L("Search transactions", "搜索交易")} className="h-10 rounded-full bg-card pl-9" />
          </div>
          <div className="hidden items-center gap-2 sm:flex">{selCat}{selAcct}{selTf}
            {rows.length > 0 && <Button variant="outline" size="icon" className="size-9 shrink-0 rounded-full" onClick={() => downloadCsv(rows, netCur, d.as_of)} aria-label={L("Export CSV", "导出 CSV")} title={L("Export CSV", "导出 CSV")}><Download className="size-4" /></Button>}
          </div>
          <Button variant="outline" className="h-10 shrink-0 rounded-full px-4 sm:hidden" onClick={() => setFiltersOpen(true)} aria-label={L("Filters", "筛选")}>
            <SlidersHorizontal className="size-4" />{L("Filters", "筛选")}
            {activeFilters > 0 && <span className="ml-0.5 grid size-5 place-items-center rounded-full bg-foreground text-[11px] font-semibold text-background">{activeFilters}</span>}
          </Button>
          <Sheet open={filtersOpen} onOpenChange={setFiltersOpen}>
            <SheetContent side="bottom" className="rounded-t-2xl px-5 pb-[calc(1.25rem+env(safe-area-inset-bottom))]">
              <SheetHeader className="px-0"><SheetTitle>{L("Filters", "筛选")}</SheetTitle></SheetHeader>
              <div className="grid gap-3">
                <label className="grid gap-1.5 text-xs text-muted-foreground">{L("Category", "类别")}{selCat}</label>
                <label className="grid gap-1.5 text-xs text-muted-foreground">{L("Account", "账户")}{selAcct}</label>
                <label className="grid gap-1.5 text-xs text-muted-foreground">{L("Dates", "时间")}{selTf}</label>
              </div>
              <div className="mt-5 flex gap-2">
                <Button variant="ghost" className="flex-1 rounded-full" onClick={() => { setCat(ALL); setAcct(ALL); setTf("all"); }}>{L("Reset", "重置")}</Button>
                {rows.length > 0 && <Button variant="outline" size="icon" className="shrink-0 rounded-full" onClick={() => downloadCsv(rows, netCur, d.as_of)} aria-label={L("Export CSV", "导出 CSV")}><Download className="size-4" /></Button>}
                <Button className="flex-1 rounded-full" onClick={() => setFiltersOpen(false)}>{zh ? `查看 ${rows.length} 笔` : `Show ${rows.length.toLocaleString()}`}</Button>
              </div>
            </SheetContent>
          </Sheet>
        </div>
      )}
      {/* Quick filter chips */}
      <div className="-mx-4 mb-3 flex items-center gap-1.5 overflow-x-auto px-4 [scrollbar-width:none] sm:mx-0 sm:px-0 [&::-webkit-scrollbar]:hidden" role="group" aria-label={L("Quick transaction filters", "快速筛选")}>
        {KIND_CHIPS.map((c) => (
          <button
            key={c.id}
            type="button"
            aria-pressed={kind === c.id}
            onClick={() => { setKind(c.id); setLimit(60); }}
            className={cn(
              "h-7 shrink-0 whitespace-nowrap rounded-full px-3 text-xs font-medium transition-colors",
              kind === c.id
                ? cn("bg-foreground text-background", !next && "dark:bg-emerald-400 dark:text-[#061523]")
                : "border bg-card text-muted-foreground hover:text-foreground",
            )}
          >
            {zh ? c.zh : c.label}
          </button>
        ))}
        {/* preview: clearing filters sits with the filters, not on a line of its own */}
        {next && filtered && (
          <button type="button" onClick={clearFilters} className="press inline-flex h-7 shrink-0 items-center gap-1 whitespace-nowrap rounded-full px-2.5 text-xs font-medium text-muted-foreground hover:text-foreground">
            <X className="size-3.5" />{L("Clear", "清除")}
          </button>
        )}
      </div>

      {/* The attention item lands here: confirm the new deposits in one tap instead of one sheet at a time.
          Only in the money-in view, only for members (corrections), and honest about what it does. */}
      {kind === "income" && unreviewed.length > 0 && onEdit && (
        <div className="mb-4 flex flex-wrap items-center gap-x-3 gap-y-2 rounded-2xl border border-emerald-200 bg-emerald-50/60 px-4 py-3 dark:border-emerald-400/20 dark:bg-emerald-400/5">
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

      {rows.length > 0 && (
        next ? (
        <div className="mb-5 grid grid-cols-3 gap-2" aria-live="polite" data-testid="txn-summary">
          {[[L("Spent", "支出"), money(stats.spent, netCur), "text-foreground", "bg-[var(--negative)]", money(stats.spent, netCur, true)], [L("In", "收入"), `+${money(stats.earned, netCur)}`, "text-[var(--positive)]", "bg-[var(--positive)]", `+${money(stats.earned, netCur, true)}`],
            [L("Net", "净额"), `${stats.net >= 0 ? "+" : "−"}${money(Math.abs(stats.net), netCur)}`, "text-foreground", "bg-foreground/40", `${stats.net >= 0 ? "+" : "−"}${money(Math.abs(stats.net), netCur, true)}`]].map(([k, v, tone, dot, exact]) => (
            <div key={k} className="rounded-2xl bg-card px-3.5 py-3 [box-shadow:var(--shadow-card)]">
              <span className="flex items-center gap-1.5 text-xs text-muted-foreground"><span className={cn("size-1.5 rounded-full", dot)} />{k}</span>
              <b className={cn("tnum mt-1 block truncate text-[15px] font-semibold sm:text-base", tone)} title={exact}><span className="sm:hidden">{v}</span><span className="hidden sm:inline">{exact}</span></b>
            </div>
          ))}
          <span className="col-span-3 px-1 text-xs text-muted-foreground">{zh ? `${rows.length.toLocaleString()} 笔` : `${rows.length.toLocaleString()} transactions`}</span>
        </div>
        ) : (
        <div className="mb-3 flex flex-wrap items-baseline gap-x-5 gap-y-1 rounded-xl bg-muted/60 px-4 py-2.5 text-sm" aria-live="polite" data-testid="txn-summary">
          <span className="text-muted-foreground">{L("Spent", "支出")} <b className="tnum font-semibold text-foreground">{money(stats.spent, netCur, true)}</b></span>
          <span className="text-muted-foreground">{L("In", "收入")} <b className="tnum font-semibold text-emerald-700 dark:text-emerald-400">+{money(stats.earned, netCur, true)}</b></span>
          <span className="text-muted-foreground">{L("Net", "净额")} <b className="tnum font-semibold text-foreground">{stats.net >= 0 ? "+" : "−"}{money(Math.abs(stats.net), netCur, true)}</b></span>
          <span className="ml-auto text-xs text-muted-foreground">{zh ? `${rows.length.toLocaleString()} 笔` : `${rows.length.toLocaleString()} transactions`}</span>
        </div>
        )
      )}
      <div className={next ? "space-y-5" : "border-y"}>
        {groups.length === 0 && (
          <div className="p-10 text-center text-sm text-muted-foreground">
            <p>{L("No transactions match.", "没有符合条件的交易。")}</p>
            {filtered && <Button variant="outline" size="sm" className="mt-3 rounded-full" onClick={clearFilters}>{L("Reset filters", "重置筛选")}</Button>}
          </div>
        )}
        {groups.map(([date, ts]) => {
          const dayCur = ts.every((t) => (t.currency || cur) === (ts[0].currency || cur)) ? ts[0].currency || cur : null;
          const dayTotal = dayCur ? ts.reduce((sum, t) => sum + t.amount_cents, 0) : null;
          return (
            <section key={date} className={next ? undefined : "border-t first:border-t-0"}>
              <h3 className={next
                ? "sticky top-14 z-10 -mx-1 flex items-baseline justify-between bg-background/90 px-2 py-2 text-xs font-medium text-muted-foreground backdrop-blur transition-[top] duration-300 lg:top-0 [body:has(header[data-hidden])_&]:top-0"
                : "sticky top-14 z-10 flex items-baseline justify-between border-b bg-background/95 py-2 text-xs font-medium text-muted-foreground backdrop-blur lg:top-0"}>
                <span className="font-semibold text-foreground">{dayLabel(date)}</span>
                {dayTotal !== null && dayCur && <span className="tnum normal-case tracking-normal">{dayTotal >= 0 ? "+" : "−"}{money(Math.abs(dayTotal), dayCur, true)}</span>}
              </h3>
              <ul className={next ? "divide-y divide-border/60 overflow-hidden rounded-2xl bg-card [box-shadow:var(--shadow-card)]" : "divide-y divide-border/70"}>
                {ts.map((t) => {
                  const neutral = isNeutral(t);
                  return (
                    <li key={t.id} className="transition-colors hover:bg-muted/40">
                      <button type="button" onClick={() => setEditing(t)} aria-label={zh ? `打开 ${merchantName(t.merchant || t.name, zh)} 的交易详情` : `Open transaction details for ${pretty(t.merchant || t.name)}`}
                        className={cn("flex w-full items-center gap-3 py-3 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring", next ? "px-4 active:bg-muted/60" : "px-1")}>
                        <MerchantLogo name={t.merchant || t.name} logo={t.logo} />
                        <span className="min-w-0 flex-1">
                          <span className="block truncate text-sm font-medium">{merchantName(t.merchant || t.name, zh)}{t.pending && <Badge variant="outline" className="ml-2 h-5 shrink-0 whitespace-nowrap text-[10px]">{L("Pending", "处理中")}</Badge>}</span>
                          <span className="block truncate text-xs text-muted-foreground">{catName(t.category_name, zh)} · {t.account_name}{(t as Txn & { note?: string }).note ? ` · ${noteText((t as Txn & { note?: string }).note!, zh)}` : ""}{(t as Txn & { edited?: boolean }).edited ? L(" · edited", " · 已编辑") : ""}</span>
                        </span>
                        <span className={cn("tnum shrink-0 text-sm font-medium", t.amount_cents > 0 && !neutral && "text-emerald-700 dark:text-emerald-400", neutral && "text-muted-foreground",
                          next && "font-semibold", next && t.amount_cents > 0 && !neutral && "rounded-md bg-emerald-500/10 px-1.5 py-0.5")}>{t.amount_cents > 0 ? "+" : "−"}{money(Math.abs(t.amount_cents), t.currency || cur, true)}</span>
                      </button>
                    </li>
                  );
                })}
              </ul>
            </section>
          );
        })}
        {rows.length > limit && <div className={next ? "p-1 text-center" : "border-t p-3 text-center"}><Button variant="ghost" size="sm" onClick={() => setLimit(limit + 100)}>{L("Show more", "显示更多")}</Button></div>}
      </div>
      <TxnSheet t={editing} d={d} onClose={() => setEditing(null)} onEdit={onEdit} onRule={onRule} onSignUp={onSignUp} onAsk={onAsk}
        onSearch={(text) => { setQ(text); setCat(ALL); setAcct(ALL); setKind("all"); setTf("all"); setLimit(60); window.scrollTo({ top: 0, behavior: "smooth" }); }} />
    </div>
  );
}
