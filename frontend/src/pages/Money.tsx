import type { Overview } from "@/api";
import { MONEY_VIEWS, PageHeaderOverride, SubNav, type MoneyView } from "@/components/AppShell";
import { useLang } from "@/i18n";
import { PanePanel } from "@/components/PaneTabs";

/**
 * Money: where it is and where it went. Accounts (with net worth over time), transactions, bills and
 * subscriptions, and each month in review. The existing pages are mounted as they are, named for their section.
 */
export default function Money({ d, view, onView, accounts, transactions, bills, months }: {
  d: Overview; view: MoneyView; onView: (v: MoneyView) => void;
  accounts: React.ReactNode; transactions: React.ReactNode; bills: React.ReactNode; months: React.ReactNode;
}) {
  const { zh } = useLang();
  const item = MONEY_VIEWS.find((v) => v.id === view)!;
  const description: Partial<Record<MoneyView, string>> = zh
    ? { accounts: `${d.institutions.length} 家机构的 ${d.accounts.length} 个账户`, bills: "从按固定节奏重复的扣款里找出的账单和订阅。" }
    : { bills: "Bills and subscriptions, found from charges that repeat on a steady rhythm." };
  return (
    <div>
      <SubNav label={zh ? "钱的分类" : "Money sections"} items={MONEY_VIEWS} value={view} onChange={onView} />
      <PageHeaderOverride.Provider value={{
        kicker: zh ? "钱" : "Money", title: view === "months" ? undefined : zh ? item.zh : item.label, description: description[view],
      }}>
        <PanePanel value={view} order={MONEY_VIEWS.map((v) => v.id)} labelled={false}>
          {view === "accounts" && accounts}
          {view === "transactions" && transactions}
          {view === "bills" && bills}
          {view === "months" && months}
        </PanePanel>
      </PageHeaderOverride.Provider>
    </div>
  );
}
