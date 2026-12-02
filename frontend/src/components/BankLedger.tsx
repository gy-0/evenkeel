import { bankTotals, coverage, coverageText, hasBalance, txnAmount } from "@/lib/balanceCoverage";
import { ArrowRight, ChevronRight } from "lucide-react";
import type { Account, Overview } from "@/api";
import type { Tab } from "@/components/AppShell";
import MerchantLogo from "@/components/MerchantLogo";
import { day, money } from "@/format";
import { txnName } from "@/lib/zh";

const row = "group flex min-h-12 sm:min-h-14 w-full items-center gap-2.5 rounded-sm px-1 py-2 sm:py-3 text-left hover:bg-muted focus-visible:bg-muted focus-visible:outline-2 focus-visible:-outline-offset-2 active:bg-border motion-safe:transition-colors motion-safe:duration-100";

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
  return <div className="flex items-center justify-between gap-2 border-b border-foreground/50 pb-2"><h2 className="type-h2">{title}</h2>
    <button type="button" onClick={go} className="inline-flex min-h-11 items-center gap-1 rounded text-sm text-muted-foreground hover:text-foreground">{action}<ArrowRight className="size-4" aria-hidden="true" /></button></div>;
}

export default function BankLedger({ d, zh, unknown, onTab, onInstitution, onTransaction }: {
  d: Overview; zh: boolean; unknown: boolean; onTab: (tab: Tab) => void; onInstitution: (id: string) => void; onTransaction: (id: string, account: string) => void;
}) {
  const cur = d.currency, csv = d.source.kind === "csv", missing = d.source.missing ?? [];
  const c = coverage(d);
  const banks = d.institutions.filter(i => !i.duplicate);
  const bankId = (a: Account) => a.institution_id ?? (banks.length === 1 ? banks[0].id : undefined);
  const bankName = (name: string) => csv && zh ? "CSV 导入" : name;
  const { assets_cents: assets, liabilities_cents: debts, net_cents: net } = d.net_worth;
  const recent = [...d.transactions].sort((a,b) => b.date.localeCompare(a.date)).slice(0,5);
  const accountMap = new Map(d.accounts.map(a => [a.id, a]));
  const other = d.accounts.some(a => a.currency === cur && a.group === "other");
  return <>
    <section aria-labelledby="net-position" className="border-y border-t-foreground/80 py-4 sm:py-5" data-testid="home-position">
      <div className="mb-4 flex flex-wrap items-baseline justify-between gap-2 text-sm"><h1 id="net-position" className="type-h2">{c.status === "partial" ? (zh ? "已知净资产" : "Partial net worth") : (zh ? "总净资产" : "Total net worth")}</h1>
        <time className="text-muted-foreground" dateTime={d.as_of}>{day(d.as_of)}</time></div>
      {unknown ? <div><p className="font-display text-3xl">{zh ? "暂无余额" : "Balances unavailable"}</p>
        <p className="mt-2 text-sm text-muted-foreground">{csv ? (zh ? "导入的 CSV 没有余额，仍可查看交易。" : "Your CSV has no balance. Its transactions are listed below.") : (zh ? "目前没有可计入净资产的余额。" : "No balances count toward net worth yet.")}</p></div> :
      <div className="grid items-center gap-4 lg:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)] lg:gap-10">
        <div><p data-testid="position-amount" className="type-display break-words">{money(net,cur,true)}</p>
          <p className="mt-2 text-sm text-muted-foreground">{c.status === "partial" ? coverageText(c.counted,c.total,zh) : csv ? (zh ? "按导入余额计算" : "From imported balances") : (zh ? "按账户余额计算" : "From account balances")} · {cur}{d.other_currencies?.length ? (zh ? "，不含其他币种" : " only; other currencies excluded") : ""}</p></div>
        <dl className="grid grid-cols-3 gap-x-2 border-t pt-3 lg:block lg:border-t-0 lg:border-l lg:pt-0 lg:pl-8">{[[zh ? "现金余额" : "Cash balances", d.cash.balance_cents], [zh ? "资产" : "Assets", assets], [zh ? "负债" : "Liabilities", debts]].map(([label,cents]) => <div key={label} className="min-w-0 lg:flex lg:items-baseline lg:justify-between lg:gap-4 lg:border-b lg:py-1"><dt className="text-sm text-muted-foreground">{label}</dt><dd className="tnum break-words text-sm font-semibold lg:text-lg">{money(typeof cents === "number" ? cents : null,cur,true)}</dd></div>)}</dl>
      </div>}
      <p className="mt-3 text-xs text-muted-foreground" data-testid="bank-timing">{bankTiming(d,banks,zh)}{d.source.kind === "account" && banks.length > 0 && <> · <a className="inline-block py-1 font-medium text-foreground underline underline-offset-4" href="#ledger-banks" onClick={e => { e.preventDefault(); document.getElementById("ledger-banks")?.focus(); }}>{zh ? "查看各家机构" : "View institutions"}</a></>}</p>
      {!unknown && missing.length > 0 && <p className="mt-3 text-sm text-muted-foreground">{zh ? "合计不含：" : "Total excludes: "}{missing.join(zh ? "、" : ", ")}</p>}
      {other && <p className="mt-2 text-sm text-muted-foreground">{zh ? "未分类的账户不计入净资产。" : "Unclassified accounts are excluded from net worth."}</p>}
    </section>
    <div className="grid grid-cols-[minmax(0,1fr)] gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,.7fr)] lg:gap-10">
      <section data-testid="home-recent"><ListHeading title={zh ? "最近交易" : "Recent transactions"} action={zh ? "所有交易" : "All activity"} go={() => onTab("money/transactions")} />
        <ul className="divide-y">{recent.map(t => {
          const a = accountMap.get(t.account_id), bank = a && banks.find(i => i.id === bankId(a));
          // The account name usually already carries its bank ("Total Checking" under Chase); repeat it only when it does not.
          const acctNamed = t.account_name && bank && t.account_name.toLowerCase().includes(bank.name.toLowerCase().split(" ")[0]);
          const stripMask = (s: string) => s.replace(/\s*••\s*\S+\s*$/, "");
          const acct = csv && zh ? "导入账户" : t.account_name && stripMask(t.account_name);
          const instName = bank && !acctNamed && bankName(bank.name);
          const source = [instName, acct].filter(Boolean).join(" · ");
          // Mobile width can't carry both halves: the account type ("Blue Cash Preferred") tells the reader
          // which card it was far better than the bank does, so the institution drops out first.
          const sourceMobile = [acct && acct.length > 14 ? "" : instName, acct].filter(Boolean).join(" · ");
          return <li key={JSON.stringify([t.account_id,t.id])}><button type="button" className={row} onClick={() => onTransaction(t.id, t.account_id)}>
            <time dateTime={t.date} className={`tnum shrink-0 whitespace-nowrap text-xs text-muted-foreground ${zh ? "w-[3.75rem] sm:w-16" : "w-12 sm:w-14"}`}>{day(t.date,false)}</time><MerchantLogo name={txnName(t,zh)} logo={t.logo} size="sm"/><span className="min-w-0 flex-1"><span className="block truncate text-sm font-medium">{txnName(t,zh)}</span><span className="block truncate text-xs text-muted-foreground"><span className="sm:hidden">{sourceMobile}</span><span className="hidden sm:inline">{source}</span></span></span>
            <span className="max-w-[45%] text-right"><span className={"tnum block text-sm font-semibold " + (t.pending ? "text-foreground/55 underline decoration-dashed decoration-foreground/30 underline-offset-4" : t.amount_cents > 0 ? "text-positive" : "")}>{txnAmount(t,d,zh)}</span>
              <span className="block text-xs text-muted-foreground">{t.pending && (zh ? "待入账" : "Pending")}</span></span><ChevronRight aria-hidden="true" className="size-4 shrink-0 text-muted-foreground group-hover:text-foreground" /></button></li>;
        })}</ul>{!recent.length && <p className="py-4 text-sm text-muted-foreground">{zh ? "暂无交易记录。" : "No transactions yet."}</p>}
      </section>
      <section id="ledger-banks" tabIndex={-1} aria-label={zh ? "金融机构" : "Institutions"} className="scroll-mt-16" data-testid="home-institutions"><ListHeading title={csv ? (zh ? "导入账户" : "Imported account") : (zh ? "金融机构" : "Institutions")} action={zh ? "所有账户" : "All accounts"} go={() => onTab("money/accounts")} />
        <ul className="divide-y">{banks.map(i => {
          const accounts = d.accounts.filter(a => bankId(a) === i.id);
          const included = accounts.filter(a => a.group !== "other");
          const totals = bankTotals(included);
          const counted = included.filter(hasBalance).length;
          return <li key={i.id}><button type="button" className={row} onClick={() => i.error ? onTab("privacy") : onInstitution(i.id)}>
            <MerchantLogo name={bankName(i.name)} logo={i.logo} size="sm"/><span className="min-w-0 flex-1"><span className="block break-words text-sm font-semibold">{bankName(i.name)}</span>
              <span className="block text-xs text-muted-foreground">{i.error ? (zh ? "连接不可用" : "Connection unavailable") : zh ? accounts.length + " 个账户" : accounts.length + (accounts.length === 1 ? " account" : " accounts")}{counted < included.length && !csv && ` · ${coverageText(counted,included.length,zh)}`}{i.stale && (zh ? " · 上次余额" : " · Last known")}{i.synced_at ? ` · ${zh ? "同步于" : "Synced"} ${new Date(i.synced_at * 1000).toLocaleDateString(zh ? "zh-CN" : "en-US", { month: "short", day: "numeric" })}` : ""}</span></span>
            <span className="text-right">{!(csv && !d.source.balance_known) && totals.size > 0 && !i.error ? [...totals].map(([currency, cents]) => <span className="block" key={currency}><span className="tnum font-medium">{money(cents,currency,true)}</span><small className="block text-xs text-muted-foreground">{currency}{zh ? " 净额" : " net"}</small></span>) : <span aria-label={zh ? "暂无余额" : "Balance unavailable"}>—</span>}</span>
            <ChevronRight aria-hidden="true" className="size-4 shrink-0 text-muted-foreground group-hover:text-foreground" /></button></li>;
        })}</ul>{!banks.length && <p className="py-4 text-sm text-muted-foreground">{zh ? "暂无机构信息。" : "No institutions to show."}</p>}
      </section>

    </div>
  </>;
}
