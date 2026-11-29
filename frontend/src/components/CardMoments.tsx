import type { Overview } from "@/api";
import ApplyButton from "@/components/ApplyButton";
import { BlurFade } from "@/components/fx/BlurFade";
import { Clock, ShieldCheck, TrendingUp } from "lucide-react";

/** The timing layer of card offers, rendered at the top of the offers view. Every line the server
 *  wrote is anchored in the household's own numbers — a deadline the issuer printed, a gap the
 *  household already pays for — so these read as timely help, never as ads. At most two. */
export default function CardMoments({ d, zh }: { d: Overview; zh: boolean }) {
  const ms = d.card_moments;
  if (!ms?.length) return null;
  const cur = d.currency;
  void cur;
  return (
    <BlurFade>
      <ul className="mb-5 space-y-3" data-testid="card-moments">
        {ms.map((m) => (
          <li key={m.kind} className="flex items-start gap-3.5 rounded-2xl border bg-card px-4 py-4 sm:px-5">
            <span className="mt-0.5 flex size-9 shrink-0 items-center justify-center rounded-full bg-foreground/[0.06]">
              {m.kind === "expiring_bonus" ? <Clock className="size-4" aria-hidden /> : m.kind === "interest_first" ? <ShieldCheck className="size-4" aria-hidden /> : <TrendingUp className="size-4" aria-hidden />}
            </span>
            <div className="min-w-0 flex-1">
              <p className="text-[14.5px] font-medium leading-snug">{zh ? m.title_zh : m.title_en}</p>
              <p className="mt-1 text-[12.5px] leading-relaxed text-muted-foreground">{zh ? m.detail_zh : m.detail_en}</p>
            </div>
            {m.card_id && (
              <div className="shrink-0 pt-0.5">
                <ApplyButton cardId={m.card_id} surface={`moment-${m.kind}`} zh={zh} size="sm" />
              </div>
            )}
          </li>
        ))}
      </ul>
    </BlurFade>
  );
}
