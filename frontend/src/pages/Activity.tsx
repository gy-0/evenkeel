import { useMemo, useState } from "react";
import { Search } from "lucide-react";
import type { Overview, Txn } from "@/api";
import { PageHeader } from "@/components/AppShell";
import MerchantLogo from "@/components/MerchantLogo";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { CATEGORY_LABELS, day, money, pretty } from "@/format";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { cn } from "@/lib/utils";

const ALL = "__all";

export default function Activity({ d, initialAccount, initialQuery, onEdit, onRule, onSignUp }: {
  d: Overview; initialAccount?: string | null; initialQuery?: string | null;
  onEdit?: (edit: { id: string; category?: string; merchant?: string; note?: string }) => Promise<void>;
  onRule?: (rule: { match: string; category?: string; merchant?: string }) => Promise<void>; onSignUp: () => void;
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
  const filtered = q || cat !== ALL || acct !== ALL;
  const total = rows.filter((t) => (t.currency || cur) === netCur).reduce((s, t) => s + t.amount_cents, 0);
  return (
    <div>
      <PageHeader title="Transactions" description={`${rows.length.toLocaleString()} transactions${filtered ? ` · net ${total >= 0 ? "+" : "−"}${money(Math.abs(total), netCur)}` : ""}`} />
      <div className="mb-4 flex flex-col gap-2 sm:flex-row">
        <div className="relative flex-1">
          <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
          <Input type="search" placeholder="Search merchants" value={q} onChange={(e) => { setQ(e.target.value); setLimit(60); }} aria-label="Search transactions" className="h-9 bg-card pl-9" />
        </div>
        <Select value={cat} onValueChange={setCat}>
          <SelectTrigger className="h-9 w-full bg-card sm:w-48" aria-label="Category"><SelectValue /></SelectTrigger>
          <SelectContent><SelectItem value={ALL}>All categories</SelectItem>{cats.map((c) => <SelectItem key={c} value={c}>{c}</SelectItem>)}</SelectContent>
        </Select>
        <Select value={acct} onValueChange={setAcct}>
          <SelectTrigger className="h-9 w-full bg-card sm:w-56" aria-label="Account"><SelectValue /></SelectTrigger>
          <SelectContent><SelectItem value={ALL}>All accounts</SelectItem>{d.accounts.map((a) => <SelectItem key={a.id} value={a.id}>{a.name}{a.mask ? ` ··${a.mask}` : ""}</SelectItem>)}</SelectContent>
        </Select>
      </div>
      <Card className="gap-0 py-0">
        {groups.length === 0 && <p className="p-10 text-center text-sm text-muted-foreground">No transactions match.</p>}
        {groups.map(([date, ts]) => (
          <section key={date}>
            <h3 className="sticky top-14 z-10 border-b bg-muted/80 px-5 py-1.5 text-xs font-medium text-muted-foreground backdrop-blur lg:top-0">{day(date)}</h3>
            <ul className="divide-y">
              {ts.map((t) => (
                <li key={t.id} className="flex cursor-pointer items-center gap-3 px-5 py-3 transition-colors hover:bg-muted/50" onClick={() => setEditing(t)}>
                  <MerchantLogo name={t.merchant || t.name} logo={t.logo} />
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-medium">{pretty(t.merchant || t.name)}{t.pending && <Badge variant="outline" className="ml-2 h-5 text-[10px]">Pending</Badge>}</p>
                    <p className="truncate text-xs text-muted-foreground">{t.category_name} · {t.account_name}{(t as Txn & { note?: string }).note ? ` · ${(t as Txn & { note?: string }).note}` : ""}{(t as Txn & { edited?: boolean }).edited ? " · edited" : ""}</p>
                  </div>
                  <span className={cn("tnum text-sm font-medium", t.amount_cents > 0 && "text-emerald-700")}>{t.amount_cents > 0 ? "+" : "−"}{money(Math.abs(t.amount_cents), t.currency || cur, true)}</span>
                </li>
              ))}
            </ul>
          </section>
        ))}
        {rows.length > limit && <div className="border-t p-3 text-center"><Button variant="ghost" size="sm" onClick={() => setLimit(limit + 100)}>Show more</Button></div>}
      </Card>
      <EditSheet t={editing} cur={cur} onClose={() => setEditing(null)} onEdit={onEdit} onRule={onRule} onSignUp={onSignUp} />
    </div>
  );
}

function EditSheet({ t, cur, onClose, onEdit, onRule, onSignUp }: {
  t: Txn | null; cur: string; onClose: () => void; onSignUp: () => void;
  onEdit?: (edit: { id: string; category?: string; merchant?: string; note?: string }) => Promise<void>;
  onRule?: (rule: { match: string; category?: string; merchant?: string }) => Promise<void>;
}) {
  const [merchant, setMerchant] = useState("");
  const [category, setCategory] = useState("");
  const [note, setNote] = useState("");
  const [all, setAll] = useState(false);
  const [busy, setBusy] = useState(false);
  const [shown, setShown] = useState<string | null>(null);
  if (t && shown !== t.id) {
    setShown(t.id);
    setMerchant(t.merchant || pretty(t.name)); setCategory(t.category); setNote((t as Txn & { note?: string }).note ?? ""); setAll(false);
  }
  const save = async () => {
    if (!t || !onEdit) return;
    setBusy(true);
    try {
      const name = merchant.trim() !== (t.merchant || pretty(t.name)) ? merchant.trim() : undefined;
      const cat = category !== t.category ? category : undefined;
      if (all && onRule && (name || cat)) await onRule({ match: (t.merchant || t.name).trim(), ...(cat ? { category: cat } : {}), ...(name ? { merchant: name } : {}) });
      await onEdit({ id: t.id, ...(cat ? { category: cat } : {}), ...(name ? { merchant: name } : {}), ...(note.trim() ? { note: note.trim() } : {}) });
      onClose();
    } finally { setBusy(false); }
  };
  return (
    <Sheet open={!!t} onOpenChange={(o) => !o && onClose()}>
      <SheetContent className="w-full sm:max-w-md">
        {t && (
          <>
            <SheetHeader>
              <div className="flex items-center gap-3">
                <MerchantLogo name={t.merchant || t.name} logo={t.logo} size="lg" />
                <div>
                  <SheetTitle className="text-left">{pretty(t.merchant || t.name)}</SheetTitle>
                  <SheetDescription className="text-left">{day(t.date)} · {t.account_name}</SheetDescription>
                </div>
              </div>
              <p className={cn("tnum mt-3 font-display text-5xl", t.amount_cents > 0 && "text-emerald-700")}>{t.amount_cents > 0 ? "+" : "−"}{money(Math.abs(t.amount_cents), t.currency || cur, true)}</p>
              <p className="text-xs text-muted-foreground">As the bank shows it: {t.name}</p>
            </SheetHeader>
            {onEdit ? (
              <form className="space-y-4 px-4" onSubmit={(e) => { e.preventDefault(); save(); }}>
                <label className="block space-y-1.5 text-sm"><span className="text-muted-foreground">Name</span>
                  <Input value={merchant} onChange={(e) => setMerchant(e.target.value)} maxLength={60} /></label>
                <label className="block space-y-1.5 text-sm"><span className="text-muted-foreground">Category</span>
                  <Select value={category} onValueChange={setCategory}>
                    <SelectTrigger className="w-full" aria-label="Category for this transaction"><SelectValue /></SelectTrigger>
                    <SelectContent>{Object.entries(CATEGORY_LABELS).map(([k, v]) => <SelectItem key={k} value={k}>{v}</SelectItem>)}</SelectContent>
                  </Select></label>
                <label className="block space-y-1.5 text-sm"><span className="text-muted-foreground">Note</span>
                  <Input value={note} onChange={(e) => setNote(e.target.value)} maxLength={80} placeholder="e.g. split with Sam" /></label>
                <label className="flex items-start gap-2.5 text-sm">
                  <input type="checkbox" className="mt-0.5 size-4 accent-emerald-600" checked={all} onChange={(e) => setAll(e.target.checked)} />
                  <span>Do the same for every transaction from <b>{pretty(t.merchant || t.name)}</b>, past and future</span>
                </label>
                <Button type="submit" className="w-full" disabled={busy}>Save</Button>
              </form>
            ) : (
              <div className="space-y-3 px-4 text-sm">
                <p className="text-muted-foreground">Rename it, re-file it, add a note or make a rule for everything from this merchant: that needs a free account, so your changes follow you.</p>
                <Button onClick={() => { onClose(); onSignUp(); }}>Create a free account</Button>
              </div>
            )}
          </>
        )}
      </SheetContent>
    </Sheet>
  );
}
