import { money } from "@/format";
import type { Account, Overview, Txn } from "@/api";

// Older demo/import rows omit currency; an explicit null is never a home-currency amount.
export const txnCurrency = (t: Txn, d: Overview) => t.currency === undefined ? (d.source.kind === "account" ? null : d.currency) : t.currency;
export function txnAmount(t: Txn, d: Overview, zh: boolean) {
  const cur = txnCurrency(t,d);
  const sign = t.amount_cents > 0 ? "+" : t.amount_cents < 0 ? "−" : "";
  if (cur) return sign + money(Math.abs(t.amount_cents), cur, true);
  const amount = (Math.abs(t.amount_cents) / 100).toLocaleString(zh ? "zh-CN" : "en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  return sign + amount + (zh ? "（币种未知）" : " (currency unknown)");
}
export const planningAvailable = (d: Overview) => d.cash.planning_available !== false && !transactionOnly(d) && d.cash.safe !== null && (!d.cash.balance_status || d.cash.balance_status === "complete");
type Known = Account & { balance_cents: number; currency: string };
export const hasBalance = (a: Account): a is Known => Number.isSafeInteger(a.balance_cents) && !!a.currency && !a.comparison_unavailable;
export const transactionOnly = (d: Overview) => d.source.kind === "csv" && !d.source.balance_known;
export function coverage(d: Overview) {
  const eligible = d.accounts.filter(a => a.group !== "other" && (!a.currency || a.currency === d.currency));
  if (transactionOnly(d)) return { total: eligible.length, counted: 0, status: "unavailable" };
  const counted = eligible.filter(hasBalance).length;
  return d.balance_coverage ?? { total: eligible.length, counted, status: !counted ? "unavailable" : counted < eligible.length ? "partial" : "complete" };
}
export function coverageText(counted: number, total: number, zh: boolean) {
  return zh ? `共 ${total} 个账户，仅计入 ${counted} 个` : `Includes ${counted} of ${total} accounts`;
}
export const missingBalance = (a: Account, zh: boolean) => !a.currency ? (zh ? "币种未知" : "Currency unknown") : (zh ? "暂无余额" : "Balance unavailable");
export function bankTotals(accounts: Account[]) {
  const sums = new Map<string, number>();
  for (const a of accounts.filter(hasBalance)) sums.set(a.currency, (sums.get(a.currency) ?? 0) + (a.group === "credit" || a.group === "loans" ? -a.balance_cents : a.balance_cents));
  return sums;
}
