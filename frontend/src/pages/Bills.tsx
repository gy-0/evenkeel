import { txnCurrency } from "@/lib/balanceCoverage";
import { downloadBillCalendar } from "@/lib/billCalendar";
import { BRAND } from "@/brand";
import { useEffect, useMemo, useRef, useState } from "react";
import { ArrowUpRight, CalendarDays, Check, EllipsisVertical, EyeOff, Phone, RotateCcw, Scissors, Search, TrendingUp, X } from "lucide-react";
import type { Overview, Recurring } from "@/api";
import { PageHeader } from "@/components/AppShell";
import MerchantLogo from "@/components/MerchantLogo";
import { Odometer } from "@/components/motion";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { catName, compact, day, money } from "@/format";
import { useLang } from "@/i18n";
import { cn } from "@/lib/utils";
import { cadenceName, manageLabel, recurringName, tipText } from "@/lib/zh";

const key = (r: Recurring) => `${r.account_id}|${r.merchant}`;
const merchantKey = (name: string) => name.toLowerCase().replace(/[^a-z ]/g, " ").replace(/\b(inc|llc|ltd|pmt|payment|autopay|subscription|purchase|pos|debit|pre auth|online)\b/g, " ").split(/\s+/).filter(Boolean).slice(0, 3).join(" ");

