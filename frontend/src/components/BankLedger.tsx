import { bankTotals, coverage, coverageText, hasBalance, txnAmount } from "@/lib/balanceCoverage";
import { ArrowRight, ChevronRight } from "lucide-react";
import type { Account, Overview } from "@/api";
import type { Tab } from "@/components/AppShell";
import MerchantLogo from "@/components/MerchantLogo";
import { day, money } from "@/format";
import { txnName } from "@/lib/zh";

const row = "flex w-full items-center gap-3 rounded-md py-3 text-left hover:bg-muted/60 focus-visible:outline-2 focus-visible:outline-ring";
function ListHeading({ title, action, go }: { title: string; action: string; go: () => void }) {
  return <div className="flex items-center justify-between gap-2 border-b pb-1"><h2 className="text-lg font-semibold tracking-tight">{title}</h2>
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
    <section aria-labelledby="net-position" className="border-b pb-5 sm:pb-7" data-testid="home-position">
      <div className="mb-4 flex flex-wrap items-baseline justify-between gap-2 text-sm"><h1 id="net-position" className="text-lg font-semibold">{c.status === "partial" ? (zh ? "已知净资产" : "Partial net position") : (zh ? "总净资产" : "Total net position")}</h1>
        <time className="text-muted-foreground" dateTime={d.as_of}>{day(d.as_of)}</time></div>
      {unknown ? <div><p className="font-display text-3xl">{zh ? "暂无余额" : "Balances unavailable"}</p>
        <p className="mt-2 text-sm text-muted-foreground">{csv ? (zh ? "导入的 CSV 没有余额，仍可查看交易。" : "Your CSV has no balance. Its transactions are listed below.") : (zh ? "目前没有可计入的账户余额。" : "No account balances are available for this total.")}</p></div> :
      <div className="grid items-end gap-5 lg:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)] lg:gap-10">
        <div><p data-testid="position-amount" className="figure break-words text-[clamp(2.5rem,7vw,5.25rem)] leading-none tracking-tight">{money(net,cur,true)}</p>
          <p className="mt-3 text-sm text-muted-foreground">{c.status === "partial" ? coverageText(c.counted,c.total,zh) : csv ? (zh ? "按导入余额计算" : "From imported balances") : (zh ? "按账户余额计算" : "From account balances")} · {cur}{d.other_currencies?.length ? (zh ? "，不含其他币种" : " only; other currencies excluded") : ""}</p></div>
        <div><dl className="grid grid-cols-3 gap-x-2 gap-y-2">{[[zh ? "现金余额" : "Cash balances", d.cash.balance_cents], [zh ? "资产" : "Assets", assets], [zh ? "负债" : "Liabilities", debts]].map(([label,cents]) => <div key={label}><dt className="text-sm text-muted-foreground">{label}</dt><dd className="tnum break-words text-sm font-medium sm:text-lg">{money(typeof cents === "number" ? cents : null,cur,true)}</dd></div>)}</dl>
          {assets !== null && debts !== null && assets >= 0 && debts >= 0 && assets + debts > 0 && <div aria-hidden="true" className="mt-3 flex h-1.5 overflow-hidden rounded-full"><span style={{flex:assets,background:"var(--chart-1)"}}/><span style={{flex:debts,background:"var(--chart-4)"}}/></div>}</div>
      </div>}
      {!unknown && missing.length > 0 && <p className="mt-3 text-sm text-muted-foreground">{zh ? "合计不含：" : "Total excludes: "}{missing.join(zh ? "、" : ", ")}</p>}
      {other && <p className="mt-2 text-sm text-muted-foreground">{zh ? "未分类的账户不计入净资产。" : "Unclassified accounts are excluded from net position."}</p>}
    </section>
    <div className="grid grid-cols-[minmax(0,1fr)] gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.25fr)] lg:gap-10">
      <section data-testid="home-institutions"><ListHeading title={csv ? (zh ? "导入账户" : "Imported account") : (zh ? "金融机构" : "Institutions")} action={zh ? "所有账户" : "All accounts"} go={() => onTab("money/accounts")} />
        <ul className="divide-y">{banks.map(i => {
          const accounts = d.accounts.filter(a => bankId(a) === i.id);
          const included = accounts.filter(a => a.group !== "other");
          const totals = bankTotals(included);
          const counted = included.filter(hasBalance).length;
          return <li key={i.id}><button type="button" className={row} onClick={() => i.error ? onTab("privacy") : onInstitution(i.id)}>
            <MerchantLogo name={bankName(i.name)} logo={i.logo} size="sm"/><span className="min-w-0 flex-1"><span className="block break-words text-sm font-semibold">{bankName(i.name)}</span>
              <span className="block text-xs text-muted-foreground">{i.error ? (zh ? "连接不可用" : "Connection unavailable") : zh ? accounts.length + " 个账户" : accounts.length + (accounts.length === 1 ? " account" : " accounts")}{counted < included.length && !csv && ` · ${coverageText(counted,included.length,zh)}`}{i.stale && (zh ? " · 上次余额" : " · Last known")}{i.synced_at ? ` · ${zh ? "同步于" : "Synced"} ${new Date(i.synced_at * 1000).toLocaleDateString(zh ? "zh-CN" : "en-US", { month: "short", day: "numeric" })}` : ""}</span></span>
            <span className="text-right">{!(csv && !d.source.balance_known) && totals.size > 0 && !i.error ? [...totals].map(([currency, cents]) => <span className="block" key={currency}><span className="tnum font-medium">{money(cents,currency,true)}</span><small className="block text-xs text-muted-foreground">{currency}{zh ? " 净额" : " net"}</small></span>) : <span aria-label={zh ? "暂无余额" : "Balance unavailable"}>—</span>}</span>
            <ChevronRight aria-hidden="true" className="size-4 shrink-0 text-muted-foreground" /></button></li>;
        })}</ul>{!banks.length && <p className="py-4 text-sm text-muted-foreground">{zh ? "暂无机构信息。" : "No institutions to show."}</p>}
      </section>
      <section data-testid="home-recent"><ListHeading title={zh ? "最近交易" : "Recent transactions"} action={zh ? "所有交易" : "All activity"} go={() => onTab("money/transactions")} />
        <ul className="divide-y">{recent.map(t => {
          const a = accountMap.get(t.account_id), bank = a && banks.find(i => i.id === bankId(a));
          const source = [bank && bankName(bank.name), csv && zh ? "导入账户" : t.account_name].filter(Boolean).join(" · ");
          return <li key={JSON.stringify([t.account_id,t.id])}><button type="button" className={row} onClick={() => onTransaction(t.id, t.account_id)}>
            <MerchantLogo name={txnName(t,zh)} logo={t.logo} size="sm"/><span className="min-w-0 flex-1"><span className="block truncate text-sm font-semibold">{txnName(t,zh)}</span><span className="block truncate text-xs text-muted-foreground">{source}</span></span>
            <span className="text-right"><span className={"tnum block text-sm font-semibold " + (t.amount_cents > 0 ? "text-positive" : "")}>{txnAmount(t,d,zh)}</span>
              <span className="block text-xs text-muted-foreground">{t.pending && (zh ? "待入账 · " : "Pending · ")}{day(t.date,false)}</span></span></button></li>;
        })}</ul>{!recent.length && <p className="py-4 text-sm text-muted-foreground">{zh ? "暂无交易记录。" : "No transactions yet."}</p>}
      </section>
    </div>
  </>;
}
