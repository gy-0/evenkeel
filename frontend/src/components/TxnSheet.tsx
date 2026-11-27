import { useEffect, useMemo, useState } from "react";
import { motion } from "motion/react";
import { ArrowUpRight, CalendarClock, Flag, Globe, Phone, Search, Sparkles, SquarePen, TrendingUp } from "lucide-react";
import { getJson, type Overview, type Txn } from "@/api";
import MerchantLogo from "./MerchantLogo";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { useBottomSheet } from "@/components/ui/adaptive-sheet";
import { useSheetSide } from "@/components/Today";
import { CATEGORY_LABELS, catName, day, money, month, pretty } from "@/format";
import { useAppLang } from "@/i18n";
import { cn } from "@/lib/utils";
import { cadenceName, manageLabel, merchantName, tipText } from "@/lib/zh";

export type MerchantInfo = { domain: string | null; website: string | null; name?: string; manage_url: string | null; manage_label: string | null; phone: string | null; tip: string | null; search_url: string };
type Edit = { id: string; category?: string; merchant?: string; note?: string; income?: boolean | null };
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
  t: Txn | null; d: Overview; onClose: () => void; onSignUp: (reason?: string) => void; onAsk?: (q: string) => void; onSearch: (q: string) => void;
  onEdit?: (e: Edit) => Promise<void>; onRule?: (r: Rule) => Promise<void>;
}) {
  const cur = d.currency;
  const zh = useAppLang()[0] === "zh";
  const L = (en: string, cn: string) => (zh ? cn : en);
  const name = t ? t.merchant || pretty(t.name) : "";
  const shown = zh ? merchantName(name, zh) : pretty(name);
  const [info, setInfo] = useState<MerchantInfo | null>(null);
  const [editing, setEditing] = useState(false);
  // What the overview already knows about this merchant shows at once; the request only fills in anything missing.
  const instant = useMemo<MerchantInfo | null>(() => {
    const k = t ? t.merchant || t.name : "";
    const site = k ? d.merchant_sites?.[k] : undefined;
    return site ? { manage_url: null, manage_label: null, phone: null, tip: null, ...site,
      search_url: `https://www.google.com/search?q=${encodeURIComponent(`how to cancel ${k.trim().slice(0, 60)} subscription`)}` } : null;
  }, [t, d]);
  useEffect(() => {
    setInfo(null); setEditing(false);
    if (t && !instant) merchantInfo(t.merchant || t.name, t.logo).then(setInfo).catch(() => {});
  }, [t, instant]);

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
  // On a phone in the preview, the details come up from the bottom as a drawer you can drag away.
  const BS = useBottomSheet(useSheetSide() === "bottom");
  const shownInfo = info ?? instant;
  const rec = t ? d.recurring.find((r) => key(r.merchant) === key(t.merchant || t.name) && r.account_id === t.account_id) : undefined;
  const acct = t ? d.accounts.find((a) => a.id === t.account_id) : undefined;
  const bank = acct?.institution_id ? d.institutions.find((i) => i.id === acct.institution_id) : undefined;
  const flagged = !!(t as Txn & { note?: string })?.note?.startsWith("Unrecognized");
  const neutral = !!t && (t.category === "TRANSFER_IN" || t.category === "TRANSFER_OUT" || t.subcategory === "LOAN_PAYMENTS_CREDIT_CARD_PAYMENT");

  return (
    <BS.Root open={!!t} onOpenChange={(o) => !o && onClose()}>
      <BS.Content side="right" className="w-full gap-0 overflow-y-auto p-0 sm:max-w-md">
        {t && (
          <>
            <BS.Header className="border-b px-6 pb-6 pt-7">
              <div className="flex items-center gap-3">
                <MerchantLogo name={t.merchant || t.name} logo={t.logo} size="lg" />
                <div className="min-w-0">
                  <BS.Title className="truncate text-left text-lg">{shown}</BS.Title>
                  <BS.Description className="text-left">{day(t.date)} · {t.account_name}</BS.Description>
                </div>
              </div>
              <p className={cn("figure mt-5 text-[56px]", t.amount_cents > 0 && !neutral && "text-emerald-700 dark:text-emerald-400", neutral && "text-muted-foreground")}>{t.amount_cents > 0 ? "+" : "−"}{money(Math.abs(t.amount_cents), t.currency || cur, true)}</p>
              <div className="mt-3 flex flex-wrap items-center gap-1.5">
                <Badge variant="secondary" className="shrink-0 whitespace-nowrap">{catName(t.category_name, zh)}</Badge>
                {t.pending && <Badge variant="outline" className="shrink-0 whitespace-nowrap">{L("Pending", "处理中")}</Badge>}
                {rec && <Badge variant="secondary" className="shrink-0 gap-1 whitespace-nowrap bg-sky-50 text-sky-800 dark:bg-sky-400/10 dark:text-sky-200"><CalendarClock className="size-3" />{cadenceName(rec.cadence, zh)}</Badge>}
                {flagged && <Badge variant="secondary" className="shrink-0 gap-1 whitespace-nowrap bg-amber-50 text-amber-800 dark:bg-amber-400/15 dark:text-amber-300"><Flag className="size-3" />{L("Unrecognized", "不认识这笔")}</Badge>}
              </div>
              {(t as Txn & { note?: string }).note && !flagged && <p className="mt-2 text-sm text-muted-foreground">“{(t as Txn & { note?: string }).note}”</p>}
              <p className="mt-2 text-xs text-muted-foreground">{L("On your statement:", "账单上显示：")} {t.name}</p>
            </BS.Header>

            <div className="space-y-6 px-6 py-6">
              {/* The subscription, and the one link that manages it */}
              {rec && (
                <section className="rounded-2xl border bg-gradient-to-b from-sky-50/70 to-transparent p-4 dark:from-sky-400/10">
                  <p className="text-xs font-medium text-muted-foreground">{rec.kind === "subscription" ? L("Subscription", "订阅") : L("Recurring bill", "固定账单")}</p>
                  <div className="mt-2 flex items-baseline justify-between gap-3">
                    <p className="text-sm">{L("Next charge", "下次扣款")} <b>{day(rec.next_date, false)}</b>{rec.variable ? L(" (about)", "（大约）") : ""}</p>
                    <p className="figure shrink-0 whitespace-nowrap text-2xl">{money(rec.monthly_cents * 12, cur)}<span className="ml-1 font-sans text-xs text-muted-foreground">{L("a year", "/年")}</span></p>
                  </div>
                  {rec.price_change && <p className="mt-1.5 flex items-center gap-1.5 text-sm text-amber-700 dark:text-amber-300"><TrendingUp className="size-3.5" />{zh ? `从 ${money(rec.price_change.from_cents, cur, true)} 涨到了 ${money(rec.price_change.to_cents, cur, true)}` : `Went up from ${money(rec.price_change.from_cents, cur, true)} to ${money(rec.price_change.to_cents, cur, true)}`}</p>}
                  {shownInfo?.manage_url
                    ? <Button asChild className="mt-3 w-full rounded-full"><a href={shownInfo.manage_url} target="_blank" rel="noopener noreferrer">{zh ? `在 ${shownInfo.name ?? shown} ${manageLabel(shownInfo.manage_label, zh, { en: "Manage", zh: "管理" })}` : `${shownInfo.manage_label ?? "Manage"} at ${shownInfo.name ?? pretty(name)}`} <ArrowUpRight /></a></Button>
                    : shownInfo && <Button asChild variant="outline" className="mt-3 w-full rounded-full"><a href={shownInfo.search_url} target="_blank" rel="noopener noreferrer"><Search />{zh ? `怎么取消 ${shown}` : `How to cancel ${pretty(name)}`}</a></Button>}
                  {tipText(shownInfo?.tip, zh) && <p className="mt-2 text-xs text-muted-foreground">{tipText(shownInfo?.tip, zh)}</p>}
                </section>
              )}

              {/* Who they are and how to reach them */}
              {shownInfo && (shownInfo.website || shownInfo.phone || (!rec && shownInfo.manage_url)) && (
                <section className="space-y-1">
                  <p className="mb-2 text-xs font-medium text-muted-foreground">{L("Merchant", "商家")}</p>
                  {!rec && shownInfo.manage_url && <Row icon={ArrowUpRight} href={shownInfo.manage_url} label={manageLabel(shownInfo.manage_label, zh, { en: "Manage account", zh: "管理账户" })} />}
                  {shownInfo.website && <Row icon={Globe} href={shownInfo.website} label={shownInfo.website.replace("https://", "")} />}
                  {shownInfo.phone && <Row icon={Phone} href={`tel:${shownInfo.phone.replace(/[^\d+]/g, "")}`} label={`${shownInfo.phone} · ${L("customer service", "客服")}`} />}
                </section>
              )}

              {/* What you usually spend there */}
              {history && history.count > 1 && (
                <section>
                  <p className="mb-2 text-xs font-medium text-muted-foreground">{zh ? `过去一年你在 ${shown}` : `You and ${pretty(name)}, past year`}</p>
                  <div className="grid grid-cols-3 gap-2">
                    {[[L("Visits", "次数"), String(history.count)], [L("Spent", "共花了"), money(history.total, cur)], [L("Typical", "平均每次"), money(history.avg, cur)]].map(([k, v]) => (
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
                    <p className="mt-2 text-sm text-amber-700 dark:text-amber-300">{zh ? `这一笔是你在这里平时花费的 ${(-t.amount_cents / history.avg).toFixed(1)} 倍。` : `This one is ${(-t.amount_cents / history.avg).toFixed(1)}× your usual charge here.`}</p>
                  )}
                </section>
              )}

              {/* Money in: is it income you earned? The answer changes safe-to-spend, tax set-aside and deposit rhythms. */}
              {t.amount_cents > 0 && !t.pending && (
                <IncomeSection t={t} zh={zh} L={L} onEdit={onEdit} onSignUp={() => { onClose(); onSignUp(); }} />
              )}

              {/* Things to do */}
              <section>
                <p className="mb-2 text-xs font-medium text-muted-foreground">{L("Actions", "可以做什么")}</p>
                <div className="grid grid-cols-2 gap-2">
                  <Action icon={SquarePen} label={L("Rename or re-file", "改名或重新分类")} onClick={() => (onEdit ? setEditing((v) => !v) : (onClose(), onSignUp(zh ? "创建免费账户，改过的名字和分类就永久生效，还会跨设备同步。" : "Create a free account and renamed merchants and re-filed categories stick — on every device.")))} />
                  <Action icon={Search} label={L("All from here", "这家的全部交易")} onClick={() => { onClose(); onSearch(t.merchant || pretty(t.name)); }} />
                  {onAsk && <Action icon={Sparkles} label={L("Ask about it", "用 Ask 问问")} onClick={() => { onClose(); onAsk(zh ? `我在 ${shown} 的花费正常吗？` : `Is my spending at ${pretty(name)} normal?`); }} />}
                  <Action icon={Flag} label={flagged ? L("Recognized it", "认出来了") : L("Don't recognize it", "不认识这笔")} active={flagged}
                    onClick={() => (onEdit ? onEdit({ id: t.id, note: flagged ? "" : `Unrecognized · ${new Date().toISOString().slice(0, 10)}` }).then(onClose) : (onClose(), onSignUp()))} />
                </div>
                {flagged && bank && (
                  <p className="mt-3 rounded-xl bg-amber-50 p-3 text-sm text-amber-900 dark:bg-amber-400/10 dark:text-amber-100">
                    {zh
                      ? `如果还是觉得不对，打 ${bank.name} 卡背面的电话申请争议处理。大多数银行允许在账单出来后 60 天内提出。`
                      : `If it still looks wrong, call the number on the back of your ${bank.name} card and ask to dispute it. Most banks give you 60 days from the statement.`}
                  </p>
                )}
              </section>

              {editing && onEdit && <EditForm t={t} zh={zh} onEdit={onEdit} onRule={onRule} onDone={onClose} />}
            </div>
          </>
        )}
      </BS.Content>
    </BS.Root>
  );
}

/** For money in: what Plainsight currently counts it as, and the member's one-tap correction.
 *  The bank files every deposit as it sees fit; a tax refund or a rebate counted as income inflates the
 *  safe-to-spend number, the tax set-aside and the deposit rhythm — so the member's word wins everywhere. */
function IncomeSection({ t, zh, L, onEdit, onSignUp }: {
  t: Txn; zh: boolean; L: (en: string, cn: string) => string; onEdit?: (e: Edit) => Promise<void>; onSignUp: (reason?: string) => void;
}) {
  const tx = t as Txn & { income?: boolean; income_override?: boolean };
  const [busy, setBusy] = useState(false);
  const counts = tx.income ?? (t.category === "INCOME");
  const corrected = tx.income_override !== undefined;
  const set = async (income: boolean | null) => {
    if (!onEdit) { onSignUp(zh ? "创建免费账户，纠正就会一直生效：能放心花的钱和预留税款都按你说的算。" : "Create a free account and your correction sticks: the safe-to-spend number and the tax set-aside follow your word."); return; }
    setBusy(true);
    try { await onEdit({ id: t.id, income }); } finally { setBusy(false); }
  };
  return (
    <section className={cn("rounded-2xl border p-4", corrected ? "border-emerald-200 bg-emerald-50/50 dark:border-emerald-400/20 dark:bg-emerald-400/5" : "bg-muted/30")}>
      <div className="flex items-baseline justify-between gap-2">
        <p className="text-xs font-medium text-muted-foreground">{L("Money in", "进账")}</p>
        {corrected && (
          <button onClick={() => set(null)} disabled={busy} className="text-[11px] text-muted-foreground underline-offset-2 hover:underline">
            {L("back to the bank's filing", "恢复银行原始分类")}
          </button>
        )}
      </div>
      <p className="mt-1.5 text-sm leading-snug">
        {counts
          ? (corrected
            ? L("You confirmed this is income you earned. It counts toward income, tax set-aside and deposit rhythms.", "你已确认这是挣的收入。它会计入收入、预留税款和进账规律。")
            : L("Your bank filed this as income, so it counts toward income, tax set-aside and deposit rhythms. Is that right?",
                "银行把这笔钱记为收入，所以它会计入收入、预留税款和进账规律。对吗？"))
          : (corrected
            ? L("You marked this as not income: a refund, a transfer or money passing through. It's left out of every income figure.", "你标记了这不是收入（退款、转账或经手的钱），所有收入数字都不含它。")
            : L("This isn't counted as income. If it's money you earned, say so and your income figures will count it.",
                "这笔钱没有计入收入。如果这是你挣的，说一声，收入数字就会算上它。"))}
      </p>
      <div className="mt-3 grid grid-cols-2 gap-2">
        <button disabled={busy} onClick={() => set(true)}
          className={cn("rounded-xl border px-3 py-2 text-sm font-medium transition-colors",
            counts && corrected ? "border-emerald-500/50 bg-emerald-500/10 text-emerald-800 dark:text-emerald-200"
              : "bg-card hover:border-emerald-500/40 hover:bg-emerald-50/60 dark:hover:bg-emerald-400/5")}>
          {counts && corrected ? "✓ " : ""}{L("It's income", "这是收入")}
        </button>
        <button disabled={busy} onClick={() => set(false)}
          className={cn("rounded-xl border px-3 py-2 text-sm font-medium transition-colors",
            !counts && corrected ? "border-amber-500/50 bg-amber-500/10 text-amber-800 dark:text-amber-200"
              : "bg-card hover:border-amber-500/40 hover:bg-amber-50/60 dark:hover:bg-amber-400/5")}>
          {!counts && corrected ? "✓ " : ""}{L("It isn't", "不是收入")}
        </button>
      </div>
    </section>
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
    <button onClick={onClick} className={cn("flex items-center gap-2.5 rounded-xl border bg-card px-3 py-2.5 text-left text-sm [&>svg]:shrink-0 transition-colors hover:border-foreground/20 hover:bg-muted/50", active && "border-amber-300 bg-amber-50/60 dark:border-amber-400/35 dark:bg-amber-400/10")}>
      <Icon className="size-4 text-muted-foreground" />{label}
    </button>
  );
}

function EditForm({ t, zh, onEdit, onRule, onDone }: { t: Txn; zh: boolean; onEdit: (e: Edit) => Promise<void>; onRule?: (r: Rule) => Promise<void>; onDone: () => void }) {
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
      <label className="block space-y-1.5 text-sm"><span className="text-muted-foreground">{zh ? "名称" : "Name"}</span><Input value={merchant} onChange={(e) => setMerchant(e.target.value)} maxLength={60} /></label>
      <label className="block space-y-1.5 text-sm"><span className="text-muted-foreground">{zh ? "类别" : "Category"}</span>
        <Select value={category} onValueChange={setCategory}>
          <SelectTrigger className="w-full" aria-label={zh ? "这笔交易的类别" : "Category for this transaction"}><SelectValue /></SelectTrigger>
          <SelectContent>{Object.entries(CATEGORY_LABELS).map(([k, v]) => <SelectItem key={k} value={k}>{catName(v, zh)}</SelectItem>)}</SelectContent>
        </Select></label>
      <label className="block space-y-1.5 text-sm"><span className="text-muted-foreground">{zh ? "备注" : "Note"}</span><Input value={note} onChange={(e) => setNote(e.target.value)} maxLength={80} placeholder={zh ? "比如：和 Sam 平摊" : "e.g. split with Sam"} /></label>
      <label className="flex items-start gap-2.5 text-sm">
        <input type="checkbox" className="mt-0.5 size-4 accent-emerald-600" checked={all} onChange={(e) => setAll(e.target.checked)} />
        {zh
          ? <span>对 <b>{merchantName(t.merchant || t.name, zh)}</b> 过去和以后的每笔交易都这样处理</span>
          : <span>Do the same for every transaction from <b>{pretty(t.merchant || t.name)}</b>, past and future</span>}
      </label>
      <Button type="submit" className="w-full" disabled={busy}>{zh ? "保存" : "Save"}</Button>
    </form>
  );
}
