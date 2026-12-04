import { BRAND } from "@/brand";
import { useReducedMotion } from "motion/react";
import { createContext, useContext, useEffect, useState } from "react";
import { ArrowLeftRight, BookOpenText, CalendarClock, ChevronDown, Compass, Globe, Goal, Landmark, ListOrdered, Plus, Search, Settings2, ShieldCheck, Sparkles, Sun, Wallet, type LucideIcon } from "lucide-react";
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
      {/* Desktop (owner, 2026-12-03): no sidebar. A floating glass bar: the brand on the left, the four places in one
          capsule in the middle with a sliding pill, and search, banks, language and "me" on the right. */}
      <header data-vt-shell="" className="sticky top-0 z-30 hidden px-6 pt-3 lg:block">
        <div className="mx-auto flex h-14 max-w-[1180px] items-center gap-5">
          <button onClick={() => onTab("home")} aria-label={zh ? `${BRAND} 今天` : `${BRAND} today`} className="press shrink-0 rounded-full px-1"><Brand /></button>
          <nav aria-label="Sections" className="dock-capsule relative flex shrink-0 items-center rounded-full p-1">
            <SlidingIndicator active={(DESTS.map((n) => n.id) as string[]).includes(tab) ? tab : null} className="rounded-full bg-[var(--tab-active)]" />
            {DESTS.map((n) => {
              const on = tab === n.id;
              return (
                <button key={n.id} onClick={() => onTab(n.id)} data-dest={n.id} data-indicator={n.id} aria-current={on ? "page" : undefined}
                  className={cn("relative flex h-9 items-center gap-1.5 whitespace-nowrap rounded-full px-4 text-[14px] transition-colors duration-150",
                    on ? "font-medium text-[var(--acc)]" : "text-[var(--ink-2)] hover:text-foreground")}>
                  {n.id === "ask" && <span className={cn("ai-orb size-4", on && "is-thinking")} aria-hidden="true" />}
                  {zh ? n.zh : n.label}
                </button>
              );
            })}
          </nav>
          <div className="ml-auto flex min-w-0 items-center justify-end gap-1.5">
            {onSearch && (
              <button data-vt-search="" onClick={onSearch} aria-label={zh ? "搜索或提问…" : "Search or ask…"}
                className="press flex h-9 items-center gap-2 rounded-full bg-[var(--recessed)] pl-3 pr-2 text-[13px] text-[var(--ink-2)] transition-colors hover:text-foreground">
                <Search data-vt="logo" className="size-4" strokeWidth={1.5} /><span data-vt="title" className="hidden xl:inline">{zh ? "搜索或提问" : "Search or ask"}</span>
                <kbd className="rounded-md bg-card px-1.5 py-0.5 font-sans text-[10px] font-medium text-[var(--ink-3)]">⌘K</kbd>
              </button>
            )}
            {institutions.length > 0 && <BanksMenu institutions={institutions} currency={currency} zh={zh} onPick={(id) => (onInstitution ? onInstitution(id) : onTab("money/accounts"))} />}
            <button type="button" onClick={onAction} aria-label={actionLabel} title={actionLabel} className="press inline-flex h-9 shrink-0 items-center gap-1.5 rounded-full px-2.5 text-[13px] font-medium text-[var(--ink-2)] transition-colors hover:bg-[var(--recessed)] hover:text-foreground">
              <ActionIcon className="size-4" strokeWidth={1.5} /><span className="hidden xl:inline">{actionLabel}</span>
            </button>
            <button type="button" onClick={() => setLang(zh ? "en" : "zh")} aria-label={zh ? "Switch to English" : "切换到中文"}
              className="press grid size-9 shrink-0 place-items-center rounded-full bg-[var(--recessed)] text-[12px] font-medium">
              {zh ? "EN" : "中"}
            </button>
            {bell}
            {cta && <div className="shrink-0 [&>button]:h-9 [&>button]:rounded-full">{cta}</div>}
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <button aria-label={zh ? "我的：设置与隐私" : "Me: settings and privacy"} aria-current={inMe ? "page" : undefined}
                  className={cn("press grid size-9 shrink-0 place-items-center rounded-full text-[13px] font-semibold ring-1 transition-colors", inMe ? "bg-[var(--tab-active)] text-[var(--acc)] ring-[var(--acc)]/30" : "bg-card text-foreground ring-border hover:bg-[var(--recessed)]")}>
                  {initial}
                </button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end" className="w-64 rounded-2xl p-1.5">
                <DropdownMenuLabel className="px-2 py-1.5">
                  <span className="block text-sm font-medium leading-snug text-foreground">{sourceLabel}</span>
                  {sourceNote && <span className="mt-0.5 block text-xs font-normal text-muted-foreground">{sourceNote}</span>}
                </DropdownMenuLabel>
                <DropdownMenuSeparator />
                {ME.map((m) => <DropdownMenuItem key={m.id} onSelect={() => onTab(m.id)}><m.icon />{zh ? m.zh : m.label}</DropdownMenuItem>)}
                <DropdownMenuSeparator />
                <DropdownMenuItem onSelect={() => setLang(zh ? "en" : "zh")}><Globe />{zh ? "English" : "中文"}</DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          </div>
        </div>
      </header>

      {/* Mobile top bar */}
      <header data-hidden={barHidden || undefined} className={cn("sticky top-0 z-30 flex h-14 items-center justify-between bg-background px-4 transition-transform motion-reduce:transition-none focus-within:translate-y-0 duration-300 ease-out lg:hidden", barHidden && "-translate-y-full")}>
        {/* Who and where, the way a real app's title reads (the approved mock's "Maya · Thu Dec 3 ⌄"); it opens Me. */}
        <button onClick={() => setMe(true)} aria-label={zh ? `${who}：我的设置` : `${who}: your settings`} className="flex min-w-0 items-center gap-1.5 text-[15px] font-medium">
          <span className="truncate">{who}</span><span className="shrink-0 font-normal text-muted-foreground">· {here}</span><ChevronDown className="size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
        </button>
        <div className="flex shrink-0 items-center gap-2">
          <button type="button" onClick={() => setLang(zh ? "en" : "zh")} aria-label={zh ? "Switch to English" : "切换到中文"} className="grid size-9 place-items-center rounded-full bg-[var(--recessed)] text-[12px] font-medium">
            {zh ? "EN" : "中"}
          </button>
          {onSearch && (
            <button type="button" data-vt-search="" onClick={onSearch} aria-label={zh ? "搜索或提问" : "Search or ask"} className="grid size-9 place-items-center rounded-full bg-[var(--recessed)]">
              <Search data-vt="logo" className="size-4" strokeWidth={1.5} />
            </button>
          )}
          {bell ?? cta}
        </div>
      </header>

      <main id="ledger-main" tabIndex={-1} className="outline-none">
        <div className="mx-auto w-full max-w-[1280px] px-4 pb-28 pt-6 sm:px-6 lg:px-8 lg:pb-16 lg:pt-8">{children}</div>
      </main>

      {/* Mobile tab bar (the airy blue direction, 2026-12-03): the four places as text pills in one capsule, the
          selected one a raised white pill in blue; Ask is the round button beside it, wearing the orb. */}
      <nav className="tabbar-fade fixed inset-x-0 bottom-0 z-30 flex items-center gap-3 px-4 pb-[calc(env(safe-area-inset-bottom)+12px)] lg:hidden" aria-label="Sections">
        <div className="dock-capsule relative flex min-w-0 flex-1 items-center rounded-full p-1">
          <SlidingIndicator active={inMe ? "settings" : (["home", "money", "plan"] as string[]).includes(tab) ? tab : null} className="rounded-full bg-[var(--tab-active)]" />
          {(() => {
            const render = (id: Dest, label: string, onClick: () => void, on: boolean) => (
              <button key={id} onClick={onClick} aria-current={on ? "page" : undefined} data-indicator={id}
                className={cn("relative min-w-0 flex-1 whitespace-nowrap rounded-full px-2 py-2 text-[15px] transition-colors", on ? "font-medium text-[var(--acc)]" : "text-[var(--ink-2)]")}>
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
          className="dock-capsule grid size-[44px] shrink-0 place-items-center rounded-full transition-transform active:scale-95">
          <span className={cn("ai-orb size-[22px]", tab === "ask" && "is-thinking")} aria-hidden="true" />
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

/** Where the money is, from anywhere on desktop: each bank's balance, one tap from its accounts. */
function BanksMenu({ institutions, currency, zh, onPick }: {
  institutions: { id: string; name: string; logo?: string | null; cents: number | null; incomplete?: boolean; currency?: string }[]; currency: string; zh: boolean; onPick: (id: string) => void;
}) {
  const [open, setOpen] = useState(false);
  useEffect(() => {
    if (!open) return;
    const close = (e: Event) => { if (e instanceof KeyboardEvent ? e.key === "Escape" : !(e.target as Element).closest("[data-banks]")) setOpen(false); };
    document.addEventListener("pointerdown", close); document.addEventListener("keydown", close);
    return () => { document.removeEventListener("pointerdown", close); document.removeEventListener("keydown", close); };
  }, [open]);
  return (
    <div data-banks="" className="relative">
      <button type="button" onClick={() => setOpen((o) => !o)} aria-expanded={open} aria-haspopup="true" aria-label={zh ? "银行" : "Banks"}
        className={cn("press flex h-9 items-center gap-1.5 rounded-full pl-1.5 pr-2.5 text-[13px] font-medium transition-colors hover:bg-[var(--recessed)]", open && "bg-[var(--recessed)]")}>
        <span className="flex -space-x-1.5">{institutions.slice(0, 3).map((i) => <MerchantLogo key={i.id} name={i.name} logo={i.logo} size="sm" className="size-6 shrink-0 text-[9px] ring-2 ring-background" />)}</span>
        {zh ? "银行" : "Banks"}<ChevronDown className={cn("size-3.5 text-[var(--ink-3)] transition-transform", open && "rotate-180")} />
      </button>
      {open && (
        <div className="absolute right-0 top-full z-40 mt-2 w-80 rounded-2xl bg-popover p-1.5 shadow-[var(--shadow-float)] ring-1 ring-border">
          <p className="micro px-2.5 pb-1 pt-1.5">{zh ? "已连接机构" : "Institutions"}</p>
          <ul aria-label={zh ? "已连接机构" : "Institutions"}>
            {institutions.map((i) => (
              <li key={i.id}>
                <button data-vt-bank={i.id} onClick={() => { setOpen(false); onPick(i.id); }} className="flex min-h-11 w-full items-center gap-3 rounded-xl px-2.5 py-2 text-left transition-colors hover:bg-[var(--recessed)]">
                  <span data-vt="logo" className="inline-flex shrink-0"><MerchantLogo name={i.name} logo={i.logo} size="sm" className="size-7 shrink-0 text-[10px]" /></span>
                  <span className="min-w-0 flex-1 text-[13.5px] leading-tight"><span data-vt="title">{i.name}</span>
                    {i.incomplete && <span className="mt-0.5 block text-xs text-muted-foreground">{zh ? "余额不全" : "Incomplete"}</span>}</span>
                  {i.cents !== null && <span className={cn("tnum shrink-0 text-[13px]", i.cents < 0 ? "text-muted-foreground" : "text-foreground")}>{i.cents < 0 ? "−" : ""}{compact(Math.abs(i.cents), i.currency ?? currency)}</span>}
                </button>
              </li>
            ))}
          </ul>
        </div>
      )}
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
      <ul className="seg relative inline-flex min-w-max">
        <SlidingIndicator active={picked} className="seg-thumb" />
        {items.map((it) => {
          const on = it.id === picked;
          const full = zh ? it.zh : it.label, short = (zh ? it.shortZh : it.short) ?? full;
          return (
            <li key={it.id} className="relative">
              <button data-indicator={it.id} onClick={() => { setPicked(it.id); onChange(it.id); }} aria-current={on ? "page" : undefined}
                className={cn("relative flex h-11 sm:h-8 items-center whitespace-nowrap rounded-full px-3.5 text-[13px] font-medium transition-colors", on ? "text-foreground" : "text-[var(--ink-2)] hover:text-foreground")}>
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
