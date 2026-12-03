import { coverage, coverageText, planningAvailable } from "@/lib/balanceCoverage";
import { HeroAmount } from "@/components/kit";
import { EASE_OUT } from "@/lib/motion";
import { BRAND } from "@/brand";
import { useEffect, useState } from "react";
import { motion, useReducedMotion } from "motion/react";
import { ArrowRight, Check, Loader2 } from "lucide-react";
import type { Overview, SafeToSpend } from "@/api";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import MerchantLogo from "./MerchantLogo";
import { Odometer } from "./motion";
import { day, money } from "@/format";
import { useLang } from "@/i18n";
import { cn } from "@/lib/utils";
import { showPerDay } from "@/safe";


/**
 * Right after a demo opens or the first bank links: no setup, just the one number and how it's made.
 * Then one optional question (do you pay your own taxes?), which sets taxes aside and updates the number.
 */
export default function RevealDialog({ d, safe, bank, open, onClose, selfEmployed, onTaxes, onDetails, onSignUp, onActivity }: {
  d: Overview; safe: SafeToSpend | null; bank: string; open: boolean; onClose: () => void;
  selfEmployed: boolean | null; onTaxes: (yes: boolean) => Promise<void> | void; onDetails: () => void;
  /** Shown only in the demo: the honest next step after the number lands. */
  onActivity?: () => void;
  onSignUp?: () => void;
}) {
  const { zh } = useLang();
  const cur = d.currency;
  const c = coverage(d);
  const demo = d.source.kind === "demo";
  const inst = demo ? null : d.institutions.find((i) => i.name === bank);
  const institutions = inst ? [inst] : d.institutions.filter((i) => !i.duplicate);
  const member = d.source.kind === "account";
  const syncing = member && d.source.syncing;
  const stale = member && (!!d.source.missing?.length || d.institutions.some(i => i.stale || i.error));
  const hasPosition = c.counted > 0 && Number.isSafeInteger(d.net_worth.net_cents);
  const history = d.transactions.length > 0;
  const canPlan = !syncing && !stale && hasPosition && !!safe && planningAvailable(d);
  const when = day(safe?.until, false);
  const [showPlanning, setPlanning] = useState(false);
  const [answer, setAnswer] = useState<boolean | null>(null);
  const [busy, setBusy] = useState(false);
  useEffect(() => { if (open) { setAnswer(null); setPlanning(false); } }, [open]);
  const asked = selfEmployed !== null && answer === null;  // already answered earlier: don't ask again
  const reply = async (yes: boolean) => { setBusy(true); setAnswer(yes); await onTaxes(yes); setBusy(false); };
  const planning = showPlanning && !!safe && canPlan;
  const over = !!safe && safe.cents < 0;
  const rows: [string, string, number][] = !safe ? [] : [
    ["cash", zh ? "现金" : "Cash", safe.cash_cents],
    ["bills", zh ? `${when}前的账单` : `Bills before ${when}`, -safe.bills_cents],
    ...(safe.tax_cents > 0 || safe.self_employed ? [["tax", zh ? "留给税" : "Taxes", -safe.tax_cents] as [string, string, number]] : []),
    ["cushion", (zh ? `安全垫（${safe.cushion_months} 个月）` : `Cushion (${safe.cushion_months} mo)`)
      + ((safe.cushion_target_cents ?? safe.cushion_cents) > safe.cushion_cents ? (zh ? ` · 目标 ${money(safe.cushion_target_cents!, cur)}` : ` · target ${money(safe.cushion_target_cents!, cur)}`) : ""), -safe.cushion_cents],
  ];
  // The figure tells the same story as the rows: it starts at cash and steps down as each set-aside lands,
  // settling exactly on the safe number. Reduced motion skips the theatre.
  const reduced = useReducedMotion();
  const [stage, setStage] = useState(rows.length);
  useEffect(() => {
    if (reduced || !planning) { setStage(rows.length); return; }
    setStage(1);
    const ids = rows.slice(1).map((_, k) => window.setTimeout(() => setStage(k + 2), 520 + k * 420));
    return () => ids.forEach(window.clearTimeout);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [reduced, open, planning, safe?.cash_cents, rows.length]);
  const shown = rows.slice(0, stage).reduce((sum, [, , c]) => sum + c, 0);
  const lead = safe?.until_kind === "income" ? (zh ? `${when}下一笔钱进来前，你能放心花` : `Until ${when}, you can safely spend`)
    : (zh ? `到${when}，你能放心花` : `Through ${when}, you can safely spend`);
  return (
    <Dialog open={open} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-h-[90dvh] overflow-y-auto p-0 max-sm:bottom-3 max-sm:top-auto max-sm:w-[calc(100%-1.5rem)] max-sm:translate-y-0 max-sm:rounded-3xl sm:max-w-lg">
        <div className="px-6 pb-3 pt-6 sm:px-8">
          <DialogHeader className="gap-0 text-left">
            <div className="flex items-center justify-between gap-4">
              <div className="flex -space-x-2.5">
                {institutions.slice(0, 5).map((i) => <MerchantLogo key={i.id} name={i.name} logo={i.logo} className="size-9 ring-2 ring-card" />)}
              </div>
              {demo && <span className="rounded-full border px-2.5 py-1 text-xs font-medium text-muted-foreground">{zh ? "演示" : "Demo"}</span>}
            </div>
            <DialogDescription className="mt-5 text-[13px] text-muted-foreground">
              {demo ? (zh ? "示例家庭" : "Sample household") : inst?.name || (zh ? "银行账户" : "Bank accounts")}
            </DialogDescription>
            <DialogTitle className="mt-1.5 text-[17px] font-medium leading-snug text-foreground">{planning ? lead : zh ? "账户总览" : "Your accounts at a glance"}</DialogTitle>
            {member && !planning && <div role="status" className="mt-4 border-y py-3 text-sm leading-relaxed">
              <p className="font-medium">{stale ? (zh ? "部分银行数据未能更新" : "Some bank data couldn’t be refreshed") : syncing ? (zh ? "交易记录仍在同步" : "Transaction history is still syncing") : history ? (zh ? "已有交易可查看" : "Transactions available") : (zh ? "暂未收到交易记录" : "No transactions received")}</p>
              <p className="text-muted-foreground">{history ? (syncing ? (zh ? `已到 ${d.transactions.length.toLocaleString()} 笔，其余历史正在补齐。` : `${d.transactions.length.toLocaleString()} ${d.transactions.length === 1 ? "entry has" : "entries have"} arrived; earlier history is still filling in.`) : (zh ? `账本已有 ${d.transactions.length.toLocaleString()} 笔交易可查看。` : `Your ledger has ${d.transactions.length.toLocaleString()} ${d.transactions.length === 1 ? "entry" : "entries"} to view.`)) : (zh ? "账本中尚无流水。稍后可在首页刷新。" : "Your ledger has no entries yet. Check again from Today.")}</p>
            </div>}
            {!planning && <div data-testid="reveal-position"><p className="mt-3 text-sm text-muted-foreground">{zh ? "已计入的净资产" : "Net worth"}{hasPosition && ` · ${cur}`}</p>{hasPosition && <p className="mt-1"><HeroAmount text={money(d.net_worth.net_cents, cur, true)} /></p>}<p className="mt-1 text-sm text-muted-foreground">{c.status === "partial" ? coverageText(c.counted,c.total,zh) : !hasPosition ? (zh ? "目前没有可计入的余额。" : "No balances available for this total.") : zh ? "资产减去负债；不同币种不混算。" : "Assets minus liabilities, without combining currencies."}</p></div>}
            {planning && <p className={cn("figure mt-2 text-[64px] leading-[0.95] tracking-[-0.03em] sm:text-[76px]", over && stage === rows.length ? "text-muted-foreground" : "text-foreground")} data-testid="reveal-figure" data-cents={safe.cents}>
              <Odometer value={money(shown, cur)} />
            </p>}
            {planning && showPerDay(safe) && <p className="mt-2 text-sm text-muted-foreground">{zh ? `每天约 ${money(safe.per_day_cents, cur)}` : `About ${money(safe.per_day_cents, cur)} a day`}</p>}
          </DialogHeader>
        </div>

        {planning && <ol className="mx-6 border-t pt-1 sm:mx-8" aria-label={zh ? "算式" : "How it's worked out"}>
          {rows.map(([k, label, cents], i) => (
            <motion.li key={k} data-part={k} data-cents={cents} initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.15 + i * 0.12, duration: 0.3, ease: EASE_OUT }}
              className="flex items-baseline gap-3 border-b py-2.5 text-sm last:border-b-0">
              <span className="w-3 text-muted-foreground" aria-hidden="true">{i === 0 ? "" : "−"}</span>
              <span className="flex-1 text-muted-foreground">{label}</span>
              <span className="tnum whitespace-nowrap font-medium">{money(Math.abs(cents), cur)}</span>
            </motion.li>
          ))}
        </ol>}

        <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ duration: 0.15 }} className="space-y-4 px-6 pb-6 pt-4 sm:px-8">
          {!planning && canPlan && <button type="button" onClick={() => setPlanning(true)} className="min-h-10 text-sm font-medium underline underline-offset-4">{zh ? "现金规划" : "Cash planning"}</button>}
          {planning && !asked && (
            <div className="rounded-2xl bg-muted/60 p-4" data-testid="reveal-question">
              {answer === null ? (
                <>
                  <p className="text-sm font-medium">{zh ? "你自己交税吗？" : "Do you pay your own taxes?"}</p>
                  <p className="mt-0.5 text-xs text-muted-foreground">{zh ? "比如自由职业、1099。选“是”，就先把税留出来。可以随时在规划里改。" : "Freelance or 1099, say. Yes sets taxes aside first. You can change it any time in Plan."}</p>
                  <div className="mt-3 flex gap-2">
                    <Button size="sm" variant="outline" className="h-9 flex-1 rounded-full bg-background" onClick={() => reply(true)}>{zh ? "是，我自己交" : "Yes, I do"}</Button>
                    <Button size="sm" variant="outline" className="h-9 flex-1 rounded-full bg-background" onClick={() => reply(false)}>{zh ? "不用" : "No"}</Button>
                  </div>
                </>
              ) : (
                <p className="flex items-center gap-2 text-sm">
                  {busy ? <Loader2 className="size-4 animate-spin text-muted-foreground" /> : <Check className="size-4 text-positive" />}
                  {answer
                    ? (zh ? "好的，税会先留出来（按收入的 25%，可以在规划里改）。" : "Done. Taxes are set aside first, at 25% of income; change it in Plan.")
                    : (zh ? "好的，不预留税款。" : "Got it. No taxes set aside.")}
                </p>
              )}
            </div>
          )}
          {member && history && onActivity && <Button className="h-11 w-full rounded-full" onClick={onActivity}>{zh ? "查看已有流水" : "View available transactions"}<ArrowRight aria-hidden="true" /></Button>}
          <Button variant={member && history && onActivity ? "outline" : "default"} className="group h-11 w-full rounded-full text-[15px]" onClick={onClose}>
            {zh ? "看看今天" : "See today"}<ArrowRight className="transition-transform group-hover:translate-x-0.5" />
          </Button>
          {demo && onSignUp && (
            <Button variant="outline" className="h-11 w-full rounded-full text-[15px]" onClick={() => { onClose(); onSignUp(); }}>
              {zh ? "连接我的银行，算我自己的数" : "Link my bank and see my own number"}
            </Button>
          )}
          {planning && <button type="button" onClick={onDetails} className="block w-full text-center text-xs font-medium text-foreground underline decoration-foreground/25 underline-offset-4 hover:decoration-foreground">
            {zh ? "调整安全垫和税" : "Change the cushion or taxes"}
          </button>}
          <p className="text-center text-xs leading-relaxed text-muted-foreground">
            {demo ? (zh ? "虚构家庭的模拟数据。计算是真的，人是虚构的。" : "Synthetic data for a fictional household. Calculations are real; the person is not.") : (zh ? `只读权限，${BRAND} 永远不会动你的钱。` : `Read-only access. ${BRAND} never moves money.`)}
          </p>
        </motion.div>
      </DialogContent>
    </Dialog>
  );
}
