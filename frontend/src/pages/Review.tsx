import { EASE_OUT } from "@/lib/motion";
import { useScrollFade } from "@/useScrollFade";
import { useEffect, useState } from "react";
import { motion } from "motion/react";
import { ArrowDownRight, ArrowUpRight, ChevronRight, Landmark, Percent, Repeat2, Share2 } from "lucide-react";
import type { Overview, SilentLeak } from "@/api";
import { PageHeader } from "@/components/AppShell";
import MoneyDrain from "@/components/MoneyDrain";
import FlowCompare from "@/components/FlowCompare";
import MonthlyCloseStudio from "@/components/MonthlyCloseStudio";
import MonthReceipt from "@/components/MonthReceipt";
import MerchantLogo from "@/components/MerchantLogo";
import ShareCardDialog from "@/components/ShareCardDialog";
import SpendingCard from "@/components/SpendingCard";
import { Button } from "@/components/ui/button";
import { catName, day, money, month } from "@/format";
import { useAppLang } from "@/i18n";
import { cn } from "@/lib/utils";

const PANES = ["overview", "leaks", "changes", "close"] as const;
type Pane = (typeof PANES)[number];
const paneFromHash = (): Pane | null => {
  const h = window.location.hash.slice(1);
  return (PANES as readonly string[]).includes(h) ? (h as Pane) : null;
};
const PANE_LABEL: Record<Pane, [string, string]> = {
  overview: ["Overview", "概览"], leaks: ["Leaks", "漏洞"], changes: ["Changes", "变化"], close: ["Reconcile", "对账"],
};

/** The page's own sections as a segmented control: everything is one tap from the top, nothing is buried below. */
function PaneTabs({ zh, pane, onPane, counts }: { zh: boolean; pane: Pane; onPane: (p: Pane) => void; counts: Partial<Record<Pane, string | null>> }) {
  const move = (e: React.KeyboardEvent, i: number) => {
    const j = e.key === "ArrowRight" ? i + 1 : e.key === "ArrowLeft" ? i - 1 : -1;
    if (j < 0 || j >= PANES.length) return;
    e.preventDefault();
    onPane(PANES[j]);
    document.getElementById(`tab-${PANES[j]}`)?.focus();
  };
  return (
    <div role="tablist" aria-label={zh ? "月度简报的部分" : "Monthly brief sections"} data-testid="month-panes"
      className="-mx-4 flex gap-1 overflow-x-auto border-b px-4 [scrollbar-width:none] sm:mx-0 sm:px-0 [&::-webkit-scrollbar]:hidden">
      {PANES.map((p, i) => {
        const on = p === pane;
        return (
          <button key={p} id={`tab-${p}`} type="button" role="tab" aria-selected={on} aria-controls={`pane-${p}`} tabIndex={on ? 0 : -1}
            onClick={() => onPane(p)} onKeyDown={(e) => move(e, i)}
            className={cn("relative -mb-px inline-flex h-11 shrink-0 items-center gap-1.5 whitespace-nowrap border-b-2 px-2.5 text-sm font-medium sm:px-3 transition-colors focus-visible:outline-2 focus-visible:outline-ring",
              on ? "border-foreground text-foreground" : "border-transparent text-muted-foreground hover:text-foreground")}>
            {zh ? PANE_LABEL[p][1] : PANE_LABEL[p][0]}
            {counts[p] && <span className={cn("tnum hidden rounded-full sm:inline px-1.5 py-0.5 text-[11px] leading-none", on ? "bg-foreground text-background" : "bg-muted text-muted-foreground")}>{counts[p]}</span>}
          </button>
        );
      })}
    </div>
  );
}

const LEAK_ICON = { interest: Percent, price_up: Repeat2, fees: Landmark };

// One row language for every list on the page: who or what, one line of detail, the figure, a chevron.
const ROW = "group flex w-full items-center gap-3.5 px-5 py-3.5 text-left transition-colors hover:bg-muted/40";
const CHEVRON = "size-4 shrink-0 text-muted-foreground/60 transition-transform duration-200 group-hover:translate-x-0.5";

