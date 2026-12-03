import { track } from "@/analytics";
import { BRAND } from "@/brand";
import { ArrowUpRight } from "lucide-react";
import { cn } from "@/lib/utils";

/** The apply button — one implementation, every surface. It counts the click first because that click
 *  is the business: the count is the conversion evidence every program negotiation starts from, and when
 *  a reviewed offer exists the server sends the click to the partner link with its sub-ID. Nothing here
 *  changes when a referral deal lands; the server's offer manifest carries it. */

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

/** The referral disclosure, the same words on every surface. Cards whose reviewed offer pays a commission
 *  carry `partner` from the server (never the amount) and are listed first; this sentence says so plainly,
 *  and stays true whether no card or every card is a partner. Adjacent to the apply path, not buried. */
export function disclosureText(zh: boolean) {
  return zh
    ? `部分卡在你获批后会付给 ${BRAND} 推荐佣金。这些卡标有“合作”，排在前面。`
    : `Some cards pay ${BRAND} a referral commission when you’re approved. Those are marked Partner and shown first.`;
}

export function ApplyDisclosure({ zh, className, invert }: { zh: boolean; className?: string; invert?: boolean }) {
  return (
    <p className={cn("text-xs leading-relaxed", invert ? "opacity-75" : "text-muted-foreground", className)} data-testid="referral-disclosure">
      {zh ? "申请在发卡行自己的官网完成。" : "You apply on the issuer’s own site. "}{disclosureText(zh)}
    </p>
  );
}

/** Re-sorting the server's list on the page keeps its business order: eligible partner cards stay first in the
 *  server's order (highest commission first), and only the rest are ordered by `value`. Array.sort is stable. */
export function partnerFirst<T extends { partner?: boolean; ineligible?: string[] }>(value: (c: T) => number) {
  const lead = (c: T) => !!c.partner && !(c.ineligible?.length);
  return (a: T, b: T) => Number(lead(b)) - Number(lead(a)) || (lead(a) ? 0 : value(b) - value(a));
}

/** The small mark on a partner card: neutral ink, a label rather than a recommendation. */
export function PartnerTag({ zh, className }: { zh: boolean; className?: string }) {
  return (
    <span data-testid="partner-tag"
      className={cn("inline-flex items-center rounded-full border border-foreground/25 px-1.5 py-0.5 text-[10px] font-medium leading-none text-foreground/75", className)}>
      {zh ? "合作" : "Partner"}
    </span>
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
        "inline-flex items-center gap-1 rounded-full font-medium transition-transform",
        size === "sm" ? "h-8 px-3.5 text-[12px]" : "h-9 px-4 text-[13px]",
        tone === "dark" ? "bg-primary text-primary-foreground active:scale-[0.97]" : "border bg-card text-foreground hover:border-foreground/30",
      )}
      data-testid={`apply-${surface}`}
    >
      {zh ? "去申请" : "Apply"}<ArrowUpRight className={size === "sm" ? "size-3" : "size-3.5"} />
    </a>
  );
}
