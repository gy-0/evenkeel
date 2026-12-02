import MerchantLogo from "@/components/MerchantLogo";
import { PartnerTag } from "@/components/ApplyButton";

/** The starting-cards block for a household new to the country: names the cards that will actually
 *  take a thin or empty file, with the issuer program's own terms. Both the member picks surface and
 *  the public matcher render it — a newcomer is exactly who needs the answer most and often has no
 *  bank linked at all. */
export function NewcomerPicks({ picks, zh, heading }: { picks: { country: string; newcomer_picks: { id: string; name: string; issuer: string; partner?: boolean; logo?: string | null; newcomer_notes: string; newcomer_notes_zh?: string }[] }; zh: boolean; heading?: string }) {
  const L = (en: string, z: string) => (zh ? z : en);
  return (
    <div className="mt-5" data-testid="newcomer-picks">
      <h3 className="mb-2 text-[13.5px] font-medium">
        {heading ?? L(`New to ${picks.country === "ca" ? "Canada" : "the US"}? Start here`, `刚来${picks.country === "ca" ? "加拿大" : "美国"}？从这些开始`)}
      </h3>
      <ul className="surface divide-y divide-border overflow-hidden">
        {picks.newcomer_picks.map((c) => (
          <li key={c.id} className="flex items-start gap-3.5 px-4 py-3.5 sm:px-5">
            <MerchantLogo name={c.issuer} logo={c.logo} size="sm" />
            <div className="min-w-0 flex-1">
              <p className="text-[14px] font-medium leading-tight">{c.name}{c.partner && <PartnerTag zh={zh} className="ml-2 align-middle" />}</p>
              <p className="mt-0.5 text-[12.5px] leading-snug text-muted-foreground">
                {(zh && c.newcomer_notes_zh) ? c.newcomer_notes_zh : c.newcomer_notes}
              </p>
            </div>
          </li>
        ))}
      </ul>
    </div>
  );
}
