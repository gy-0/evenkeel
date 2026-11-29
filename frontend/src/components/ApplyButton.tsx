import { track } from "@/analytics";
import { ArrowUpRight } from "lucide-react";
import { cn } from "@/lib/utils";

/** The apply button — one implementation, every surface. It counts the click first because that click
 *  is the business: today the destination is the issuer's own public page (no affiliate relationships
 *  exist yet), and the count becomes the conversion evidence every program negotiation starts from.
 *  The day a referral or affiliate link lands in the catalogue, nothing here changes — the card's
 *  apply_url simply carries it. */

/** The gateway href: every apply click passes through the server, which records the attribution token
 *  (the affiliate industry's standard hop) and 302s to the issuer or referral page. Links users share
 *  keep working forever because the destination logic lives server-side, not baked into the page. */
export function applyHref(cardId: string, surface: string) {
  return `/api/cards/go/${cardId}?surface=${surface}`;
}

export function applyClick(cardId: string, surface: string) {
  // The count is taken server-side by the gateway now; the beacon is just the product analytics copy.
  track("card_apply_clicked", { surface });
}

/** The monetization disclosure, one sentence next to every apply path. Today no issuer pays us anything
 *  and the sentence says what a click does and what never happens; the day a referral link exists this
 *  same slot carries its disclosure. Adjacent and unavoidable beats accurate-but-buried in a privacy policy. */
export function ApplyDisclosure({ zh, className, invert }: { zh: boolean; className?: string; invert?: boolean }) {
  return (
    <p className={cn("text-xs leading-relaxed", invert ? "opacity-75" : "text-muted-foreground", className)}>
      {zh
        ? "申请在发卡行自己的官网完成。点击仅用于计数；若未来某个链接产生推荐费，会在这里标明。"
        : "You apply on the issuer’s own site. Clicks are counted; if a link ever earns us a referral fee, it will say so here."}
    </p>
  );
}

export default function ApplyButton({ cardId, surface, zh, size = "md", tone = "dark" }: {
  cardId: string;
  surface: string;
  zh: boolean;
  size?: "sm" | "md";
  tone?: "dark" | "light";
}) {
  return (
    <a
      href={applyHref(cardId, surface)}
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
