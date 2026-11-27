import { motion } from "motion/react";
import { createContext, useContext, useEffect, useState } from "react";
import { ArrowLeftRight, BookOpenText, CreditCard, CalendarClock, ChevronsUpDown, CircleUserRound, Compass, Globe, Goal, Landmark, ListOrdered, Plus, Search, Settings2, ShieldCheck, Sparkles, Sun, Umbrella, Wallet, type LucideIcon } from "lucide-react";
import MerchantLogo from "./MerchantLogo";
import { compact } from "@/format";
import { getAppLang, useAppLang } from "@/i18n";
import { Button } from "@/components/ui/button";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { cn } from "@/lib/utils";
import { useNext } from "@/design";
import { useBottomSheet } from "@/components/ui/adaptive-sheet";
import { ProgressiveBlur } from "@/components/fx/ProgressiveBlur";
import { Brand } from "./Brand";

/** Four places to go, as the product spec has it, plus the two that live under "me". */
export type Dest = "home" | "money" | "plan" | "ask" | "settings" | "privacy";
export type MoneyView = "accounts" | "transactions" | "bills" | "months";
export type PlanView = "cushion" | "credit" | "goals" | "debt" | "whatif" | "moves";
/** Anywhere the app can jump to: a destination, or a section inside Money or Plan. */
export type Tab = Dest | `money/${MoneyView}` | `plan/${PlanView}`;

type Item<T extends string> = { id: T; label: string; zh: string; icon: LucideIcon; short?: string; shortZh?: string };
export const DESTS: Item<"home" | "money" | "plan" | "ask">[] = [
  { id: "home", label: "Today", zh: "今天", icon: Sun },
  { id: "money", label: "Money", zh: "钱", icon: Wallet },
  { id: "plan", label: "Plan", zh: "规划", icon: Compass },
  { id: "ask", label: "Ask", zh: "Ask", icon: Sparkles },
];
export const MONEY_VIEWS: Item<MoneyView>[] = [
  { id: "accounts", label: "Accounts", zh: "账户", icon: Landmark },
  { id: "transactions", label: "Transactions", zh: "交易明细", icon: ArrowLeftRight, shortZh: "明细" },
  { id: "bills", label: "Bills & subscriptions", zh: "账单与订阅", icon: CalendarClock, short: "Bills", shortZh: "账单" },
  { id: "months", label: "Months", zh: "按月回顾", icon: BookOpenText, shortZh: "月报" },
];
export const PLAN_VIEWS: Item<PlanView>[] = [
  { id: "cushion", label: "Cushion & taxes", zh: "安全垫与税", icon: Umbrella, short: "Cushion" },
  { id: "credit", label: "Credit", zh: "信用", icon: CreditCard },
  { id: "goals", label: "Goals", zh: "目标", icon: Goal },
  { id: "debt", label: "Debt & idle cash", zh: "还债与闲钱", icon: Landmark, short: "Debt", shortZh: "还债" },
  { id: "whatif", label: "What if…", zh: "假如…", icon: Compass },
  { id: "moves", label: "All moves", zh: "全部建议", icon: ListOrdered, short: "Moves", shortZh: "建议" },
];
const ME: Item<"settings" | "privacy">[] = [
  { id: "settings", label: "Settings", zh: "设置", icon: Settings2 },
  { id: "privacy", label: "Privacy & data", zh: "隐私与数据", icon: ShieldCheck },
];

/** Every jump target, flat, for the ⌘K palette ("Go to"). Labels follow the app's language. */
export const NAV: { id: Tab; label: string; icon: LucideIcon }[] = (() => {
  const zh = getAppLang() === "zh";
  return [
    { id: "home" as Tab, label: zh ? "今天" : "Today", icon: Sun },
    ...MONEY_VIEWS.map((v) => ({ id: `money/${v.id}` as Tab, label: zh ? v.zh : v.label, icon: v.icon })),
    ...PLAN_VIEWS.map((v) => ({ id: `plan/${v.id}` as Tab, label: zh ? v.zh : v.label, icon: v.icon })),
    { id: "ask" as Tab, label: "Ask", icon: Sparkles },
    ...ME.map((v) => ({ id: v.id as Tab, label: zh ? v.zh : v.label, icon: v.icon })),
  ];
})();