export default function Bills({ d, hidden, onToggle, initialOpenKey, onCloseOpen }: {
  d: Overview; hidden: string[]; onToggle: (k: string) => void; initialOpenKey?: string | null; onCloseOpen?: () => void;
}) {
  const cur = d.currency;
  const { zh, L } = useLang();
  const shown = d.recurring.filter((r) => !hidden.includes(key(r)));
  const ignored = d.recurring.filter((r) => hidden.includes(key(r)));
  const bills = shown.filter((r) => r.kind !== "subscription");
  const subs = shown.filter((r) => r.kind === "subscription");
  const monthly = (rs: Recurring[]) => rs.reduce((s, r) => s + r.monthly_cents, 0);
  const upcoming = d.upcoming.filter((r) => !hidden.includes(key(r)));
  const [tab, setTab] = useState(bills.length ? "bills" : "subs");
  const [openKey, setOpenKey] = useState<string | null>(initialOpenKey ?? null);
  const [trimKeys, setTrimKeys] = useState<string[]>([]);
  const toggleTrim = (k: string) => setTrimKeys((prev) => (prev.includes(k) ? prev.filter((x) => x !== k) : [...prev, k]));
  const trimmed = subs.filter((r) => trimKeys.includes(key(r)));
  const trimMonthly = monthly(trimmed);
  useEffect(() => {
    if (initialOpenKey) {
      setOpenKey(initialOpenKey);
      const match = d.recurring.find((r) => key(r) === initialOpenKey);
      if (match) setTab(hidden.includes(initialOpenKey) ? "ignored" : match.kind === "subscription" ? "subs" : "bills");
    }
  }, [initialOpenKey, d.recurring, hidden]);
  useEffect(() => {
    if (tab === "ignored" && ignored.length === 0) setTab(bills.length ? "bills" : "subs");
  }, [tab, ignored.length, bills.length]);
  const open = d.recurring.find((r) => key(r) === openKey);
  return (
    <div>
      <PageHeader title={L("Recurring", "账单与订阅")} description={L("Bills and subscriptions, spotted in charges that repeat on a steady rhythm.", "从按固定节奏重复出现的扣款里，找出你的账单和订阅。")} />
      <div className="mb-6 grid grid-cols-1 gap-3.5 sm:grid-cols-3">
        <Summary label={L("Bills", "账单")} value={money(monthly(bills), cur)} suffix={L("/mo", "/月")} note={zh ? `${bills.length} 项固定支出` : `${bills.length} recurring ${bills.length === 1 ? "payment" : "payments"}`} />
        <Summary label={L("Subscriptions", "订阅")} value={money(monthly(subs), cur)} suffix={L("/mo", "/月")} note={zh ? `一年 ${money(monthly(subs) * 12, cur)}` : `${money(monthly(subs) * 12, cur)} a year`} />
        <Summary label={L("Due, 30 days", "30 天内到期")} value={money(upcoming.reduce((s, r) => s + r.amount_cents, 0), cur)} note={zh ? `${upcoming.length} 笔` : `${upcoming.length} ${upcoming.length === 1 ? "payment" : "payments"}`} />
      </div>
      <div className="lg:grid lg:grid-cols-[380px_minmax(0,1fr)] lg:items-start lg:gap-7">
        <aside className="lg:sticky lg:top-20 lg:space-y-4">
          {upcoming.length > 0 && <BillCalendar asOf={d.as_of} upcoming={upcoming} cur={cur} zh={zh} forecast={d.forecast} onOpen={(r) => setOpenKey(key(r))} />}
          {trimmed.length > 0 && (
            <div className="mb-5 rounded-[24px] bg-ink p-5 text-white shadow-[var(--shadow-float)] lg:mb-0" role="status" aria-live="polite">
              <p className="text-xs font-medium text-white/65">
                {zh ? `模拟取消 · ${trimmed.length} 项订阅` : `What-if savings · ${trimmed.length} ${trimmed.length === 1 ? "subscription" : "subscriptions"}`}
              </p>
              <p className="mt-2 flex items-baseline gap-2">
                <span className="figure text-[40px] leading-none text-white"><Odometer value={money(trimMonthly * 12, cur)} /></span>
                <span className="text-xs text-white/70">{zh ? "/ 年" : "/ yr"}</span>
              </p>
              <p className="mt-1 text-xs text-white/70">{zh ? `每月省下 ${money(trimMonthly, cur, true)}` : `${money(trimMonthly, cur, true)} saved every month`}</p>
              <div className="mt-4 flex flex-wrap items-center gap-2">
                {trimmed[0]?.merchant_info?.manage_url && (
                  <Button asChild size="sm" className="rounded-full bg-card text-foreground hover:bg-card/90">
                    <a href={trimmed[0].merchant_info.manage_url} target="_blank" rel="noopener noreferrer">
                      {zh ? `打开 ${recurringName(trimmed[0], zh)}` : `Open ${recurringName(trimmed[0], zh)}`} <ArrowUpRight />
                    </a>
                  </Button>
                )}
                <Button size="sm" variant="ghost" className="rounded-full text-white/75 hover:bg-white/10 hover:text-white" onClick={() => setTrimKeys([])}>
                  <X className="size-3.5" />{L("Clear", "清除")}
                </Button>
              </div>
            </div>
          )}
        </aside>
        <div className="min-w-0">
      {d.recurring.length === 0 ? (
        <Card><CardContent className="py-10 text-center text-sm text-muted-foreground">{L(`No repeating payments yet. Once a charge repeats at a steady rhythm — three times for monthly bills, twice a year apart for yearly ones — it lands here.`, `还没有重复扣款。一旦有扣款按固定节奏重复出现（月付账单 3 笔，年付的相隔一年 2 笔），就会在这里列出。`)}</CardContent></Card>
      ) : (
        <Tabs value={tab} onValueChange={setTab}>
          <TabsList>
            <TabsTrigger value="bills" className="whitespace-nowrap">{L("Bills", "账单")} <span className="ml-1 text-muted-foreground">{bills.length}</span></TabsTrigger>
            <TabsTrigger value="subs" className="whitespace-nowrap">{L("Subscriptions", "订阅")} <span className="ml-1 text-muted-foreground">{subs.length}</span></TabsTrigger>
            {ignored.length > 0 && <TabsTrigger value="ignored" className="whitespace-nowrap">{L("Ignored", "已忽略")} <span className="ml-1 text-muted-foreground">{ignored.length}</span></TabsTrigger>}
          </TabsList>
          <TabsContent value="bills"><List rows={bills} cur={cur} zh={zh} onToggle={onToggle} onOpen={(r) => setOpenKey(key(r))} empty={L("No bills yet.", "还没有账单。")} /></TabsContent>
          <TabsContent value="subs">
            {subs.length > 0 && (
              <p className="mb-3 flex items-center gap-2 text-xs text-muted-foreground">
                <Scissors className="size-3.5 text-[var(--acc)]" />
                {L("Check any subscription to simulate what cancelling it saves over a year.", "勾选任意订阅，看看取消它一年能省多少。")}
              </p>
            )}
            <List rows={subs} cur={cur} zh={zh} onToggle={onToggle} onOpen={(r) => setOpenKey(key(r))} trimKeys={trimKeys} onToggleTrim={toggleTrim} empty={L("No subscriptions yet.", "还没有订阅。")} />
            {subs.length > 0 && <p className="mt-3 text-xs text-muted-foreground">{L(`${BRAND} can't cancel these for you, and never moves money. It shows what you pay and when.`, `${BRAND} 不能替你取消订阅，也从不动你的钱。它只告诉你付了什么、什么时候付。`)}</p>}
          </TabsContent>
          <TabsContent value="ignored"><List rows={ignored} cur={cur} zh={zh} onToggle={onToggle} onOpen={(r) => setOpenKey(key(r))} ignored empty={L("Nothing ignored. Ignoring a bill or subscription moves it here.", "没有忽略的项目。在账单或订阅上选「忽略」，就会移到这里。")} /></TabsContent>
        </Tabs>
      )}
        </div>
      </div>
      <p className="mt-6 text-xs text-muted-foreground">{L("Dates and amounts are predicted from past charges, not bills from the provider. Variable amounts (~) use the average of the last three charges.", "日期和金额是根据过去的扣款推算的，不是商家发来的账单。金额不固定的（标 ~）取最近三次扣款的平均值。")}</p>
      <RecurringSheet r={open} d={d} zh={zh} ignored={!!open && hidden.includes(key(open))} onClose={() => { setOpenKey(null); onCloseOpen?.(); }} onToggle={(k) => { onToggle(k); setOpenKey(null); onCloseOpen?.(); }} />
    </div>
  );
}

