import { useState } from "react";
import type { SafeToSpend } from "@/api";
import { day, money } from "@/format";

/** A local what-if, never an account adjustment or a second safe-to-spend model. */
export function PurchaseCheck({ s, cur, zh }: { s: SafeToSpend; cur: string; zh: boolean }) {
  const [entry, setEntry] = useState("");
  const clean = entry.trim();
  // Parse decimal digits directly: never multiply a floating point price by 100.
  const match = /^(\d{1,9})(?:\.(\d{0,2}))?$/.exec(clean);
  const cents = match ? Number(match[1]) * 100 + Number((match[2] ?? "").padEnd(2, "0")) : 0;
  const remaining = s.cents - cents;
  const value = money(Math.abs(remaining), cur, true);
  const when = day(s.until, false);
  return <details className="mt-4 border-t" onToggle={e => { if (!e.currentTarget.open) setEntry(""); }}>
    <summary className="cursor-pointer py-3 text-sm font-medium">{zh ? "买完这笔还剩多少？" : "What if I buy something today?"}</summary>
    <label className="block text-xs text-muted-foreground">{zh ? `到手总价（${cur}）` : `Total price (${cur})`}
      <input className="tnum mt-1 block min-h-11 w-full max-w-56 rounded-lg border bg-background px-3 text-base text-foreground" inputMode="decimal" autoComplete="off" placeholder="0.00" value={entry} onChange={e => setEntry(e.target.value)} />
    </label>
    <p role="status" className="mt-2 text-sm leading-relaxed">{!clean ? (zh ? "只试算，不会记账或付款。" : "Try an amount. Nothing is recorded or paid.") : !cents ? (zh ? "请输入正数金额，最多两位小数。" : "Enter a positive price with up to two decimal places.") : remaining >= 0 ? (zh ? `按目前估算，买完后到${when}还有 ${value} 能放心花。` : `After this purchase, an estimated ${value} would remain safe to spend through ${when}.`) : (zh ? `按目前估算，买完后会比到${when}能放心花的额度多用 ${value}。` : `After this purchase, you’d be ${value} over your estimated spending allowance through ${when}.`)}</p>
    {!!cents && remaining >= 0 && ["USD", "CAD"].includes(cur) && <a className="mt-2 inline-block py-2 text-sm font-medium underline underline-offset-4" href={`${zh ? "/zh" : ""}/cards?c=${cur === "CAD" ? "ca" : "us"}#wallet`} target="_blank" rel="noopener noreferrer">{zh ? "比较已有卡的奖励（新窗口）" : "Compare rewards on cards I own (new tab)"}</a>}
  </details>;
}
