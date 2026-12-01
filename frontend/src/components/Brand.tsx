import { useId } from "react";
import { BRAND } from "@/brand";
import { cn } from "@/lib/utils";

/** Plainsight's mark: a sun rising over open ground, set in the brand gradient. */
export function BrandMark({ className }: { className?: string }) {
  const raw = useId();
  const id = `psg-${raw.replace(/[^a-zA-Z0-9_-]/g, "")}`;
  return (
    <svg viewBox="0 0 64 64" className={cn("brand-mark size-7 shrink-0", className)} aria-hidden="true">
      <defs>
        <linearGradient id={id} x1="4" y1="60" x2="58" y2="6" gradientUnits="userSpaceOnUse">
          <stop offset="0" stopColor="oklch(0.505 0.245 286)" />
          <stop offset="0.46" stopColor="oklch(0.63 0.25 330)" />
          <stop offset="0.76" stopColor="oklch(0.72 0.20 24)" />
          <stop offset="1" stopColor="oklch(0.83 0.16 82)" />
        </linearGradient>
      </defs>
      <rect width="64" height="64" rx="17" fill={`url(#${id})`} />
      <circle cx="32" cy="27" r="9" fill="white" />
      <path d="M14 38h36" stroke="white" strokeWidth="5.5" strokeLinecap="round" />
      <path d="M21 46h22" stroke="white" strokeOpacity="0.55" strokeWidth="4" strokeLinecap="round" />
    </svg>
  );
}

export function Brand({ className }: { className?: string }) {
  return (
    <span className={cn("inline-flex items-center gap-2.5 text-foreground", className)}>
      <BrandMark />
      <span className="brand-word text-[15.5px]">{BRAND}</span>
    </span>
  );
}
