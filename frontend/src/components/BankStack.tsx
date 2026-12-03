import MerchantLogo from "@/components/MerchantLogo";
import { money } from "@/format";
import { cn } from "@/lib/utils";

type Bank = { id: string; name: string; logo?: string | null; color?: string | null; cents: number | null };

/**
 * Today's hero object (the airy blue direction, 2026-12-03): every linked bank as a real card in its own colours,
 * stacked in 3D the way they sit in a wallet, the biggest balance in front. Each card opens its bank; the figure on
 * it is the bank's net total in the ledger currency, the same number the institutions list shows.
 */
export default function BankStack({ banks, cur, zh, onOpen, className }: { banks: Bank[]; cur: string; zh: boolean; onOpen: (id: string) => void; className?: string }) {
  const front = [...banks].sort((a, b) => Math.abs(b.cents ?? 0) - Math.abs(a.cents ?? 0)).slice(0, 5);
  if (!front.length) return null;
  const shown = [...front].reverse(); // back to front
  const n = shown.length;
  return (
    <div className={cn("bank-stack relative", className)} data-testid="bank-stack" role="group" aria-label={zh ? "已连接的银行" : "Your banks"}>
      <div className="bank-stack-dots absolute inset-0" aria-hidden="true" />
      <div className="bank-stack-stage">
        <div className="bank-stack-shadow" aria-hidden="true" />
        {shown.map((b, k) => {
          const back = n - 1 - k; // 0 = the front card
          return (
            <button key={b.id} type="button" onClick={() => onOpen(b.id)} data-bank={b.id}
              aria-label={`${b.name}${b.cents !== null ? `, ${money(b.cents, cur, true)}` : ""}`}
              className="bank-stack-card focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--acc)]"
              style={{ "--c": b.color ?? "var(--acc)", "--back": back, "--k": k } as React.CSSProperties}>
              <span className="flex items-center gap-2">
                <span className="grid size-6 shrink-0 place-items-center overflow-hidden rounded-full bg-white/95 sm:size-7"><MerchantLogo name={b.name} logo={b.logo} size="sm" /></span>
                <span className="min-w-0 flex-1 truncate text-left text-[11px] font-medium sm:text-[12.5px]">{b.name}</span>
                <span className="tnum shrink-0 text-[11px] font-medium sm:text-[12.5px]">{b.cents !== null ? money(b.cents, cur, true) : "—"}</span>
              </span>
              <span className="bank-stack-chip" aria-hidden="true" />
            </button>
          );
        })}
      </div>
    </div>
  );
}
