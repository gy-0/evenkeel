import { EASE_OUT } from "@/lib/motion";
import { useScrollFade } from "@/useScrollFade";
import { useEffect, useState } from "react";
import { motion } from "motion/react";
import { ArrowDownRight, ArrowUpRight, ChevronRight, Landmark, Percent, Repeat2, Share2 } from "lucide-react";
import type { Overview, SilentLeak } from "@/api";
import { PageHeader } from "@/components/AppShell";
import MoneyDrain from "@/components/MoneyDrain";
import { Ring } from "@/components/fx/Ring";
import { FlowTick } from "@/components/FlowCompare";
import MonthlyCloseStudio from "@/components/MonthlyCloseStudio";
import MerchantLogo from "@/components/MerchantLogo";
import ShareCardDialog from "@/components/ShareCardDialog";
import { Odometer, Reveal } from "@/components/motion";
import { Button } from "@/components/ui/button";
import { catName, day, money, month } from "@/format";
import { useAppLang } from "@/i18n";
import { cn } from "@/lib/utils";

const LEAK_ICON = { interest: Percent, price_up: Repeat2, fees: Landmark };

// One row language for every list on the page: who or what, one line of detail, the figure, a chevron.
const ROW = "group flex w-full items-center gap-3.5 px-5 py-3.5 text-left transition-colors hover:bg-muted/40";
const CHEVRON = "size-4 shrink-0 text-muted-foreground/60 transition-transform duration-200 group-hover:translate-x-0.5";

