import type { Account } from "@/api";
import MerchantLogo from "@/components/MerchantLogo";
import { cn } from "@/lib/utils";

type Network = "amex" | "visa" | "mastercard" | "discover" | "bank";

/** Infer card network from account or bank name for crisp Stripe-grade SVG marks. */
function detectNetwork(name?: string | null, bankName?: string | null, group?: Account["group"]): Network {
  const s = `${bankName ?? ""} ${name ?? ""}`.toLowerCase();
  if (s.includes("amex") || s.includes("american express") || s.includes("blue cash") || s.includes("gold card") || s.includes("platinum")) return "amex";
  if (s.includes("mastercard") || s.includes("citi") || s.includes("apple card") || s.includes("savor") || s.includes("bilt")) return "mastercard";
  if (s.includes("discover")) return "discover";
  if (s.includes("visa") || s.includes("sapphire") || s.includes("freedom") || s.includes("venture") || group === "credit") return "visa";
  return "bank";
}

/** Authentic minimalist SVG payment-network marks, sized like Stripe's payment method badges. */
export function NetworkMark({ network, className }: { network: Network; className?: string }) {
  if (network === "mastercard") {
    return (
      <span className={cn("inline-flex h-5 w-8 shrink-0 items-center justify-center rounded-[5px] bg-[var(--net-mc-bg)] px-1 shadow-xs ring-1 ring-black/10", className)} aria-hidden="true">
        <svg viewBox="0 0 28 18" className="h-3.5 w-6">
          <circle cx="10.5" cy="9" r="6" fill="var(--net-mc-red)" />
          <circle cx="17.5" cy="9" r="6" fill="var(--net-mc-gold)" />
          <path d="M14 4.3a6 6 0 0 1 0 9.4 6 6 0 0 1 0-9.4Z" fill="var(--net-mc-orange)" />
        </svg>
      </span>
    );
  }
  if (network === "amex") {
    return (
      <span className={cn("inline-flex h-5 w-8 shrink-0 items-center justify-center rounded-[5px] bg-[var(--net-amex-bg)] px-0.5 text-[7.5px] font-extrabold tracking-tight text-white shadow-xs ring-1 ring-black/10", className)} aria-hidden="true">
        AMEX
      </span>
    );
  }
  if (network === "visa") {
    return (
      <span className={cn("inline-flex h-5 w-8 shrink-0 items-center justify-center rounded-[5px] bg-white px-0.5 shadow-xs ring-1 ring-slate-200 dark:bg-slate-900 dark:ring-slate-700", className)} aria-hidden="true">
        <span className="text-[8.5px] font-black italic tracking-[-0.04em] text-[var(--net-visa-ink)] dark:text-sky-300">VISA</span>
      </span>
    );
  }
  if (network === "discover") {
    return (
      <span className={cn("inline-flex h-5 w-8 shrink-0 items-center justify-center rounded-[5px] bg-white px-0.5 shadow-xs ring-1 ring-slate-200 dark:bg-slate-900 dark:ring-slate-700", className)} aria-hidden="true">
        <span className="size-2.5 rounded-full bg-[var(--net-discover-dot)]" />
      </span>
    );
  }
  return (
    <span className={cn("inline-flex h-5 w-8 shrink-0 items-center justify-center rounded-[5px] bg-[var(--acc-soft)] text-[var(--acc)] ring-1 ring-[var(--acc)]/20", className)} aria-hidden="true">
      <svg viewBox="0 0 20 14" className="h-3 w-4" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round">
        <path d="M2 5.5 10 2l8 3.5" />
        <path d="M4.5 6.5v4.5M8.2 6.5v4.5M11.8 6.5v4.5M15.5 6.5v4.5M2.5 12h15" />
      </svg>
    </span>
  );
}

/**
 * Stripe-grade tactile account pill: payment network / bank mark + clean account name + last-4 mask.
 * Replaces bare text account names across transaction rows, modals and review cards.
 */
export default function AccountBadge({
  name,
  bankName,
  bankLogo,
  mask,
  group,
  compact = false,
  className,
}: {
  name?: string | null;
  bankName?: string | null;
  bankLogo?: string | null;
  mask?: string | null;
  group?: Account["group"];
  compact?: boolean;
  className?: string;
}) {
  const network = detectNetwork(name, bankName, group);
  const cleanName = (name ?? bankName ?? "").replace(/\s*[•·]+\s*\d+\s*$/, "").trim();
  const extractedMask = mask ?? (name?.match(/[•·]+\s*(\d{2,4})\s*$/)?.[1] ?? null);

  const tint =
    group === "investments"
      ? "bg-violet-500/8 ring-violet-500/20 dark:bg-violet-500/15"
      : group === "loans"
        ? "bg-amber-500/8 ring-amber-500/20 dark:bg-amber-500/15"
        : group === "cash"
          ? "bg-emerald-500/8 ring-emerald-500/20 dark:bg-emerald-500/15"
          : "bg-[var(--recessed)]/90 ring-border/70";

  return (
    <span className={cn(
      "inline-flex max-w-full items-center gap-1.5 rounded-full py-0.5 pl-1 pr-2.5 text-[11.5px] font-medium text-foreground/90 ring-1",
      tint,
      compact && "gap-1 py-0 pl-0.5 pr-2 text-[11px]",
      className,
    )}>
      {network === "bank" ? (
        <MerchantLogo name={bankName || cleanName || "Bank"} logo={bankLogo} size="sm" className={cn("ring-1 ring-white/80 dark:ring-black/20", compact ? "size-4" : "size-4.5")} />
      ) : (
        <NetworkMark network={network} className={compact ? "h-4 w-6.5 rounded-[4px]" : undefined} />
      )}
      <span className="min-w-0 truncate">{cleanName || bankName || "Account"}</span>
      {extractedMask && <span className="tnum shrink-0 font-mono text-[10.5px] text-muted-foreground">••{extractedMask}</span>}
    </span>
  );
}
