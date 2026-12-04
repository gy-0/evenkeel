import { hasBalance } from "@/lib/balanceCoverage";
import { useState } from "react";
import type { Overview } from "@/api";
import AccountBadge from "@/components/AccountBadge";
import MerchantLogo from "@/components/MerchantLogo";
import { day, money } from "@/format";

/** Compare exact entries on the backend's daily axis. Never carry an endpoint forward. */
export default function AccountChangeReview({ d, zh }: { d: Overview; zh: boolean }) {
  const L = (en: string, cn: string) => zh ? cn : en;
  const days = d.balances?.days ?? [];
  const starts = d.balances?.review_from ?? {};
  const banks = new Map(d.institutions.map(bank => [bank.id, bank]));
  const candidates = d.accounts.filter(hasBalance).flatMap(a => {
    const bank = a.institution_id ? banks.get(a.institution_id) : d.institutions.length === 1 ? d.institutions[0] : undefined;
    const values = d.balances?.series?.[a.id];
    if (!starts[a.id] || !values || values.length !== days.length || bank?.stale || bank?.error || bank?.duplicate || (d.source.kind === "account" && !bank)) return [];
    return [{ a, bank, values, start: starts[a.id] }];
  });
  const earliest = candidates.map(c => c.start).sort()[0];
  const dates = days.filter(date => earliest && date >= earliest);
  const [pickedStart, setStart] = useState<string | null>(null);
  const [pickedEnd, setEnd] = useState<string | null>(null);
  const start = pickedStart ?? dates[Math.max(0, dates.length - 31)] ?? "";
  const end = pickedEnd ?? dates[dates.length - 1] ?? "";
  const i = days.indexOf(start), j = days.indexOf(end);
  const valid = i >= 0 && j > i && start >= dates[0];
  const rows = candidates.filter(c => valid && c.start <= start && Number.isSafeInteger(c.values[i]) && Number.isSafeInteger(c.values[j]));
  const currencies = [...new Set(rows.map(({ a }) => a.currency))].sort();
  const signed = (n: number, cur: string) => (n > 0 ? "+" : "") + money(n, cur, true);
  const csvUnknown = d.source.kind === "csv" && !d.source.balance_known;
  const empty = csvUnknown ? L("A transaction-only import has no balance to work back from.", "导入文件只有交易，没有可用于倒推的余额。")
    : d.source.syncing ? L("Transaction history is still syncing. Check again after the update.", "交易记录仍在同步，请在更新后查看。")
    : !d.accounts.length ? L("No account balances are available to compare yet.", "暂无可比较的账户余额。")
    : dates.length < 2 ? L("A comparison needs two days of history for a cash or credit card account with an up-to-date balance.", "比较需要现金或信用卡账户有最新余额，并且至少有两天的历史记录。") : null;
  return <section className="mt-8 rounded-2xl border bg-card p-5" aria-labelledby="change-review-title">
    <h2 className="text-base font-semibold" id="change-review-title">{L("Balance changes", "余额变动")}</h2>
    {empty ? <p className="mt-2 text-sm text-muted-foreground">{empty}</p> : <>
      <p className="mt-1 max-w-prose text-sm text-muted-foreground">{L("Estimates use the latest balance and posted transactions, not bank statements. Pending transactions are excluded.", "按最新余额和已入账交易倒推估算，不是银行对账单余额，也不含待入账交易。")}</p>
      <div className="my-4 flex flex-wrap gap-3">
        {([{ label: L("Start date", "开始日期"), value: start, set: setStart }, { label: L("End date", "结束日期"), value: end, set: setEnd }]).map(f =>
          <label key={f.label} className="grid gap-1 text-sm">{f.label}<input type="date" value={f.value} min={dates[0]} max={dates[dates.length - 1]} aria-invalid={!valid} aria-describedby={!valid ? "change-review-status" : undefined} onChange={e => f.set(e.target.value)} className="min-h-11 rounded-lg border bg-background px-3 text-base" /></label>)}
      </div>
      <p id="change-review-status" role="status" className="text-sm text-muted-foreground">{!valid ? L(
        `Choose two dates from ${day(dates[0])} to ${day(dates[dates.length - 1])}, with the end date after the start.`,
        `请选择 ${day(dates[0])} 至 ${day(dates[dates.length - 1])} 之间的两个日期，结束日期须晚于开始日期。`)
        : L(`Comparing ${rows.length} of ${d.accounts.length} accounts.`, `共 ${d.accounts.length} 个账户，其中 ${rows.length} 个可比较。`)}</p>
      {valid && rows.length < d.accounts.length && <p className="mt-1 text-sm text-muted-foreground">{L("Only cash and credit card accounts with current balances and posted history back to the start date are included. Try a later start date for newer accounts.", "仅比较有最新余额、且已入账记录覆盖开始日期的现金和信用卡账户。较新的账户可尝试选晚一些的开始日期。")}</p>}
      {currencies.map(cur => {
        const group = rows.filter(({ a }) => a.currency === cur);
        const net = group.reduce((sum, { a, values }) => sum + (a.group === "credit" ? -1 : 1) * (values[j] - values[i]), 0);
        return <div key={cur} className="mt-5 border-t pt-4">
          <h3 className="flex flex-wrap items-baseline justify-between gap-2 text-sm font-semibold"><span>{cur} · {L("Net change", "净变动")}</span><span className="tnum">{signed(net, cur)}</span></h3>
          <ul className="mt-2 divide-y">{group.map(({ a, bank, values }) => <li key={a.id} className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 py-2.5 text-sm">
            <div className="flex min-w-0 items-center gap-2.5">
              <MerchantLogo name={bank?.name ?? a.name} logo={bank?.logo} size="sm" className="size-8 shrink-0 ring-1 ring-border/60" />
              <div className="min-w-0">
                <p className="truncate font-medium">{a.name}{a.mask && ` •• ${a.mask}`}</p>
                <div className="mt-0.5 flex flex-wrap items-center gap-1.5">
                  <AccountBadge name={bank?.name ?? (a.group === "credit" ? L("Credit", "信用卡") : L("Cash", "现金"))} bankName={bank?.name} bankLogo={bank?.logo} mask={a.mask} group={a.group} compact />
                  <span className="text-xs text-muted-foreground">{a.group === "credit" ? L("Amount owed", "欠款") : L("Cash balance", "现金余额")}</span>
                </div>
              </div>
            </div>
            <div className="tnum"><p className="font-medium sm:text-right">{signed(values[j] - values[i], cur)}</p><p className="text-xs text-muted-foreground">{money(values[i], cur, true)} {L("to", "至")} {money(values[j], cur, true)}</p></div>
          </li>)}</ul>
        </div>;
      })}
    </>}
  </section>;
}
