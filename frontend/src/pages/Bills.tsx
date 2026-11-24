import { useRef, useState } from "react";
import { ArrowUpRight, EllipsisVertical, EyeOff, Phone, RotateCcw, Search, TrendingUp } from "lucide-react";
import type { Overview, Recurring } from "@/api";
import { PageHeader } from "@/components/AppShell";
import MerchantLogo from "@/components/MerchantLogo";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { day, money, pretty } from "@/format";

const key = (r: Recurring) => `${r.account_id}|${r.merchant}`;

export default function Bills({ d, hidden, onToggle }: { d: Overview; hidden: string[]; onToggle: (k: string) => void }) {
  const cur = d.currency;
  const shown = d.recurring.filter((r) => !hidden.includes(key(r)));
  const ignored = d.recurring.filter((r) => hidden.includes(key(r)));
  const bills = shown.filter((r) => r.kind !== "subscription");
  const subs = shown.filter((r) => r.kind === "subscription");
  const monthly = (rs: Recurring[]) => rs.reduce((s, r) => s + r.monthly_cents, 0);
  const upcoming = d.upcoming.filter((r) => !hidden.includes(key(r)));
  const [tab, setTab] = useState(bills.length ? "bills" : "subs");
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
          <TabsContent value="bills"><List rows={bills} cur={cur} onToggle={onToggle} empty="No bills found." /></TabsContent>
          <TabsContent value="subs">
            <List rows={subs} cur={cur} onToggle={onToggle} empty="No subscriptions found." />
            {subs.length > 0 && <p className="mt-3 text-xs text-muted-foreground">Plainsight can't cancel these for you, and never moves money. It shows what you pay and when.</p>}
          </TabsContent>
          <TabsContent value="ignored"><List rows={ignored} cur={cur} onToggle={onToggle} ignored empty="Nothing ignored." /></TabsContent>
        </Tabs>
      )}
      <p className="mt-6 text-xs text-muted-foreground">Dates and amounts are predicted from past charges, not bills from the provider. Variable amounts (~) use the average of the last three charges.</p>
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

function List({ rows, cur, onToggle, ignored, empty }: { rows: Recurring[]; cur: string; onToggle: (k: string) => void; ignored?: boolean; empty: string }) {
  const pending = useRef<string | null>(null);
  if (!rows.length) return <Card><CardContent className="py-8 text-center text-sm text-muted-foreground">{empty}</CardContent></Card>;
  return (
    <div className="border-y">
      <ul className="divide-y divide-border/70">
        {rows.map((r) => (
          <li key={key(r)} className="flex items-center gap-3 py-3.5">
            <MerchantLogo name={r.merchant} logo={r.logo} />
            <div className="min-w-0 flex-1">
              <p className="flex items-center gap-2 truncate text-sm font-medium">
                {pretty(r.merchant)}
                {r.price_change && !ignored && (
                  <Badge variant="secondary" className="gap-1 bg-amber-50 text-[11px] text-amber-700"><TrendingUp className="size-3" />Up from {money(r.price_change.from_cents, cur, true)}</Badge>
                )}
              </p>
              <p className="truncate text-xs capitalize text-muted-foreground">
                {r.cadence} · {ignored ? `last ${day(r.last_date, false)}` : `next ${day(r.next_date, false)}`}<span className="hidden sm:inline"> · {r.category_name}</span>
              </p>
            </div>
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