/** Old tab ids (bookmarks, alerts, the palette) mapped onto the four destinations. */
const LEGACY: Record<string, Tab> = {
  overview: "home", review: "money/months", planner: "plan/debt", recurring: "money/bills", accounts: "money/accounts",
  activity: "money/transactions", smoothing: "plan/cushion", paycheck: "plan/cushion", money: "money/accounts", plan: "plan/cushion", credit: "plan/credit",
};
export function route(t: string | null | undefined): { dest: Dest; money?: MoneyView; plan?: PlanView } | null {
  if (!t) return null;
  const id = LEGACY[t] ?? t;
  const [dest, view] = id.split("/");
  if (dest === "money" && MONEY_VIEWS.some((v) => v.id === view)) return { dest, money: view as MoneyView };
  if (dest === "plan" && PLAN_VIEWS.some((v) => v.id === view)) return { dest, plan: view as PlanView };
  if (["home", "ask", "settings", "privacy"].includes(dest) && !view) return { dest: dest as Dest };
  return null;
}

export default function AppShell({ tab, onTab, sourceLabel, sourceNote, actionLabel, actionKind = "add", onAction, onInstitution, onAsk, children, institutions = [], currency = "USD", onSearch, bell, cta }: {
  tab: Dest; onTab: (t: Tab) => void; sourceLabel: string; sourceNote?: string; actionLabel: string; actionKind?: "add" | "switch"; onAction: () => void; onInstitution?: (id: string) => void;
  onAsk?: () => void; children: React.ReactNode;
  institutions?: { id: string; name: string; logo?: string | null; cents: number }[]; currency?: string; onSearch?: () => void; bell?: React.ReactNode; cta?: React.ReactNode;
}) {
  const [lang, setLang] = useAppLang();
  const [me, setMe] = useState(false);
  const zh = lang === "zh";
  const ActionIcon = actionKind === "switch" ? ArrowLeftRight : Plus;
  const inMe = tab === "settings" || tab === "privacy";
  const initial = (sourceLabel.trim()[0] ?? "P").toUpperCase();
  const next = useNext();
  const BS = useBottomSheet();
  // Preview: on a phone the top bar slides away while scrolling down and comes back on the way up (never on Ask,
  // which is laid out between the two bars).
  const [barHidden, setBarHidden] = useState(false);
  useEffect(() => {
    if (!next || tab === "ask") { setBarHidden(false); return; }
    let last = window.scrollY, raf = 0;
    const onScroll = () => {
      cancelAnimationFrame(raf);
      raf = requestAnimationFrame(() => {
        const y = window.scrollY, dy = y - last;
        if (Math.abs(dy) > 6) { setBarHidden(dy > 0 && y > 64); last = y; }
      });
    };
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => { window.removeEventListener("scroll", onScroll); cancelAnimationFrame(raf); };
  }, [next, tab]);
  return (
    <div className="min-h-dvh bg-background">
      {/* Desktop sidebar: an ink column (the app's dark tokens, scoped) that frames a white page. */}
      <aside className={cn("dark fixed inset-y-0 left-0 z-30 hidden w-60 flex-col text-foreground lg:flex", next ? "border-r border-white/[0.06] bg-[oklch(0.17_0.005_70)]" : "bg-[#0a2540]")}>
        <div aria-hidden="true" className="pointer-events-none absolute inset-x-0 top-0 h-48 opacity-60" style={{ background: "radial-gradient(120% 80% at 0% 0%, rgba(52,211,153,0.16), transparent 60%)" }} />
        <div className="relative flex h-16 items-center justify-between pl-5 pr-3">
          <button onClick={() => onTab("home")} aria-label={zh ? "Plainsight 今天" : "Plainsight today"}><Brand /></button>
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
        <nav className="relative flex min-h-0 flex-1 flex-col gap-0.5 overflow-y-auto px-3 pb-3" aria-label="Sections">
          {DESTS.map((n) => {
            const on = tab === n.id;
            return (
              <div key={n.id} className="flex flex-col">
                <button onClick={() => onTab(n.id)} data-dest={n.id} aria-current={on ? "page" : undefined}
                  className={cn("group relative flex h-10 items-center gap-3 rounded-lg px-3 text-[14px] transition-colors duration-200",
                    on ? "bg-white/[0.08] font-medium text-white before:absolute before:-left-3 before:top-2.5 before:h-5 before:w-[3px] before:rounded-r " + (next ? "before:bg-white/80" : "before:bg-emerald-400") : "text-white/60 hover:bg-white/[0.05] hover:text-white")}>
                  {n.id === "ask" ? <span className={cn("ai-orb size-4", !on && "opacity-80")} aria-hidden="true" /> : <n.icon className={cn("size-4", on ? (next ? "text-white" : "text-emerald-300") : "")} strokeWidth={on ? 2.2 : 1.8} />}
                  <span className="flex-1 text-left">{zh ? n.zh : n.label}</span>
                </button>
                {/* Where the money is: each bank's balance, one tap from its accounts. */}
                {n.id === "money" && institutions.length > 0 && (
                  <ul className="mb-2 ml-[22px] mt-0.5 border-l border-white/10 pl-2" aria-label={zh ? "已连接机构" : "Institutions"}>
                    {institutions.map((i) => (
                      <li key={i.id}>
                        <button onClick={() => (onInstitution ? onInstitution(i.id) : onTab("money/accounts"))} className="flex h-8 w-full items-center gap-2 rounded-md px-2 text-left text-[13px] transition-colors hover:bg-white/[0.05]">
                          <MerchantLogo name={i.name} logo={i.logo} size="sm" className="size-4.5 shrink-0 text-[8px]" />
                          <span className="min-w-0 flex-1 truncate text-white/65">{i.name}</span>
                          <span className={cn("tnum shrink-0 text-xs text-white/80", i.cents < 0 && "text-white/50")}>{i.cents < 0 ? "−" : ""}{compact(Math.abs(i.cents), currency)}</span>
                        </button>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            );
          })}
        </nav>
        <div className="m-3 rounded-xl border border-white/10 bg-white/[0.04] p-2">
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <button aria-label={zh ? "我的：设置与隐私" : "Me: settings and privacy"} aria-current={inMe ? "page" : undefined}
                className={cn("flex w-full items-center gap-2.5 rounded-lg p-1.5 text-left transition-colors hover:bg-white/[0.06]", inMe && "bg-white/[0.08]")}>
                <span className={cn("flex size-8 shrink-0 items-center justify-center rounded-full text-sm font-semibold", next ? "bg-white/10 text-white" : "bg-emerald-400/15 text-emerald-200")}>{initial}</span>
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-sm font-medium text-white">{sourceLabel}</span>
                  {sourceNote && <span className="block truncate text-xs text-white/50">{sourceNote}</span>}
                </span>
                <ChevronsUpDown className="size-4 shrink-0 text-white/40" />
              </button>
            </DropdownMenuTrigger>
            <DropdownMenuContent side="top" align="start" className="w-56">
              <DropdownMenuLabel className="text-xs font-normal text-muted-foreground">{zh ? "我" : "Me"}</DropdownMenuLabel>
              {ME.map((m) => <DropdownMenuItem key={m.id} onSelect={() => onTab(m.id)}><m.icon />{zh ? m.zh : m.label}</DropdownMenuItem>)}
              <DropdownMenuSeparator />
              <DropdownMenuItem onSelect={() => setLang(zh ? "en" : "zh")}><Globe />{zh ? "English" : "中文"}</DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
          <div className="mt-2 flex items-center gap-1.5 px-1 pb-1">
            <Button variant="outline" size="sm" className="flex-1 border-white/15 bg-transparent text-white hover:bg-white/10" onClick={onAction}><ActionIcon />{actionLabel}</Button>
            <button type="button" onClick={() => setLang(zh ? "en" : "zh")} aria-label={zh ? "Switch to English" : "切换到中文"}
              className="inline-flex h-8 shrink-0 items-center gap-1 rounded-md border border-white/15 px-2 text-[11px] font-medium text-white/75 transition-colors hover:bg-white/10 hover:text-white">
              <Globe className="size-3" />{zh ? "EN" : "中文"}
            </button>
          </div>
          {cta && <div className={cn("px-1 pb-1 [&>button]:w-full", next ? "[&>button]:bg-white [&>button]:text-[oklch(0.2_0.006_70)] [&>button:hover]:bg-white/90" : "[&>button]:bg-emerald-400 [&>button]:text-[#0a2540] [&>button:hover]:bg-emerald-300")}>{cta}</div>}
        </div>
      </aside>

      {/* Mobile top bar */}
      <header data-hidden={barHidden || undefined} className={cn("sticky top-0 z-30 flex h-14 items-center justify-between border-b bg-background/80 px-4 backdrop-blur-xl transition-transform duration-300 ease-out lg:hidden", barHidden && "-translate-y-full")}>
        <button onClick={() => onTab("home")} aria-label={zh ? "Plainsight 今天" : "Plainsight today"}><Brand /></button>
        <div className="flex items-center gap-1">
          <Button variant="ghost" size="xs" onClick={() => setLang(zh ? "en" : "zh")} aria-label={zh ? "Switch to English" : "切换到中文"} className="px-2 text-xs text-muted-foreground">
            {zh ? "EN" : "中文"}
          </Button>
          {onSearch && (
            <Button variant="ghost" size="icon-sm" onClick={onSearch} aria-label={zh ? "搜索或提问" : "Search or ask"} className="text-muted-foreground">
              <Search className="size-4" />
            </Button>
          )}
          {bell ?? cta}
        </div>
      </header>

      <main className="lg:pl-60">
        <div className="mx-auto w-full max-w-6xl px-4 pb-28 pt-6 sm:px-6 lg:px-10 lg:pb-16 lg:pt-10">{children}</div>
      </main>

      {/* Preview: content softens into a blur as it slides under the bars (Magic UI's ProgressiveBlur) */}
      {next && tab !== "ask" && <ProgressiveBlur position="bottom" className="fixed inset-x-0 bottom-[calc(64px+env(safe-area-inset-bottom))] z-20 h-8 lg:hidden" />}
      {next && tab !== "ask" && <ProgressiveBlur position="top" className="fixed inset-x-0 top-14 z-20 h-6 transition-[top] duration-300 lg:hidden [body:has(header[data-hidden])_&]:top-0" />}
      {/* Mobile tab bar: Today, Money, the Ask orb in the middle, Plan, Me. */}
      <nav className="fixed inset-x-0 bottom-0 z-30 flex border-t bg-background/90 pb-[env(safe-area-inset-bottom)] backdrop-blur-xl lg:hidden" aria-label="Sections">
        {(() => {
          const render = (id: Dest, label: string, Icon: LucideIcon, onClick: () => void, on: boolean) => (
            <button key={id} onClick={onClick} aria-current={on ? "page" : undefined}
              className={cn("relative flex min-w-0 flex-1 flex-col items-center py-2 text-[11px] font-medium transition-colors", next ? "gap-1" : "gap-1 py-2.5 active:scale-95",
                on ? cn("text-foreground", !next && "before:absolute before:top-0 before:h-[3px] before:w-8 before:rounded-b-full before:bg-emerald-500") : "text-muted-foreground")}>
              <span className={cn("relative grid place-items-center", next && "h-8 w-16")}>
                {next && on && <motion.span layoutId="tabbar-pill" aria-hidden="true" className="absolute inset-0 rounded-full bg-[var(--acc-soft)]" transition={{ type: "spring", duration: 0.35, bounce: 0.15 }} />}
                <Icon className={cn("relative size-5", next && on && "text-[var(--acc-ink)]")} strokeWidth={on ? 2.2 : 1.8} />
              </span>
              <span className="relative max-w-full truncate whitespace-nowrap px-0.5">{label}</span>
            </button>
          );
          const d = (id: "home" | "money" | "plan") => DESTS.find((n) => n.id === id)!;
          return (
            <>
              <div className="flex min-w-0 flex-1">
                {render("home", zh ? d("home").zh : d("home").label, d("home").icon, () => onTab("home"), tab === "home")}
                {render("money", zh ? d("money").zh : d("money").label, d("money").icon, () => onTab("money"), tab === "money")}
              </div>
              <button onClick={() => onAsk ? onAsk() : onTab("ask")} aria-label={zh ? "Ask Plainsight" : "Ask Plainsight"} aria-current={tab === "ask" ? "page" : undefined}
                className={cn("relative flex w-16 shrink-0 flex-col items-center gap-1 transition-transform active:scale-95", next ? "py-2" : "py-2.5")}>
                {next ? <span className="grid h-8 w-16 place-items-center"><span className={cn("ai-orb size-5", tab === "ask" && "is-thinking")} aria-hidden="true" /></span>
                  : <span className={cn("ai-orb size-5", tab === "ask" && "is-thinking")} aria-hidden="true" />}
                <span className={cn("whitespace-nowrap text-[11px] font-medium", tab === "ask" ? "text-foreground" : "text-muted-foreground")}>Ask</span>
              </button>
              <div className="flex min-w-0 flex-1">
                {render("plan", zh ? d("plan").zh : d("plan").label, d("plan").icon, () => onTab("plan"), tab === "plan")}
                {render("settings", zh ? "我" : "Me", CircleUserRound, () => setMe(true), inMe)}
              </div>
            </>
          );
        })()}
      </nav>
      <BS.Root open={me} onOpenChange={setMe}>
        <BS.Content side="bottom" className="rounded-t-3xl pb-[calc(env(safe-area-inset-bottom)+16px)] lg:hidden" drawerClassName="lg:hidden">
          <BS.Header className="flex-row items-center gap-3">
            <span className={cn("flex size-10 shrink-0 items-center justify-center rounded-full text-base font-semibold", next ? "bg-muted text-foreground" : "bg-emerald-50 text-emerald-700 dark:bg-emerald-400/10 dark:text-emerald-300")}>{initial}</span>
            <div className="min-w-0 text-left">
              <BS.Title className="truncate">{sourceLabel}</BS.Title>
              <BS.Description className="truncate">{sourceNote ?? (zh ? "我的" : "Me")}</BS.Description>
            </div>
          </BS.Header>
          <ul className="divide-y border-y px-4">
            {ME.map((m) => (
              <li key={m.id}>
                <button onClick={() => { setMe(false); onTab(m.id); }} aria-current={tab === m.id ? "page" : undefined} className="flex w-full items-center gap-3 py-3.5 text-left text-[15px]">
                  <m.icon className="size-5 text-muted-foreground" />{zh ? m.zh : m.label}
                </button>
              </li>
            ))}
            <li>
              <button onClick={() => setLang(zh ? "en" : "zh")} className="flex w-full items-center gap-3 py-3.5 text-left text-[15px]">
                <Globe className="size-5 text-muted-foreground" /><span className="flex-1">{zh ? "语言" : "Language"}</span><span className="text-sm text-muted-foreground">{zh ? "中文 · 切换到 English" : "English · 切换到中文"}</span>
              </button>
            </li>
          </ul>
          <div className="flex flex-col gap-2 px-4 pt-2">
            <Button variant="outline" className="h-11 rounded-full" onClick={() => { setMe(false); onAction(); }}><ActionIcon />{actionLabel}</Button>
            {cta && <div className="[&>button]:h-11 [&>button]:w-full" onClick={() => setMe(false)}>{cta}</div>}
          </div>
        </BS.Content>
      </BS.Root>
    </div>
  );
}

/** Sections inside Money and Plan: a segmented control (short labels on a phone) that also serves as the page title. */
export function SubNav<T extends string>({ label, items, value, onChange }: { label: string; items: Item<T>[]; value: T; onChange: (v: T) => void }) {
  const zh = useAppLang()[0] === "zh";
  // Highlight the tapped section at once; the section itself follows a moment later in a transition.
  const [picked, setPicked] = useState(value);
  useEffect(() => setPicked(value), [value]);
  return (
    <nav aria-label={label} className="-mx-4 mb-5 overflow-x-auto px-4 [scrollbar-width:none] sm:mx-0 sm:px-0 [&::-webkit-scrollbar]:hidden">
      <ul className="inline-flex min-w-max gap-1 rounded-full bg-muted p-1">
        {items.map((it) => {
          const on = it.id === picked;
          const full = zh ? it.zh : it.label, short = (zh ? it.shortZh : it.short) ?? full;
          return (
            <li key={it.id} className="relative">
              {on && <motion.span layoutId={`subnav-${label}`} className="absolute inset-0 rounded-full bg-background shadow-sm ring-1 ring-black/5 dark:bg-white/10" transition={{ type: "spring", stiffness: 500, damping: 40 }} />}
              <button onClick={() => { setPicked(it.id); onChange(it.id); }} aria-current={on ? "page" : undefined}
                className={cn("relative flex h-8 items-center whitespace-nowrap rounded-full px-3.5 text-[13px] font-medium transition-colors", on ? "text-foreground" : "text-muted-foreground hover:text-foreground")}>
                <span className="sm:hidden">{short}</span><span className="hidden sm:inline">{full}</span>
              </button>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}

export const today = () => new Date().toLocaleDateString(getAppLang() === "zh" ? "zh-CN" : "en-US", { weekday: "long", month: "long", day: "numeric" });

/** Money and Plan mount existing pages inside their sections; this lets them name the page for its section. */
export const PageHeaderOverride = createContext<{ kicker?: string; title?: string; description?: React.ReactNode; after?: React.ReactNode } | null>(null);

/** Pages open with their data. Inside Money and Plan the segmented control names the page; elsewhere a small title. */
export function PageHeader({ title, actions }: { title: string; description?: React.ReactNode; actions?: React.ReactNode; kicker?: string }) {
  const o = useContext(PageHeaderOverride);
  const inSection = !!o;
  return (
    <>
      {inSection ? <h1 className="sr-only">{o?.title ?? title}</h1> : (
        <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
          <h1 className="text-[22px] font-semibold tracking-[-0.01em]">{title}</h1>
          {actions}
        </div>
      )}
      {inSection && actions && <div className="mb-4 flex flex-wrap items-center justify-end gap-2">{actions}</div>}
      {o?.after}
    </>
  );
}