function BillCalendar({ asOf, upcoming, cur, zh, forecast, onOpen }: { asOf: string; upcoming: Recurring[]; cur: string; zh: boolean; forecast?: Overview["forecast"]; onOpen: (r: Recurring) => void }) {
  const days = useMemo(() => {
    const start = new Date(asOf + "T00:00:00Z");
    const byDate = new Map<string, Recurring[]>();
    for (const r of upcoming) {
      const list = byDate.get(r.next_date) ?? [];
      list.push(r);
      byDate.set(r.next_date, list);
    }
    return Array.from({ length: 30 }, (_, i) => {
      const dt = new Date(start.getTime() + i * 864e5);
      const iso = dt.toISOString().slice(0, 10);
      const items = byDate.get(iso) ?? [];
      return { iso, dayNum: dt.getUTCDate(), items, total: items.reduce((s, r) => s + r.amount_cents, 0) };
    });
  }, [asOf, upcoming]);
  // A day the forecast dips under the safe line is a day the money spoken for exceeds what's there:
  // the bill bar that lands on it earns the warning colour, so the risk reads where it happens (audit item 6).
  const safeLine = forecast?.safe_cents ?? null;
  const riskDates = useMemo(() => {
    const set = new Set<string>();
    if (safeLine !== null && safeLine !== undefined) {
      for (const fd of forecast?.days ?? []) if (fd.cents < safeLine) set.add(fd.date);
    }
    return set;
  }, [forecast, safeLine]);
  // Bar heights follow a sqrt scale: rent must tower, but a $7 charge must stay visible.
  const peak = Math.max(1, ...days.map((d) => d.total));
  const [picked, setPicked] = useState<string | null>(() => days.find((x) => x.items.length > 0)?.iso ?? null);
  const selected = days.find((x) => x.iso === picked && x.items.length > 0) ?? days.find((x) => x.items.length > 0) ?? null;

  return (
    <section aria-label={zh ? "未来 30 天账单日历" : "Next 30 days bill calendar"} className="mb-7 rounded-2xl border bg-card p-4 sm:p-5">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <p className="flex items-center gap-1.5 text-xs font-medium text-muted-foreground">
          <CalendarDays className="size-3.5" />{zh ? "未来 30 天一览" : "Next 30 days at a glance"}
        </p>
        {selected && (
          <p className="tnum text-xs text-muted-foreground">
            <span className="font-medium text-foreground">{day(selected.iso, false)}</span> · {money(selected.total, cur, true)} {zh ? `（${selected.items.length} 笔）` : `(${selected.items.length} ${selected.items.length === 1 ? "charge" : "charges"})`}
          </p>
        )}
      </div>
      <div className="grid grid-cols-10 gap-1 sm:grid-cols-15">
        {days.map((d) => {
          const has = d.items.length > 0;
          const active = selected?.iso === d.iso;
          const heavy = d.total >= 20_000;
          return (
            <button
              key={d.iso}
              type="button"
              disabled={!has}
              onClick={() => has && setPicked(d.iso)}
              title={has ? `${day(d.iso, false)}: ${money(d.total, cur, true)}` : day(d.iso, false)}
              className={cn(
                "flex h-12 flex-col items-center justify-center rounded-[10px] border text-xs transition-colors",
                !has && "border-transparent bg-transparent text-[var(--ink-3)]",
                has && !active && cn("border-transparent bg-[var(--recessed)] text-foreground hover:bg-[var(--tab-active)]", "font-medium"),
                active && "border-transparent bg-[var(--acc)] font-medium text-white",
              )}
            >
              <span className="tnum leading-none">{d.dayNum}</span>
              {has && (
                <span className="mt-1 flex h-4 w-full items-end justify-center">
                  <span
                    aria-hidden="true"
                    className={cn("w-1 rounded-[1px]", active ? "bg-white" : riskDates.has(d.iso) ? "bg-[var(--warning)]" : heavy ? "bg-[var(--acc)]" : "bg-[var(--acc)]/45")}
                    style={{ height: `${Math.max(3, Math.round(Math.sqrt(d.total / peak) * 16))}px` }}
                  />
                </span>
              )}
              {has && d.total >= 20_000 && (
                <span className={cn("tnum mt-0.5 text-[9px] leading-none", active ? "text-white/80" : "text-muted-foreground")}>{compact(d.total, cur)}</span>
              )}
            </button>
          );
        })}
      </div>
      {selected && (
        <ul className="mt-3 flex flex-wrap gap-2 border-t pt-3">
          {selected.items.map((r) => (
            <li key={key(r)}>
              <button type="button" onClick={() => !r.assumed && onOpen(r)} disabled={!!r.assumed}
                title={r.assumed ? (zh ? "按单次扣款保守估计，重复出现后会变成准确规律" : "Estimated from a single charge until it repeats") : undefined}
                className={cn("flex items-center gap-2 whitespace-nowrap rounded-full border bg-background py-1 pl-1.5 pr-3 text-xs transition-colors",
                  r.assumed ? "cursor-default border-dashed opacity-75" : "hover:border-foreground/30 hover:bg-muted/50")}>
                <MerchantLogo name={r.display_name || r.merchant} logo={r.logo} size="sm" className="size-5" />
                <span className="font-medium">{recurringName(r, zh)}</span>
                <span className="tnum text-muted-foreground">{money(r.amount_cents, cur, true)}{r.assumed ? "*" : ""}</span>
              </button>
            </li>
          ))}
        </ul>
      )}
      {selected && <div className="mt-4 flex flex-wrap items-center justify-between gap-3 border-t pt-4">
        <p className="max-w-md text-xs leading-relaxed text-muted-foreground">{zh ? "只导出预计扣款日期，不含商家或金额。导出后不会自动更新。" : "Only predicted dates, no merchant names or amounts. The calendar file won’t update itself afterwards."}</p>
        <Button variant="outline" size="sm" onClick={() => downloadBillCalendar(days.filter(d => d.items.length).map(d => d.iso), zh)}><CalendarDays />{zh ? "导出账单日期" : "Export bill dates"}</Button>
      </div>}
    </section>
  );
}

