import { useState } from "react";
import { cn } from "@/lib/utils";
import { pretty } from "@/format";

const TINTS = [
  "bg-emerald-100 text-emerald-800", "bg-sky-100 text-sky-800", "bg-amber-100 text-amber-800", "bg-violet-100 text-violet-800",
  "bg-rose-100 text-rose-800", "bg-teal-100 text-teal-800", "bg-lime-100 text-lime-800", "bg-orange-100 text-orange-800",
];

/** A merchant's or bank's logo filling a rounded tile, or a soft monogram when there is none. */
export default function MerchantLogo({ name, logo, size = "md", className }: { name: string; logo?: string | null; size?: "sm" | "md" | "lg"; className?: string }) {
  const [bad, setBad] = useState(false);
  const box = size === "sm" ? "size-8 rounded-lg text-xs" : size === "lg" ? "size-11 rounded-xl text-base" : "size-9 rounded-[10px] text-sm";
  if (logo && !bad) {
    return (
      <span className={cn("relative inline-flex shrink-0 overflow-hidden bg-white ring-1 ring-black/5", box, className)} aria-hidden="true">
        <img src={logo} alt="" loading="lazy" className="size-full object-cover" onError={() => setBad(true)} />
      </span>
    );
  }
  const clean = pretty(name).replace(/[^A-Za-z]/g, "");
  const tint = TINTS[[...name].reduce((s, c) => s + c.charCodeAt(0), 0) % TINTS.length];
  return (
    <span className={cn("inline-flex shrink-0 items-center justify-center font-semibold", box, tint, className)} aria-hidden="true">
      {(clean[0] || "?").toUpperCase()}
    </span>
  );
}
