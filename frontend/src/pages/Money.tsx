import { ChevronRight } from "lucide-react";
import type { Overview } from "@/api";
import { MONEY_VIEWS, PageHeaderOverride, SubNav, type MoneyView } from "@/components/AppShell";
import { Card, CardAction, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { catName, money, month } from "@/format";
import { useLang } from "@/i18n";
import { cn } from "@/lib/utils";

/**
 * Money: where it is and where it went. Accounts (with net worth over time), transactions, bills and
 * subscriptions, and each month in review. The existing pages are mounted as they are, named for their section.
 */
export default function Money({ d, view, onView, accounts, transactions, bills, months, onCategory }: {
  d: Overview; view: MoneyView; onView: (v: MoneyView) => void; onCategory?: (catName: string) => void;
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
        {view === "accounts" && accounts}
        {view === "transactions" && transactions}
        {view === "bills" && bills}
        {view === "months" && <div className="space-y-10">{months}<SpendingCard d={d} onCategory={onCategory} /></div>}
      </PageHeaderOverride.Provider>
    </div>
  );
}

/** This month so far, category by category, against a usual month. Each row opens its transactions. */
function SpendingCard({ d, onCategory }: { d: Overview; onCategory?: (catName: string) => void }) {
  const cur = d.currency;
  const { zh } = useLang();
  const all = d.spending.categories;
  const rest = all.slice(5);
  const cats = rest.length > 1 ? [...all.slice(0, 5), { id: "_rest", name: "Everything else", cents: rest.reduce((s, c) => s + c.cents, 0), prior_avg_cents: rest.reduce((s, c) => s + c.prior_avg_cents, 0) }] : all;
  const max = Math.max(1, ...cats.map((c) => Math.max(c.cents, c.prior_avg_cents)));
  return (
    <Card className="flat" aria-label={zh ? "本月支出" : "This month's spending"}>
      <CardHeader>
        <CardDescription>{zh ? `${month(d.spending.month, false)}到今天的支出` : `Spending in ${month(d.spending.month, false)} so far`}</CardDescription>
        <CardTitle className="figure font-display text-[40px] font-normal">{money(d.spending.total_cents, cur)}</CardTitle>
        <CardAction><span className="text-xs text-muted-foreground">{zh ? "按类别" : "by category"}</span></CardAction>
      </CardHeader>
      <CardContent>
        {cats.length === 0 && <p className="text-sm text-muted-foreground">{zh ? "这个月还没有支出。" : "No spending yet this month."}</p>}
        <ul className="-mx-2 space-y-1">
          {cats.map((c) => {
            const over = c.prior_avg_cents > 0 && c.cents > c.prior_avg_cents * 1.15;
            const clickable = !!onCategory && c.id !== "_rest";
            const inner = (
              <>
                <div className="flex items-baseline justify-between gap-3 text-sm">
                  <span className="flex min-w-0 items-center gap-1 truncate">
                    <span className="truncate">{catName(c.name, zh)}</span>
                    {clickable && <ChevronRight className="size-3.5 shrink-0 text-muted-foreground/0 transition-[color,transform] duration-200 group-hover:translate-x-0.5 group-hover:text-muted-foreground" />}
                  </span>
                  <span className="tnum shrink-0 font-medium">{money(c.cents, cur)}</span>
                </div>
                <div className="relative h-1.5 rounded-full bg-muted">
                  <div className={cn("absolute inset-y-0 left-0 rounded-full", over ? "bg-warning" : "")} style={{ background: over ? undefined : cats.indexOf(c) < 5 ? `var(--chart-${cats.indexOf(c) + 1})` : "var(--grp-other)", width: `${(c.cents / max) * 100}%` }} />
                  {c.prior_avg_cents > 0 && <div className="absolute -top-1 h-3.5 w-0.5 rounded bg-foreground/40" style={{ left: `${(c.prior_avg_cents / max) * 100}%` }} title={zh ? `平时一个月：${money(c.prior_avg_cents, cur)}` : `Usual month: ${money(c.prior_avg_cents, cur)}`} />}
                </div>
              </>
            );
            return (
              <li key={c.id}>
                {clickable ? (
                  <button type="button" onClick={() => onCategory(c.name)} className="group block w-full space-y-1.5 rounded-lg px-2 py-2 text-left transition-colors duration-200 hover:bg-muted/60">
                    {inner}
                  </button>
                ) : (
                  <div className="space-y-1.5 px-2 py-2">{inner}</div>
                )}
              </li>
            );
          })}
        </ul>
        {cats.length > 0 && <p className="mt-4 flex items-center gap-2 text-xs text-muted-foreground"><span className="inline-block h-3 w-0.5 rounded bg-foreground/40" /> {zh ? "平时一整个月（近 3 个月平均）" : "your usual full month (3-month average)"}</p>}
      </CardContent>
    </Card>
  );
}
