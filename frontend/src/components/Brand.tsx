import { cn } from "@/lib/utils";

/** Plainsight's mark: a sun rising over open ground. */
export function BrandMark({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 64 64" className={cn("size-7", className)} aria-hidden="true">
      <rect width="64" height="64" rx="15" className="fill-primary dark:fill-[#163a63]" />
      <circle cx="32" cy="29" r="10" fill="#34d399" />
      <path d="M12 34h40" stroke="#ffffff" strokeWidth="4.5" strokeLinecap="round" />
      <path d="M19 43h26" stroke="#ffffff" strokeOpacity="0.48" strokeWidth="4" strokeLinecap="round" />
    </svg>
  );
}

export function Brand({ className }: { className?: string }) {
  return (
    <span className={cn("inline-flex items-center gap-2 font-semibold tracking-tight text-foreground", className)}>
      <BrandMark />
      <span className="text-[15px]">Plainsight</span>
    </span>
  );
}