/** An inline compound metric: the value at 20px, its unit an 11px muted suffix, so "/mo" never pushes the figure off a phone. */
function Summary({ label, value, suffix, note }: { label: string; value: string; suffix?: string; note: string }) {
  return (
    <div className="surface min-w-0 rounded-[22px] px-5 py-4">
      <p className="text-xs font-medium text-muted-foreground">{label}{suffix && <span className="sm:hidden"> {suffix}</span>}</p>
      <p className="figure tnum mt-1.5 whitespace-nowrap text-[24px] leading-none sm:text-[30px]">{value}{suffix && <span className="ml-1 hidden font-sans text-xs font-normal tracking-normal text-muted-foreground sm:inline">{suffix}</span>}</p>
      <p className="mt-1.5 line-clamp-2 text-xs text-muted-foreground">{note}</p>
    </div>
  );
}

function List({ rows, cur, zh, onToggle, onOpen, ignored, empty, trimKeys, onToggleTrim }: {
  rows: Recurring[]; cur: string; zh: boolean; onToggle: (k: string) => void; onOpen: (r: Recurring) => void; ignored?: boolean; empty: string;
  trimKeys?: string[]; onToggleTrim?: (k: string) => void;
}) {
  const pending = useRef<string | null>(null);
  if (!rows.length) return <Card><CardContent className="py-8 text-center text-sm text-muted-foreground">{empty}</CardContent></Card>;
  return (
    <ul className="grid grid-cols-1 gap-3.5 md:grid-cols-2">
      {rows.map((r) => {
        const rk = key(r);
        const trimmed = !!trimKeys?.includes(rk);
        return (
        <li key={rk} className={cn("surface group flex flex-col justify-between gap-3 rounded-[22px] p-4 transition-colors motion-reduce:transition-none duration-200 hover:-translate-y-0.5 hover:shadow-[var(--shadow-raise)]", trimmed && "ring-2 ring-[var(--acc)] bg-[var(--acc-soft)]/50")}>
          <div className="flex items-start gap-2.5">
            {onToggleTrim && (
              <button
                type="button"
                role="checkbox"
                aria-checked={trimmed}
                aria-label={zh ? `模拟取消 ${recurringName(r, zh)}` : `Simulate cancelling ${recurringName(r, zh)}`}
                onClick={() => onToggleTrim(rk)}
                className={cn(
                  "relative mt-1 flex size-6 shrink-0 items-center justify-center rounded-lg border transition-colors before:absolute before:-inset-2 before:content-['']",
                  trimmed
                    ? "border-transparent bg-[var(--acc)] text-white"
                    : "border-input bg-background hover:border-[var(--acc)]",
                )}
              >
                {trimmed && <Check className="size-3.5" strokeWidth={2.5} />}
              </button>
            )}
            <button type="button" onClick={() => onOpen(r)} aria-label={zh ? `打开 ${recurringName(r, zh)} 的详情` : `Open details for ${recurringName(r, zh)}`}
              className="flex min-w-0 flex-1 items-center gap-3 rounded-lg text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
              <MerchantLogo name={r.display_name || r.merchant} logo={r.logo} className="ring-1 ring-border/50" />
              <span className="min-w-0 flex-1">
                <span className={cn("flex flex-wrap items-center gap-1.5 text-[15px] font-semibold tracking-[-0.015em]", trimmed && "line-through opacity-60")}>
                  <span className="truncate">{recurringName(r, zh)}</span>
                  {r.price_change && !ignored && (
                    <Badge variant="secondary" className="shrink-0 gap-1 whitespace-nowrap bg-amber-500/15 text-[10.5px] text-amber-700"><TrendingUp className="size-3" />{zh ? `原价 ${money(r.price_change.from_cents, cur, true)}` : `Up from ${money(r.price_change.from_cents, cur, true)}`}</Badge>
                  )}
                </span>
                <span className="mt-0.5 block truncate text-xs capitalize text-muted-foreground">
                  {cadenceName(r.cadence, zh)} · {ignored ? (zh ? `上次 ${day(r.last_date, false)}` : `last ${day(r.last_date, false)}`) : (zh ? `下次 ${day(r.next_date, false)}` : `next ${day(r.next_date, false)}`)}
                </span>
              </span>
            </button>
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button variant="ghost" size="icon-sm" className="-mr-1 -mt-1 text-muted-foreground" aria-label={zh ? `${recurringName(r, zh)} 的选项` : `Options for ${recurringName(r, zh)}`}><EllipsisVertical /></Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end" onCloseAutoFocus={(e) => { if (pending.current === key(r)) { e.preventDefault(); pending.current = null; onToggle(key(r)); } }}>
                {!ignored && r.merchant_info?.manage_url && <DropdownMenuItem asChild><a href={r.merchant_info.manage_url} target="_blank" rel="noopener noreferrer"><ArrowUpRight />{manageLabel(r.merchant_info.manage_label, zh, { en: "Manage", zh: "管理" })}</a></DropdownMenuItem>}
                {!ignored && !r.merchant_info?.manage_url && r.merchant_info?.search_url && <DropdownMenuItem asChild><a href={r.merchant_info.search_url} target="_blank" rel="noopener noreferrer"><Search />{zh ? "怎么取消" : "How to cancel"}</a></DropdownMenuItem>}
                {!ignored && r.merchant_info?.phone && <DropdownMenuItem asChild><a href={`tel:${r.merchant_info.phone.replace(/[^\d+]/g, "")}`}><Phone />{zh ? `致电 ${r.merchant_info.phone}` : `Call ${r.merchant_info.phone}`}</a></DropdownMenuItem>}
                {ignored
                  ? <DropdownMenuItem onSelect={() => { pending.current = key(r); }}><RotateCcw />{zh ? "重新计入" : "Count it again"}</DropdownMenuItem>
                  : <DropdownMenuItem onSelect={() => { pending.current = key(r); }}><EyeOff />{zh ? "这不是固定扣款" : "Not a recurring charge"}</DropdownMenuItem>}
              </DropdownMenuContent>
            </DropdownMenu>
          </div>
          <div className="flex items-end justify-between gap-2 border-t border-border/50 pt-3">
            <div>
              <p className="figure tnum text-[22px] leading-none">{r.variable ? "~" : ""}{money(r.amount_cents, cur, true)}</p>
              <p className="mt-1 text-[11px] text-muted-foreground">
                {r.cadence !== "monthly" ? `${money(r.monthly_cents, cur)}${zh ? "/月 · " : "/mo · "}` : ""}{catName(r.category_name, zh)}
              </p>
            </div>
            {!ignored && r.merchant_info?.manage_url && (
              <Button asChild variant="outline" size="sm" className="h-7 shrink-0 whitespace-nowrap rounded-full px-3 text-xs">
                <a href={r.merchant_info.manage_url} target="_blank" rel="noopener noreferrer"
                  aria-label={zh ? `在 ${recurringName(r, zh)} ${manageLabel(r.merchant_info.manage_label, zh, { en: "Manage", zh: "管理" })}` : `${r.merchant_info.manage_label ?? "Manage"} at ${recurringName(r, zh)}`}>
                  {manageLabel(r.merchant_info.manage_label, zh, r.kind === "subscription" ? { en: "Manage", zh: "管理" } : { en: "Account", zh: "账户" })}<ArrowUpRight />
                </a>
              </Button>
            )}
          </div>
        </li>
        );
      })}
    </ul>
  );
}

