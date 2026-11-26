import { getAppLang } from "@/i18n";
import { useState } from "react";
import { ArrowLeftRight, BookOpenText, CalendarClock, Compass, Globe, HandCoins, House, Landmark, Plus, Search, Settings2, ShieldCheck, type LucideIcon, Ellipsis } from "lucide-react";
import MerchantLogo from "./MerchantLogo";
import { compact } from "@/format";
import { APP_NAV_ZH, useAppLang } from "@/i18n";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle, SheetTrigger } from "@/components/ui/sheet";
import { cn } from "@/lib/utils";
import { Brand } from "./Brand";

export type Tab = "home" | "review" | "planner" | "accounts" | "activity" | "recurring" | "smoothing" | "privacy" | "settings";
export const NAV: { id: Tab; label: string; mobileLabel?: string; icon: LucideIcon; plus?: boolean }[] = [
  { id: "home", label: "Overview", mobileLabel: "Home", icon: House },
  { id: "review", label: "Monthly brief", mobileLabel: "Brief", icon: BookOpenText },
  { id: "planner", label: "Planner", mobileLabel: "Plan", icon: Compass },
  { id: "accounts", label: "Accounts", mobileLabel: "Banks", icon: Landmark },
  { id: "activity", label: "Transactions", mobileLabel: "Activity", icon: ArrowLeftRight },
  { id: "recurring", label: "Recurring", mobileLabel: "Bills", icon: CalendarClock },
  { id: "smoothing", label: "Paycheck", icon: HandCoins },
  { id: "privacy", label: "Privacy & data", icon: ShieldCheck },
  { id: "settings", label: "Settings", icon: Settings2 },
];

