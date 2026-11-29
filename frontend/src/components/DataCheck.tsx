import { BRAND } from "@/brand";
import { useMemo, useState } from "react";
import { Check, ClipboardCopy, Stethoscope } from "lucide-react";
import type { Overview } from "@/api";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import MerchantLogo from "./MerchantLogo";
import { money } from "@/format";
import { cn } from "@/lib/utils";

/**
 * Data check: how well Plainsight understands this person's own transactions. Computed in this browser from the
 * overview already on screen; nothing is sent anywhere. "Copy report" puts a plain-text summary on the clipboard,
 * so the person can choose to share it (for example with support) — never automatically.
 */
export default function DataCheck({ d, zh }: { d: Overview; zh: boolean }) {
  const [copied, setCopied] = useState(false);
  const L = (en: string, cn_: string) => (zh ? cn_ : en);
  const r = useMemo(() => {
    const by = new Map<string, { name: string; n: number; out: number; logo: string | null; site: boolean; cat: string }>();
    for (const t of d.transactions) {
      if (t.category === "TRANSFER_IN" || t.category === "TRANSFER_OUT") continue;
      const k = t.merchant || t.name;
      const row = by.get(k) ?? { name: k, n: 0, out: 0, logo: t.logo ?? null, site: !!d.merchant_sites?.[k], cat: t.category_name };
      row.n += 1; row.out += t.amount_cents < 0 ? -t.amount_cents : 0; row.logo ||= t.logo ?? null;
      by.set(k, row);
    }
    const all = [...by.values()].sort((a, b) => b.out - a.out || b.n - a.n);
    const other = d.transactions.filter((t) => /other|uncategor/i.test(t.category_name) || t.category === "OTHER");
    return {
      all, merchants: all.length,
      withSite: all.filter((m) => m.site).length, withLogo: all.filter((m) => m.logo).length,
      missing: all.filter((m) => !m.site || !m.logo).slice(0, 40),
      other: other.length, txns: d.transactions.length,
      noMerchant: d.transactions.filter((t) => !t.merchant).length,
    };
  }, [d]);
  const pct = (a: number, b: number) => (b ? Math.round((a / b) * 100) : 0);
  const report = () => [
    `${BRAND} data check · ${d.as_of}`,
    `${r.txns} transactions, ${r.merchants} merchants`,
    `with website: ${r.withSite} (${pct(r.withSite, r.merchants)}%) · with logo: ${r.withLogo} (${pct(r.withLogo, r.merchants)}%)`,
    `no merchant name from the bank: ${r.noMerchant} · filed as other: ${r.other}`,
    "", "Missing website or logo (by spend):",
    ...r.missing.map((m) => `- ${m.name} · ${m.n}× · ${money(m.out, d.currency)} · ${m.cat}${m.site ? "" : " · no website"}${m.logo ? "" : " · no logo"}`),
  ].join("\n");
  const copy = async () => {
    try { await navigator.clipboard.writeText(report()); setCopied(true); setTimeout(() => setCopied(false), 2000); } catch { /* clipboard blocked */ }
  };
  const Stat = ({ label, value, sub }: { label: string; value: string; sub?: string }) => (
    <div className="rounded-xl bg-muted/60 px-3.5 py-3"><p className="text-xs text-muted-foreground">{label}</p><p className="tnum mt-0.5 text-lg font-semibold">{value}</p>{sub && <p className="text-xs text-muted-foreground">{sub}</p>}</div>
  );
  return (
    <Card data-testid="data-check">
      <CardHeader>
        <CardTitle className="flex items-center gap-2"><Stethoscope className="size-4" />{L("Data check", "数据体检")}</CardTitle>
        <CardDescription>{L(`How well ${BRAND} understands your transactions. Worked out in this browser; nothing is sent anywhere unless you copy it.`,
          `${BRAND} 对你的交易理解得怎么样。在这个浏览器里计算，除非你自己复制，否则不会发送到任何地方。`)}</CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
          <Stat label={L("Merchants", "商户")} value={String(r.merchants)} sub={zh ? `${r.txns} 笔交易` : `${r.txns} transactions`} />
          <Stat label={L("With website", "有官网")} value={`${pct(r.withSite, r.merchants)}%`} sub={`${r.withSite}/${r.merchants}`} />
          <Stat label={L("With logo", "有 logo")} value={`${pct(r.withLogo, r.merchants)}%`} sub={`${r.withLogo}/${r.merchants}`} />
          <Stat label={L("Filed as other", "归为其他")} value={String(r.other)} sub={zh ? `${r.noMerchant} 笔银行没给商户名` : `${r.noMerchant} with no merchant name`} />
        </div>
        {r.missing.length > 0 && (
          <div>
            <p className="mb-2 text-sm font-medium">{L("Missing a website or logo, by spend", "缺官网或 logo 的商户（按花费排序）")}</p>
            <ul className="divide-y rounded-xl border">
              {/* two lines per row: the whole point of this list is recognising the merchant, so the name
                  gets the first line to itself and the missing-data badges move below it */}
              {r.missing.slice(0, 12).map((m) => (
                <li key={m.name} className="flex items-center gap-3 px-3 py-2.5 text-sm">
                  <MerchantLogo name={m.name} logo={m.logo} size="sm" />
                  <span className="min-w-0 flex-1">
                    <span className="block truncate">{m.name}</span>
                    <span className={cn("mt-0.5 block text-xs", m.site ? "text-muted-foreground" : "text-[var(--negative,#df1b41)]")}>{m.site ? "" : L("no website", "无官网")}{!m.site && !m.logo ? " · " : ""}{m.logo ? "" : L("no logo", "无 logo")}</span>
                  </span>
                  <span className="tnum w-20 shrink-0 text-right text-xs text-muted-foreground">{money(m.out, d.currency)}</span>
                </li>
              ))}
            </ul>
          </div>
        )}
        <Button variant="outline" className="rounded-full" onClick={copy}>{copied ? <Check /> : <ClipboardCopy />}{copied ? L("Copied", "已复制") : L("Copy report", "复制报告")}</Button>
      </CardContent>
    </Card>
  );
}
