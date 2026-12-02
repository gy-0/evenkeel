import { bankTotals, coverage, coverageText, hasBalance, txnAmount } from "@/lib/balanceCoverage";
import { ArrowDownRight, ArrowUpRight, ChevronRight, CreditCard, TrendingUp, Wallet } from "lucide-react";
import { useState } from "react";
import type { Account, Overview } from "@/api";
import type { Tab } from "@/components/AppShell";
import MerchantLogo from "@/components/MerchantLogo";
import CategoryIcon from "@/components/CategoryIcon";
import NetWorthChart, { rangeLabel, sliceRange, type NetPoint, type RangeKey } from "@/components/NetWorthChart";
import { HoverArrow, Odometer } from "@/components/motion";
import { catName, day, money } from "@/format";
import { txnName } from "@/lib/zh";

const row = "group flex min-h-12 sm:min-h-14 w-full items-center gap-2.5 rounded-lg px-2 -mx-2 py-2 sm:py-2.5 text-left hover:bg-muted focus-visible:bg-muted focus-visible:outline-2 focus-visible:-outline-offset-2 active:bg-border motion-safe:transition-colors motion-safe:duration-100";

function bankTiming(d: Overview, banks: Overview["institutions"], zh: boolean) {
  if (d.source.kind === "demo") return zh ? "示例数据 · 未连接银行" : "Sample data · no live bank sync";
  if (d.source.kind === "csv") return zh ? "CSV 导入 · 不自动同步" : "CSV import · no live bank sync";
  const delayed = banks.filter(i => i.stale || i.error).length;
  if (delayed) return zh ? `${delayed} 家机构未能更新` : `${delayed} ${delayed === 1 ? 'institution' : 'institutions'} not updated`;
  if (!banks.length || banks.some(i => !i.synced_at)) return zh ? "同步时间不详" : "Sync time unknown";
  const oldest = Math.min(...banks.map(i => i.synced_at!));
  const date = new Date(oldest * 1000).toLocaleString(zh ? "zh-CN" : "en-US", { year: "numeric", month: "short", day: "numeric", hour: "numeric", minute: "2-digit" });
  return (banks.length === 1 ? (zh ? "上次同步：" : "Last bank sync: ") : (zh ? "最早的银行同步：" : "Oldest bank sync: ")) + date;
}
function ListHeading({ title, action, go }: { title: string; action: string; go: () => void }) {
  return <div className="mb-1 flex items-center justify-between gap-2"><h2 className="text-xl font-semibold tracking-tight">{title}</h2>
    <button type="button" onClick={go} className="group inline-flex min-h-11 items-center gap-1.5 rounded text-sm font-medium text-muted-foreground hover:text-foreground">{action}<HoverArrow className="size-2.5" /></button></div>;
}
const dayLabel = (iso: string, today: string, zh: boolean) => {
  const gap = Math.round((Date.parse(today) - Date.parse(iso)) / 864e5);
  return gap === 0 ? (zh ? "今天" : "Today") : gap === 1 ? (zh ? "昨天" : "Yesterday") : day(iso, iso.slice(0, 4) !== today.slice(0, 4));
};

