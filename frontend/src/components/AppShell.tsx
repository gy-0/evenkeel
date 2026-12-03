import { BRAND } from "@/brand";
import { useReducedMotion } from "motion/react";
import { createContext, useContext, useEffect, useState } from "react";
import { ArrowLeftRight, BookOpenText, CalendarClock, ChevronDown, ChevronsUpDown, Compass, Globe, Goal, Landmark, ListOrdered, Plus, Search, Settings2, ShieldCheck, Sparkles, Sun, Wallet, type LucideIcon } from "lucide-react";
import MerchantLogo from "./MerchantLogo";
import { compact } from "@/format";
import { getAppLang, useAppLang, useLang } from "@/i18n";
import { Button } from "@/components/ui/button";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { cn } from "@/lib/utils";
import SlidingIndicator from "@/components/fx/SlidingIndicator";
import { useScrollFade } from "@/useScrollFade";
import { useBottomSheet } from "@/components/ui/adaptive-sheet";
import { Brand } from "./Brand";

/** Four places to go, as the product spec has it, plus the two that live under "me". */
export type Dest = "home" | "money" | "plan" | "ask" | "settings" | "privacy";
export type MoneyView = "accounts" | "transactions" | "bills" | "months";
/* Plan reads as time, not as a feature list (owner 2026-11-29, design-layers-proposal): what to do now,
   how the household is doing, and what happens if. The seven old flat views folded into these three —
   the LEGACY map keeps every old link alive. */
export type PlanView = "now" | "track" | "whatif";
/** Anywhere the app can jump to: a destination, or a section inside Money or Plan. */
export type Tab = Dest | `money/${MoneyView}` | `plan/${PlanView}` | `plan/${PlanView}#${string}`;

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
  { id: "now", label: "What to do now", zh: "现在怎么办", icon: ListOrdered, short: "Do now", shortZh: "行动" },
  { id: "track", label: "How you're doing", zh: "进展怎么样", icon: Goal, short: "On track", shortZh: "进展" },
  { id: "whatif", label: "What if…", zh: "假如…", icon: Compass, shortZh: "假如" },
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
  overview: "home", review: "money/months", recurring: "money/bills", accounts: "money/accounts",
  activity: "money/transactions", money: "money/accounts",
  // The seven flat plan views fold into the three narrated ones; old bookmarks and alerts land where the
  // content moved. Cards and moves are the "now" story; credit and goals are how you're doing; the
  // cushion settings and both simulators live in what-if.
  planner: "plan/whatif#debt", "plan/debt": "plan/whatif#debt", smoothing: "plan/whatif#debt", paycheck: "plan/whatif#assumptions", "plan/cushion": "plan/whatif#assumptions",
  plan: "plan/now", "plan/cards": "plan/now#cards", "plan/moves": "plan/now",
  credit: "plan/track#credit", "plan/credit": "plan/track#credit", "plan/goals": "plan/track",
};
export function route(t: string | null | undefined): { dest: Dest; money?: MoneyView; plan?: PlanView; pane?: string } | null {
  if (!t) return null;
  const [id, pane] = (LEGACY[t] ?? t).split("#");
  const [dest, view] = id.split("/");
  if (dest === "plan" && pane && PLAN_VIEWS.some((v) => v.id === view)) return { dest, plan: view as PlanView, pane };
  if (dest === "money" && MONEY_VIEWS.some((v) => v.id === view)) return { dest, money: view as MoneyView };
  if (dest === "plan" && PLAN_VIEWS.some((v) => v.id === view)) return { dest, plan: view as PlanView };
  if (["home", "ask", "settings", "privacy"].includes(dest) && !view) return { dest: dest as Dest };
  return null;
}

