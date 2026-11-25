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
import { day, money, pretty } from "@/format";
import { cn } from "@/lib/utils";

const key = (r: Recurring) => `${r.account_id}|${r.merchant}`;
const merchantKey = (name: string) => name.toLowerCase().replace(/[^a-z ]/g, " ").replace(/\b(inc|llc|ltd|pmt|payment|autopay|subscription|purchase|pos|debit|pre auth|online)\b/g, " ").split(/\s+/).filter(Boolean).slice(0, 3).join(" ");

export default function Bills({ d, hidden, onToggle, initialOpenKey, onCloseOpen }: {
  d: Overview; hidden: string[]; onToggle: (k: string) => void; initialOpenKey?: string | null; onCloseOpen?: () => void;
}) {
  const cur = d.currency;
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
      <PageHeader title="Recurring" description="Bills and subscriptions found from charges that repeat on a steady rhythm." />
      <div className="mb-6 grid grid-cols-3 border-y sm:divide-x">
        <Summary label="Bills" value={`${money(monthly(bills), cur)}/mo`} note={`${bills.length} recurring`} />
        <Summary label="Subscriptions" value={`${money(monthly(subs), cur)}/mo`} note={`${money(monthly(subs) * 12, cur)} a year`} />
        <Summary label="Due, 30 days" value={money(upcoming.reduce((s, r) => s + r.amount_cents, 0), cur)} note={`${upcoming.length} payments`} />
      </div>
      {upcoming.length > 0 && <BillCalendar asOf={d.as_of} upcoming={upcoming} cur={cur} onOpen={(r) => setOpenKey(key(r))} />}
      {d.recurring.length === 0 ? (
        <Card><CardContent className="py-10 text-center text-sm text-muted-foreground">No repeating payments found yet. Plainsight needs a few charges at a steady rhythm: three for monthly bills, two a year apart for yearly ones.</CardContent></Card>
      ) : (
        <Tabs value={tab} onValueChange={setTab}>
          <TabsList>
            <TabsTrigger value="bills">Bills <span className="ml-1 text-muted-foreground">{bills.length}</span></TabsTrigger>
            <TabsTrigger value="subs">Subscriptions <span className="ml-1 text-muted-foreground">{subs.length}</span></TabsTrigger>
            {ignored.length > 0 && <TabsTrigger value="ignored">Ignored <span className="ml-1 text-muted-foreground">{ignored.length}</span></TabsTrigger>}
          </TabsList>
          <TabsContent value="bills"><List rows={bills} cur={cur} onToggle={onToggle} onOpen={(r) => setOpenKey(key(r))} empty="No bills found." /></TabsContent>
          <TabsContent value="subs">
            {subs.length > 0 && (
              <p className="mb-3 flex items-center gap-2 text-xs text-muted-foreground">
                <Scissors className="size-3.5 text-brand" />
                Check any subscription to simulate what cancelling it saves over a year.
              </p>
            )}
            <List rows={subs} cur={cur} onToggle={onToggle} onOpen={(r) => setOpenKey(key(r))} trimKeys={trimKeys} onToggleTrim={toggleTrim} empty="No subscriptions found." />
            {trimmed.length > 0 && (
              <div className="mt-4 flex flex-wrap items-center justify-between gap-4 rounded-2xl bg-[#0a2540] px-5 py-4 text-white shadow-raise" role="status" aria-live="polite">
                <div>
                  <p className="text-[11px] font-medium uppercase tracking-[0.14em] text-emerald-300">
                    What-if savings · {trimmed.length} {trimmed.length === 1 ? "subscription" : "subscriptions"}
                  </p>
                  <p className="mt-1 flex items-baseline gap-2.5">
                    <span className="figure text-[36px] text-white"><Odometer value={money(trimMonthly * 12, cur)} /></span>
                    <span className="text-sm text-white/70">saved a year ({money(trimMonthly, cur, true)}/mo)</span>
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  {trimmed[0]?.merchant_info?.manage_url && (
                    <Button asChild size="sm" className="rounded-full bg-emerald-400 text-[#0a2540] hover:bg-emerald-300">
                      <a href={trimmed[0].merchant_info.manage_url} target="_blank" rel="noopener noreferrer">
                        Open {pretty(trimmed[0].merchant)} <ArrowUpRight />
                      </a>
                    </Button>
                  )}
                  <Button size="sm" variant="ghost" className="rounded-full text-white/75 hover:bg-white/10 hover:text-white" onClick={() => setTrimKeys([])}>
                    <X className="size-3.5" />Clear
                  </Button>
                </div>
              </div>
            )}
            {subs.length > 0 && <p className="mt-3 text-xs text-muted-foreground">Plainsight can't cancel these for you, and never moves money. It shows what you pay and when.</p>}
          </TabsContent>
          <TabsContent value="ignored"><List rows={ignored} cur={cur} onToggle={onToggle} onOpen={(r) => setOpenKey(key(r))} ignored empty="Nothing ignored." /></TabsContent>
        </Tabs>
      )}
      <p className="mt-6 text-xs text-muted-foreground">Dates and amounts are predicted from past charges, not bills from the provider. Variable amounts (~) use the average of the last three charges.</p>
      <RecurringSheet r={open} d={d} ignored={!!open && hidden.includes(key(open))} onClose={() => { setOpenKey(null); onCloseOpen?.(); }} onToggle={(k) => { onToggle(k); setOpenKey(null); onCloseOpen?.(); }} />
    </div>
  );
}

