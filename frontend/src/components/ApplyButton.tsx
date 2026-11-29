import { postJson } from "@/api";
import { track } from "@/analytics";
import { ArrowUpRight } from "lucide-react";
import { cn } from "@/lib/utils";

/** The apply button — one implementation, every surface. It counts the click first because that click
 *  is the business: today the destination is the issuer's own public page (no affiliate relationships
 *  exist yet), and the count becomes the conversion evidence every program negotiation starts from.
 *  The day a referral or affiliate link lands in the catalogue, nothing here changes — the card's
 *  apply_url simply carries it. */

export function applyClick(cardId: string, surface: string) {
  // Fire and forget: the user is leaving either way, and the count must never hold the door.
  postJson("/api/cards/click", { card_id: cardId, surface }).catch(() => {});
  track("card_apply_clicked", { surface });
}

export default function ApplyButton({ cardId, url, surface, zh, size = "md", tone = "dark" }: {
  cardId: string;
  url: string | null | undefined;
  surface: string;
  zh: boolean;
  size?: "sm" | "md";
  tone?: "dark" | "light";
}) {
  if (!url) return null;
  return (
    <a
      href={url}
      target="_blank"
      rel="noreferrer"
      onClick={() => applyClick(cardId, surface)}
      className={cn(
        "inline-flex items-center gap-1 rounded-full font-medium transition-transform hover:scale-[1.03]",
        size === "sm" ? "h-8 px-3.5 text-[12px]" : "h-9 px-4 text-[13px]",
        tone === "dark" ? "bg-foreground text-background" : "border bg-card text-foreground hover:border-foreground/30",
      )}
      data-testid={`apply-${surface}`}
    >
      {zh ? "去申请" : "Apply"}<ArrowUpRight className={size === "sm" ? "size-3" : "size-3.5"} />
    </a>
  );
}
