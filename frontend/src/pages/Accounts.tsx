import type { Overview } from "@/api";
import { PageHeader } from "@/components/AppShell";
import { Notice } from "@/components/ErrorBanner";
import MerchantLogo from "@/components/MerchantLogo";
import { Card, CardContent, CardHeader, CardTitle, CardAction } from "@/components/ui/card";
import { money } from "@/format";
import { cn } from "@/lib/utils";

const GROUPS = [
  { id: "cash", name: "Cash" }, { id: "credit", name: "Credit cards" }, { id: "investments", name: "Investments" },
  { id: "loans", name: "Loans" }, { id: "other", name: "Other" },
] as const;

export default function Accounts({ d }: { d: Overview }) {
  const cur = d.currency;
  const synthetic = d.institutions.filter((i) => i.synthetic);
  const instLogo = d.institutions.length === 1 ? d.institutions[0].logo : null;
  return (
    <div>
      <PageHeader title="Accounts" description={d.institutions.map((i) => i.name).join(" · ")} />
      <div className="space-y-6">
        {synthetic.length > 0 && <Notice>{synthetic.map((i) => i.name).join(", ")}: Plaid Sandbox test {synthetic.length === 1 ? "bank" : "banks"} filled with Plainsight's synthetic demo data.</Notice>}
        {GROUPS.map((g) => {
          const accts = d.accounts.filter((a) => a.group === g.id);
          if (!accts.length) return null;
          const debt = g.id === "credit" || g.id === "loans";
          const total = accts.filter((a) => a.currency === cur).reduce((s, a) => s + a.balance_cents, 0);
          return (
            <Card key={g.id} className="gap-2">
              <CardHeader>
                <CardTitle className="text-base font-semibold">{g.name}</CardTitle>
                <CardAction className={cn("tnum text-base font-semibold", debt && "text-muted-foreground")}>{debt && total ? "−" : ""}{money(total, cur)}</CardAction>
              </CardHeader>
              <CardContent className="px-3">
                <ul className="divide-y">
                  {accts.map((a) => {
                    const used = a.limit_cents ? Math.min(100, (a.balance_cents / a.limit_cents) * 100) : null;
                    return (
                      <li key={a.id} className="flex items-center gap-3 px-3 py-3">
                        <MerchantLogo name={a.name} logo={instLogo} />
                        <div className="min-w-0 flex-1">
                          <p className="truncate text-sm font-medium">{a.name}{a.mask ? <span className="text-muted-foreground"> ··{a.mask}</span> : null}</p>
                          <p className="truncate text-xs capitalize text-muted-foreground">
                            {a.subtype || a.type}{a.reserved ? " · not counted as spendable" : ""}{a.currency !== cur ? ` · ${a.currency}, not in totals` : ""}
                            {a.available_cents !== null && a.group === "cash" && a.available_cents !== a.balance_cents ? ` · ${money(a.available_cents, a.currency)} available` : ""}
                          </p>
                          {used !== null && (
                            <div className="mt-2 flex items-center gap-2">
                              <div className="h-1.5 w-32 overflow-hidden rounded-full bg-muted"><div className={cn("h-full rounded-full", used >= 30 ? "bg-amber-400" : "bg-primary/70")} style={{ width: `${used}%` }} /></div>
                              <span className="text-xs text-muted-foreground">{Math.round(used)}% of {money(a.limit_cents!, a.currency)}</span>
                            </div>
                          )}
                        </div>
                        <span className={cn("tnum text-sm font-semibold", debt && "text-muted-foreground")}>{debt && a.balance_cents ? "−" : ""}{money(a.balance_cents, a.currency, true)}</span>
                      </li>
                    );
                  })}
                </ul>
              </CardContent>
            </Card>
          );
        })}
      </div>
    </div>
  );
}