function RecurringSheet({ r, d, zh, ignored, onClose, onToggle }: { r: Recurring | undefined; d: Overview; zh: boolean; ignored: boolean; onClose: () => void; onToggle: (k: string) => void }) {
  const cur = d.currency;
  const account = r ? d.accounts.find((a) => a.id === r.account_id) : undefined;
  const wanted = r ? merchantKey(r.merchant) : "";
  const recent = r ? d.transactions
    .filter((t) => t.amount_cents < 0 && t.account_id === r.account_id && merchantKey(t.merchant || t.name) === wanted)
    .sort((a, b) => b.date.localeCompare(a.date))
    .slice(0, 5) : [];
  const L = (en: string, cn: string) => (zh ? cn : en);
  const tip = tipText(r?.merchant_info?.tip, zh);
  const rise = r?.price_change ? Math.round(((r.price_change.to_cents - r.price_change.from_cents) / r.price_change.from_cents) * 100) : 0;
  return (
    <Sheet open={!!r} onOpenChange={(o) => !o && onClose()}>
      <SheetContent className="w-full gap-0 overflow-y-auto p-0 sm:max-w-md">
        {r && (
          <>
            <SheetHeader className="border-b px-6 pb-6 pt-7">
              <div className="flex items-center gap-3">
                <MerchantLogo name={r.display_name || r.merchant} logo={r.logo} size="lg" />
                <div className="min-w-0">
                  <SheetTitle className="truncate text-left text-lg">{recurringName(r, zh)}</SheetTitle>
                  <SheetDescription className="text-left capitalize">{cadenceName(r.cadence, zh)} · {account?.name ?? catName(r.category_name, zh)}</SheetDescription>
                </div>
              </div>
              <p className="hero-metric mt-5">{r.variable ? "~" : ""}{money(r.amount_cents, cur, true)}</p>
              <p className="mt-2 text-sm text-muted-foreground">{zh ? `每次扣款 · 按现在的节奏一年 ${money(r.monthly_cents * 12, cur, true)}` : `per charge · ${money(r.monthly_cents * 12, cur, true)} a year at the current rhythm`}</p>
              <div className="mt-3 flex flex-wrap gap-1.5">
                <Badge variant="secondary" className="shrink-0 whitespace-nowrap">{r.kind === "subscription" ? L("Subscription", "订阅") : r.kind === "tax" ? L("Estimated tax", "预缴税") : L("Bill", "账单")}</Badge>
                {r.variable && <Badge variant="outline" className="shrink-0 whitespace-nowrap">{L("Variable amount", "金额不固定")}</Badge>}
                {ignored && <Badge variant="outline" className="shrink-0 whitespace-nowrap">{L("Ignored", "已忽略")}</Badge>}
              </div>
            </SheetHeader>

            <div className="space-y-7 px-6 py-6">
              <section className="grid grid-cols-3 gap-2">
                {[[L("Next", "下次"), day(r.next_date, false)], [L("Monthly", "每月"), money(r.monthly_cents, cur, true)], [L("Yearly", "每年"), money(r.monthly_cents * 12, cur, true)]].map(([label, value]) => (
                  <div key={label} className="rounded-xl bg-muted/60 px-3 py-2.5">
                    <p className="text-[11px] text-muted-foreground">{label}</p>
                    <p className="figure mt-1 truncate text-[21px]">{value}</p>
                  </div>
                ))}
              </section>

              {r.price_change && (
                <section className="rounded-2xl bg-muted p-4">
                  <p className="flex items-center gap-2 text-sm font-medium"><TrendingUp className="size-4 text-warning" />{L("Price rise", "涨价了")}</p>
                  <p className="mt-2 text-sm leading-relaxed text-foreground/80">
                    {zh
                      ? `${day(r.price_change.date, false)}从 ${money(r.price_change.from_cents, cur, true)} 涨到 ${money(r.price_change.to_cents, cur, true)}${rise > 0 ? `，涨了 ${rise}%` : ""}。`
                      : `${money(r.price_change.from_cents, cur, true)} → ${money(r.price_change.to_cents, cur, true)} on ${day(r.price_change.date, false)}${rise > 0 ? `, up ${rise}%` : ""}.`}
                  </p>
                </section>
              )}

              <section>
                <p className="mb-2 text-xs font-medium text-muted-foreground">{L("Actions", "可以做什么")}</p>
                <div className="space-y-2">
                  {r.merchant_info?.manage_url && (
                    <Button asChild className="w-full">
                      <a href={r.merchant_info.manage_url} target="_blank" rel="noopener noreferrer">{manageLabel(r.merchant_info.manage_label, zh, { en: "Manage", zh: "管理" })}<ArrowUpRight /></a>
                    </Button>
                  )}
                  {!r.merchant_info?.manage_url && r.merchant_info?.search_url && (
                    <Button asChild variant="outline" className="w-full">
                      <a href={r.merchant_info.search_url} target="_blank" rel="noopener noreferrer"><Search />{L("How to cancel", "怎么取消")}</a>
                    </Button>
                  )}
                  {r.merchant_info?.phone && (
                    <Button asChild variant="outline" className="w-full">
                      <a href={`tel:${r.merchant_info.phone.replace(/[^\d+]/g, "")}`}><Phone />{zh ? `致电 ${r.merchant_info.phone}` : `Call ${r.merchant_info.phone}`}</a>
                    </Button>
                  )}
                  <Button variant="ghost" className="w-full" onClick={() => onToggle(key(r))}>
                    {ignored ? <><RotateCcw />{L("Count it again", "重新计入")}</> : <><EyeOff />{L("Not a recurring charge", "这不是固定扣款")}</>}
                  </Button>
                </div>
                {tip && <p className="mt-3 text-xs leading-relaxed text-muted-foreground">{tip}</p>}
              </section>

              <section>
                <p className="mb-2 text-xs font-medium text-muted-foreground">{L(`Why ${BRAND} counts it`, "为什么算作固定扣款")}</p>
                <p className="text-sm leading-relaxed">
                  {zh
                    ? `一共出现过 ${r.count} 次，最近一次是${day(r.last_date, false)}。扣款节奏是“${cadenceName(r.cadence, zh)}”，所以下一次预计在${day(r.next_date, false)}。${r.variable ? "金额不固定，所以每月金额取最近三次扣款的平均值。" : "每月金额按这个节奏下最近一次扣款计算。"}`
                    : <>Seen {r.count} times, most recently {day(r.last_date, false)}. The charges repeat {r.cadence}, so the next one is expected {day(r.next_date, false)}.
                      {r.variable ? " The amount varies, so the monthly figure uses the average of the last three charges." : " The monthly figure uses the latest charge at this rhythm."}</>}
                </p>
                <p className="mt-2 text-xs leading-relaxed text-muted-foreground">{L("This is a prediction from your transactions, not a bill sent by the provider.", "这是根据你的交易推算的，不是商家发来的账单。")}</p>
              </section>

              {recent.length > 0 && (
                <section>
                  <p className="mb-2 text-xs font-medium text-muted-foreground">{L("Recent charges", "最近的扣款")}</p>
                  <ul className="divide-y border-y">
                    {recent.map((t) => (
                      <li key={t.id} className="flex items-center justify-between gap-3 py-2.5 text-sm">
                        <span className="text-muted-foreground">{day(t.date, false)}</span>
                        <span className="tnum font-medium">{money(-t.amount_cents, txnCurrency(t,d), true)}</span>
                      </li>
                    ))}
                  </ul>
                </section>
              )}

            </div>
          </>
        )}
      </SheetContent>
    </Sheet>
  );
}
