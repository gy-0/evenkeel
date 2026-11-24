import { cn } from "@/lib/utils";

/** Plainsight's mark: a sun rising over open ground. */
export function BrandMark({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 64 64" className={cn("size-7", className)} aria-hidden="true">
      <rect width="64" height="64" rx="15" className="fill-primary dark:fill-[#163a63]" />
      <path d="M20 35a12 12 0 0 1 24 0z" fill="#F2C46D" />
      <path d="M11 35h42" stroke="#FFF6E5" strokeWidth="4" strokeLinecap="round" />
      <path d="M18 43h28" stroke="#9FD9C2" strokeWidth="4" strokeLinecap="round" />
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
