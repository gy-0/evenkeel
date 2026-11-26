import { CircleAlert, X } from "lucide-react";
import type { ApiError } from "@/api";
import { Button } from "@/components/ui/button";
import { useAppLang } from "@/i18n";

/** Chinese for the messages the app itself writes when there's no answer from the server. */
const GENERIC_ZH: Record<string, string> = {
  "Could not reach Plainsight. Check your connection and try again.": "连不上 Plainsight。请检查网络后再试一次。",
  "Something went wrong. Try again.": "出了点问题，请再试一次。",
};

export default function ErrorBanner({ error, onDismiss, onRetry }: { error: ApiError; onDismiss: () => void; onRetry?: () => void }) {
  const zh = useAppLang()[0] === "zh";
  const message = zh ? error.message_zh ?? GENERIC_ZH[error.message] ?? error.message : error.message;
  const details = zh && error.details_zh ? error.details_zh : error.details;
  return (
    <div role="alert" className="flex items-start gap-3 rounded-xl border border-destructive/20 bg-destructive/5 px-4 py-3 text-sm">
      <CircleAlert className="mt-0.5 size-4 shrink-0 text-destructive" />
      <div className="min-w-0 flex-1">
        <p className="font-medium text-foreground">{message}</p>
        {details.length > 0 && (
          <ul className="mt-1 list-disc pl-4 text-muted-foreground">{details.slice(0, 5).map((d) => <li key={d}>{d}</li>)}</ul>
        )}
      </div>
      {error.code === "plan_limit" && <Button size="sm" className="shrink-0 whitespace-nowrap" onClick={() => { window.location.href = "/api/billing/checkout?interval=year"; }}>{zh ? "升级 Plus · 每年 $79.99" : "Upgrade to Plus · $79.99/yr"}</Button>}
      {onRetry && error.code !== "plan_limit" && <Button size="sm" variant="outline" className="shrink-0 whitespace-nowrap" onClick={onRetry}>{zh ? "再试一次" : "Try again"}</Button>}
      <Button size="icon-sm" variant="ghost" onClick={onDismiss} aria-label={zh ? "关闭" : "Dismiss"}><X /></Button>
    </div>
  );
}

export function Notice({ children, action, tone = "info" }: { children: React.ReactNode; action?: React.ReactNode; tone?: "info" | "warn" | "good" }) {
  const style = tone === "warn"
    ? "border-amber-200 bg-amber-50 text-amber-950 dark:border-amber-400/25 dark:bg-amber-400/10 dark:text-amber-100"
    : tone === "good"
      ? "border-emerald-200 bg-emerald-50 text-emerald-950 dark:border-emerald-400/25 dark:bg-emerald-400/10 dark:text-emerald-100"
      : "bg-card text-muted-foreground";
  return (
    <div className={`flex items-center gap-3 rounded-xl border px-4 py-3 text-sm ${style}`}>
      <div className="min-w-0 flex-1">{children}</div>
      {action}
    </div>
  );
}
