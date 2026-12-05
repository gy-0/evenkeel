import { txnAmount, txnCurrency } from "@/lib/balanceCoverage";
import { DrawerContent } from "@/components/ui/drawer";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { useEffect, useMemo, useRef, useState } from "react";
import { ArrowUpRight, ChevronDown, Flag, Gift, Globe, Phone, Search, Sparkles, SquarePen, TrendingUp } from "lucide-react";
import { getJson, type Overview, type Txn } from "@/api";
import AccountBadge from "./AccountBadge";
import MerchantLogo from "./MerchantLogo";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { useBottomSheet } from "@/components/ui/adaptive-sheet";
import { useSheetSide } from "@/components/Today";
import { CATEGORY_LABELS, catName, day, money, month, pretty } from "@/format";
import { useLang } from "@/i18n";
import { cn } from "@/lib/utils";
import { cadenceName, manageLabel, tipText, txnName } from "@/lib/zh";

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
export default function TxnSheet({ t, d, reviewAction, onClose, onEdit, onRule, onSignUp, onAsk, onSearch }: {
  reviewAction?: React.ReactNode;
  t: Txn | null; d: Overview; onClose: () => void; onSignUp: (reason?: string) => void; onAsk?: (q: string) => void; onSearch: (q: string) => void;
  onEdit?: (e: Edit) => Promise<void>; onRule?: (r: Rule) => Promise<void>;
}) {
  const cur = t ? txnCurrency(t,d) : null;
  const { zh, L } = useLang();
  const shown = t ? txnName(t, zh) : "";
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
    let current = true;
    setInfo(null);
    if (t && !instant) merchantInfo(t.merchant || t.name, t.logo).then(result => { if (current) setInfo(result); }).catch(() => {});
    return () => { current = false; };
  }, [t, instant]);
  const [flagState, setFlagState] = useState<"idle" | "saving" | "error">("idle");
  useEffect(() => { setEditing(false); setFlagState("idle"); }, [t?.account_id, t?.id]);

  const history = useMemo(() => {
    if (!t || !cur) return null;
    const k = key(t.merchant || t.name);
    const yearAgo = new Date(new Date(d.as_of).getTime() - 365 * 864e5).toISOString().slice(0, 10);
    const rows = d.transactions.filter((x) => txnCurrency(x,d) === cur && x.amount_cents < 0 && x.date >= yearAgo && key(x.merchant || x.name) === k);
    const total = -rows.reduce((s, x) => s + x.amount_cents, 0);
    const byMonth: Record<string, number> = {};
    for (const x of rows) byMonth[x.date.slice(0, 7)] = (byMonth[x.date.slice(0, 7)] ?? 0) - x.amount_cents;
    const months = Object.keys(byMonth).sort().slice(-6).map((m) => ({ m, cents: byMonth[m] }));
    return { count: rows.length, total, avg: rows.length ? total / rows.length : 0, months, recent: rows.slice(0, 5) };
  }, [t, d]);
  // On a phone the details come up from the bottom as a drawer; on desktop they float centred in a sculpted Dialog.
  const isMobile = useSheetSide() === "bottom";
  const BS = useBottomSheet(isMobile);
  const opener = useRef<HTMLElement | null>(null);
  const heading = useRef<HTMLDivElement>(null);
  const shownInfo = info ?? instant;
  const rec = t ? d.recurring.find((r) => key(r.merchant) === key(t.merchant || t.name) && r.account_id === t.account_id) : undefined;
  const acct = t ? d.accounts.find((a) => a.id === t.account_id) : undefined;
  const bank = acct?.institution_id ? d.institutions.find((i) => i.id === acct.institution_id) : undefined;
  const flagged = !!(t as Txn & { note?: string })?.note?.startsWith("Unrecognized");
  const neutral = !!t && (t.category === "TRANSFER_IN" || t.category === "TRANSFER_OUT" || t.subcategory === "LOAN_PAYMENTS_CREDIT_CARD_PAYMENT");

  const toggleFlag = async () => {
    if (!t || flagState === "saving") return;
    if (!onEdit) { onClose(); onSignUp(); return; }
    setFlagState("saving");
    try {
      await onEdit({ id: t.id, note: flagged ? "" : `Unrecognized · ${new Date().toISOString().slice(0, 10)}` });
      onClose();
    } catch { setFlagState("error"); }
  };

  const headerContent = t && (
    <>
      <div ref={heading} tabIndex={-1} style={{ outline: "none" }}>
        {isMobile ? (
          <BS.Description className="mb-3 text-xs font-medium">{L("Transaction details", "交易明细")}</BS.Description>
        ) : (
          <DialogDescription className="mb-2.5 text-xs font-medium text-[var(--pass-ink)]/70">{L("Transaction details", "交易明细")}</DialogDescription>
        )}
        <div className="flex items-center gap-3.5">
          <span data-vt="logo" className="inline-flex shrink-0"><MerchantLogo name={t.display_name || t.merchant || t.name} logo={t.logo} size="lg" className="ring-2 ring-white/90 shadow-sm" /></span>
          {isMobile ? (
            <BS.Title className="min-w-0 break-words text-xl font-medium leading-tight"><span data-vt="title">{shown}</span></BS.Title>
          ) : (
            <DialogTitle className="min-w-0 break-words text-xl font-semibold leading-tight tracking-[-0.02em] text-[var(--pass-ink)]"><span data-vt="title">{shown}</span></DialogTitle>
          )}
        </div>
      </div>
      <div className="mt-4 flex flex-wrap items-baseline gap-x-2">
        <p data-vt="amount" className={cn(cur ? "figure text-[clamp(36px,9vw,54px)]" : "text-2xl font-medium", "max-w-full break-words leading-none tabular-nums", t.amount_cents > 0 && !neutral && "text-positive", neutral && "text-muted-foreground")}>{txnAmount(t,d,zh)}</p>
        {cur && <span className="text-sm text-muted-foreground">{cur}</span>}
      </div>
      <div className="mt-2 flex flex-wrap items-center gap-x-2 text-sm tabular-nums">
        <span className="font-medium">{t.pending ? L("Pending", "处理中") : L("Posted", "已入账")}</span><span aria-hidden="true">·</span><span className="text-muted-foreground">{day(t.date)}</span>
      </div>
    </>
  );

  const metaSection = t && (
    <div className="px-6 pt-5 sm:px-7">
      <dl className="recessed rounded-2xl px-4 py-3.5 text-sm">
        <div className="flex items-center justify-between gap-4">
          <dt className="shrink-0 text-muted-foreground">{L("Bank account", "银行账户")}</dt>
          <dd className="min-w-0 text-right">
            <AccountBadge name={t.account_name || acct?.name} bankName={bank?.name} bankLogo={bank?.logo} mask={acct?.mask} group={acct?.group} />
          </dd>
        </div>
        <div className="mt-2.5 flex justify-between gap-4"><dt className="text-muted-foreground">{L("Category", "类别")}</dt><dd className="text-right font-medium">{catName(t.category_name, zh)}{rec && cur && ` · ${cadenceName(rec.cadence, zh)}`}</dd></div>
      </dl>
      <p className="py-3 text-sm"><span className="block text-xs text-muted-foreground">{L("On your statement:", "账单上显示：")}</span>{" "}<span className="break-words font-mono text-[13px]">{t.name}</span></p>
      {flagged && <p className="text-sm text-warning">{L("Unrecognized", "不认识这笔")}</p>}
      {(t as Txn & { note?: string }).note && !flagged && <p className="break-words text-sm">“{(t as Txn & { note?: string }).note}”</p>}
    </div>
  );

  const matchedPerk = useMemo(() => {
    if (!t || t.amount_cents >= 0 || !d.perks?.items?.length) return null;
    const byId = d.perks.items.find((p) => p.txn_ids.includes(t.id));
    if (byId) return byId;
    const label = (t.merchant || t.name || "").toLowerCase();
    return d.perks.items.find((p) => label.includes(p.merchant.toLowerCase().split(" ")[0])) ?? null;
  }, [t, d.perks]);

  const innerSections = t && (
            <div className="space-y-4 px-6 pb-6 sm:px-7">
              {/* Contextual merchant gift-card savings matched to real 12-month spend */}
              {matchedPerk && cur && (
                <section data-testid="txn-perk-card" className="rounded-2xl border border-[var(--acc)]/20 bg-[var(--acc)]/[0.05] px-4 py-3.5">
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <p className="inline-flex items-center gap-1.5 text-[11.5px] font-semibold text-[var(--acc)]">
                        <Gift className="size-3.5" aria-hidden="true" />
                        {L(`Partner gift card · Save ${matchedPerk.discount_pct}%`, `合作礼品卡 · 立省 ${matchedPerk.discount_pct}%`)}
                      </p>
                      <p className="mt-1 text-[13px] leading-snug text-foreground">
                        {zh
                          ? `过去一年你在 ${matchedPerk.merchant_zh} 花了 ${money(matchedPerk.spend_12m_cents, cur)}，用合作礼品卡一年约省 ${money(matchedPerk.yearly_savings_cents, cur)}。`
                          : `You spent ${money(matchedPerk.spend_12m_cents, cur)} at ${matchedPerk.merchant} in the last 12 months — save ~${money(matchedPerk.yearly_savings_cents, cur)}/yr.`}
                      </p>
                    </div>
                    <a
                      href={`/api/perks/go/${matchedPerk.id}?surface=txn_sheet`}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="press inline-flex h-8 shrink-0 items-center gap-1 rounded-full bg-[var(--acc)] px-3 text-[12px] font-semibold text-white hover:opacity-95"
                    >
                      {L("Save", "去省钱")}
                      <ArrowUpRight className="size-3" aria-hidden="true" />
                    </a>
                  </div>
                </section>
              )}

              {/* The subscription, and the one link that manages it */}
              {rec && (
                <section className="recessed px-4 py-4">
                  <p className="text-xs font-medium text-muted-foreground">{rec.kind === "subscription" ? L("Subscription", "订阅") : L("Recurring bill", "固定账单")}</p>
                  <div className="mt-2 flex items-baseline justify-between gap-3">
                    <p className="text-sm">{L("Next charge", "下次扣款")} <b>{day(rec.next_date, false)}</b>{rec.variable ? L(" (about)", "（大约）") : ""}</p>
                    <p className="figure shrink-0 whitespace-nowrap text-2xl">{money(rec.monthly_cents * 12, cur)}<span className="ml-1 font-sans text-xs text-muted-foreground">{L("a year", "/年")}</span></p>
                  </div>
                  {rec.price_change && <p className="mt-1.5 flex items-center gap-1.5 text-sm text-warning"><TrendingUp className="size-3.5" />{zh ? `从 ${money(rec.price_change.from_cents, cur, true)} 涨到了 ${money(rec.price_change.to_cents, cur, true)}` : `Went up from ${money(rec.price_change.from_cents, cur, true)} to ${money(rec.price_change.to_cents, cur, true)}`}</p>}
                  {shownInfo?.manage_url
                    ? <Button asChild className="mt-3 w-full rounded-full"><a href={shownInfo.manage_url} target="_blank" rel="noopener noreferrer">{zh ? `在 ${shownInfo.name ?? shown} ${manageLabel(shownInfo.manage_label, zh, { en: "Manage", zh: "管理" })}` : `${shownInfo.manage_label ?? "Manage"} at ${shownInfo.name ?? shown}`} <ArrowUpRight /></a></Button>
                    : shownInfo && <Button asChild variant="outline" className="mt-3 w-full rounded-full"><a href={shownInfo.search_url} target="_blank" rel="noopener noreferrer"><Search />{zh ? `怎么取消 ${shown}` : `How to cancel ${shown}`}</a></Button>}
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
                <details className="group recessed px-4 open:pb-3">
                  <summary className="flex min-h-11 cursor-pointer list-none items-center justify-between gap-3 text-sm font-medium">{L("Spending history", "消费记录")}<span className="ml-auto text-xs font-normal text-muted-foreground">{L("Past year", "过去一年")}</span><ChevronDown className="size-4 group-open:rotate-180" /></summary>
                  <div className="grid grid-cols-3 gap-2">
                    {[[L("Visits", "次数"), String(history.count)], [L("Spent", "共花了"), money(history.total, cur)], [L("Typical", "平均每次"), money(history.avg, cur)]].map(([k, v]) => (
                      <div key={k} className="rounded-xl bg-card px-3 py-2.5"><p className="micro">{k}</p><p className="tnum mt-1 text-[20px] font-light tracking-[-0.02em]">{v}</p></div>
                    ))}
                  </div>
                  {history.months.length > 1 && (
                    <div className="mt-3 flex h-16 items-end gap-1.5">
                      {history.months.map((m) => {
                        const max = Math.max(...history.months.map((x) => x.cents));
                        return (
                          <div key={m.m} className="flex flex-1 flex-col items-center gap-1">
                            <div
                              style={{ height: `${Math.max(6, (m.cents / max) * 48)}px`, transformOrigin: "bottom" }}
                              className={cn("w-full rounded-t", m.m === t.date.slice(0, 7) ? "bg-[var(--acc)]" : "bg-[var(--acc)]/20")} />
                            <span className="text-[10px] text-muted-foreground">{month(m.m)}</span>
                          </div>
                        );
                      })}
                    </div>
                  )}
                  {history.avg > 0 && -t.amount_cents > history.avg * 2.5 && history.count > 3 && (
                    <p className="mt-2 text-sm text-warning">{zh ? `这一笔是你在这里平时花费的 ${(-t.amount_cents / history.avg).toFixed(1)} 倍。` : `This one is ${(-t.amount_cents / history.avg).toFixed(1)}× your usual charge here.`}</p>
                  )}
                </details>
              )}

              {/* Money in: is it income you earned? The answer changes safe-to-spend, tax set-aside and deposit rhythms. */}
              {t.amount_cents > 0 && !t.pending && (
                <IncomeSection t={t} zh={zh} L={L} onEdit={onEdit} onSignUp={() => { onClose(); onSignUp(); }} />
              )}

              {/* Things to do */}
              <section>
                <p className="mb-2 text-xs font-medium text-muted-foreground">{L("Actions", "可以做什么")}</p>
                <div className="recessed grid grid-cols-2 gap-x-3 px-3">
                  <Action icon={SquarePen} label={L("Rename or re-file", "改名或重新分类")} onClick={() => (onEdit ? setEditing((v) => !v) : (onClose(), onSignUp(zh ? "创建免费账户，改过的名字和分类就永久生效，还会跨设备同步。" : "Create a free account and renamed merchants and re-filed categories stick — on every device.")))} />
                  <Action icon={Search} label={L("All from here", "这家的全部交易")} onClick={() => { onClose(); onSearch(t.display_name || t.merchant || pretty(t.name)); }} />
                  {onAsk && <Action icon={Sparkles} label={L("Ask about it", "用 Ask 问问")} onClick={() => { onClose(); onAsk(zh ? `我在 ${shown} 的花费正常吗？` : `Is my spending at ${shown} normal?`); }} />}
                  <Action icon={Flag} label={flagState === "saving" ? L("Saving…", "保存中…") : flagged ? L("Recognized it", "认出来了") : L("Don't recognize it", "不认识这笔")} active={flagged} disabled={flagState === "saving"}
                    onClick={toggleFlag} />
                </div>
                {flagState === "error" && <p role="alert" className="text-sm">{L("Couldn’t save. Try again.", "未能保存，请重试。")}</p>}
                {flagged && bank && (
                  <p className="recessed mt-3 p-3 text-sm text-warning">
                    {zh
                      ? `如果还是觉得不对，打 ${bank.name} 卡背面的电话申请争议处理。大多数银行允许在账单出来后 60 天内提出。`
                      : `If it still looks wrong, call the number on the back of your ${bank.name} card and ask to dispute it. Most banks give you 60 days from the statement.`}
                  </p>
                )}
              </section>

              {editing && onEdit && <EditForm t={t} zh={zh} onEdit={onEdit} onRule={onRule} onDone={onClose} />}
            </div>
  );

  const footerContent = t && (
    <footer className="sticky bottom-0 mt-auto flex items-start gap-3 border-t bg-card/95 px-6 py-3.5 backdrop-blur-md sm:px-7">
      {reviewAction && <div aria-live="polite" className="min-w-0 flex-1 [&>div]:mt-0 [&_button]:min-h-11 [&_button]:w-full">{reviewAction}</div>}
      <Button className="min-h-11 flex-1 rounded-full" onClick={onClose}>{L("Done", "完成")}</Button>
    </footer>
  );

  const onOpenAutoFocus = (e: Event) => {
    opener.current = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    e.preventDefault();
    heading.current?.focus({ preventScroll: true });
  };
  const onCloseAutoFocus = (e: Event) => {
    if (opener.current?.isConnected) { e.preventDefault(); opener.current.focus({ preventScroll: true }); }
  };

  if (isMobile) {
    return (
      <BS.Root open={!!t} onOpenChange={(o) => !o && onClose()}>
        <DrawerContent data-vt-sheet="" className="bg-background motion-reduce:animate-none! motion-reduce:transition-none!"
          onOpenAutoFocus={onOpenAutoFocus} onCloseAutoFocus={onCloseAutoFocus}>
          {t && (
            <div className="max-h-[85dvh] overflow-y-auto">
              <BS.Header className="gap-0 px-6 pb-0 pt-5">{headerContent}</BS.Header>
              {metaSection}
              {innerSections}
              {footerContent}
            </div>
          )}
        </DrawerContent>
      </BS.Root>
    );
  }

  return (
    <Dialog open={!!t} onOpenChange={(o) => !o && onClose()}>
      <DialogContent data-vt-sheet=""
        className="max-h-[86dvh] gap-0 overflow-y-auto rounded-[28px] border border-white/80 bg-card/98 p-0 shadow-[var(--shadow-float)] backdrop-blur-2xl motion-reduce:animate-none! motion-reduce:transition-none! sm:max-w-lg"
        onOpenAutoFocus={onOpenAutoFocus} onCloseAutoFocus={onCloseAutoFocus}>
        {t && (
          <>
            <DialogHeader className="move-atmo-head gap-0 px-7 pb-5 pt-6 text-left">{headerContent}</DialogHeader>
            {metaSection}
            {innerSections}
            {footerContent}
          </>
        )}
      </DialogContent>
    </Dialog>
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
  const [failed, setFailed] = useState(false);
  const counts = tx.income ?? (t.category === "INCOME");
  const corrected = tx.income_override !== undefined;
  const set = async (income: boolean | null) => {
    if (!onEdit) { onSignUp(zh ? "创建免费账户，纠正就会一直生效：能放心花的钱和预留税款都按你说的算。" : "Create a free account and your correction sticks: the safe-to-spend number and the tax set-aside follow your word."); return; }
    setBusy(true); setFailed(false);
    try { await onEdit({ id: t.id, income }); } catch { setFailed(true); } finally { setBusy(false); }
  };
  return (
    <section className="recessed px-4 py-4" aria-busy={busy}>
      <div className="flex items-baseline justify-between gap-2">
        <p className="text-xs font-medium text-muted-foreground">{L("Money in", "进账")}</p>
        {corrected && (
          <button onClick={() => set(null)} disabled={busy} className="min-h-11 text-xs text-muted-foreground underline-offset-2 hover:underline">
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
      {failed && <p role="alert" className="mt-2 text-sm">{L("Couldn’t save the correction. Try again.", "未能保存纠正，请重试。")}</p>}
      <div className="mt-3 grid grid-cols-2 gap-2">
        <button disabled={busy} onClick={() => set(true)}
          className={cn("min-h-11 rounded-xl border px-3 py-2 text-sm font-medium transition-colors",
            counts && corrected ? "border-foreground bg-muted text-foreground"
              : "bg-card hover:border-border hover:bg-muted")}>
          {counts && corrected ? "✓ " : ""}{L("It's income", "这是收入")}
        </button>
        <button disabled={busy} onClick={() => set(false)}
          className={cn("rounded-xl border px-3 py-2 text-sm font-medium transition-colors",
            !counts && corrected ? "border-foreground bg-muted text-foreground"
              : "bg-card hover:border-border hover:bg-muted")}>
          {!counts && corrected ? "✓ " : ""}{L("It isn't", "不是收入")}
        </button>
      </div>
    </section>
  );
}

function Row({ icon: Icon, href, label }: { icon: typeof Globe; href: string; label: string }) {
  return (
    <a href={href} target={href.startsWith("tel:") ? undefined : "_blank"} rel="noopener noreferrer"
      className="group flex min-h-11 items-center gap-3 rounded-lg px-2 py-2 text-sm transition-colors hover:bg-muted">
      <Icon className="size-4 text-muted-foreground" /><span className="flex-1 truncate">{label}</span><ArrowUpRight className="size-3.5 text-muted-foreground opacity-0 transition-opacity group-hover:opacity-100" />
    </a>
  );
}

function Action({ icon: Icon, label, onClick, active, disabled }: { icon: typeof Globe; label: string; onClick: () => void; active?: boolean; disabled?: boolean }) {
  return (
    <button disabled={disabled} onClick={onClick} className={cn("flex min-h-11 items-center gap-2 px-1 py-2.5 text-left text-sm [&>svg]:shrink-0 transition-colors hover:border-foreground/20 hover:bg-muted/50", active && "border-border bg-muted")}>
      <Icon className="size-4 text-muted-foreground" />{label}
    </button>
  );
}

function EditForm({ t, zh, onEdit, onRule, onDone }: { t: Txn; zh: boolean; onEdit: (e: Edit) => Promise<void>; onRule?: (r: Rule) => Promise<void>; onDone: () => void }) {
  const initial = t.display_name || t.merchant || pretty(t.name);
  const [merchant, setMerchant] = useState(initial);
  const [category, setCategory] = useState(t.category);
  const [note, setNote] = useState((t as Txn & { note?: string }).note ?? "");
  const [all, setAll] = useState(false);
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  const save = async () => {
    setBusy(true); setFailed(false);
    try {
      const name = merchant.trim() !== initial ? merchant.trim() : undefined;
      const cat = category !== t.category ? category : undefined;
      if (all && onRule && (name || cat)) await onRule({ match: (t.merchant || t.name).trim(), ...(cat ? { category: cat } : {}), ...(name ? { merchant: name } : {}) });
      await onEdit({ id: t.id, ...(cat ? { category: cat } : {}), ...(name ? { merchant: name } : {}), ...(note.trim() ? { note: note.trim() } : {}) });
      onDone();
    } catch { setFailed(true); } finally { setBusy(false); }
  };
  return (
    <form className="space-y-4 rounded-2xl border p-4" onSubmit={(e) => { e.preventDefault(); save(); }}>
      <label className="block space-y-1.5 text-sm"><span className="text-muted-foreground">{zh ? "名称" : "Name"}</span><Input autoFocus value={merchant} onChange={(e) => setMerchant(e.target.value)} maxLength={60} /></label>
      <label className="block space-y-1.5 text-sm"><span className="text-muted-foreground">{zh ? "类别" : "Category"}</span>
        <Select value={category} onValueChange={setCategory}>
          <SelectTrigger className="w-full" aria-label={zh ? "这笔交易的类别" : "Category for this transaction"}><SelectValue /></SelectTrigger>
          <SelectContent>{Object.entries(CATEGORY_LABELS).map(([k, v]) => <SelectItem key={k} value={k}>{catName(v, zh)}</SelectItem>)}</SelectContent>
        </Select></label>
      <label className="block space-y-1.5 text-sm"><span className="text-muted-foreground">{zh ? "备注" : "Note"}</span><Input value={note} onChange={(e) => setNote(e.target.value)} maxLength={80} placeholder={zh ? "比如：和 Sam 平摊" : "e.g. split with Sam"} /></label>
      <label className="flex items-start gap-2.5 text-sm">
        <input type="checkbox" className="mt-0.5 size-4 accent-[oklch(0.2_0_0)]" checked={all} onChange={(e) => setAll(e.target.checked)} />
        {zh
          ? <span>对 <b>{txnName(t, zh)}</b> 过去和以后的每笔交易都这样处理</span>
          : <span>Do the same for every transaction from <b>{txnName(t, zh)}</b>, past and future</span>}
      </label>
      {failed && <p role="alert" className="text-sm">{zh ? "未能保存更改，请重试。" : "Couldn’t save your changes. Try again."}</p>}
      <Button type="submit" className="w-full" disabled={busy}>{zh ? "保存" : "Save"}</Button>
    </form>
  );
}
