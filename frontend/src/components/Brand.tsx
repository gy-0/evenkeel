import { BRAND } from "@/brand";
import { cn } from "@/lib/utils";

/** Plainsight's mark: a sun rising over open ground. */
export function BrandMark({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 64 64" className={cn("size-7", className)} aria-hidden="true">
      <rect width="64" height="64" rx="15" className="fill-foreground" />
      <circle cx="32" cy="29" r="10" className="fill-background" />
      <path d="M12 34h40" className="stroke-foreground" strokeWidth="9" strokeLinecap="butt" />
      <path d="M12 34h40" className="stroke-background" strokeWidth="4.5" strokeLinecap="round" />
      <path d="M19 43h26" className="stroke-background" strokeOpacity="0.5" strokeWidth="4" strokeLinecap="round" />
    </svg>
  );
}

export function Brand({ className }: { className?: string }) {
  return (
    <span className={cn("inline-flex items-center gap-2 font-semibold tracking-tight text-foreground", className)}>
      <BrandMark />
      <span className="text-[15px]">{BRAND}</span>
    </span>
  );
}
