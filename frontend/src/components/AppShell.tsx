import { ArrowLeftRight, CalendarClock, HandCoins, House, Landmark, Plus, Search, Settings2, ShieldCheck, type LucideIcon } from "lucide-react";
import MerchantLogo from "./MerchantLogo";
import { compact } from "@/format";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { Brand } from "./Brand";

export type Tab = "home" | "accounts" | "activity" | "recurring" | "smoothing" | "privacy" | "settings";
export const NAV: { id: Tab; label: string; icon: LucideIcon; plus?: boolean }[] = [
  { id: "home", label: "Overview", icon: House },
  { id: "accounts", label: "Accounts", icon: Landmark },
  { id: "activity", label: "Transactions", icon: ArrowLeftRight },
  { id: "recurring", label: "Recurring", icon: CalendarClock },
  { id: "smoothing", label: "Paycheck", icon: HandCoins, plus: true },
  { id: "privacy", label: "Privacy & data", icon: ShieldCheck },
  { id: "settings", label: "Settings", icon: Settings2 },
];

export default function AppShell({ tab, onTab, sourceLabel, sourceNote, actionLabel, onAction, children, institutions = [], currency = "USD", onSearch, bell, cta }: {
  tab: Tab; onTab: (t: Tab) => void; sourceLabel: string; sourceNote?: string; actionLabel: string; onAction: () => void; children: React.ReactNode;
  institutions?: { id: string; name: string; logo?: string | null; cents: number }[]; currency?: string; onSearch?: () => void; bell?: React.ReactNode; cta?: React.ReactNode;
}) {
  return (
    <div className="min-h-dvh bg-background">
      {/* Desktop sidebar */}
      <aside className="fixed inset-y-0 left-0 z-30 hidden w-60 flex-col border-r bg-card/60 backdrop-blur lg:flex">
        <div className="flex h-16 items-center justify-between pl-5 pr-3">
          <button onClick={() => onTab("home")} aria-label="Plainsight overview"><Brand /></button>
          {bell}
        </div>
        {onSearch && (
          <div className="px-3 pb-3">
            <button onClick={onSearch} className="flex h-9 w-full items-center gap-2.5 rounded-lg border bg-background px-3 text-sm text-muted-foreground transition-colors hover:border-foreground/20 hover:text-foreground">
              <Search className="size-4" /><span className="flex-1 text-left">Search or ask…</span>
              <kbd className="rounded border bg-muted px-1.5 font-sans text-[10px] font-medium">⌘K</kbd>
            </button>
          </div>
        )}
        <nav className="flex flex-col gap-0.5 px-3" aria-label="Sections">
          {NAV.map((n) => (
            <button key={n.id} onClick={() => onTab(n.id)} aria-current={tab === n.id ? "page" : undefined}
              className={cn("group flex h-9 items-center gap-3 rounded-lg px-3 text-sm transition-colors",
                tab === n.id ? "bg-accent font-medium text-accent-foreground" : "text-muted-foreground hover:bg-muted hover:text-foreground")}>
              <n.icon className={cn("size-4", tab === n.id ? "text-primary" : "")} strokeWidth={tab === n.id ? 2.2 : 1.8} />
              <span className="flex-1 text-left">{n.label}</span>
              {n.plus && <Badge variant="secondary" className="h-5 px-1.5 text-[10px] font-semibold tracking-wide">PLUS</Badge>}
            </button>
          ))}
        </nav>
        <div className="mt-6 min-h-0 flex-1 overflow-y-auto px-3">
          {institutions.length > 0 && (
            <>
              <p className="px-3 pb-1.5 text-[11px] font-medium uppercase tracking-wider text-muted-foreground/80">Institutions</p>
              <ul>
                {institutions.map((i) => (
                  <li key={i.id}>
                    <button onClick={() => onTab("accounts")} className="flex h-9 w-full items-center gap-2.5 rounded-lg px-3 text-left text-sm transition-colors hover:bg-muted">
                      <MerchantLogo name={i.name} logo={i.logo} size="sm" className="size-5 text-[9px]" />
                      <span className="min-w-0 flex-1 truncate text-muted-foreground">{i.name}</span>
                      <span className={cn("tnum text-xs font-medium", i.cents < 0 && "text-muted-foreground")}>{i.cents < 0 ? "−" : ""}{compact(Math.abs(i.cents), currency)}</span>
                    </button>
                  </li>
                ))}
              </ul>
            </>
          )}
        </div>
        <div className="m-3 rounded-xl border bg-card p-3">
          <p className="truncate text-sm font-medium">{sourceLabel}</p>
          {sourceNote && <p className="mt-0.5 truncate text-xs text-muted-foreground">{sourceNote}</p>}
          <Button variant="outline" size="sm" className="mt-3 w-full" onClick={onAction}><Plus />{actionLabel}</Button>
          {cta && <div className="mt-2 [&>button]:w-full">{cta}</div>}
        </div>
      </aside>

      {/* Mobile top bar */}
      <header className="sticky top-0 z-30 flex h-14 items-center justify-between border-b bg-background/80 px-4 backdrop-blur-xl lg:hidden">
        <Brand />
        <div className="flex items-center gap-1">
          {bell ?? cta}
          <Button variant="ghost" size="icon" onClick={() => onTab("settings")} aria-label="Settings"><Settings2 /></Button>
          <Button variant="outline" size="sm" onClick={onAction} aria-label={actionLabel}><Plus /><span className="hidden min-[400px]:inline">{actionLabel}</span></Button>
        </div>
      </header>

      <main className="lg:pl-60">
        <div className="mx-auto w-full max-w-6xl px-4 pb-28 pt-6 sm:px-6 lg:px-10 lg:pb-16 lg:pt-10">{children}</div>
      </main>

      {/* Mobile tab bar */}
      <nav className="fixed inset-x-0 bottom-0 z-30 grid grid-cols-5 border-t bg-background/90 pb-[env(safe-area-inset-bottom)] backdrop-blur-xl lg:hidden" aria-label="Sections">
        {NAV.filter((n) => n.id !== "privacy" && n.id !== "settings").map((n) => (
          <button key={n.id} onClick={() => onTab(n.id)} aria-current={tab === n.id ? "page" : undefined}
            className={cn("flex flex-col items-center gap-1 py-2.5 text-[11px] font-medium", tab === n.id ? "text-primary" : "text-muted-foreground")}>
            <n.icon className="size-5" strokeWidth={tab === n.id ? 2.2 : 1.8} />
            {n.label === "Transactions" ? "Activity" : n.label}
          </button>
        ))}
      </nav>
    </div>
  );
}

export function PageHeader({ title, description, actions }: { title: string; description?: React.ReactNode; actions?: React.ReactNode }) {
  return (
    <div className="mb-6 flex flex-wrap items-end justify-between gap-3">
      <div className="min-w-0">
        <h1 className="font-display text-[40px] leading-none tracking-[-0.01em]">{title}</h1>
        {description && <p className="mt-2 text-sm text-muted-foreground">{description}</p>}
      </div>
      {actions}
    </div>
  );
}