export default function AppShell({ tab, onTab, sourceLabel, sourceNote, actionLabel, actionKind = "add", onAction, onInstitution, children, institutions = [], currency = "USD", onSearch, bell, cta }: {
  tab: Tab; onTab: (t: Tab) => void; sourceLabel: string; sourceNote?: string; actionLabel: string; actionKind?: "add" | "switch"; onAction: () => void; onInstitution?: (id: string) => void; children: React.ReactNode;
  institutions?: { id: string; name: string; logo?: string | null; cents: number }[]; currency?: string; onSearch?: () => void; bell?: React.ReactNode; cta?: React.ReactNode;
}) {
  const [lang, setLang] = useAppLang();
  const [more, setMore] = useState(false);
  const zh = lang === "zh";
  const ActionIcon = actionKind === "switch" ? ArrowLeftRight : Plus;
  const navLabel = (n: (typeof NAV)[number], mobile = false) => zh ? (mobile ? APP_NAV_ZH[n.id]?.mobile ?? APP_NAV_ZH[n.id]?.label ?? n.label : APP_NAV_ZH[n.id]?.label ?? n.label) : (mobile ? n.mobileLabel ?? n.label : n.label);
  return (
    <div className="min-h-dvh bg-background">
      {/* Desktop sidebar */}
      {/* The sidebar is ink: a deep navy column (the app's dark tokens, scoped) that frames a white page. */}
      <aside className="dark fixed inset-y-0 left-0 z-30 hidden w-60 flex-col bg-[#0a2540] text-foreground lg:flex">
        <div aria-hidden="true" className="pointer-events-none absolute inset-x-0 top-0 h-48 opacity-60" style={{ background: "radial-gradient(120% 80% at 0% 0%, rgba(52,211,153,0.16), transparent 60%)" }} />
        <div className="relative flex h-16 items-center justify-between pl-5 pr-3">
          <button onClick={() => onTab("home")} aria-label="Plainsight overview"><Brand /></button>
          {bell}
        </div>
        {onSearch && (
          <div className="px-3 pb-3">
            <button onClick={onSearch} className="flex h-9 w-full items-center gap-2.5 rounded-lg border border-white/10 bg-white/[0.06] px-3 text-sm text-white/60 transition-colors hover:border-white/20 hover:text-white">
              <Search className="size-4" /><span className="flex-1 text-left">{zh ? "搜索或提问…" : "Search or ask…"}</span>
              <kbd className="rounded border border-white/15 px-1.5 font-sans text-[10px] font-medium text-white/60">⌘K</kbd>
            </button>
          </div>
        )}
        {/* Two groups, the way people think about money: where it is, and what to do with it. Privacy lives in Settings. */}
        <nav className="flex flex-col gap-0.5 px-3" aria-label="Sections">
          {([["home", "accounts", "activity", "recurring"], ["review", "planner", "smoothing"], ["settings"]] as Tab[][]).map((group, gi) => (
            <div key={gi} className={cn("flex flex-col gap-0.5", gi > 0 && "mt-4")}>
              {gi === 1 && <p className="px-3 pb-1 text-xs font-medium text-white/40">{zh ? "规划" : "Plan"}</p>}
              {gi === 2 && <div className="mx-3 mb-2 border-t border-white/10" />}
              {group.map((id) => NAV.find((n) => n.id === id)!).map((n) => (
                <button key={n.id} onClick={() => onTab(n.id)} aria-current={tab === n.id || (n.id === "settings" && tab === "privacy") ? "page" : undefined}
                  className={cn("group relative flex h-9 items-center gap-3 rounded-lg px-3 text-sm transition-colors duration-200",
                    tab === n.id || (n.id === "settings" && tab === "privacy") ? "bg-white/[0.08] font-medium text-white before:absolute before:-left-3 before:top-2 before:h-5 before:w-[3px] before:rounded-r before:bg-emerald-400" : "text-white/60 hover:bg-white/[0.05] hover:text-white")}>
                  <n.icon className={cn("size-4", tab === n.id ? "text-emerald-300" : "")} strokeWidth={tab === n.id ? 2.2 : 1.8} />
                  <span className="flex-1 text-left">{navLabel(n)}</span>
                  {n.plus && <Badge variant="secondary" className="h-5 border border-emerald-300/30 bg-transparent px-1.5 text-[11px] font-medium text-emerald-200">Plus</Badge>}
                </button>
              ))}
            </div>
          ))}
        </nav>
        <div className="mt-5 min-h-0 flex-1 overflow-y-auto px-3">
          {institutions.length > 0 && (
            <>
              <p className="px-3 pb-1.5 text-xs font-medium text-white/40">{zh ? "已连接机构" : "Institutions"}</p>
              <ul>
                {institutions.map((i) => (
                  <li key={i.id}>
                    <button onClick={() => (onInstitution ? onInstitution(i.id) : onTab("accounts"))} className="flex h-9 w-full items-center gap-2 rounded-lg px-2.5 text-left text-sm transition-colors hover:bg-white/[0.05]">
                      <MerchantLogo name={i.name} logo={i.logo} size="sm" className="size-5 shrink-0 text-[9px]" />
                      <span className="min-w-0 flex-1 truncate text-white/75">{i.name}</span>
                      <span className={cn("tnum shrink-0 text-xs font-medium text-white", i.cents < 0 && "text-white/55")}>{i.cents < 0 ? "−" : ""}{compact(Math.abs(i.cents), currency)}</span>
                    </button>
                  </li>
                ))}
              </ul>
            </>
          )}
        </div>
        <div className="m-3 rounded-xl border border-white/10 bg-white/[0.04] p-3">
          <div className="flex items-start justify-between gap-2">
            <div className="min-w-0">
              <p className="truncate text-sm font-medium">{sourceLabel}</p>
              {sourceNote && <p className="mt-0.5 truncate text-xs text-muted-foreground">{sourceNote}</p>}
            </div>
            <button type="button" onClick={() => setLang(zh ? "en" : "zh")} aria-label={zh ? "Switch to English" : "切换到中文"}
              className="inline-flex h-6 shrink-0 items-center gap-1 rounded-md border border-white/15 px-1.5 text-[11px] font-medium text-white/75 transition-colors hover:bg-white/10 hover:text-white">
              <Globe className="size-3" />{zh ? "EN" : "中文"}
            </button>
          </div>
          <Button variant="outline" size="sm" className="mt-3 w-full border-white/15 bg-transparent text-white hover:bg-white/10" onClick={onAction}><ActionIcon />{actionLabel}</Button>
          {cta && <div className="mt-2 [&>button]:w-full [&>button]:bg-emerald-400 [&>button]:text-[#0a2540] [&>button:hover]:bg-emerald-300">{cta}</div>}
        </div>
      </aside>

      {/* Mobile top bar */}
      <header className="sticky top-0 z-30 flex h-14 items-center justify-between border-b bg-background/80 px-4 backdrop-blur-xl lg:hidden">
        <button onClick={() => onTab("home")} aria-label="Plainsight overview"><Brand /></button>
        <div className="flex items-center gap-1">
          <Button variant="ghost" size="xs" onClick={() => setLang(zh ? "en" : "zh")} aria-label={zh ? "Switch to English" : "切换到中文"} className="px-2 text-xs text-muted-foreground">
            {zh ? "EN" : "中文"}
          </Button>
          {onSearch && (
            <Button variant="ghost" size="icon-sm" onClick={onSearch} aria-label="Search or ask" className="text-muted-foreground">
              <Search className="size-4" />
            </Button>
          )}
          {bell ?? cta}
          <Button variant="outline" size="sm" onClick={onAction} aria-label={actionLabel}><ActionIcon /><span className="hidden min-[400px]:inline">{actionLabel}</span></Button>
        </div>
      </header>

      <main className="lg:pl-60">
        <div className="mx-auto w-full max-w-6xl px-4 pb-28 pt-6 sm:px-6 lg:px-10 lg:pb-16 lg:pt-10">{children}</div>
      </main>

      {/* Mobile tab bar */}
      <nav className="fixed inset-x-0 bottom-0 z-30 flex border-t bg-background/90 pb-[env(safe-area-inset-bottom)] backdrop-blur-xl lg:hidden" aria-label="Sections">
        {(() => {
          // Five places, as on a good phone app: the two you check most, Ask in the middle, Activity, and More for the rest.
          const pick = (id: Tab) => NAV.find((n) => n.id === id)!;
          const render = (n: (typeof NAV)[number]) => (
            <button key={n.id} onClick={() => onTab(n.id)} aria-current={tab === n.id ? "page" : undefined}
              className={cn("relative flex min-w-0 flex-1 flex-col items-center gap-1 py-2.5 text-[11px] font-medium transition-colors", tab === n.id ? "text-foreground before:absolute before:top-0 before:h-[3px] before:w-8 before:rounded-b-full before:bg-emerald-500" : "text-muted-foreground")}>
              <n.icon className="size-5" strokeWidth={tab === n.id ? 2.2 : 1.8} />
              <span className="max-w-full truncate px-0.5">{navLabel(n, true)}</span>
            </button>
          );
          const rest = NAV.filter((n) => !["home", "accounts", "activity"].includes(n.id));
          const inMore = rest.some((n) => n.id === tab);
          return (
            <>
              <div className="flex min-w-0 flex-1">{render(pick("home"))}{render(pick("accounts"))}</div>
              <div aria-hidden="true" className="w-16 shrink-0" />
              <div className="flex min-w-0 flex-1">
                {render(pick("activity"))}
                <Sheet open={more} onOpenChange={setMore}>
                  <SheetTrigger asChild>
                    <button aria-current={inMore ? "page" : undefined}
                      className={cn("relative flex min-w-0 flex-1 flex-col items-center gap-1 py-2.5 text-[11px] font-medium transition-colors", inMore ? "text-foreground before:absolute before:top-0 before:h-[3px] before:w-8 before:rounded-b-full before:bg-emerald-500" : "text-muted-foreground")}>
                      <Ellipsis className="size-5" strokeWidth={inMore ? 2.2 : 1.8} />
                      <span>{lang === "zh" ? "更多" : "More"}</span>
                    </button>
                  </SheetTrigger>
                  <SheetContent side="bottom" className="rounded-t-3xl pb-[calc(env(safe-area-inset-bottom)+16px)]">
                    <SheetHeader><SheetTitle className="text-left">{lang === "zh" ? "更多" : "More"}</SheetTitle><SheetDescription className="sr-only">Other sections</SheetDescription></SheetHeader>
                    <ul className="grid grid-cols-3 gap-2 px-4">
                      {rest.map((n) => (
                        <li key={n.id}>
                          <button onClick={() => { setMore(false); onTab(n.id); }} aria-current={tab === n.id ? "page" : undefined}
                            className={cn("flex w-full flex-col items-center gap-2 rounded-2xl border px-2 py-4 text-sm transition-colors", tab === n.id ? "border-emerald-400 bg-emerald-50/60 dark:bg-emerald-400/10" : "bg-card hover:bg-muted")}>
                            <n.icon className="size-5 text-muted-foreground" />
                            <span className="text-center leading-tight">{navLabel(n, false)}</span>
                          </button>
                        </li>
                      ))}
                    </ul>
                  </SheetContent>
                </Sheet>
              </div>
            </>
          );
        })()}
      </nav>
    </div>
  );
}

export const today = () => new Date().toLocaleDateString(getAppLang() === "zh" ? "zh-CN" : "en-US", { weekday: "long", month: "long", day: "numeric" });

/** Every page opens the same way: a small-caps dateline, a serif title, a plain sentence, a hairline. */
export function PageHeader({ title, description, actions, kicker }: { title: string; description?: React.ReactNode; actions?: React.ReactNode; kicker?: string }) {
  return (
    <div className="mb-8 border-b pb-6">
      <p className="kicker">{kicker ?? today()}</p>
      <div className="mt-3 flex flex-wrap items-end justify-between gap-3">
        <div className="min-w-0">
          <h1 className="font-display text-[48px] leading-[0.95] tracking-[-0.015em]">{title}</h1>
          {description && <p className="mt-3 text-[15px] text-muted-foreground">{description}</p>}
        </div>
        {actions}
      </div>
    </div>
  );
}
