import { CircleAlert, X } from "lucide-react";
import type { ApiError } from "@/api";
import { Button } from "@/components/ui/button";

export default function ErrorBanner({ error, onDismiss, onRetry }: { error: ApiError; onDismiss: () => void; onRetry?: () => void }) {
  return (
    <div role="alert" className="flex items-start gap-3 rounded-xl border border-destructive/20 bg-destructive/5 px-4 py-3 text-sm">
      <CircleAlert className="mt-0.5 size-4 shrink-0 text-destructive" />
      <div className="min-w-0 flex-1">
        <p className="font-medium text-foreground">{error.message}</p>
        {error.details.length > 0 && (
          <ul className="mt-1 list-disc pl-4 text-muted-foreground">{error.details.slice(0, 5).map((d) => <li key={d}>{d}</li>)}</ul>
        )}
      </div>
      {onRetry && <Button size="sm" variant="outline" onClick={onRetry}>Try again</Button>}
      <Button size="icon-sm" variant="ghost" onClick={onDismiss} aria-label="Dismiss"><X /></Button>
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
