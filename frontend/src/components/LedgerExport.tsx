import { txnCurrency } from "@/lib/balanceCoverage";
import { Download } from "lucide-react";
import { Button } from "./ui/button";
import type { Overview, Txn } from "@/api";
import { BRAND } from "@/brand";

// Quote untrusted text, but leave our signed numeric amounts usable in a spreadsheet.
function cell(value: string) {
  const text = /^\s*[=+@-]|^[\t\r\n]/.test(value) ? "'" + value : value;
  return '"' + text.replace(/"/g, '""') + '"';
}
export function LedgerExport({ rows, d, zh }: { rows: Txn[]; d: Overview; zh: boolean }) {
  function download() {
    const banks = new Map(d.institutions.map(i => [i.id, i.name]));
    const accounts = new Map(d.accounts.map(a => [a.id, a]));
    const lines = ["Date,Merchant,Statement,Category,Institution,Account,Amount,Currency,Status"];
    for (const t of rows) {
      const a = accounts.get(t.account_id);
      const bank = (a?.institution_id ? banks.get(a.institution_id) : d.institutions.length === 1 ? d.institutions[0].name : "") || "";
      const n = t.amount_cents;
      const amount = (n < 0 ? "-" : "") + Math.floor(Math.abs(n) / 100) + "." + String(Math.abs(n) % 100).padStart(2, "0");
      lines.push([...([t.date,t.display_name || t.merchant || t.name,t.name,t.category_name,bank,t.account_name].map(cell)), amount, cell(txnCurrency(t,d) ?? ""), t.pending ? "Pending" : "Posted"].join(","));
    }
    const url = URL.createObjectURL(new Blob(["\uFEFF",lines.join("\r\n")], {type:"text/csv;charset=utf-8"}));
    const link = document.createElement("a"); link.href = url; link.download = BRAND.toLowerCase() + "-transactions-" + d.as_of + ".csv";
    document.body.appendChild(link); link.click(); link.remove(); setTimeout(() => URL.revokeObjectURL(url),1000);
  }
  return <Button size="sm" variant="outline" onClick={download} aria-label={zh ? "导出 CSV" : "Export CSV"}><Download />{zh ? "导出 CSV" : "Export CSV"}</Button>;
}
