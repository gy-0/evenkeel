import { useRef, useState } from "react";
import { ArrowUpRight, EllipsisVertical, EyeOff, Phone, RotateCcw, Search, TrendingUp } from "lucide-react";
import type { Overview, Recurring } from "@/api";
import { PageHeader } from "@/components/AppShell";
import MerchantLogo from "@/components/MerchantLogo";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { day, money, pretty } from "@/format";

const key = (r: Recurring) => `${r.account_id}|${r.merchant}`;
const merchantKey = (name: string) => name.toLowerCase().replace(/[^a-z ]/g, " ").replace(/\b(inc|llc|ltd|pmt|payment|autopay|subscription|purchase|pos|debit|pre auth|online)\b/g, " ").split(/\s+/).filter(Boolean).slice(0, 3).join(" ");

export default function Bills({ d, hidden, onToggle }: { d: Overview; hidden: string[]; onToggle: (k: string) => void }) {
  const cur = d.currency;
  const shown = d.recurring.filter((r) => !hidden.includes(key(r)));
  const ignored = d.recurring.filter((r) => hidden.includes(key(r)));
  const bills = shown.filter((r) => r.kind !== "subscription");
  const subs = shown.filter((r) => r.kind === "subscription");
  const monthly = (rs: Recurring[]) => rs.reduce((s, r) => s + r.monthly_cents, 0);
  const upcoming = d.upcoming.filter((r) => !hidden.includes(key(r)));
  const [tab, setTab] = useState(bills.length ? "bills" : "subs");
  const [openKey, setOpenKey] = useState<string | null>(null);
  const open = d.recurring.find((r) => key(r) === openKey);
  return (
    <div>
      <PageHeader title="Recurring" description="Bills and subscriptions found from charges that repeat on a steady rhythm." />
      <div className="mb-6 grid grid-cols-3 border-y sm:divide-x">
        <Summary label="Bills" value={`${money(monthly(bills), cur)}/mo`} note={`${bills.length} recurring`} />
        <Summary label="Subscriptions" value={`${money(monthly(subs), cur)}/mo`} note={`${money(monthly(subs) * 12, cur)} a year`} />
        <Summary label="Due, 30 days" value={money(upcoming.reduce((s, r) => s + r.amount_cents, 0), cur)} note={`${upcoming.length} payments`} />
      </div>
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
            <List rows={subs} cur={cur} onToggle={onToggle} onOpen={(r) => setOpenKey(key(r))} empty="No subscriptions found." />
            {subs.length > 0 && <p className="mt-3 text-xs text-muted-foreground">Plainsight can't cancel these for you, and never moves money. It shows what you pay and when.</p>}
          </TabsContent>
          <TabsContent value="ignored"><List rows={ignored} cur={cur} onToggle={onToggle} onOpen={(r) => setOpenKey(key(r))} ignored empty="Nothing ignored." /></TabsContent>
        </Tabs>
      )}
      <p className="mt-6 text-xs text-muted-foreground">Dates and amounts are predicted from past charges, not bills from the provider. Variable amounts (~) use the average of the last three charges.</p>
      <RecurringSheet r={open} d={d} ignored={!!open && hidden.includes(key(open))} onClose={() => setOpenKey(null)} onToggle={(k) => { onToggle(k); setOpenKey(null); }} />
    </div>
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

function List({ rows, cur, onToggle, onOpen, ignored, empty }: { rows: Recurring[]; cur: string; onToggle: (k: string) => void; onOpen: (r: Recurring) => void; ignored?: boolean; empty: string }) {
  const pending = useRef<string | null>(null);
  if (!rows.length) return <Card><CardContent className="py-8 text-center text-sm text-muted-foreground">{empty}</CardContent></Card>;
  return (
    <div className="border-y">
      <ul className="divide-y divide-border/70">
        {rows.map((r) => (
          <li key={key(r)} className="flex items-center gap-3 py-3 transition-colors hover:bg-muted/30">
            <button type="button" onClick={() => onOpen(r)} aria-label={`Open details for ${pretty(r.merchant)}`}
              className="flex min-w-0 flex-1 items-center gap-3 rounded-lg px-1 py-1 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
              <MerchantLogo name={r.merchant} logo={r.logo} />
              <span className="min-w-0 flex-1">
                <span className="flex items-center gap-2 truncate text-sm font-medium">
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
        ))}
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
