import { Loader2 } from "lucide-react";
import { useLang } from "@/i18n";

/** The connect request has started. Plaid does not report intermediate milestones to this view. */
export default function ConnectProgress({ bank }: { bank: string }) {
  const { zh } = useLang();
  return (
    <div className="rounded-xl border bg-card p-4" role="status" data-testid="connect-progress">
      <p className="flex items-center gap-2 font-medium"><Loader2 aria-hidden="true" className="size-4 shrink-0 motion-safe:animate-spin" />
        {zh ? `正在连接 ${bank}` : `Connecting ${bank}`}
      </p>
      <p className="mt-2 text-sm leading-relaxed text-muted-foreground">{zh
        ? "正在等待银行连接结果，请保持此页打开。余额可能先显示；交易明细到齐后，账单、订阅和可花金额会随之更新。"
        : "Waiting for the connection to finish. Keep this page open. Balances may appear first; bills, subscriptions and safe-to-spend estimates update as transaction history arrives."}</p>
    </div>
  );
}
