import { useState } from "react";
import { ArrowRight, Flame, ShieldCheck, Sparkles, TrendingUp } from "lucide-react";
import type { Overview, SafeToSpend } from "@/api";
import { BRAND } from "@/brand";
import MonthlyWrappedDialog from "@/components/MonthlyWrappedDialog";
import { day, money } from "@/format";
import { cn } from "@/lib/utils";

function greetingByHour(zh: boolean): string {
  const h = new Date().getHours();
  if (zh) {
    if (h < 11) return "早安";
    if (h < 14) return "午安";
    if (h < 18) return "下午好";
    return "晚上好";
  }
  if (h < 12) return "Good morning";
  if (h < 18) return "Good afternoon";
  return "Good evening";
}

/**
 * Living Orb Companion Greeting & Positive Milestones strip on Today.
 * Gives Plainsight a warm, observant, guilt-free emotional presence grounded 100% in real ledger numbers.
 */
export default function CompanionGreeting({
  d,
  safe,
  planningKnown,
  zh,
  onAsk,
}: {
  d: Overview;
  safe: SafeToSpend | null;
  planningKnown: boolean;
  zh: boolean;
  onAsk: (q: string) => void;
}) {
  const [wrappedOpen, setWrappedOpen] = useState(false);
  const cur = d.currency;
  const hi = greetingByHour(zh);
  const interestYtd = d.credit?.interest_ytd_cents ?? 0;
  const hasCards = d.accounts.some((a) => a.group === "credit");
  const nwChange = d.net_worth?.change_cents ?? 0;
  const savedLog = d.prefs?.savings_log ?? [];
  const loggedYearly = savedLog.reduce((s, x) => s + (x.yearly_cents || 0), 0);
  const hasWrapped = (d.review?.months?.length ?? 0) > 0;

  let tone: "calm" | "watch" = "calm";
  let line: string;
  if (planningKnown && safe && safe.cents < 0) {
    tone = "watch";
    line = zh
      ? `${hi}，${day(safe.until, false)}前账单略紧（还差 ${money(-safe.cents, cur)}），我已帮你把必需账单排在最前。`
      : `${hi} — bills run ${money(-safe.cents, cur)} tight before ${day(safe.until, false)}. I’ve lined up the essentials first.`;
  } else if (interestYtd > 0 && planningKnown && safe) {
    tone = "watch";
    line = zh
      ? `${hi}，${day(safe.until, false)}前可放心花 ${money(safe.cents, cur)}。另外替你盯到今年 ${money(interestYtd, cur)} 卡息，随时可以一起止血。`
      : `${hi} — ${money(safe.cents, cur)} is safe to spend until ${day(safe.until, false)}. I’m also watching ${money(interestYtd, cur)} in card interest we can cut.`;
  } else if (planningKnown && safe) {
    line = zh
      ? `${hi}，这周账单都稳，${day(safe.until, false)}前还能放心花 ${money(safe.cents, cur)}。`
      : `${hi} — bills look steady, with ${money(safe.cents, cur)} safe to spend until ${day(safe.until, false)}.`;
  } else {
    line = zh
      ? `${hi}，所有账户都在一屏里替你盯着，有什么消费或计划随时问我。`
      : `${hi} — all your accounts are lined up in one place. Ask me before any big decision.`;
  }

  const milestones: { icon: typeof ShieldCheck; label: string; cls: string }[] = [];
  if (hasCards && interestYtd === 0) {
    milestones.push({
      icon: ShieldCheck,
      label: zh ? "今年零卡息" : "$0 card interest",
      cls: "border-emerald-500/20 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300",
    });
  }
  if (nwChange > 0) {
    milestones.push({
      icon: TrendingUp,
      label: zh ? `近一年净资产 +${money(nwChange, cur)}` : `Net worth +${money(nwChange, cur)}`,
      cls: "border-[var(--acc)]/20 bg-[var(--acc)]/10 text-[var(--acc)]",
    });
  }
  if (loggedYearly > 0) {
    milestones.push({
      icon: Flame,
      label: zh ? `已为你省下 ${money(loggedYearly, cur)}/年` : `${money(loggedYearly, cur)}/yr saved`,
      cls: "border-amber-500/20 bg-amber-500/10 text-amber-700 dark:text-amber-300",
    });
  }

  return (
    <>
      <section
        data-testid="companion-greeting"
        aria-label={zh ? "财务伙伴问候" : `${BRAND} companion`}
        className={cn(
          "flex flex-wrap items-center justify-between gap-3 rounded-[22px] border px-4 py-3 shadow-xs transition-colors sm:px-5",
          tone === "watch"
            ? "border-amber-500/20 bg-gradient-to-r from-amber-500/[0.06] via-card to-card"
            : "border-[var(--acc)]/18 bg-gradient-to-r from-[var(--acc)]/[0.06] via-card to-emerald-500/[0.04]",
        )}
      >
        <button
          type="button"
          onClick={() =>
            onAsk(
              zh
                ? "帮我快速看一下今天最值得注意的 1 件事，让我心里有数"
                : "Give me a calm 2-sentence check-in on what matters most for my money today",
            )
          }
          className="group flex min-w-0 flex-1 items-center gap-3 text-left"
        >
          <span
            className={cn(
              "ai-orb size-7 shrink-0 shadow-xs ring-2",
              tone === "watch" ? "ring-amber-400/35" : "ring-emerald-400/35",
            )}
            aria-hidden="true"
          />
          <p className="min-w-0 text-[13.5px] font-medium leading-snug text-foreground group-hover:text-[var(--acc)] sm:text-[14px]">
            {line}
          </p>
        </button>

        <div className="flex flex-wrap items-center gap-1.5">
          {milestones.slice(0, 2).map((m) => {
            const Icon = m.icon;
            return (
              <span
                key={m.label}
                className={cn(
                  "tnum inline-flex items-center gap-1 rounded-full border px-2.5 py-1 text-[11.5px] font-medium",
                  m.cls,
                )}
              >
                <Icon className="size-3 shrink-0" aria-hidden="true" />
                {m.label}
              </span>
            );
          })}
          {hasWrapped && (
            <button
              type="button"
              data-testid="open-monthly-wrapped"
              onClick={() => setWrappedOpen(true)}
              className="inline-flex items-center gap-1 rounded-full bg-[var(--acc-soft)] px-3 py-1 text-[11.5px] font-semibold text-[var(--acc)] transition-colors hover:bg-[var(--acc)] hover:text-white"
            >
              <Sparkles className="size-3" aria-hidden="true" />
              {zh ? "月度成就卡" : "Monthly story"}
              <ArrowRight className="size-3" aria-hidden="true" />
            </button>
          )}
        </div>
      </section>

      {hasWrapped && (
        <MonthlyWrappedDialog
          d={d}
          zh={zh}
          open={wrappedOpen}
          onOpenChange={setWrappedOpen}
          onAsk={onAsk}
        />
      )}
    </>
  );
}
