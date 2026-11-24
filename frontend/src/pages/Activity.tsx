import { useMemo, useState } from "react";
import { Search } from "lucide-react";
import type { Overview, Txn } from "@/api";
import { PageHeader } from "@/components/AppShell";
import MerchantLogo from "@/components/MerchantLogo";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { day, money, pretty } from "@/format";
import TxnSheet from "@/components/TxnSheet";
import { cn } from "@/lib/utils";

const ALL = "__all";

export default function Activity({ d, initialAccount, initialQuery, onEdit, onRule, onSignUp, onAsk }: {
  d: Overview; initialAccount?: string | null; initialQuery?: string | null;
  onEdit?: (edit: { id: string; category?: string; merchant?: string; note?: string }) => Promise<void>;
  onRule?: (rule: { match: string; category?: string; merchant?: string }) => Promise<void>; onSignUp: () => void; onAsk?: (q: string) => void;
}) {
  const cur = d.currency;
  const [editing, setEditing] = useState<Txn | null>(null);
  const [q, setQ] = useState(initialQuery ?? "");
  const [cat, setCat] = useState(ALL);
  const [acct, setAcct] = useState(initialAccount ?? ALL);
  const [limit, setLimit] = useState(60);
  const cats = useMemo(() => Array.from(new Set(d.transactions.map((t) => t.category_name))).sort(), [d]);
  const rows = useMemo(() => {
    const needle = q.trim().toLowerCase();
    return d.transactions.filter((t) => (cat === ALL || t.category_name === cat) && (acct === ALL || t.account_id === acct)
      && (!needle || (t.merchant || t.name).toLowerCase().includes(needle) || t.name.toLowerCase().includes(needle)));
  }, [d, q, cat, acct]);
  const groups: [string, Txn[]][] = [];
  for (const t of rows.slice(0, limit)) {
    const last = groups[groups.length - 1];
    if (last && last[0] === t.date) last[1].push(t); else groups.push([t.date, [t]]);
  }
  const netCur = acct !== ALL ? d.accounts.find((a) => a.id === acct)?.currency || cur : cur;
  const latestYear = rows[0]?.date.slice(0, 4);
  const filtered = q || cat !== ALL || acct !== ALL;
  const total = rows.filter((t) => (t.currency || cur) === netCur).reduce((s, t) => s + t.amount_cents, 0);
  return (
    <div>
      <PageHeader title="Transactions" description={`${rows.length.toLocaleString()} transactions${filtered ? ` · net ${total >= 0 ? "+" : "−"}${money(Math.abs(total), netCur)}` : ""}`} />
      <div className="mb-4 grid grid-cols-2 gap-2 sm:flex sm:flex-row">
        <div className="relative col-span-2 flex-1 sm:col-span-1">
          <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
          <Input type="search" placeholder="Search merchants" value={q} onChange={(e) => { setQ(e.target.value); setLimit(60); }} aria-label="Search transactions" className="h-9 bg-card pl-9" />
        </div>
        <Select value={cat} onValueChange={setCat}>
          <SelectTrigger className="h-9 w-full bg-card sm:w-48" aria-label="Category"><SelectValue /></SelectTrigger>
          <SelectContent><SelectItem value={ALL}>All categories</SelectItem>{cats.map((c) => <SelectItem key={c} value={c}>{c}</SelectItem>)}</SelectContent>
        </Select>
        <Select value={acct} onValueChange={setAcct}>
          <SelectTrigger className="h-9 w-full bg-card sm:w-56" aria-label="Account"><SelectValue /></SelectTrigger>
          <SelectContent><SelectItem value={ALL}>All accounts</SelectItem>{d.accounts.map((a) => <SelectItem key={a.id} value={a.id}>{a.name}{a.mask ? ` •• ${a.mask}` : ""}</SelectItem>)}</SelectContent>
        </Select>
      </div>
      <div className="border-y">
        {groups.length === 0 && <p className="p-10 text-center text-sm text-muted-foreground">No transactions match.</p>}
        {groups.map(([date, ts]) => {
          const dayCur = ts.every((t) => (t.currency || cur) === (ts[0].currency || cur)) ? ts[0].currency || cur : null;
          const dayTotal = dayCur ? ts.reduce((sum, t) => sum + t.amount_cents, 0) : null;
          return (
          <section key={date} className="border-t first:border-t-0">
            <h3 className="sticky top-14 z-10 flex items-baseline justify-between border-b bg-background/95 py-2 text-xs font-medium uppercase tracking-[0.12em] text-muted-foreground backdrop-blur lg:top-0">
              <span>{day(date, date.slice(0, 4) !== latestYear)}</span>
              {ts.length > 1 && dayTotal !== null && dayCur && <span className="tnum normal-case tracking-normal">{dayTotal >= 0 ? "+" : "−"}{money(Math.abs(dayTotal), dayCur, true)}</span>}
            </h3>
            <ul className="divide-y divide-border/70">
              {ts.map((t) => {
                const neutral = t.category === "TRANSFER_IN" || t.category === "TRANSFER_OUT" || t.subcategory === "LOAN_PAYMENTS_CREDIT_CARD_PAYMENT";
                return (
                <li key={t.id} className="transition-colors hover:bg-muted/40">
                  <button type="button" onClick={() => setEditing(t)} aria-label={`Open transaction details for ${pretty(t.merchant || t.name)}`}
                    className="flex w-full items-center gap-3 px-1 py-3 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
                    <MerchantLogo name={t.merchant || t.name} logo={t.logo} />
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-sm font-medium">{pretty(t.merchant || t.name)}{t.pending && <Badge variant="outline" className="ml-2 h-5 text-[10px]">Pending</Badge>}</span>
                      <span className="block truncate text-xs text-muted-foreground">{t.category_name} · {t.account_name}{(t as Txn & { note?: string }).note ? ` · ${(t as Txn & { note?: string }).note}` : ""}{(t as Txn & { edited?: boolean }).edited ? " · edited" : ""}</span>
                    </span>
                    <span className={cn("tnum text-sm font-medium", t.amount_cents > 0 && !neutral && "text-emerald-700 dark:text-emerald-300", neutral && "text-muted-foreground")}>{t.amount_cents > 0 ? "+" : "−"}{money(Math.abs(t.amount_cents), t.currency || cur, true)}</span>
                  </button>
                </li>
              )})}
            </ul>
          </section>
        )})}
        {rows.length > limit && <div className="border-t p-3 text-center"><Button variant="ghost" size="sm" onClick={() => setLimit(limit + 100)}>Show more</Button></div>}
      </div>
      <TxnSheet t={editing} d={d} onClose={() => setEditing(null)} onEdit={onEdit} onRule={onRule} onSignUp={onSignUp} onAsk={onAsk}
        onSearch={(text) => { setQ(text); setCat(ALL); setAcct(ALL); setLimit(60); window.scrollTo({ top: 0, behavior: "smooth" }); }} />
    </div>
  );
}

