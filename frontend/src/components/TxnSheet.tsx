import { useEffect, useMemo, useState } from "react";
import { motion } from "motion/react";
import { ArrowUpRight, CalendarClock, Flag, Globe, Phone, Search, Sparkles, SquarePen, TrendingUp } from "lucide-react";
import { getJson, type Overview, type Txn } from "@/api";
import MerchantLogo from "./MerchantLogo";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { CATEGORY_LABELS, day, money, month, pretty } from "@/format";
import { cn } from "@/lib/utils";

export type MerchantInfo = { domain: string | null; website: string | null; name?: string; manage_url: string | null; manage_label: string | null; phone: string | null; tip: string | null; search_url: string };
type Edit = { id: string; category?: string; merchant?: string; note?: string };
type Rule = { match: string; category?: string; merchant?: string };

const key = (s: string) => s.toLowerCase().replace(/[^a-z]+/g, " ").trim().split(" ").filter((w) => w.length > 2).slice(0, 2).join(" ");
const cache = new Map<string, Promise<MerchantInfo>>();
export function merchantInfo(name: string, logo?: string | null): Promise<MerchantInfo> {
  const k = name + "|" + (logo ?? "");
  if (!cache.has(k)) {
    const req = getJson<MerchantInfo>(`/api/merchant?name=${encodeURIComponent(name.slice(0, 120))}${logo ? `&logo=${encodeURIComponent(logo)}` : ""}`)
      .catch((e) => { cache.delete(k); throw e; });
    cache.set(k, req);
  }
  return cache.get(k)!;
}

/** One transaction, opened: who the merchant is, how to reach them or manage the subscription, what you usually spend there,
 *  and what you can do about it. */
