import { useEffect, useState } from "react";
import { Check, Loader2 } from "lucide-react";
import { useLang } from "@/i18n";
import { cn } from "@/lib/utils";

type Step = { en: string; zh: string; at: number };

/**
 * The first bank connection can hold the page for up to half a minute while the bank finishes its first pull.
 * A bare spinner at that moment reads as a stall at exactly the visitor's highest-intent moment, so the wait is
 * narrated instead: what the connection is actually doing, step by step. Every line is a true description of the
 * pipeline, not a progress claim — nothing here pretends to know how far along the bank is.
 */
const STEPS: Step[] = [
  { at: 0, en: "Your bank is handing over accounts and balances", zh: "银行正在交接你的账户和余额" },
  { at: 4, en: "Transactions are arriving, up to two years of history", zh: "交易记录正在到达，最多两年的历史" },
  { at: 10, en: "Spotting bills, subscriptions and recurring charges", zh: "正在识别账单、订阅和周期性扣款" },
  { at: 17, en: "Working out what you can safely spend", zh: "正在计算你能放心花的钱" },
  { at: 24, en: "Nearly there. The first sync is the slow one; after this it keeps itself up to date", zh: "快好了。第一次同步最慢，之后会自动保持更新" },
];

export default function ConnectProgress({ bank }: { bank: string }) {
  const { zh } = useLang();
  const [elapsed, setElapsed] = useState(0);
  useEffect(() => {
    const t0 = Date.now();
    const id = window.setInterval(() => setElapsed((Date.now() - t0) / 1000), 400);
    return () => window.clearInterval(id);
  }, []);
  const reached = STEPS.filter((s) => elapsed >= s.at);
  return (
    <div className="rounded-2xl border bg-card px-5 py-5 sm:px-7" role="status" data-testid="connect-progress">
      <p className="flex items-center gap-2.5 text-[15px] font-medium">
        <Loader2 className="size-4 animate-spin text-muted-foreground" />
        {zh ? `正在连接 ${bank}` : `Connecting ${bank}`}
      </p>
      <ol className="mt-4 space-y-2.5">
        {STEPS.map((s, i) => {
          const done = i < reached.length - 1;
          const active = i === reached.length - 1;
          const waiting = i >= reached.length;
          return (
            <li key={s.en} className={cn("flex items-start gap-2.5 text-sm leading-relaxed transition-opacity duration-500",
              waiting && "opacity-0", active && "text-muted-foreground", done && "text-foreground")}>
              <span className="mt-0.5 flex size-4 shrink-0 items-center justify-center">
                {done ? <Check className="size-3.5" /> : active ? <Loader2 className="size-3.5 animate-spin" /> : <span className="size-1 rounded-full bg-border" />}
              </span>
              {zh ? s.zh : s.en}
            </li>
          );
        })}
      </ol>
    </div>
  );
}
