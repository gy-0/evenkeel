import { AlertCircle, CheckCircle2, CircleDot, Sparkles } from "lucide-react";
import type { CreditHealth as Credit, Overview } from "@/api";
import { Button } from "@/components/ui/button";
import { money } from "@/format";
import { cn } from "@/lib/utils";
import { useNext } from "@/design";
import CreditHealthNext from "./CreditHealthNext";

const pct = (u: number) => `${Math.round(u * 100)}%`;
/** A pay-down worth suggesting: at least $5 and 1% of the limit (the server's rule for "what to do next"). */
const worth = (cents: number | null, limit: number | null) => !!cents && cents >= Math.max(500, Math.floor((limit ?? 0) / 100));
/** Where a utilization sits: under 10% is best, under 30% is fine, above weighs on a score. */
const tone = (u: number) => (u < 0.1 ? "bg-emerald-500" : u < 0.3 ? "bg-sky-500" : "bg-amber-500");

/** A bar from 0 to 100% of the limit, with the 10% and 30% lines marked. */
function UtilBar({ u, big }: { u: number; big?: boolean }) {
  return (
    <div className={cn("relative rounded-full bg-muted", big ? "h-3" : "h-2")}>
      <div className={cn("h-full rounded-full", tone(u))} style={{ width: `${Math.min(100, u * 100)}%` }} />
      {[0.1, 0.3].map((m) => <span key={m} aria-hidden="true" className="absolute -top-1 h-[calc(100%+8px)] w-px bg-foreground/40" style={{ left: `${m * 100}%` }} />)}
    </div>
  );
}

/**
 * Credit: what linked accounts can honestly say about the things that move a score. The numbers and every line of
 * advice come from the server's credit check-up; nothing here is a score, and the page says what it can't see.
 */
export default function CreditHealth(props: { d: Overview; zh: boolean; onAsk: (q: string) => void }) {
  return useNext() ? <CreditHealthNext {...props} /> : <CreditHealthClassic {...props} />;
}

function CreditHealthClassic({ d, zh, onAsk }: { d: Overview; zh: boolean; onAsk: (q: string) => void }) {
  const c: Credit | undefined = d.credit;
  const cur = d.currency;
  if (!c) return null;
  const L = (en: string, cn_: string) => (zh ? cn_ : en);
  const icon = (s: string) => s === "good" ? <CheckCircle2 className="size-5 text-emerald-600" /> : s === "watch" ? <CircleDot className="size-5 text-sky-600" /> : <AlertCircle className="size-5 text-amber-600" />;
  return (
    <div className="max-w-3xl space-y-8" data-testid="credit-health">
      {c.utilization !== null && (
        <section aria-label={L("Card limits used", "信用卡额度使用率")}>
          <p className="text-sm font-medium text-muted-foreground">{L("Card limits used", "信用卡额度用了")}</p>
          <p className="figure mt-1 text-[44px] leading-none sm:text-[56px]" data-testid="credit-utilization">{pct(c.utilization)}</p>
          <p className="mt-2 text-sm text-muted-foreground">
            {zh ? `${money(c.total_balance_cents, cur)} 欠款，总额度 ${money(c.total_limit_cents, cur)}` : `${money(c.total_balance_cents, cur)} owed on ${money(c.total_limit_cents, cur)} of limits`}
          </p>
          <div className="mt-4 max-w-md"><UtilBar u={c.utilization} big /></div>
          <div className="mt-1.5 flex max-w-md text-[11px] text-muted-foreground">
            <span style={{ width: "10%" }} className="text-right">10%</span><span style={{ width: "20%" }} className="text-right">30%</span>
            <span className="ml-auto">{L("Under 10% is best", "低于 10% 最好")}</span>
          </div>
        </section>
      )}

      {c.actions.length > 0 && (
        <section>
          <h2 className="mb-3 text-base font-semibold">{L("What to do next", "下一步怎么做")}</h2>
          <ol className="space-y-2">
            {c.actions.map((a, i) => (
              <li key={i} className="flex gap-3 rounded-xl border bg-card px-4 py-3 text-sm">
                <span className="grid size-6 shrink-0 place-items-center rounded-full bg-foreground text-xs font-semibold text-background">{i + 1}</span>
                <span>{zh ? a.text_zh : a.text}</span>
              </li>
            ))}
          </ol>
        </section>
      )}

      <section>
        <h2 className="mb-3 text-base font-semibold">{L("Your check-up", "体检结果")}</h2>
        <ul className="divide-y rounded-2xl border bg-card">
          {c.factors.map((f) => (
            <li key={f.id} className="flex gap-3 px-4 py-3.5" data-status={f.status}>
              <span className="mt-0.5 shrink-0">{icon(f.status)}</span>
              <span className="min-w-0">
                <span className="block text-sm font-medium">{zh ? f.title_zh : f.title}</span>
                <span className="mt-0.5 block text-sm text-muted-foreground">{zh ? f.detail_zh : f.detail}</span>
              </span>
            </li>
          ))}
        </ul>
      </section>

      {c.cards.length > 0 && (
        <section>
          <h2 className="mb-3 text-base font-semibold">{L("Card by card", "逐张信用卡")}</h2>
          <ul className="divide-y rounded-2xl border bg-card">
            {c.cards.map((r) => (
              <li key={r.id} className="px-4 py-3.5">
                <div className="flex items-baseline justify-between gap-3 text-sm">
                  <span className="min-w-0 truncate font-medium">{r.name}{r.mask ? <span className="font-normal text-muted-foreground"> •• {r.mask}</span> : null}</span>
                  <span className="tnum shrink-0">{r.limit_cents ? `${money(r.balance_cents, cur)} / ${money(r.limit_cents, cur)}` : money(r.balance_cents, cur)}</span>
                </div>
                {r.utilization !== null ? (
                  <>
                    <div className="mt-2"><UtilBar u={r.utilization} /></div>
                    <p className="mt-1.5 text-xs text-muted-foreground">
                      {pct(r.utilization)}
                      {r.status === "high" && worth(r.pay_to_fair_cents, r.limit_cents) ? (zh ? ` · 再还 ${money(r.pay_to_fair_cents ?? 0, cur)} 降到 30% 以下` : ` · pay ${money(r.pay_to_fair_cents ?? 0, cur)} to get under 30%`) : ""}
                      {r.status === "fair" && worth(r.pay_to_good_cents, r.limit_cents) ? (zh ? ` · 再还 ${money(r.pay_to_good_cents ?? 0, cur)} 降到 10% 以下` : ` · pay ${money(r.pay_to_good_cents ?? 0, cur)} to get under 10%`) : ""}
                    </p>
                  </>
                ) : <p className="mt-1 text-xs text-muted-foreground">{L("The bank didn't share this card's limit.", "银行没有提供这张卡的额度。")}</p>}
              </li>
            ))}
          </ul>
        </section>
      )}

      <p className="text-xs leading-relaxed text-muted-foreground">{zh ? c.note_zh : c.note}</p>
      <Button variant="outline" className="rounded-full" onClick={() => onAsk(zh ? "怎么提高我的信用分？" : "How do I improve my credit score?")}>
        <Sparkles className="size-4" />{L("Ask about my credit", "用 Ask 问问我的信用")}
      </Button>
    </div>
  );
}