export default function Review({ d, place, onAsk, onAccount, onRecurring, onCategory, onSearchTxn, onLedger }: {
  place: { period: string | null; step: number; pane?: string };
  onLedger?: (month?: string) => void;
  d: Overview;
  onAsk: (q: string) => void;
  onAccount: (id: string) => void;
  onRecurring: (key: string) => void;
  onCategory: (catName: string) => void;
  onSearchTxn: (query: string) => void;
}) {
  const monthFade = useScrollFade<HTMLDivElement>();
  const [lang] = useAppLang();
  const zh = lang === "zh";
  const cur = d.currency;
  const rev = d.review;
  const months = rev?.months ?? [];
  // In a month's first three days the current month is nearly empty: open the month just closed, as Today's month card does.
  const fresh = months[0]?.partial && Number(d.as_of.slice(8, 10)) <= 3 && months[1];
  const [period, selectPeriod] = useState(() => place.period ?? (fresh ? months[1].month : months[0]?.month) ?? d.as_of.slice(0, 7));
  const [step, selectStep] = useState(() => place.step);
  const setPeriod = (next: string) => { if (next !== period) { selectPeriod(next); selectStep(0); } };
  const selected = months.findIndex(m => m.month === period);
  const [shareOpen, setShareOpen] = useState(false);
  const active = months[selected];
  // One screen per job: the month at a glance, what leaks, what changed, and reconciling the books. The pane lives in
  // the URL hash so a link (or Back) lands on it.
  const [pane, selectPane] = useState<Pane>(() => paneFromHash() ?? (PANES.find((p) => p === place.pane) ?? "overview"));
  // Only copy navigation coordinates. Returning to this tab always loads fresh worksheet data.
  useEffect(() => { place.period = period; place.step = step; place.pane = pane; }, [place, period, step, pane]);
  useEffect(() => {
    const hash = pane === "overview" ? "" : `#${pane}`;
    if (window.location.hash !== hash) window.history.replaceState(null, "", window.location.pathname + window.location.search + hash);
  }, [pane]);
  const setPane = selectPane;

  const studio = <MonthlyCloseStudio key={d.source.kind + (d.source.persona?.id ?? d.member?.id ?? "")} d={d} period={period} onPeriod={setPeriod} step={step} onStep={selectStep} onLedger={onLedger} />;
  if (!rev || !active) {
    return (
      <div className="space-y-8">
        <PageHeader title={zh ? "月度简报" : "Monthly brief"} description={zh ? "核对各账户的月度流水，再查看开支变化。" : "Check the month’s ledger, then look at what changed in your spending."} />
        {studio}
        <p className="surface px-5 py-12 text-center text-sm text-muted-foreground">{months.length ? (zh ? `${month(period, false)}暂无收支趋势。其他月份的趋势不会计入本月。` : `No spending trend is available for ${month(period, false)}.`) : (zh ? "交易记录还不够多，暂时无法生成月度简报。" : "Not enough transaction history yet for a monthly brief.")}</p>
      </div>
    );
  }

  const kept = Math.max(0, active.net_cents);
  const denom = Math.max(active.income_cents, active.spending_cents, 1);
  // Ink for what had to be spent, lighter ink for the rest; green only for what was kept.
  const flowParts = [
    { key: "essentials", label: zh ? "必需开支" : "Essentials", cents: active.essentials_cents, color: "bg-foreground" },
    { key: "flexible", label: zh ? "弹性开支" : "Flexible", cents: active.flexible_cents, color: "bg-foreground/45" },
    ...(active.tax_fees_cents > 0 ? [{ key: "tax", label: zh ? "税和手续费" : "Taxes & fees", cents: active.tax_fees_cents, color: "bg-foreground/25" }] : []),
    ...(kept > 0 ? [{ key: "kept", label: zh ? "存下" : "Kept", cents: kept, color: "bg-positive" }] : []),
  ];
  const vsUsual = (cents: number, usual: number) => zh ? `${money(cents, cur)}，平时 ${money(usual, cur)}` : `${money(cents, cur)} vs. ${money(usual, cur)} usual`;
  const monthName = month(active.month, false);

  const leaks = rev.leaks;
  const openLeak = (l: SilentLeak) => {
    if (l.action === "account") onAccount(l.target);
    else if (l.action === "recurring") onRecurring(l.target);
    else onCategory(l.target);
  };
  const movers = [
    ...active.movers_up.map((m) => ({ ...m, up: true })),
    ...active.movers_down.map((m) => ({ ...m, up: false })),
  ];

  return (
    <div className="space-y-8">
      <PageHeader
        title={zh ? "月度简报" : "Monthly brief"}
        description={zh ? "核对各账户的月度流水，再查看开支变化。" : "Check the month’s ledger, then look at what changed in your spending."}
      />

      {/* Month chips */}
      <div ref={monthFade.ref} className={cn("-mx-4 flex gap-1.5 overflow-x-auto px-4 [scrollbar-width:none] sm:mx-0 sm:flex-wrap sm:overflow-visible sm:px-0 [&::-webkit-scrollbar]:hidden", monthFade.fadeClass)} role="group" aria-label={zh ? "选择月份" : "Select month"}>
        {months.map((m, idx) => (
          <button
            key={m.month}
            type="button"
            aria-pressed={idx === selected}
            onClick={() => setPeriod(m.month)}
            className={cn(
              "inline-flex h-10 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full border px-4 text-[13px] font-medium transition-colors sm:h-9",
              idx === selected
                ? "border-transparent bg-foreground text-background"
                : "border-border bg-card text-muted-foreground hover:text-foreground",
            )}
          >
            {month(m.month, false)}
            {m.partial && <span className="text-[11px] font-normal opacity-70">{zh ? "进行中" : "so far"}</span>}
          </button>
        ))}
      </div>

      <PaneTabs zh={zh} pane={pane} onPane={setPane} counts={{ leaks: leaks.total_yearly_cents > 0 ? `${money(leaks.total_yearly_cents, cur)}${zh ? "/年" : "/yr"}` : null, changes: movers.length ? String(movers.length) : null }} />

      {pane === "overview" && <div role="tabpanel" id="pane-overview" aria-labelledby="tab-overview" className="space-y-8">
      {/* The month as a receipt, and beside it the shape of where the money went */}
      <section aria-label={zh ? `${monthName}概览` : `${monthName} at a glance`} className="grid items-start gap-8 lg:grid-cols-[360px_minmax(0,1fr)] lg:gap-12">
        <MonthReceipt m={active} cur={cur} zh={zh} asOf={d.as_of} leaksYearly={rev.leaks.total_yearly_cents} />
        <div className="min-w-0 space-y-6 lg:pt-4">
          <div>
            <p className="text-[13px] text-muted-foreground">{monthName}{active.partial ? (zh ? " · 本月至今" : " · month to date") : ""}</p>
            <p className="mt-2 max-w-xl text-[17px] leading-relaxed">{active.partial
              ? (zh ? `本月目前已花出 ${money(active.spending_cents, cur)}。${active.income_cents > 0 ? `已进账 ${money(active.income_cents, cur)}。` : "收入到账后再看结余。"}` : `${money(active.spending_cents, cur)} out so far. ${active.income_cents > 0 ? `${money(active.income_cents, cur)} has come in.` : "The month's balance can wait until income lands."}`)
              : (zh ? active.summary_zh ?? active.summary : active.summary)}</p>
            <FlowCompare inCents={active.income_cents} outCents={active.spending_cents} currency={cur} className="mt-4" />
          </div>
          <div>
            <h2 className="mb-3 text-[15px] font-semibold">{zh ? "每一块钱都去了哪" : "Where every dollar went"}</h2>
            <div className="relative flex h-5 gap-[3px] overflow-hidden rounded-full bg-muted">
              <svg width="0" height="0" aria-hidden="true">
                <defs>
                  <pattern id="flow-hatch" width="5" height="5" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
                    <rect width="2" height="5" className="fill-foreground/45" />
                  </pattern>
                  <pattern id="flow-dots" width="5" height="5" patternUnits="userSpaceOnUse">
                    <circle cx="1.5" cy="1.5" r="1" className="fill-foreground/25" />
                  </pattern>
                </defs>
              </svg>
              {flowParts.map((p) => {
                const w = (p.cents / denom) * 100;
                const fill = p.key === "flexible" ? "url(#flow-hatch)" : p.key === "tax" ? "url(#flow-dots)" : undefined;
                return (
                  <motion.div
                    key={p.key}
                    initial={false}
                    animate={{ width: `${w}%` }}
                    transition={{ duration: 0.3, ease: EASE_OUT }}
                    style={fill ? { backgroundImage: fill } : undefined}
                    className={cn("relative flex h-full items-center rounded-full", fill ? "" : p.color)}
                    title={`${p.label}: ${money(p.cents, cur)}`}
                  >
                    {w >= 8 && <span className={cn("tnum px-2 text-xs font-semibold leading-none", p.key === "essentials" ? "text-background" : "text-foreground/75")}>{Math.round(w)}%</span>}
                  </motion.div>
                );
              })}
            </div>
            <ul className="mt-3 flex flex-wrap gap-x-5 gap-y-1.5 text-[13px] text-muted-foreground">
              {flowParts.map((p) => <li key={p.key} className="flex items-center gap-1.5"><span className={cn("size-2 shrink-0 rounded-[3px]", p.color)} aria-hidden="true" />{p.label}</li>)}
            </ul>
            {rev.profile.cushion_months !== null && <p className="tnum mt-3 text-[13px] text-muted-foreground">{zh ? `现金够撑 ${rev.profile.cushion_months} 个月必需开支` : `Cash cushion: ${rev.profile.cushion_months} months of essentials`}</p>}
          </div>
          <div className="flex flex-wrap gap-2">
            <Button variant="outline" className="h-10 rounded-full px-4 sm:h-9" onClick={() => setShareOpen(true)}>
              <Share2 className="size-3.5" />{zh ? "生成分享卡" : "Share card"}
            </Button>
            <Button variant="outline" className="h-10 rounded-full px-4 sm:h-9" onClick={() => onAsk(zh ? `我 ${monthName} 的财务状况怎么样？` : `How am I doing financially in ${monthName}?`)}>
              <span className="ai-orb size-4" aria-hidden="true" />{zh ? "让 Ask 复盘" : "Review with Ask"}
            </Button>
          </div>
        </div>
      </section>
      </div>}

      {pane === "leaks" && <div role="tabpanel" id="pane-leaks" aria-labelledby="tab-leaks">
      {/* Silent leaks */}
      <section className="surface overflow-hidden">
        <div className="grid gap-4 p-5 sm:grid-cols-[minmax(0,1fr)_auto] sm:items-start sm:gap-10 sm:p-6">
          <div className="min-w-0">
            <h2 className="type-h2">
              {leaks.total_yearly_cents > 0 ? (zh ? "这些钱正在悄悄流走" : "Money slipping through the cracks") : (zh ? "没有发现悄悄流走的钱" : "No silent leaks detected")}
            </h2>
            <p className="mt-1 max-w-lg text-sm leading-relaxed text-muted-foreground">
              {zh ? "高息信用卡利息、订阅涨价和银行手续费。按今天的余额和利率估算。" : "High-APR card interest, subscription price rises and bank fees, estimated at today's balances and rates."}
            </p>
          </div>
          <div className="sm:text-right">
            <p className="text-[13px] text-muted-foreground">{zh ? "一年大约多花" : "Estimated yearly cost"}</p>
            <p className="figure mt-1.5 text-[44px] leading-none">{money(leaks.total_yearly_cents, cur)}<span className="ml-1 font-sans text-sm tracking-normal text-muted-foreground">{zh ? "/年" : "/yr"}</span></p>
            {leaks.yield_yearly_cents > 0 && (
              <p className="tnum mt-2 text-[12px] text-positive">
                {zh ? `储蓄利息一年能赚回约 ${money(leaks.yield_yearly_cents, cur)}` : `Offset by about ${money(leaks.yield_yearly_cents, cur)}/yr earned in savings interest`}
              </p>
            )}
          </div>
        </div>
        {leaks.items.length > 0 && <MoneyDrain leaks={leaks} currency={cur} asOf={d.as_of} />}
        {leaks.items.length === 0 ? (
          <p className="border-t px-5 py-5 text-sm text-muted-foreground sm:px-6">
            {zh ? "在你连接的账户里，没有发现高息欠款、近期涨价或银行手续费。" : "No high-APR debt, recent price rises or bank fees found across your linked accounts."}
          </p>
        ) : (
          <ul className="divide-y divide-border border-t">
            {leaks.items.map((l) => {
              const Icon = LEAK_ICON[l.kind];
              return (
                <li key={l.id}>
                  <button type="button" onClick={() => openLeak(l)} className={cn(ROW, "sm:px-6")}>
                    {l.logo ? (
                      <MerchantLogo name={l.merchant ?? l.title} logo={l.logo} />
                    ) : (
                      <span className="grid size-10 shrink-0 place-items-center rounded-full bg-muted text-foreground/75">
                        <Icon className="size-[18px]" strokeWidth={1.75} />
                      </span>
                    )}
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-[15px] font-medium">{zh ? l.title_zh ?? l.title : l.title}</p>
                      <p className="truncate text-[13px] text-muted-foreground">{zh ? l.detail_zh ?? l.detail : l.detail}</p>
                    </div>
                    <div className="shrink-0 whitespace-nowrap text-right">
                      <p className="tnum text-[15px] font-medium">{money(l.yearly_cents, cur)}<span className="ml-0.5 text-[12px] font-normal text-muted-foreground">{zh ? "/年" : "/yr"}</span></p>
                      <p className="tnum text-[12px] text-muted-foreground">{money(Math.round(l.yearly_cents / 12), cur)}{zh ? "/月" : "/mo"}</p>
                    </div>
                    <ChevronRight className={CHEVRON} aria-hidden="true" />
                  </button>
                </li>
              );
            })}
          </ul>
        )}
        {leaks.items.length > 0 && (
          <div className="flex flex-wrap items-center justify-between gap-3 border-t px-5 py-4 text-[12px] leading-5 text-muted-foreground sm:px-6">
            <p>{zh ? "简单估算，没算复利和余额变化。点任意一项可以直接查看。" : "A simple estimate, before compounding or balance changes. Open any item to see it."}</p>
            <Button variant="outline" className="h-10 rounded-full px-4 text-foreground sm:h-8 sm:px-3.5 sm:text-[13px]" onClick={() => onAsk(zh ? "我付了多少利息？哪些订阅涨价了？" : "How much interest am I paying and what subscriptions went up?")}>
              <span className="ai-orb size-3.5" aria-hidden="true" />{zh ? "问问怎么堵住这些漏洞" : "Ask how to plug these"}
            </Button>
          </div>
        )}
      </section>
      </div>}

      {pane === "changes" && <div role="tabpanel" id="pane-changes" aria-labelledby="tab-changes" className="space-y-8">
      <SpendingCard d={d} onCategory={onCategory} />
      {/* Category swings and the largest charges */}
      <div className="grid gap-8 lg:grid-cols-2">
        <section className="min-w-0">
          <div className="mb-3 flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
            <h2 className="type-h2">{zh ? "变化最大的类别" : "Biggest category swings"}</h2>
            <p className="text-[13px] text-muted-foreground">{zh ? "和前 3 个月的平均水平比" : "Against your prior 3-month average"}</p>
          </div>
          {movers.length === 0 ? (
            <p className="surface px-5 py-4 text-sm text-muted-foreground">{zh ? "各类开支都和平时差不多。" : "Spending stayed close to your usual pace across every category."}</p>
          ) : (
            <ul className="surface divide-y divide-border overflow-hidden">
              {movers.map((m) => {
                const Arrow = m.up ? ArrowUpRight : ArrowDownRight;
                return (
                  <li key={m.id}>
                    <button type="button" onClick={() => onCategory(m.name)} className={ROW}>
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-[15px] font-medium">{zh ? m.name_zh ?? catName(m.name, zh) : m.name}</p>
                        <p className="tnum truncate text-[13px] text-muted-foreground">{vsUsual(m.cents, m.usual_cents)}</p>
                      </div>
                      <span className="tnum inline-flex shrink-0 items-center gap-1 whitespace-nowrap text-[15px] font-medium">
                        <Arrow className={cn("size-3.5", m.up ? "text-warning" : "text-positive")} aria-hidden="true" />
                        {m.up ? "+" : "−"}{money(Math.abs(m.delta_cents), cur)}
                        <span className="sr-only">{m.up ? (zh ? "，比平时多" : ", higher than usual") : (zh ? "，比平时少" : ", lower than usual")}</span>
                      </span>
                      <ChevronRight className={CHEVRON} aria-hidden="true" />
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
        </section>

        <section className="min-w-0">
          <div className="mb-3 flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
            <h2 className="type-h2">{zh ? "最大的几笔支出" : "Largest charges"}</h2>
            <p className="text-[13px] text-muted-foreground">{monthName}</p>
          </div>
          {active.top_charges.length === 0 ? (
            <p className="surface px-5 py-4 text-sm text-muted-foreground">{zh ? `${monthName}没有支出记录。` : `No expenses recorded in ${monthName}.`}</p>
          ) : (
            <ul className="surface divide-y divide-border overflow-hidden">
              {active.top_charges.map((t) => (
                <li key={t.id}>
                  <button type="button" onClick={() => onSearchTxn(t.merchant)} className={ROW}>
                    <MerchantLogo name={t.merchant} logo={t.logo} />
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-[15px] font-medium">{t.merchant}</p>
                      <p className="truncate text-[13px] text-muted-foreground">{day(t.date, false)} · {zh ? t.category_name_zh ?? catName(t.category_name, zh) : t.category_name}</p>
                    </div>
                    <span className="tnum shrink-0 text-[15px] font-medium">{money(t.amount_cents, cur, true)}</span>
                    <ChevronRight className={CHEVRON} aria-hidden="true" />
                  </button>
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>
      </div>}

      {pane === "close" && <div role="tabpanel" id="pane-close" aria-labelledby="tab-close">
        <h2 id="close-worksheet" className="sr-only">{zh ? "对账明细" : "Ledger worksheet"}</h2>
        {studio}
      </div>}
      <ShareCardDialog open={shareOpen} onOpenChange={setShareOpen} d={d} brief={active} />
    </div>
  );
}