export default function TxnSheet({ t, d, onClose, onEdit, onRule, onSignUp, onAsk, onSearch }: {
  t: Txn | null; d: Overview; onClose: () => void; onSignUp: () => void; onAsk?: (q: string) => void; onSearch: (q: string) => void;
  onEdit?: (e: Edit) => Promise<void>; onRule?: (r: Rule) => Promise<void>;
}) {
  const cur = d.currency;
  const name = t ? t.merchant || pretty(t.name) : "";
  const [info, setInfo] = useState<MerchantInfo | null>(null);
  const [editing, setEditing] = useState(false);
  useEffect(() => {
    setInfo(null); setEditing(false);
    if (t) merchantInfo(t.merchant || t.name, t.logo).then(setInfo).catch(() => {});
  }, [t]);

  const history = useMemo(() => {
    if (!t) return null;
    const k = key(t.merchant || t.name);
    const yearAgo = new Date(new Date(d.as_of).getTime() - 365 * 864e5).toISOString().slice(0, 10);
    const rows = d.transactions.filter((x) => x.amount_cents < 0 && x.date >= yearAgo && key(x.merchant || x.name) === k);
    const total = -rows.reduce((s, x) => s + x.amount_cents, 0);
    const byMonth: Record<string, number> = {};
    for (const x of rows) byMonth[x.date.slice(0, 7)] = (byMonth[x.date.slice(0, 7)] ?? 0) - x.amount_cents;
    const months = Object.keys(byMonth).sort().slice(-6).map((m) => ({ m, cents: byMonth[m] }));
    return { count: rows.length, total, avg: rows.length ? total / rows.length : 0, months, recent: rows.slice(0, 5) };
  }, [t, d]);
  const rec = t ? d.recurring.find((r) => key(r.merchant) === key(t.merchant || t.name) && r.account_id === t.account_id) : undefined;
  const acct = t ? d.accounts.find((a) => a.id === t.account_id) : undefined;
  const bank = acct?.institution_id ? d.institutions.find((i) => i.id === acct.institution_id) : undefined;
  const flagged = !!(t as Txn & { note?: string })?.note?.startsWith("Unrecognized");
  const neutral = !!t && (t.category === "TRANSFER_IN" || t.category === "TRANSFER_OUT" || t.subcategory === "LOAN_PAYMENTS_CREDIT_CARD_PAYMENT");

  return (
    <Sheet open={!!t} onOpenChange={(o) => !o && onClose()}>
      <SheetContent className="w-full gap-0 overflow-y-auto p-0 sm:max-w-md">
        {t && (
          <>
            <SheetHeader className="border-b px-6 pb-6 pt-7">
              <div className="flex items-center gap-3">
                <MerchantLogo name={t.merchant || t.name} logo={t.logo} size="lg" />
                <div className="min-w-0">
                  <SheetTitle className="truncate text-left text-lg">{pretty(name)}</SheetTitle>
                  <SheetDescription className="text-left">{day(t.date)} · {t.account_name}</SheetDescription>
                </div>
              </div>
              <p className={cn("figure mt-5 text-[56px]", t.amount_cents > 0 && !neutral && "text-emerald-700 dark:text-emerald-400", neutral && "text-muted-foreground")}>{t.amount_cents > 0 ? "+" : "−"}{money(Math.abs(t.amount_cents), t.currency || cur, true)}</p>
              <div className="mt-3 flex flex-wrap items-center gap-1.5">
                <Badge variant="secondary">{t.category_name}</Badge>
                {t.pending && <Badge variant="outline">Pending</Badge>}
                {rec && <Badge variant="secondary" className="gap-1 bg-sky-50 text-sky-800 dark:bg-sky-400/10 dark:text-sky-200"><CalendarClock className="size-3" />{rec.cadence}</Badge>}
                {flagged && <Badge variant="secondary" className="gap-1 bg-amber-50 text-amber-800 dark:bg-amber-400/15 dark:text-amber-300"><Flag className="size-3" />Unrecognized</Badge>}
              </div>
              {(t as Txn & { note?: string }).note && !flagged && <p className="mt-2 text-sm text-muted-foreground">“{(t as Txn & { note?: string }).note}”</p>}
              <p className="mt-2 text-xs text-muted-foreground">On your statement: {t.name}</p>
            </SheetHeader>

            <div className="space-y-6 px-6 py-6">
              {/* The subscription, and the one link that manages it */}
              {rec && (
                <section className="rounded-2xl border bg-gradient-to-b from-sky-50/70 to-transparent p-4 dark:from-sky-400/10">
                  <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">{rec.kind === "subscription" ? "Subscription" : "Recurring bill"}</p>
                  <div className="mt-2 flex items-baseline justify-between gap-3">
                    <p className="text-sm">Next charge <b>{day(rec.next_date, false)}</b>{rec.variable ? " (about)" : ""}</p>
                    <p className="figure text-2xl">{money(rec.monthly_cents * 12, cur)}<span className="ml-1 font-sans text-xs text-muted-foreground">a year</span></p>
                  </div>
                  {rec.price_change && <p className="mt-1.5 flex items-center gap-1.5 text-sm text-amber-700 dark:text-amber-300"><TrendingUp className="size-3.5" />Went up from {money(rec.price_change.from_cents, cur, true)} to {money(rec.price_change.to_cents, cur, true)}</p>}
                  {info?.manage_url
                    ? <Button asChild className="mt-3 w-full rounded-full"><a href={info.manage_url} target="_blank" rel="noopener noreferrer">{info.manage_label ?? "Manage"} at {info.name ?? pretty(name)} <ArrowUpRight /></a></Button>
                    : info && <Button asChild variant="outline" className="mt-3 w-full rounded-full"><a href={info.search_url} target="_blank" rel="noopener noreferrer"><Search />How to cancel {pretty(name)}</a></Button>}
                  {info?.tip && <p className="mt-2 text-xs text-muted-foreground">{info.tip}</p>}
                </section>
              )}

              {/* Who they are and how to reach them */}
              {info && (info.website || info.phone || (!rec && info.manage_url)) && (
                <section className="space-y-1">
                  <p className="mb-2 text-xs font-medium uppercase tracking-wide text-muted-foreground">Merchant</p>
                  {!rec && info.manage_url && <Row icon={ArrowUpRight} href={info.manage_url} label={info.manage_label ?? "Manage account"} />}
                  {info.website && <Row icon={Globe} href={info.website} label={info.website.replace("https://", "")} />}
                  {info.phone && <Row icon={Phone} href={`tel:${info.phone.replace(/[^\d+]/g, "")}`} label={`${info.phone} · customer service`} />}
                </section>
              )}

              {/* What you usually spend there */}
              {history && history.count > 1 && (
                <section>
                  <p className="mb-2 text-xs font-medium uppercase tracking-wide text-muted-foreground">You and {pretty(name)}, past year</p>
                  <div className="grid grid-cols-3 gap-2">
                    {[["Visits", String(history.count)], ["Spent", money(history.total, cur)], ["Typical", money(history.avg, cur)]].map(([k, v]) => (
                      <div key={k} className="rounded-xl bg-muted/60 px-3 py-2.5"><p className="text-[11px] text-muted-foreground">{k}</p><p className="figure mt-1 text-[22px]">{v}</p></div>
                    ))}
                  </div>
                  {history.months.length > 1 && (
                    <div className="mt-3 flex h-16 items-end gap-1.5">
                      {history.months.map((m, i) => {
                        const max = Math.max(...history.months.map((x) => x.cents));
                        return (
                          <div key={m.m} className="flex flex-1 flex-col items-center gap-1">
                            <motion.div initial={{ scaleY: 0 }} animate={{ scaleY: 1 }} transition={{ delay: i * 0.05, duration: 0.5, ease: [0.25, 1, 0.5, 1] }}
                              style={{ height: `${Math.max(6, (m.cents / max) * 48)}px`, transformOrigin: "bottom" }}
                              className={cn("w-full rounded-t", m.m === t.date.slice(0, 7) ? "bg-emerald-500" : "bg-foreground/15")} />
                            <span className="text-[10px] text-muted-foreground">{month(m.m)}</span>
                          </div>
                        );
                      })}
                    </div>
                  )}
                  {history.avg > 0 && -t.amount_cents > history.avg * 2.5 && history.count > 3 && (
                    <p className="mt-2 text-sm text-amber-700 dark:text-amber-300">This one is {(-t.amount_cents / history.avg).toFixed(1)}× your usual charge here.</p>
                  )}
                </section>
              )}

              {/* Things to do */}
              <section>
                <p className="mb-2 text-xs font-medium uppercase tracking-wide text-muted-foreground">Actions</p>
                <div className="grid grid-cols-2 gap-2">
                  <Action icon={SquarePen} label="Rename or re-file" onClick={() => (onEdit ? setEditing((v) => !v) : (onClose(), onSignUp()))} />
                  <Action icon={Search} label="All from here" onClick={() => { onClose(); onSearch(t.merchant || pretty(t.name)); }} />
                  {onAsk && <Action icon={Sparkles} label="Ask about it" onClick={() => { onClose(); onAsk(`Is my spending at ${pretty(name)} normal?`); }} />}
                  <Action icon={Flag} label={flagged ? "Recognized it" : "Don't recognize it"} active={flagged}
                    onClick={() => (onEdit ? onEdit({ id: t.id, note: flagged ? "" : `Unrecognized · ${new Date().toISOString().slice(0, 10)}` }).then(onClose) : (onClose(), onSignUp()))} />
                </div>
                {flagged && bank && (
                  <p className="mt-3 rounded-xl bg-amber-50 p-3 text-sm text-amber-900 dark:bg-amber-400/10 dark:text-amber-100">
                    If it still looks wrong, call the number on the back of your {bank.name} card and ask to dispute it. Most banks give you 60 days from the statement.
                  </p>
                )}
              </section>

              {editing && onEdit && <EditForm t={t} onEdit={onEdit} onRule={onRule} onDone={onClose} />}
            </div>
          </>
        )}
      </SheetContent>
    </Sheet>
  );
}