export default function Review({ d, place, onAsk, onAccount, onRecurring, onCategory, onSearchTxn, onLedger }: {
  place: { period: string | null; step: number };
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
  const [period, selectPeriod] = useState(() => place.period ?? months[0]?.month ?? d.as_of.slice(0, 7));
  const [step, selectStep] = useState(() => place.step);
  // Only copy navigation coordinates. Returning to this tab always loads fresh worksheet data.
  useEffect(() => { place.period = period; place.step = step; }, [place, period, step]);
  const setPeriod = (next: string) => { if (next !== period) { selectPeriod(next); selectStep(0); } };
  const selected = months.findIndex(m => m.month === period);
  const [shareOpen, setShareOpen] = useState(false);
  const active = months[selected];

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

      {studio}
      <h2 className="text-lg font-semibold">{zh ? "收支趋势" : "Spending trends"}</h2>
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

      {/* The month in one figure, with its four quiet facts underneath */}
      <section aria-label={zh ? `${monthName}概览` : `${monthName} at a glance`} className="surface overflow-hidden">
        <div className="flex flex-col gap-5 p-5 sm:flex-row sm:items-start sm:justify-between sm:gap-8 sm:p-6">
          <div className="min-w-0">
            <p className="flex items-center gap-1.5 text-[13px] text-muted-foreground">
              {!active.partial && <span className={cn("size-1.5 rounded-full", active.net_cents >= 0 ? "bg-positive" : "bg-negative")} aria-hidden="true" />}
              {monthName}{active.partial ? (zh ? " · 本月至今" : " · month to date") : (zh ? " · 已结束" : " · closed month")}
            </p>
            {active.partial ? (
              // Mid-month the honest headline is what has gone out; a net figure before the month's income lands only alarms.
              <>
                <p className="figure mt-3 text-[44px] leading-none sm:text-[56px]"><Odometer value={money(active.spending_cents, cur)} /></p>
                <p className="mt-3 max-w-xl text-[15px] leading-relaxed text-foreground/80">
                  {zh ? `本月目前已花出。${active.income_cents > 0 ? `已进账 ${money(active.income_cents, cur)}。` : "本月还没有进账，等收入到账后再看结余。"}`
                    : `Spent so far this month. ${active.income_cents > 0 ? `${money(active.income_cents, cur)} has come in.` : "No income has landed yet, so the month's balance can wait until it does."}`}
                </p>
              </>
            ) : (
              <>
                <p className="figure mt-3 text-[44px] leading-none sm:text-[56px]">
                  {active.net_cents >= 0 ? "+" : "−"}<Odometer value={money(Math.abs(active.net_cents), cur)} />
                </p>
                <p className="mt-3 max-w-xl text-[15px] leading-relaxed text-foreground/80">{zh ? active.summary_zh ?? active.summary : active.summary}</p>
              </>
            )}
          </div>
          <div className="flex shrink-0 flex-wrap gap-2">
            <Button variant="outline" className="h-10 rounded-full px-4 sm:h-9" onClick={() => setShareOpen(true)}>
              <Share2 className="size-3.5" />{zh ? "生成分享卡" : "Share card"}
            </Button>
            <Button variant="outline" className="h-10 rounded-full px-4 sm:h-9" onClick={() => onAsk(zh ? `我 ${monthName} 的财务状况怎么样？` : `How am I doing financially in ${monthName}?`)}>
              <span className="ai-orb size-4" aria-hidden="true" />{zh ? "让 Ask 复盘" : "Review with Ask"}
            </Button>
          </div>
        </div>
        <dl className="grid grid-cols-2 gap-px bg-border pt-px sm:grid-cols-4">
          <Stat label={zh ? "收入" : "Money in"} value={money(active.income_cents, cur)} bar={<FlowTick side="in" inCents={active.income_cents} outCents={active.spending_cents} />} />
          <Stat
            label={zh ? "支出" : "Money out"}
            value={money(active.spending_cents, cur)}
            sub={active.spending_delta_cents !== null && !active.partial
              ? zh
                ? `比平时${active.spending_delta_cents > 0 ? "多" : "少"} ${money(Math.abs(active.spending_delta_cents), cur)}`
                : `${active.spending_delta_cents > 0 ? "+" : "−"}${money(Math.abs(active.spending_delta_cents), cur)} vs usual`
              : undefined}
            bar={<FlowTick side="out" inCents={active.income_cents} outCents={active.spending_cents} />}
          />
          <Stat
            label={zh ? "储蓄率" : "Savings rate"}
            value={active.savings_rate !== null ? `${active.savings_rate < 0 ? "−" : ""}${Math.abs(active.savings_rate)}%` : "—"}
            tone={active.savings_rate !== null ? (active.savings_rate >= 20 ? "good" : active.savings_rate < 0 ? "bad" : undefined) : undefined}
            visual={active.savings_rate !== null && active.savings_rate > 0 ? (
              <Ring value={Math.min(1, active.savings_rate / 100)} color="var(--positive)" size={36} stroke={4}>
                {active.savings_rate}
              </Ring>
            ) : undefined}
            sub={active.savings_rate !== null && active.savings_rate > 0 && active.income_cents > 0
              ? (zh
                  ? `每进账 $100 留下 $${Math.round(active.savings_rate)}`
                  : `of every $100 that came in, $${Math.round(active.savings_rate)} stayed`)
              : undefined}
          />
          <Stat
            label={zh ? "净资产变化" : "Net worth shift"}
            value={active.net_worth_delta_cents !== null
              ? `${active.net_worth_delta_cents >= 0 ? "+" : "−"}${money(Math.abs(active.net_worth_delta_cents), cur)}`
              : "—"}
            tone={active.net_worth_delta_cents !== null ? (active.net_worth_delta_cents >= 0 ? "good" : "bad") : undefined}
          />
        </dl>
      </section>

      {/* Where every dollar went */}
      <Reveal as="section">
        <div className="mb-3 flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
          <h2 className="text-[15px] font-semibold">{zh ? "每一块钱都去了哪" : "Where every dollar went"}</h2>
          {rev.profile.cushion_months !== null && (
            <p className="tnum text-[13px] text-muted-foreground">
              {zh ? `现金够撑 ${rev.profile.cushion_months} 个月必需开支` : `Cash cushion: ${rev.profile.cushion_months} months of essentials`}
            </p>
          )}
        </div>
        <div className="surface p-5 sm:p-6">
          <div className="relative flex h-5 gap-[3px] overflow-hidden rounded-full bg-muted">
            {/* Ink greys close in value are told apart by texture, not hue: essentials solid, flexible hatched,
                taxes dotted — the one colour left is kept, because kept is money in. */}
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
                  key={p.key + active.month}
                  initial={{ scaleX: 0 }}
                  animate={{ scaleX: 1 }}
                  transition={{ duration: 0.55, ease: EASE_OUT }}
                  style={{ width: `${w}%`, transformOrigin: "left", ...(fill ? { backgroundImage: fill } : {}) }}
                  className={cn("relative flex h-full items-center rounded-full", fill ? "" : p.color)}
                  title={`${p.label}: ${money(p.cents, cur)}`}
                >
                  {w >= 8 && (
                    <span className={cn("tnum px-1.5 text-[10px] font-semibold leading-none", p.key === "essentials" ? "text-background" : "text-foreground/70")}>
                      {Math.round(w)}%
                    </span>
                  )}
                </motion.div>
              );
            })}
          </div>
          <ul className={cn("mt-5 grid gap-x-4 gap-y-5 sm:gap-x-6", flowParts.length === 3 ? "grid-cols-3" : flowParts.length >= 4 ? "grid-cols-2 sm:grid-cols-4" : "grid-cols-2")}>
            {flowParts.map((p) => {
              const useIncome = active.income_cents >= active.spending_cents && active.income_cents > 0;
              const pct = Math.round((p.cents / (useIncome ? active.income_cents : denom)) * 100);
              return (
                <li key={p.key} className="min-w-0">
                  <p className="flex items-center gap-1.5 text-[13px] text-muted-foreground">
                    <span className={cn("size-2 shrink-0 rounded-[3px]", p.color)} aria-hidden="true" />
                    {p.label}
                  </p>
                  <p className="tnum mt-1 text-[19px] font-medium leading-tight">{money(p.cents, cur)}</p>
                  <p className="tnum mt-0.5 text-[12px] text-muted-foreground">
                    {zh ? `占${useIncome ? "收入" : "支出"}的 ${pct}%` : `${pct}% of ${useIncome ? "income" : "spending"}`}
                  </p>
                </li>
              );
            })}
          </ul>
        </div>
      </Reveal>

      {/* Silent leaks */}
      <Reveal delay={60} as="section" className="surface overflow-hidden">
        <div className="grid gap-4 p-5 sm:grid-cols-[minmax(0,1fr)_auto] sm:items-start sm:gap-10 sm:p-6">
          <div className="min-w-0">
            <h2 className="text-[15px] font-semibold">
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
      </Reveal>

      {/* Category swings and the largest charges */}
      <Reveal delay={100} className="grid gap-8 lg:grid-cols-2">
        <section className="min-w-0">
          <div className="mb-3 flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
            <h2 className="text-[15px] font-semibold">{zh ? "变化最大的类别" : "Biggest category swings"}</h2>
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
            <h2 className="text-[15px] font-semibold">{zh ? "最大的几笔支出" : "Largest charges"}</h2>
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
      </Reveal>
      <ShareCardDialog open={shareOpen} onOpenChange={setShareOpen} d={d} brief={active} />
    </div>
  );
}

function Stat({ label, value, sub, tone, bar, visual }: { label: string; value: string; sub?: string; tone?: "good" | "bad"; bar?: React.ReactNode; visual?: React.ReactNode }) {
  return (
    <div className="min-w-0 bg-card px-5 py-4 sm:px-6">
      <div className="flex items-start justify-between gap-2">
        <dt className="text-[13px] text-muted-foreground">{label}</dt>
        {visual}
      </div>
      <dd className={cn("tnum mt-1 text-[19px] font-medium leading-tight", tone === "good" && "text-positive", tone === "bad" && "text-negative")}>{value}</dd>
      {bar}
      {sub && <dd className="tnum mt-0.5 truncate text-[12px] text-muted-foreground">{sub}</dd>}
    </div>
  );
}
