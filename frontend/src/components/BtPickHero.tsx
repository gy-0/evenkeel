import type { ReactNode } from "react";
import ApplyButton from "@/components/ApplyButton";
import MerchantLogo from "@/components/MerchantLogo";
import { money } from "@/format";

type BtPick = {
  id: string; name: string; issuer: string; intro_months: number; savings_cents: number;
  note?: string | null; note_zh?: string | null; logo?: string | null;
};

/** The balance-transfer hero: for a household paying card interest, this is the one card whose
 *  entire purpose is their exact situation. The savings figure leads, server-computed from the
 *  interest they already pay, and the honest assumption — a balance that stays where it is —
 *  sits beside it rather than in invisible fine print. One implementation for the member picks
 *  and the public matcher so the two never drift apart. */
export default function BtPickHero({ pick, surface, zh, cur, testid, applicationNote }: {
  pick: BtPick; surface: "bt_pick" | "match-bt"; zh: boolean; cur: string; testid: string;
  applicationNote: ReactNode;
}) {
  return (
    <div className={surface === "bt_pick" ? "surface mb-4 overflow-hidden" : "mb-4 rounded-2xl border bg-card"} data-testid={testid}>
      <div className="px-5 py-4">
        <div className="flex items-start gap-4">
          <MerchantLogo name={pick.issuer} logo={pick.logo} size="md" />
          <div className="min-w-0 flex-1">
            {/* the savings figure leads: this is the one card whose entire purpose is the reader's exact
                situation, and its value is server-computed from the interest they already pay */}
            <p className="text-[13px] font-medium text-muted-foreground">
              {zh ? "先把利息停下" : "First, stop the interest"}
            </p>
            <p className="mt-1 flex flex-wrap items-baseline gap-x-2">
              <span className="tnum figure text-[26px] leading-none text-positive">{money(pick.savings_cents, cur)}</span>
              <span className="text-[12.5px] text-muted-foreground">
                {zh ? "省下利息（已扣除转账手续费）" : "of interest saved, after the transfer fee"}
              </span>
            </p>
            <p className="mt-0.5 text-[11.5px] leading-snug text-muted-foreground/80">
              {zh ? "按欠款在免息期内保持不变估算；提前还清省得会少一些。" : "Assumes the balance stays as it is for the intro period — paying it down sooner saves a little less."}
            </p>
          </div>
        </div>
        <p className="mt-2.5 text-[13px] leading-snug">
          {zh
            ? `把欠款转到 ${pick.name}：0% 利息 ${pick.intro_months} 个月，是否获批及适用的转账条款以发卡行为准。新消费照常刷下面的卡、每月全额还清即可。`
            : `Move the balance to the ${pick.name}: 0% interest for ${pick.intro_months} months, subject to approval and the issuer’s transfer terms. The picks below still earn on new spending you clear each month.`}
        </p>
        {pick.note && (
          <p className="mt-1 text-[12px] text-muted-foreground">{(zh && pick.note_zh) ? pick.note_zh : pick.note}</p>
        )}
        <div className="mt-3">
          {applicationNote}
          <ApplyButton cardId={pick.id} surface={surface} zh={zh} />
        </div>
      </div>
    </div>
  );
}
