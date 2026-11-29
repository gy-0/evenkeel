import { BRAND } from "@/brand";
import { CircleAlert, X } from "lucide-react";
import type { ApiError } from "@/api";
import { Button } from "@/components/ui/button";
import { useLang } from "@/i18n";
import { goPlus } from "@/plus";

/** Chinese for the messages the app itself writes when there's no answer from the server. */
const GENERIC_ZH: Record<string, string> = {
  [`Could not reach ${BRAND}. Check your connection and try again.`]: `连不上 ${BRAND}。请检查网络后再试一次。`,
  "Something went wrong. Try again.": "出了点问题，请再试一次。",
};

export default function ErrorBanner({ error, onDismiss, onRetry }: { error: ApiError; onDismiss: () => void; onRetry?: () => void }) {
  const { zh } = useLang();
  const message = zh ? error.message_zh ?? GENERIC_ZH[error.message] ?? error.message : error.message;
  const details = zh && error.details_zh ? error.details_zh : error.details;
  return (
    <div role="alert" className="flex items-start gap-3 rounded-2xl bg-card px-4 py-3 text-sm shadow-[var(--shadow-card)]">
      <CircleAlert className="mt-0.5 size-4 shrink-0 text-destructive" />
      <div className="min-w-0 flex-1">
        <p className="font-medium text-foreground">{message}</p>
        {details.length > 0 && (
          <ul className="mt-1 list-disc pl-4 text-muted-foreground">{details.slice(0, 5).map((d) => <li key={d}>{d}</li>)}</ul>
        )}
      </div>
      {error.code === "plan_limit" && <Button size="sm" className="shrink-0 whitespace-nowrap" onClick={() => { void goPlus("year"); }}>{zh ? "升级 Plus · 每年 $79.99" : "Upgrade to Plus · $79.99/yr"}</Button>}
      {onRetry && error.code !== "plan_limit" && <Button size="sm" variant="outline" className="shrink-0 whitespace-nowrap" onClick={onRetry}>{zh ? "再试一次" : "Try again"}</Button>}
      <Button size="icon-sm" variant="ghost" onClick={onDismiss} aria-label={zh ? "关闭" : "Dismiss"}><X /></Button>
    </div>
  );
}

export function Notice({ children, action, tone = "info" }: { children: React.ReactNode; action?: React.ReactNode; tone?: "info" | "warn" | "good" }) {
  const style = tone === "warn"
    ? "bg-warning" : tone === "good" ? "bg-positive" : "";
  return (
    <div className="flex items-center gap-3 rounded-2xl bg-card px-4 py-3 text-sm text-foreground/85 shadow-[var(--shadow-card)] *:min-w-0 **:wrap-anywhere">
      {style && <span className={`size-1.5 shrink-0 rounded-full ${style}`} aria-hidden="true" />}
      <div className="min-w-0 flex-1">{children}</div>
      {action}
    </div>
  );
}