export default function AppShell({ tab, onTab, sourceLabel, sourceNote, actionLabel, actionKind = "add", onAction, onInstitution, onAsk, children, institutions = [], currency = "USD", onSearch, bell, cta }: {
  tab: Dest; onTab: (t: Tab) => void; sourceLabel: string; sourceNote?: string; actionLabel: string; actionKind?: "add" | "switch"; onAction: () => void; onInstitution?: (id: string) => void;
  onAsk?: () => void; children: React.ReactNode;
  institutions?: { id: string; name: string; logo?: string | null; cents: number | null; incomplete?: boolean; currency?: string }[]; currency?: string; onSearch?: () => void; bell?: React.ReactNode; cta?: React.ReactNode;
}) {
  const [lang, setLang] = useAppLang();
  const [me, setMe] = useState(false);
  const zh = lang === "zh";
  const ActionIcon = actionKind === "switch" ? ArrowLeftRight : Plus;
  const inMe = tab === "settings" || tab === "privacy";
  const initial = (sourceLabel.trim()[0] ?? "P").toUpperCase();
  // The phone title: the household's first name (a demo label reads "Maya, freelance product designer") and the place.
  const who = sourceLabel.split(/[,，·]/)[0].trim() || BRAND;
  const here = ({ home: zh ? "今天" : "Today", money: zh ? "钱" : "Money", plan: zh ? "规划" : "Plan", ask: "Ask", settings: zh ? "我" : "Me", privacy: zh ? "隐私" : "Privacy" } as Record<Dest, string>)[tab];
  const BS = useBottomSheet();
  // Preview: on a phone the top bar slides away while scrolling down and comes back on the way up (never on Ask,
  // which is laid out between the two bars).
  const [barHidden, setBarHidden] = useState(false);
  useEffect(() => {
    if (tab === "ask") { setBarHidden(false); return; }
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
  }, [tab]);
  return (
    <div className="min-h-dvh bg-background">
      <a href="#ledger-main" onClick={e => {e.preventDefault(); document.getElementById("ledger-main")?.focus();}}
        className="sr-only focus:not-sr-only focus:fixed focus:left-3 focus:top-3 focus:z-50 focus:rounded-lg focus:bg-foreground focus:px-4 focus:py-3 focus:text-background">{zh ? "跳到主要内容" : "Skip to main content"}</a>
      {/* Desktop sidebar: a paper column, a shade deeper than the page, with a hairline edge. */}
      <aside data-vt-shell="" className="fixed inset-y-0 left-0 z-30 hidden w-60 flex-col border-r bg-sidebar text-foreground lg:flex">
        <div className="flex h-16 items-center justify-between pl-5 pr-3">
          <button onClick={() => onTab("home")} aria-label={zh ? `${BRAND} 今天` : `${BRAND} today`}><Brand /></button>
          {bell}
        </div>
        {onSearch && (
          <div className="px-3 pb-3">
            <button data-vt-search="" onClick={onSearch} className="flex h-9 w-full items-center gap-2.5 rounded-[10px] bg-card px-3 text-sm text-muted-foreground shadow-[0_0_0_1px_var(--border),0_1px_2px_oklch(0.2_0_0/0.05)] transition-colors hover:text-foreground">
              <Search data-vt="logo" className="size-4" /><span data-vt="title" className="flex-1 text-left">{zh ? "搜索或提问…" : "Search or ask…"}</span>
              <kbd className="rounded border px-1.5 font-sans text-[10px] font-medium text-muted-foreground">⌘K</kbd>
            </button>
          </div>
        )}
        <nav className="flex min-h-0 flex-1 flex-col gap-0.5 overflow-y-auto px-3 pb-3" aria-label="Sections">
          {DESTS.map((n) => {
            const on = tab === n.id;
            return (
              <div key={n.id} className="flex flex-col">
                <button onClick={() => onTab(n.id)} data-dest={n.id} aria-current={on ? "page" : undefined}
                  className={cn("group flex h-9 items-center gap-3 rounded-[10px] px-3 text-[14px] transition-colors duration-150",
                    on ? "bg-card text-foreground shadow-[0_0_0_1px_var(--border),0_1px_2px_oklch(0.2_0_0/0.06)]" : "text-muted-foreground hover:bg-foreground/[0.04] hover:text-foreground")}>
                  {n.id === "ask" ? <span className={cn("ai-orb size-4", !on && "opacity-80")} aria-hidden="true" /> : <n.icon className="size-4" strokeWidth={on ? 2.2 : 1.8} />}
                  <span className="flex-1 text-left">{zh ? n.zh : n.label}</span>
                </button>
                {/* Where the money is: each bank's balance, one tap from its accounts. */}
                {n.id === "money" && institutions.length > 0 && (
                  <ul className="mb-2 ml-[22px] mt-1 border-l pl-2" aria-label={zh ? "已连接机构" : "Institutions"}>
                    {institutions.map((i) => (
                      <li key={i.id}>
                        <button data-vt-bank={i.id} onClick={() => (onInstitution ? onInstitution(i.id) : onTab("money/accounts"))} className="flex h-8 w-full items-center gap-2 rounded-md px-2 text-left text-[13px] transition-colors hover:bg-foreground/[0.04]">
                          <span data-vt="logo" className="inline-flex shrink-0"><MerchantLogo name={i.name} logo={i.logo} size="sm" className="size-4.5 shrink-0 text-[8px]" /></span>
                          <span className="min-w-0 flex-1 text-[12.5px] leading-tight text-muted-foreground"><span data-vt="title">{i.name}</span></span>
                          {i.incomplete && <span className="text-xs text-muted-foreground">{zh ? "余额不全" : "Incomplete"}</span>}
                          {i.cents !== null && <span className={cn("tnum shrink-0 text-xs", i.cents < 0 ? "text-muted-foreground" : "text-foreground")}>{i.cents < 0 ? "−" : ""}{compact(Math.abs(i.cents), i.currency ?? currency)}</span>}
                        </button>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            );
          })}
        </nav>
        <div className="m-3 space-y-2">
          {cta && <div className="[&>button]:h-9 [&>button]:w-full [&>button]:rounded-[10px]">{cta}</div>}
          <div className="flex items-center gap-1">
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <button aria-label={zh ? "我的：设置与隐私" : "Me: settings and privacy"} aria-current={inMe ? "page" : undefined}
                  className={cn("flex min-w-0 flex-1 items-center gap-2.5 rounded-[10px] p-1.5 text-left transition-colors hover:bg-foreground/[0.04]", inMe && "bg-foreground/[0.05]")}>
                  <span className="flex size-8 shrink-0 items-center justify-center rounded-full bg-foreground/[0.07] text-sm font-semibold text-foreground">{initial}</span>
                  <span className="min-w-0 flex-1">
                    {/* who this is carries the whole demo's empathy — "Diego, delivery rider" truncated to
                        "delivery ride…" reads as a typo, so the name gets two lines before any clamping */}
                    <span className="block text-sm font-medium leading-snug [display:-webkit-box] [-webkit-line-clamp:2] [-webkit-box-orient:vertical] overflow-hidden">{sourceLabel}</span>
                    {sourceNote && <span className="mt-0.5 block truncate text-xs text-muted-foreground">{sourceNote}</span>}
                  </span>
                  <ChevronsUpDown className="size-4 shrink-0 text-muted-foreground" />
                </button>
              </DropdownMenuTrigger>
              <DropdownMenuContent side="top" align="start" className="w-56">
                <DropdownMenuLabel className="text-xs font-normal text-muted-foreground">{zh ? "我" : "Me"}</DropdownMenuLabel>
                {ME.map((m) => <DropdownMenuItem key={m.id} onSelect={() => onTab(m.id)}><m.icon />{zh ? m.zh : m.label}</DropdownMenuItem>)}
                <DropdownMenuSeparator />
                <DropdownMenuItem onSelect={() => setLang(zh ? "en" : "zh")}><Globe />{zh ? "English" : "中文"}</DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          </div>
          <div className="flex items-center gap-1.5">
            <Button variant="outline" size="sm" className="h-8 flex-1" onClick={onAction}><ActionIcon />{actionLabel}</Button>
            <button type="button" onClick={() => setLang(zh ? "en" : "zh")} aria-label={zh ? "Switch to English" : "切换到中文"}
              className="inline-flex h-8 shrink-0 items-center gap-1 rounded-md px-2 text-[12px] font-medium text-muted-foreground transition-colors hover:bg-foreground/[0.05] hover:text-foreground">
              <Globe className="size-3.5" />{zh ? "EN" : "中文"}
            </button>
          </div>
        </div>
      </aside>

      {/* Mobile top bar */}
      <header data-hidden={barHidden || undefined} className={cn("sticky top-0 z-30 flex h-14 items-center justify-between bg-background px-4 transition-transform motion-reduce:transition-none focus-within:translate-y-0 duration-300 ease-out lg:hidden", barHidden && "-translate-y-full")}>
        {/* Who and where, the way a real app's title reads (the approved mock's "Maya · Thu Dec 3 ⌄"); it opens Me. */}
        <button onClick={() => setMe(true)} aria-label={zh ? `${who}：我的设置` : `${who}: your settings`} className="flex min-w-0 items-center gap-1.5 text-[15px] font-medium">
          <span className="truncate">{who}</span><span className="shrink-0 font-normal text-muted-foreground">· {here}</span><ChevronDown className="size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
        </button>
        <div className="flex shrink-0 items-center gap-2">
          <button type="button" onClick={() => setLang(zh ? "en" : "zh")} aria-label={zh ? "Switch to English" : "切换到中文"} className="grid size-9 place-items-center rounded-full border-[1.25px] border-foreground/75 text-[12px] font-medium">
            {zh ? "EN" : "中"}
          </button>
          {onSearch && (
            <button type="button" data-vt-search="" onClick={onSearch} aria-label={zh ? "搜索或提问" : "Search or ask"} className="grid size-9 place-items-center rounded-full border-[1.25px] border-foreground/75">
              <Search data-vt="logo" className="size-4" />
            </button>
          )}
          {bell ?? cta}
        </div>
      </header>

      <main id="ledger-main" tabIndex={-1} className="outline-none lg:pl-60">
        <div className="mx-auto w-full max-w-6xl px-4 pb-28 pt-6 sm:px-6 lg:px-10 lg:pb-16 lg:pt-10">{children}</div>
      </main>

      {/* Mobile tab bar (the airy blue direction, 2026-12-03): the four places as text pills in one capsule, the
          selected one a raised white pill in blue; Ask is the round button beside it, wearing the orb. */}
      <nav className="tabbar-fade fixed inset-x-0 bottom-0 z-30 flex items-center gap-3 px-4 pb-[calc(env(safe-area-inset-bottom)+12px)] lg:hidden" aria-label="Sections">
        <div className="relative flex min-w-0 flex-1 items-center rounded-full p-1">
          <SlidingIndicator active={inMe ? "settings" : (["home", "money", "plan"] as string[]).includes(tab) ? tab : null} className="rounded-full bg-card shadow-[0_4px_14px_-6px_oklch(0.45_0.12_262/0.35)]" />
          {(() => {
            const render = (id: Dest, label: string, onClick: () => void, on: boolean) => (
              <button key={id} onClick={onClick} aria-current={on ? "page" : undefined} data-indicator={id}
                className={cn("relative min-w-0 flex-1 whitespace-nowrap rounded-full px-2 py-2.5 text-[15px] transition-colors", on ? "font-medium text-[var(--acc-ink)]" : "text-muted-foreground")}>
                {label}
              </button>
            );
            const d = (id: "home" | "money" | "plan") => DESTS.find((n) => n.id === id)!;
            return (
              <>
                {render("home", zh ? d("home").zh : d("home").label, () => onTab("home"), tab === "home")}
                {render("money", zh ? d("money").zh : d("money").label, () => onTab("money"), tab === "money")}
                {render("plan", zh ? d("plan").zh : d("plan").label, () => onTab("plan"), tab === "plan")}
                {render("settings", zh ? "我" : "Me", () => setMe(true), inMe)}
              </>
            );
          })()}
        </div>
        <button onClick={() => onAsk ? onAsk() : onTab("ask")} aria-label={`Ask ${BRAND}`} aria-current={tab === "ask" ? "page" : undefined}
          className="grid size-[52px] shrink-0 place-items-center rounded-full border-[1.25px] border-foreground/80 bg-card transition-transform active:scale-95">
          <span className={cn("ai-orb size-6", tab === "ask" && "is-thinking")} aria-hidden="true" />
        </button>
      </nav>
      <BS.Root open={me} onOpenChange={setMe}>
        <BS.Content side="bottom" className="rounded-t-3xl pb-[calc(env(safe-area-inset-bottom)+16px)] lg:hidden" drawerClassName="lg:hidden">
          <BS.Header className="flex-row items-center gap-3">
            <span className={cn("flex size-10 shrink-0 items-center justify-center rounded-full text-base font-semibold", "bg-muted text-foreground")}>{initial}</span>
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
  const { zh } = useLang();
  // Highlight the tapped section at once; the section itself follows a moment later in a transition.
  const [picked, setPicked] = useState(value);
  useEffect(() => setPicked(value), [value]);
  const { ref, fadeClass } = useScrollFade<HTMLElement>();
  const reduce = useReducedMotion();
  useEffect(() => {
    // Reveal a deep-linked section without moving the document's vertical position.
    const el = ref.current, active = el?.querySelector<HTMLElement>('[aria-current="page"]');
    if (!el || !active || el.scrollWidth <= el.clientWidth) return;
    const r = active.getBoundingClientRect(), box = el.getBoundingClientRect();
    const dx = r.right > box.right - 12 ? r.right - box.right + 12 : Math.min(0, r.left - box.left - 12);
    if (dx) el.scrollBy({left:dx, behavior:reduce ? "instant" : "smooth"});
  }, [picked, reduce, ref]);
  return (
    <nav ref={ref} aria-label={label} className={cn("-mx-4 mb-5 overflow-x-auto px-4 [scrollbar-width:none] sm:mx-0 sm:px-0 [&::-webkit-scrollbar]:hidden", fadeClass)}>
      <ul className="relative inline-flex min-w-max gap-1 rounded-full bg-muted p-1">
        <SlidingIndicator active={picked} className="rounded-full bg-background shadow-sm ring-1 ring-black/5 dark:bg-white/10" />
        {items.map((it) => {
          const on = it.id === picked;
          const full = zh ? it.zh : it.label, short = (zh ? it.shortZh : it.short) ?? full;
          return (
            <li key={it.id} className="relative">
              <button data-indicator={it.id} onClick={() => { setPicked(it.id); onChange(it.id); }} aria-current={on ? "page" : undefined}
                className={cn("relative flex h-11 sm:h-9 items-center whitespace-nowrap rounded-full px-3.5 text-[13px] font-medium transition-colors", on ? "text-foreground" : "text-muted-foreground hover:text-foreground")}>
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
          <h1 className="type-title">{title}</h1>
          {actions}
        </div>
      )}
      {inSection && actions && <div className="mb-4 flex flex-wrap items-center justify-end gap-2">{actions}</div>}
      {o?.after}
    </>
  );
}