function Row({ icon: Icon, href, label }: { icon: typeof Globe; href: string; label: string }) {
  return (
    <a href={href} target={href.startsWith("tel:") ? undefined : "_blank"} rel="noopener noreferrer"
      className="group flex items-center gap-3 rounded-lg px-2 py-2 text-sm transition-colors hover:bg-muted">
      <Icon className="size-4 text-muted-foreground" /><span className="flex-1 truncate">{label}</span><ArrowUpRight className="size-3.5 text-muted-foreground opacity-0 transition-opacity group-hover:opacity-100" />
    </a>
  );
}

function Action({ icon: Icon, label, onClick, active }: { icon: typeof Globe; label: string; onClick: () => void; active?: boolean }) {
  return (
    <button onClick={onClick} className={cn("flex items-center gap-2.5 rounded-xl border bg-card px-3 py-2.5 text-left text-sm transition-colors hover:border-foreground/20 hover:bg-muted/50", active && "border-amber-300 bg-amber-50/60 dark:border-amber-400/35 dark:bg-amber-400/10")}>
      <Icon className="size-4 text-muted-foreground" />{label}
    </button>
  );
}

function EditForm({ t, onEdit, onRule, onDone }: { t: Txn; onEdit: (e: Edit) => Promise<void>; onRule?: (r: Rule) => Promise<void>; onDone: () => void }) {
  const [merchant, setMerchant] = useState(t.merchant || pretty(t.name));
  const [category, setCategory] = useState(t.category);
  const [note, setNote] = useState((t as Txn & { note?: string }).note ?? "");
  const [all, setAll] = useState(false);
  const [busy, setBusy] = useState(false);
  const save = async () => {
    setBusy(true);
    try {
      const name = merchant.trim() !== (t.merchant || pretty(t.name)) ? merchant.trim() : undefined;
      const cat = category !== t.category ? category : undefined;
      if (all && onRule && (name || cat)) await onRule({ match: (t.merchant || t.name).trim(), ...(cat ? { category: cat } : {}), ...(name ? { merchant: name } : {}) });
      await onEdit({ id: t.id, ...(cat ? { category: cat } : {}), ...(name ? { merchant: name } : {}), ...(note.trim() ? { note: note.trim() } : {}) });
      onDone();
    } finally { setBusy(false); }
  };
  return (
    <form className="space-y-4 rounded-2xl border p-4" onSubmit={(e) => { e.preventDefault(); save(); }}>
      <label className="block space-y-1.5 text-sm"><span className="text-muted-foreground">Name</span><Input value={merchant} onChange={(e) => setMerchant(e.target.value)} maxLength={60} /></label>
      <label className="block space-y-1.5 text-sm"><span className="text-muted-foreground">Category</span>
        <Select value={category} onValueChange={setCategory}>
          <SelectTrigger className="w-full" aria-label="Category for this transaction"><SelectValue /></SelectTrigger>
          <SelectContent>{Object.entries(CATEGORY_LABELS).map(([k, v]) => <SelectItem key={k} value={k}>{v}</SelectItem>)}</SelectContent>
        </Select></label>
      <label className="block space-y-1.5 text-sm"><span className="text-muted-foreground">Note</span><Input value={note} onChange={(e) => setNote(e.target.value)} maxLength={80} placeholder="e.g. split with Sam" /></label>
      <label className="flex items-start gap-2.5 text-sm">
        <input type="checkbox" className="mt-0.5 size-4 accent-emerald-600" checked={all} onChange={(e) => setAll(e.target.checked)} />
        <span>Do the same for every transaction from <b>{pretty(t.merchant || t.name)}</b>, past and future</span>
      </label>
      <Button type="submit" className="w-full" disabled={busy}>Save</Button>
    </form>
  );
}