export default function BankLedger({ d, zh, unknown, onTab, onInstitution, onTransaction }: {
  d: Overview; zh: boolean; unknown: boolean; onTab: (tab: Tab) => void; onInstitution: (id: string) => void; onTransaction: (id: string, account: string) => void;
}) {
  const cur = d.currency, csv = d.source.kind === "csv", missing = d.source.missing ?? [];
  const c = coverage(d);
  const banks = d.institutions.filter(i => !i.duplicate);
  const bankId = (a: Account) => a.institution_id ?? (banks.length === 1 ? banks[0].id : undefined);
  const bankName = (name: string) => csv && zh ? "CSV 导入" : name;
  const { assets_cents: assets, liabilities_cents: debts, net_cents: net } = d.net_worth;
  const recent = [...d.transactions].sort((a,b) => b.date.localeCompare(a.date)).slice(0,6);
  const days = recent.reduce<[string, typeof recent][]>((out, t) => { const last = out[out.length - 1]; if (last?.[0] === t.date) last[1].push(t); else out.push([t.date, [t]]); return out; }, []);
  const accountMap = new Map(d.accounts.map(a => [a.id, a]));
  const other = d.accounts.some(a => a.currency === cur && a.group === "other");

  // The curve and the change beside the figure are both the backend's daily series, read as is.
  const series = d.net_worth.daily ?? [];
  const [range, setRange] = useState<RangeKey>("1y");
  const [scrub, setScrub] = useState<NetPoint | null>(null);
  const inRange = sliceRange(series, range);
  const showCurve = !unknown && inRange.length >= 8;
  const from = inRange[0]?.net_cents, to = scrub?.net_cents ?? inRange[inRange.length - 1]?.net_cents;
  const delta = showCurve ? to - from : null;
  const pct = delta !== null && from > 0 ? Math.round((delta / from) * 1000) / 10 : null;
  const figure = scrub ? scrub.net_cents : net;

  // Each bank's share of the assets held (cash and investments; debts are not holdings), for the strip above the list: its own colour, its own length.
  const held = banks.map(i => ({ i, cents: d.accounts.filter(a => bankId(a) === i.id && (a.group === "cash" || a.group === "investments") && a.currency === cur && hasBalance(a) && (a.balance_cents ?? 0) > 0)
    .reduce((n, a) => n + (a.balance_cents ?? 0), 0) })).filter(x => x.cents > 0);
  const heldTotal = held.reduce((n, x) => n + x.cents, 0);

  return <>
    <section aria-labelledby="net-position" className="relative" data-testid="home-position">
      <div className="flex flex-wrap items-baseline justify-between gap-2 text-sm"><h1 id="net-position" className="font-medium text-muted-foreground">{c.status === "partial" ? (zh ? "已知净资产" : "Partial net worth") : (zh ? "总净资产" : "Total net worth")}</h1>
        <time className="text-muted-foreground" dateTime={d.as_of}>{day(d.as_of)}</time></div>
      {unknown ? <div className="mt-2"><p className="font-display text-3xl">{zh ? "暂无余额" : "Balances unavailable"}</p>
        <p className="mt-2 text-sm text-muted-foreground">{csv ? (zh ? "导入的 CSV 没有余额，仍可查看交易。" : "Your CSV has no balance. Its transactions are listed below.") : (zh ? "目前没有可计入净资产的余额。" : "No balances count toward net worth yet.")}</p></div> :
      <>
        <p data-testid="position-amount" className="figure mt-1 break-words text-[clamp(3rem,10vw,5.75rem)] leading-[1.02] tracking-tight"><Odometer value={money(figure,cur,true)} instant={!!scrub} /></p>
        {delta !== null && <p className="mt-2 flex flex-wrap items-center gap-x-2 text-sm" data-testid="net-change">
          <span className={"tnum inline-flex items-center gap-1 font-semibold " + (delta >= 0 ? "text-positive" : "text-destructive")}>
            {delta >= 0 ? <ArrowUpRight className="size-4" aria-hidden="true" /> : <ArrowDownRight className="size-4" aria-hidden="true" />}
            <span className="sr-only">{delta >= 0 ? (zh ? "增加" : "Up") : (zh ? "减少" : "Down")} </span>{money(Math.abs(delta),cur,true)}{pct !== null && ` (${Math.abs(pct)}%)`}</span>
          <span className="text-muted-foreground">{scrub ? (zh ? `截至 ${day(scrub.date)}` : `as of ${day(scrub.date)}`) : rangeLabel(range, zh)}</span></p>}
        <p className="mt-1 text-xs text-muted-foreground">{c.status === "partial" ? coverageText(c.counted,c.total,zh) : csv ? (zh ? "按导入余额计算" : "From imported balances") : (zh ? "按账户余额计算" : "From account balances")} · {cur}{d.other_currencies?.length ? (zh ? "，不含其他币种" : " only; other currencies excluded") : ""}</p>
        {showCurve && <div className="mt-3 sm:mt-7"><NetWorthChart points={series} cur={cur} zh={zh} range={range} onRange={setRange} onScrub={setScrub} /></div>}
        <dl className="mt-4 grid grid-cols-3 gap-2 sm:mt-6 sm:gap-3">{([[zh ? "现金" : "Cash", d.cash.balance_cents, Wallet], [zh ? "资产" : "Assets", assets, TrendingUp], [zh ? "负债" : "Liabilities", debts, CreditCard]] as const).map(([label,cents,Icon]) =>
          <div key={label} className="min-w-0 rounded-xl bg-card px-2.5 py-2 shadow-[var(--shadow-card)] sm:p-4"><dt className="flex items-center gap-1.5 text-xs text-muted-foreground sm:text-sm"><Icon className="size-3.5 shrink-0" aria-hidden="true" />{label}</dt><dd className="tnum mt-1 break-words text-[13px] font-semibold tracking-tight sm:text-xl">{money(typeof cents === "number" ? cents : null,cur,true)}</dd></div>)}</dl>
      </>}
      <p className="mt-3 text-xs text-muted-foreground sm:mt-4" data-testid="bank-timing">{bankTiming(d,banks,zh)}{d.source.kind === "account" && banks.length > 0 && <> · <a className="inline-block py-1 font-medium text-foreground underline underline-offset-4" href="#ledger-banks" onClick={e => { e.preventDefault(); document.getElementById("ledger-banks")?.focus(); }}>{zh ? "查看各家机构" : "View institutions"}</a></>}</p>
      {!unknown && missing.length > 0 && <p className="mt-3 text-sm text-muted-foreground">{zh ? "合计不含：" : "Total excludes: "}{missing.join(zh ? "、" : ", ")}</p>}
      {other && <p className="mt-2 text-sm text-muted-foreground">{zh ? "未分类的账户不计入净资产。" : "Unclassified accounts are excluded from net worth."}</p>}
    </section>
    <div className="grid grid-cols-[minmax(0,1fr)] gap-8 lg:grid-cols-[minmax(0,1fr)_minmax(0,.75fr)] lg:gap-12">
      <section data-testid="home-recent"><ListHeading title={zh ? "最近交易" : "Recent transactions"} action={zh ? "所有交易" : "All activity"} go={() => onTab("money/transactions")} />
        <ul>{days.map(([date, txns]) => <li key={date}>
          <h3 className="pb-0.5 pt-2 text-xs sm:pb-1 sm:pt-3 font-medium text-muted-foreground"><time dateTime={date}>{dayLabel(date, d.as_of, zh)}</time></h3>
          <ul className="divide-y">{txns.map(t => {
          const a = accountMap.get(t.account_id), bank = a && banks.find(i => i.id === bankId(a));
          // The account name usually already carries its bank ("Total Checking" under Chase); repeat it only when it does not.
          const acctNamed = t.account_name && bank && t.account_name.toLowerCase().includes(bank.name.toLowerCase().split(" ")[0]);
          const stripMask = (s: string) => s.replace(/\s*••\s*\S+\s*$/, "");
          const acct = csv && zh ? "导入账户" : t.account_name && stripMask(t.account_name);
          const instName = bank && !acctNamed && bankName(bank.name);
          const source = [instName, acct].filter(Boolean).join(" · ");
          return <li key={JSON.stringify([t.account_id,t.id])}><button type="button" className={row} onClick={() => onTransaction(t.id, t.account_id)}>
            <MerchantLogo name={txnName(t,zh)} logo={t.logo} size="sm"/><span className="min-w-0 flex-1"><span className="block truncate text-sm font-medium">{txnName(t,zh)}</span>
              <span className="flex min-w-0 items-center gap-1 text-xs text-muted-foreground"><CategoryIcon category={t.category} /><span className="truncate">{catName(t.category_name,zh)}<span className="hidden sm:inline">{source && ` · ${source}`}</span></span></span></span>
            <span className="max-w-[45%] text-right"><span className={"tnum block text-sm font-semibold " + (t.amount_cents > 0 ? "text-positive" : "")}>{txnAmount(t,d,zh)}</span>
              <span className="block text-xs text-muted-foreground">{t.pending && (zh ? "待入账" : "Pending")}</span></span><ChevronRight aria-hidden="true" className="size-4 shrink-0 text-muted-foreground/60 group-hover:text-foreground" /></button></li>;
        })}</ul></li>)}</ul>{!recent.length && <p className="py-4 text-sm text-muted-foreground">{zh ? "暂无交易记录。" : "No transactions yet."}</p>}
      </section>
      <section id="ledger-banks" tabIndex={-1} aria-label={zh ? "金融机构" : "Institutions"} className="scroll-mt-16 outline-none" data-testid="home-institutions"><ListHeading title={csv ? (zh ? "导入账户" : "Imported account") : (zh ? "金融机构" : "Institutions")} action={zh ? "所有账户" : "All accounts"} go={() => onTab("money/accounts")} />
        {held.length > 1 && heldTotal > 0 && <div className="mb-2 mt-3 flex h-2 gap-0.5 overflow-hidden rounded-full" aria-hidden="true" data-testid="bank-strip">
          {held.map(({ i, cents }) => <span key={i.id} className="bank-seg h-full rounded-full" style={{ flexGrow: cents, background: i.color ?? "var(--muted-foreground)" }} />)}</div>}
        <ul className="divide-y">{banks.map(i => {
          const accounts = d.accounts.filter(a => bankId(a) === i.id);
          const included = accounts.filter(a => a.group !== "other");
          const totals = bankTotals(included);
          const counted = included.filter(hasBalance).length;
          return <li key={i.id}><button type="button" className={row} onClick={() => i.error ? onTab("privacy") : onInstitution(i.id)}>
            <MerchantLogo name={bankName(i.name)} logo={i.logo} size="sm"/><span className="min-w-0 flex-1"><span className="block break-words text-sm font-semibold">{bankName(i.name)}</span>
              <span className="block text-xs text-muted-foreground">{i.error ? (zh ? "连接不可用" : "Connection unavailable") : zh ? accounts.length + " 个账户" : accounts.length + (accounts.length === 1 ? " account" : " accounts")}{counted < included.length && !csv && ` · ${coverageText(counted,included.length,zh)}`}{i.stale && (zh ? " · 上次余额" : " · Last known")}{i.synced_at ? ` · ${zh ? "同步于" : "Synced"} ${new Date(i.synced_at * 1000).toLocaleDateString(zh ? "zh-CN" : "en-US", { month: "short", day: "numeric" })}` : ""}</span></span>
            <span className="text-right">{!(csv && !d.source.balance_known) && totals.size > 0 && !i.error ? [...totals].map(([currency, cents]) => <span className="block" key={currency}><span className="tnum font-medium">{money(cents,currency,true)}</span><small className="block text-xs text-muted-foreground">{currency}{zh ? " 净额" : " net"}</small></span>) : <span aria-label={zh ? "暂无余额" : "Balance unavailable"}>—</span>}</span>
            <ChevronRight aria-hidden="true" className="size-4 shrink-0 text-muted-foreground/60" /></button></li>;
        })}</ul>{!banks.length && <p className="py-4 text-sm text-muted-foreground">{zh ? "暂无机构信息。" : "No institutions to show."}</p>}
      </section>
    </div>
  </>;
}