function BillCalendar({ asOf, upcoming, cur, onOpen }: { asOf: string; upcoming: Recurring[]; cur: string; onOpen: (r: Recurring) => void }) {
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
  const [picked, setPicked] = useState<string | null>(() => days.find((x) => x.items.length > 0)?.iso ?? null);
  const selected = days.find((x) => x.iso === picked && x.items.length > 0) ?? days.find((x) => x.items.length > 0) ?? null;

  return (
    <section aria-label="Next 30 days bill calendar" className="mb-7 rounded-2xl border bg-card p-4 sm:p-5">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <p className="flex items-center gap-1.5 text-xs font-medium uppercase tracking-[0.14em] text-muted-foreground">
          <CalendarDays className="size-3.5 text-brand" />Next 30 days at a glance
        </p>
        {selected && (
          <p className="tnum text-xs text-muted-foreground">
            <span className="font-medium text-foreground">{day(selected.iso, false)}</span> · {money(selected.total, cur, true)} ({selected.items.length} {selected.items.length === 1 ? "charge" : "charges"})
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
                "flex h-10 flex-col items-center justify-center rounded-lg border text-xs transition-colors",
                !has && "border-transparent bg-muted/35 text-muted-foreground/50",
                has && !active && (heavy
                  ? "border-amber-300/70 bg-amber-50/70 font-semibold text-amber-900 hover:bg-amber-100/70 dark:border-amber-400/30 dark:bg-amber-400/15 dark:text-amber-200"
                  : "border-emerald-300/60 bg-emerald-50/60 font-medium text-emerald-900 hover:bg-emerald-100/70 dark:border-emerald-400/25 dark:bg-emerald-400/10 dark:text-emerald-200"),
                active && "border-foreground bg-foreground font-semibold text-background dark:border-emerald-400 dark:bg-emerald-400 dark:text-[#061523]",
              )}
            >
              <span className="tnum leading-none">{d.dayNum}</span>
              {has && <span className={cn("mt-1 size-1 rounded-full", active ? "bg-background dark:bg-[#061523]" : heavy ? "bg-amber-500" : "bg-emerald-500")} />}
            </button>
          );
        })}
      </div>
      {selected && (
        <ul className="mt-3 flex flex-wrap gap-2 border-t pt-3">
          {selected.items.map((r) => (
            <li key={key(r)}>
              <button type="button" onClick={() => onOpen(r)}
                className="flex items-center gap-2 rounded-full border bg-background py-1 pl-1.5 pr-3 text-xs transition-colors hover:border-foreground/30 hover:bg-muted/50">
                <MerchantLogo name={r.merchant} logo={r.logo} size="sm" className="size-5" />
                <span className="font-medium">{pretty(r.merchant)}</span>
                <span className="tnum text-muted-foreground">{money(r.amount_cents, cur, true)}</span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

function Summary({ label, value, note }: { label: string; value: string; note: string }) {
  return (
    <div className="min-w-0 px-2 py-4 first:pl-0 last:pr-0 sm:px-5 sm:first:pl-0">
      <p className="truncate text-xs text-muted-foreground">{label}</p>
      <p className="figure mt-1.5 truncate text-[24px] sm:text-[34px]">{value}</p>
      <p className="mt-0.5 truncate text-xs text-muted-foreground">{note}</p>
    </div>
  );
}

function List({ rows, cur, onToggle, onOpen, ignored, empty, trimKeys, onToggleTrim }: {
  rows: Recurring[]; cur: string; onToggle: (k: string) => void; onOpen: (r: Recurring) => void; ignored?: boolean; empty: string;
  trimKeys?: string[]; onToggleTrim?: (k: string) => void;
}) {
  const pending = useRef<string | null>(null);
  if (!rows.length) return <Card><CardContent className="py-8 text-center text-sm text-muted-foreground">{empty}</CardContent></Card>;
  return (
    <div className="border-y">
      <ul className="divide-y divide-border/70">
        {rows.map((r) => {
          const rk = key(r);
          const trimmed = !!trimKeys?.includes(rk);
          return (
          <li key={rk} className={cn("flex items-center gap-2.5 px-2 py-3 transition-colors hover:bg-muted/30 sm:gap-3", trimmed && "bg-emerald-50/40 dark:bg-emerald-400/[0.06]")}>
            {onToggleTrim && (
              <button
                type="button"
                role="checkbox"
                aria-checked={trimmed}
                aria-label={`Simulate cancelling ${pretty(r.merchant)}`}
                onClick={() => onToggleTrim(rk)}
                className={cn(
                  "flex size-5 shrink-0 items-center justify-center rounded-md border transition-colors",
                  trimmed
                    ? "border-emerald-600 bg-emerald-600 text-white dark:border-emerald-400 dark:bg-emerald-400 dark:text-[#061523]"
                    : "border-input bg-background hover:border-foreground/40",
                )}
              >
                {trimmed && <Check className="size-3.5" strokeWidth={2.5} />}
              </button>
            )}
            <button type="button" onClick={() => onOpen(r)} aria-label={`Open details for ${pretty(r.merchant)}`}
              className="flex min-w-0 flex-1 items-center gap-3 rounded-lg px-1 py-1 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
              <MerchantLogo name={r.merchant} logo={r.logo} />
              <span className="min-w-0 flex-1">
                <span className={cn("flex items-center gap-2 truncate text-sm font-medium", trimmed && "line-through opacity-60")}>
                  {pretty(r.merchant)}
                  {r.price_change && !ignored && (
                    <Badge variant="secondary" className="gap-1 bg-amber-50 text-[11px] text-amber-700 dark:bg-amber-400/10 dark:text-amber-300"><TrendingUp className="size-3" />Up from {money(r.price_change.from_cents, cur, true)}</Badge>
                  )}
                </span>
                <span className="block truncate text-xs capitalize text-muted-foreground">
                  {r.cadence} · {ignored ? `last ${day(r.last_date, false)}` : `next ${day(r.next_date, false)}`}<span className="hidden sm:inline"> · {r.category_name}</span>
                </span>
              </span>
            </button>
            {!ignored && r.merchant_info?.manage_url && (
              <Button asChild variant="outline" size="sm" className="hidden h-7 rounded-full px-3 text-xs sm:inline-flex">
                <a href={r.merchant_info.manage_url} target="_blank" rel="noopener noreferrer" aria-label={`${r.merchant_info.manage_label ?? "Manage"} at ${pretty(r.merchant)}`}>
                  {r.merchant_info.manage_label ?? (r.kind === "subscription" ? "Manage" : "Account")}<ArrowUpRight />
                </a>
              </Button>
            )}
            <div className="text-right">
              <p className="tnum text-sm font-semibold">{r.variable ? "~" : ""}{money(r.amount_cents, cur, true)}</p>
              {r.cadence !== "monthly" && <p className="tnum text-xs text-muted-foreground">{money(r.monthly_cents, cur)}/mo</p>}
            </div>
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button variant="ghost" size="icon-sm" className="text-muted-foreground" aria-label={`Options for ${pretty(r.merchant)}`}><EllipsisVertical /></Button>
              </DropdownMenuTrigger>
              {/* Act only once the menu has closed: removing the row while Radix is still closing its menu leaves the page unclickable. */}
              <DropdownMenuContent align="end" onCloseAutoFocus={(e) => { if (pending.current === key(r)) { e.preventDefault(); pending.current = null; onToggle(key(r)); } }}>
                {!ignored && r.merchant_info?.manage_url && <DropdownMenuItem asChild><a href={r.merchant_info.manage_url} target="_blank" rel="noopener noreferrer"><ArrowUpRight />{r.merchant_info.manage_label ?? "Manage"}</a></DropdownMenuItem>}
                {!ignored && !r.merchant_info?.manage_url && r.merchant_info?.search_url && <DropdownMenuItem asChild><a href={r.merchant_info.search_url} target="_blank" rel="noopener noreferrer"><Search />How to cancel</a></DropdownMenuItem>}
                {!ignored && r.merchant_info?.phone && <DropdownMenuItem asChild><a href={`tel:${r.merchant_info.phone.replace(/[^\d+]/g, "")}`}><Phone />Call {r.merchant_info.phone}</a></DropdownMenuItem>}
                {ignored
                  ? <DropdownMenuItem onSelect={() => { pending.current = key(r); }}><RotateCcw />Count it again</DropdownMenuItem>
                  : <DropdownMenuItem onSelect={() => { pending.current = key(r); }}><EyeOff />Not a recurring charge</DropdownMenuItem>}
              </DropdownMenuContent>
            </DropdownMenu>
          </li>
          );
        })}
      </ul>
    </div>
  );
}

function RecurringSheet({ r, d, ignored, onClose, onToggle }: { r: Recurring | undefined; d: Overview; ignored: boolean; onClose: () => void; onToggle: (k: string) => void }) {
  const cur = d.currency;
  const account = r ? d.accounts.find((a) => a.id === r.account_id) : undefined;
  const wanted = r ? merchantKey(r.merchant) : "";
  const recent = r ? d.transactions
    .filter((t) => t.amount_cents < 0 && t.account_id === r.account_id && merchantKey(t.merchant || t.name) === wanted)
    .sort((a, b) => b.date.localeCompare(a.date))
    .slice(0, 5) : [];
  const rise = r?.price_change ? Math.round(((r.price_change.to_cents - r.price_change.from_cents) / r.price_change.from_cents) * 100) : 0;
  return (
    <Sheet open={!!r} onOpenChange={(o) => !o && onClose()}>
      <SheetContent className="w-full gap-0 overflow-y-auto p-0 sm:max-w-md">
        {r && (
          <>
            <SheetHeader className="border-b px-6 pb-6 pt-7">
              <div className="flex items-center gap-3">
                <MerchantLogo name={r.merchant} logo={r.logo} size="lg" />
                <div className="min-w-0">
                  <SheetTitle className="truncate text-left text-lg">{pretty(r.merchant)}</SheetTitle>
                  <SheetDescription className="text-left capitalize">{r.cadence} · {account?.name ?? r.category_name}</SheetDescription>
                </div>
              </div>
              <p className="figure mt-5 text-[52px] leading-none">{r.variable ? "~" : ""}{money(r.amount_cents, cur, true)}</p>
              <p className="mt-2 text-sm text-muted-foreground">per charge · {money(r.monthly_cents * 12, cur, true)} a year at the current rhythm</p>
              <div className="mt-3 flex flex-wrap gap-1.5">
                <Badge variant="secondary">{r.kind === "subscription" ? "Subscription" : r.kind === "tax" ? "Estimated tax" : "Bill"}</Badge>
                {r.variable && <Badge variant="outline">Variable amount</Badge>}
                {ignored && <Badge variant="outline">Ignored</Badge>}
              </div>
            </SheetHeader>

            <div className="space-y-7 px-6 py-6">
              <section className="grid grid-cols-3 gap-2">
                {[["Next", day(r.next_date, false)], ["Monthly", money(r.monthly_cents, cur, true)], ["Yearly", money(r.monthly_cents * 12, cur, true)]].map(([label, value]) => (
                  <div key={label} className="rounded-xl bg-muted/60 px-3 py-2.5">
                    <p className="text-[11px] text-muted-foreground">{label}</p>
                    <p className="figure mt-1 truncate text-[21px]">{value}</p>
                  </div>
                ))}
              </section>

              {r.price_change && (
                <section className="rounded-2xl border border-amber-200 bg-amber-50/70 p-4 dark:border-amber-400/20 dark:bg-amber-400/10">
                  <p className="flex items-center gap-2 text-sm font-medium text-amber-900 dark:text-amber-100"><TrendingUp className="size-4" />Price rise</p>
                  <p className="mt-2 text-sm leading-relaxed text-amber-900/85 dark:text-amber-100/85">
                    {money(r.price_change.from_cents, cur, true)} → {money(r.price_change.to_cents, cur, true)} on {day(r.price_change.date, false)}{rise > 0 ? `, up ${rise}%` : ""}.
                  </p>
                </section>
              )}

              <section>
                <p className="mb-2 text-xs font-medium uppercase tracking-wide text-muted-foreground">Actions</p>
                <div className="space-y-2">
                  {r.merchant_info?.manage_url && (
                    <Button asChild className="w-full">
                      <a href={r.merchant_info.manage_url} target="_blank" rel="noopener noreferrer">{r.merchant_info.manage_label ?? "Manage"}<ArrowUpRight /></a>
                    </Button>
                  )}
                  {!r.merchant_info?.manage_url && r.merchant_info?.search_url && (
                    <Button asChild variant="outline" className="w-full">
                      <a href={r.merchant_info.search_url} target="_blank" rel="noopener noreferrer"><Search />How to cancel</a>
                    </Button>
                  )}
                  {r.merchant_info?.phone && (
                    <Button asChild variant="outline" className="w-full">
                      <a href={`tel:${r.merchant_info.phone.replace(/[^\d+]/g, "")}`}><Phone />Call {r.merchant_info.phone}</a>
                    </Button>
                  )}
                  <Button variant="ghost" className="w-full" onClick={() => onToggle(key(r))}>
                    {ignored ? <><RotateCcw />Count it again</> : <><EyeOff />Not a recurring charge</>}
                  </Button>
                </div>
                {r.merchant_info?.tip && <p className="mt-3 text-xs leading-relaxed text-muted-foreground">{r.merchant_info.tip}</p>}
              </section>

              <section>
                <p className="mb-2 text-xs font-medium uppercase tracking-wide text-muted-foreground">Why Plainsight counts it</p>
                <p className="text-sm leading-relaxed">
                  Seen {r.count} times, most recently {day(r.last_date, false)}. The charges repeat {r.cadence}, so the next one is expected {day(r.next_date, false)}.
                  {r.variable ? " The amount varies, so the monthly figure uses the average of the last three charges." : " The monthly figure uses the latest charge at this rhythm."}
                </p>
                <p className="mt-2 text-xs leading-relaxed text-muted-foreground">This is a prediction from your transactions, not a bill sent by the provider.</p>
              </section>

              {recent.length > 0 && (
                <section>
                  <p className="mb-2 text-xs font-medium uppercase tracking-wide text-muted-foreground">Recent charges</p>
                  <ul className="divide-y border-y">
                    {recent.map((t) => (
                      <li key={t.id} className="flex items-center justify-between gap-3 py-2.5 text-sm">
                        <span className="text-muted-foreground">{day(t.date, false)}</span>
                        <span className="tnum font-medium">{money(-t.amount_cents, t.currency || cur, true)}</span>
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
