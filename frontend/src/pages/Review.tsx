import { useState } from "react";
import { motion } from "motion/react";
import { ArrowDownRight, ArrowUpRight, ChevronRight, Flame, Landmark, Percent, Repeat2, Share2, Sparkles, TrendingDown, TrendingUp } from "lucide-react";
import type { Overview, SilentLeak } from "@/api";
import { PageHeader } from "@/components/AppShell";
import MerchantLogo from "@/components/MerchantLogo";
import ShareCardDialog from "@/components/ShareCardDialog";
import { HoverArrow, Odometer, Reveal } from "@/components/motion";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardAction, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { catName, day, money, month } from "@/format";
import { useAppLang } from "@/i18n";
import { cn } from "@/lib/utils";

const LEAK_ICON = { interest: Percent, price_up: Repeat2, fees: Landmark };

export default function Review({ d, onAsk, onAccount, onRecurring, onCategory, onSearchTxn }: {
  d: Overview;
  onAsk: (q: string) => void;
  onAccount: (id: string) => void;
  onRecurring: (key: string) => void;
  onCategory: (catName: string) => void;
  onSearchTxn: (query: string) => void;
}) {
  const [lang] = useAppLang();
  const zh = lang === "zh";
  const cur = d.currency;
  const rev = d.review;
  const months = rev?.months ?? [];
  const [selected, setSelected] = useState(0);
  const [shareOpen, setShareOpen] = useState(false);
  const active = months[Math.min(selected, Math.max(0, months.length - 1))];

  if (!rev || !active) {
    return (
      <div>
        <PageHeader title={zh ? "月度简报" : "Monthly brief"} description={zh ? "30 秒看清这个月钱去了哪、有哪些隐形漏水。" : "A 30-second read on what moved your money and what's quietly costing you."} />
        <Card><CardContent className="py-12 text-center text-sm text-muted-foreground">{zh ? "交易记录还不够多，暂时无法生成月度简报。" : "Not enough transaction history yet for a monthly brief."}</CardContent></Card>
      </div>
    );
  }

  const kept = Math.max(0, active.net_cents);
  const denom = Math.max(active.income_cents, active.spending_cents, 1);
  const flowParts = [
    { key: "essentials", label: zh ? "必需开支" : "Essentials", cents: active.essentials_cents, color: "bg-[#0a2540] dark:bg-slate-200" },
    { key: "flexible", label: zh ? "弹性开支" : "Flexible", cents: active.flexible_cents, color: "bg-sky-500 dark:bg-sky-400" },
    ...(active.tax_fees_cents > 0 ? [{ key: "tax", label: zh ? "税和手续费" : "Taxes & fees", cents: active.tax_fees_cents, color: "bg-amber-400 dark:bg-amber-300" }] : []),
    ...(kept > 0 ? [{ key: "kept", label: zh ? "存下" : "Kept", cents: kept, color: "bg-emerald-500 dark:bg-emerald-400" }] : []),
  ];
  const vsUsual = (cents: number, usual: number) => zh ? `${money(cents, cur)}，平时 ${money(usual, cur)}` : `${money(cents, cur)} vs. ${money(usual, cur)} usual`;

  const leaks = rev.leaks;
  const openLeak = (l: SilentLeak) => {
    if (l.action === "account") onAccount(l.target);
    else if (l.action === "recurring") onRecurring(l.target);
    else onCategory(l.target);
  };

  return (
    <div className="space-y-10">
      <PageHeader
        title={zh ? "月度简报" : "Monthly brief"}
        description={zh ? "每一块钱都算得清清楚楚：这个月怎么变的、哪些钱在悄悄流失、以及最值得做的事。" : "Every dollar accounted for — what moved, what's quietly leaking, and what's worth acting on."}
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <Button size="sm" variant="outline" className="rounded-full" onClick={() => setShareOpen(true)}>
              <Share2 className="size-3.5" />{zh ? "生成分享卡" : "Share card"}
            </Button>
            <Button size="sm" className="rounded-full" onClick={() => onAsk(zh ? `我 ${month(active.month, false)} 的财务状况怎么样？` : `How am I doing financially in ${month(active.month, false)}?`)}>
              <Sparkles className="size-3.5" />{zh ? "让 Ask 复盘" : "Review with Ask"}
            </Button>
          </div>
        }
      />

      {/* Month selector pills */}
      <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label={zh ? "选择月份" : "Select month"}>
        {months.map((m, idx) => (
          <button
            key={m.month}
            type="button"
            aria-pressed={idx === selected}
            onClick={() => setSelected(idx)}
            className={cn(
              "inline-flex h-8 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full px-3.5 text-xs font-medium transition-colors",
              idx === selected
                ? "bg-foreground text-background dark:bg-emerald-400 dark:text-[#061523]"
                : "border bg-card text-muted-foreground hover:text-foreground",
            )}
          >
            {month(m.month, false)}
            {m.partial && <span className={cn("text-[10px]", idx === selected ? "opacity-75" : "text-muted-foreground")}>{zh ? "进行中" : "so far"}</span>}
          </button>
        ))}
      </div>

      {/* Editorial Hero Verdict */}
      <section className="grid gap-8 border-y py-7 lg:grid-cols-[1.2fr_1fr] lg:items-end">
        <div>
          <p className="kicker">{month(active.month, false)}{active.partial ? (zh ? " · 本月至今" : " · month to date") : (zh ? " · 已结束" : " · closed month")}</p>
          {active.partial ? (
            // Mid-month the honest headline is what has gone out; a net figure before the month's income lands only alarms.
            <>
              <p className="figure mt-2 text-[56px] sm:text-[68px]"><Odometer value={money(active.spending_cents, cur)} /></p>
              <p className="mt-3 max-w-xl font-display text-[20px] leading-snug text-foreground/90">
                {zh ? `本月目前已花出。${active.income_cents > 0 ? `已进账 ${money(active.income_cents, cur)}。` : "本月还没有进账，等收入到账后再看结余。"}`
                  : `Spent so far this month. ${active.income_cents > 0 ? `${money(active.income_cents, cur)} has come in.` : "No income has landed yet, so the month's balance can wait until it does."}`}
              </p>
            </>
          ) : (
            <>
              <p className={cn("figure mt-2 text-[56px] sm:text-[68px]", active.net_cents >= 0 ? "text-emerald-700 dark:text-emerald-400" : "text-destructive")}>
                {active.net_cents >= 0 ? "+" : "−"}<Odometer value={money(Math.abs(active.net_cents), cur)} />
              </p>
              <p className="mt-3 max-w-xl font-display text-[20px] leading-snug text-foreground/90">{zh ? active.summary_zh ?? active.summary : active.summary}</p>
            </>
          )}
        </div>
        <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-2">
          <StatCell label={zh ? "收入" : "Money in"} value={money(active.income_cents, cur)} />
          <StatCell
            label={zh ? "支出" : "Money out"}
            value={money(active.spending_cents, cur)}
            sub={active.spending_delta_cents !== null && !active.partial
              ? zh
                ? `比平时${active.spending_delta_cents > 0 ? "多" : "少"} ${money(Math.abs(active.spending_delta_cents), cur)}`
                : `${active.spending_delta_cents > 0 ? "+" : "−"}${money(Math.abs(active.spending_delta_cents), cur)} vs usual`
              : undefined}
          />
          <StatCell
            label={zh ? "储蓄率" : "Savings rate"}
            value={active.savings_rate !== null ? `${active.savings_rate < 0 ? "−" : ""}${Math.abs(active.savings_rate)}%` : "—"}
            tone={active.savings_rate !== null ? (active.savings_rate >= 20 ? "good" : active.savings_rate < 0 ? "bad" : undefined) : undefined}
          />
          <StatCell
            label={zh ? "净资产变化" : "Net worth shift"}
            value={active.net_worth_delta_cents !== null
              ? `${active.net_worth_delta_cents >= 0 ? "+" : "−"}${money(Math.abs(active.net_worth_delta_cents), cur)}`
              : "—"}
            tone={active.net_worth_delta_cents !== null ? (active.net_worth_delta_cents >= 0 ? "good" : "bad") : undefined}
          />
        </div>
      </section>

      {/* Where every dollar went */}
      <Reveal>
        <Card className="flat no-rule">
          <CardHeader>
            <CardDescription>{zh ? "钱的去向" : "Cash allocation"} · {month(active.month, false)}</CardDescription>
            <CardTitle className="text-base font-semibold">{zh ? "每一块钱都去了哪" : "Where every dollar went"}</CardTitle>
            {rev.profile.cushion_months !== null && (
              <CardAction>
                <Badge variant="secondary" className="tnum shrink-0 whitespace-nowrap font-medium">
                  {zh ? `现金够撑 ${rev.profile.cushion_months} 个月必需开支` : `Cash cushion: ${rev.profile.cushion_months} months of essentials`}
                </Badge>
              </CardAction>
            )}
          </CardHeader>
          <CardContent className="space-y-5">
            <div className="flex h-3.5 gap-0.5 overflow-hidden rounded-full bg-muted">
              {flowParts.map((p) => (
                <motion.div
                  key={p.key + active.month}
                  initial={{ scaleX: 0 }}
                  animate={{ scaleX: 1 }}
                  transition={{ duration: 0.55, ease: [0.25, 1, 0.5, 1] }}
                  style={{ width: `${(p.cents / denom) * 100}%`, transformOrigin: "left" }}
                  className={cn("h-full first:rounded-l-full last:rounded-r-full", p.color)}
                  title={`${p.label}: ${money(p.cents, cur)}`}
                />
              ))}
            </div>
            <div className={cn("grid grid-cols-2 gap-4", flowParts.length === 3 ? "sm:grid-cols-3" : flowParts.length >= 4 ? "sm:grid-cols-4" : "sm:grid-cols-2")}>
              {flowParts.map((p) => {
                const useIncome = active.income_cents >= active.spending_cents && active.income_cents > 0;
                const pct = Math.round((p.cents / (useIncome ? active.income_cents : denom)) * 100);
                return (
                  <div key={p.key} className="rounded-xl border bg-card p-3.5">
                    <p className="flex items-center gap-2 text-xs text-muted-foreground">
                      <span className={cn("size-2 rounded-full", p.color)} />
                      {p.label}
                    </p>
                    <p className="figure mt-2 text-[28px]">{money(p.cents, cur)}</p>
                    <p className="tnum mt-0.5 text-xs text-muted-foreground">
                      {zh ? `占${useIncome ? "收入" : "支出"}的 ${pct}%` : `${pct}% of ${useIncome ? "income" : "spending"}`}
                    </p>
                  </div>
                );
              })}
            </div>
          </CardContent>
        </Card>
      </Reveal>

      {/* Silent Leaks — signature differentiator */}
      <Reveal delay={60}>
        <section className="overflow-hidden rounded-2xl border bg-card">
          <div className="flex flex-wrap items-end justify-between gap-4 border-b bg-[#0a2540] px-6 py-6 text-white">
            <div>
              <p className="flex items-center gap-1.5 text-xs font-medium text-amber-300">
                <Flame className="size-3.5" />{zh ? "悄悄流走的钱" : "Silent leaks audit"}
              </p>
              <h2 className="mt-2 font-display text-[34px] leading-none tracking-[-0.015em] sm:text-[40px]">
                {leaks.total_yearly_cents > 0 ? (zh ? "这些钱正在悄悄流走" : "Money slipping through the cracks") : (zh ? "没有发现悄悄流走的钱" : "No silent leaks detected")}
              </h2>
              <p className="mt-2 max-w-lg text-sm text-white/70">
                {zh ? "高息信用卡利息、订阅涨价和银行手续费。按今天的余额和利率估算。" : "High-APR card interest, subscription price hikes and bank fees — estimated at today's balances and rates."}
              </p>
            </div>
            <div className="text-left sm:text-right">
              <p className="text-xs font-medium text-white/50">{zh ? "一年大约多花" : "Estimated yearly drag"}</p>
              <p className="figure mt-1 text-[44px] text-amber-300">{money(leaks.total_yearly_cents, cur)}<span className="ml-1 font-sans text-sm text-white/60">{zh ? "/年" : "/yr"}</span></p>
              {leaks.yield_yearly_cents > 0 && (
                <p className="tnum mt-1 text-xs text-emerald-300">
                  {zh ? `储蓄利息一年能赚回约 ${money(leaks.yield_yearly_cents, cur)}` : `Offset by ~${money(leaks.yield_yearly_cents, cur)}/yr earned in savings APY`}
                </p>
              )}
            </div>
          </div>
          {leaks.items.length === 0 ? (
            <div className="px-6 py-8 text-sm text-muted-foreground">
              {zh ? "在你连接的账户里，没有发现高息欠款、近期涨价或银行手续费。" : "No high-APR debt, recent price rises or bank fees found across your linked accounts."}
            </div>
          ) : (
            <ul className="divide-y">
              {leaks.items.map((l) => {
                const Icon = LEAK_ICON[l.kind];
                return (
                  <li key={l.id}>
                    <button
                      type="button"
                      onClick={() => openLeak(l)}
                      className="group flex w-full items-center gap-4 px-6 py-4 text-left transition-colors hover:bg-muted/50"
                    >
                      {l.logo ? (
                        <MerchantLogo name={l.merchant ?? l.title} logo={l.logo} />
                      ) : (
                        <span className="flex size-9 shrink-0 items-center justify-center rounded-xl bg-amber-50 text-amber-700 dark:bg-amber-400/15 dark:text-amber-300">
                          <Icon className="size-4" />
                        </span>
                      )}
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-sm font-medium">{zh ? l.title_zh ?? l.title : l.title}</p>
                        <p className="truncate text-xs text-muted-foreground">{zh ? l.detail_zh ?? l.detail : l.detail}</p>
                      </div>
                      <div className="shrink-0 whitespace-nowrap text-right">
                        <p className="tnum text-sm font-semibold text-amber-700 dark:text-amber-300">−{money(l.yearly_cents, cur)}{zh ? "/年" : "/yr"}</p>
                        <p className="tnum text-[11px] text-muted-foreground">{money(Math.round(l.yearly_cents / 12), cur)}{zh ? "/月" : "/mo"}</p>
                      </div>
                      <ChevronRight className="size-4 shrink-0 text-muted-foreground/50 transition-transform duration-200 group-hover:translate-x-0.5 group-hover:text-foreground" />
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
          {leaks.items.length > 0 && (
            <div className="flex flex-wrap items-center justify-between gap-3 border-t bg-muted/30 px-6 py-3.5 text-xs text-muted-foreground">
              <span>{zh ? "简单估算，没算复利和余额变化。点任意一项可以直接查看。" : "Simple estimate before compounding or balance changes. Click any item to inspect it directly."}</span>
              <Button size="sm" variant="outline" className="h-7 rounded-full text-xs" onClick={() => onAsk(zh ? "我付了多少利息？哪些订阅涨价了？" : "How much interest am I paying and what subscriptions went up?")}>
                {zh ? "问问怎么堵住这些漏洞" : "Ask how to plug these"} <HoverArrow />
              </Button>
            </div>
          )}
        </section>
      </Reveal>

      {/* Movers + Biggest charges */}
      <Reveal delay={100} className="grid gap-x-14 gap-y-10 lg:grid-cols-2">
        <Card className="flat">
          <CardHeader>
            <CardDescription>{zh ? "和前 3 个月的平均水平比" : "Compared with your prior 3-month average"}</CardDescription>
            <CardTitle className="text-base font-semibold">{zh ? "变化最大的类别" : "Biggest category swings"}</CardTitle>
          </CardHeader>
          <CardContent className="space-y-5">
            {active.movers_up.length === 0 && active.movers_down.length === 0 ? (
              <p className="text-sm text-muted-foreground">{zh ? "各类开支都和平时差不多。" : "Spending stayed close to your usual pace across every category."}</p>
            ) : (
              <>
                {active.movers_up.length > 0 && (
                  <div>
                    <p className="mb-2 flex items-center gap-1.5 text-xs font-semibold text-amber-700 dark:text-amber-300">
                      <TrendingUp className="size-3.5" />{zh ? "比平时多" : "Higher than usual"}
                    </p>
                    <ul className="-mx-2 divide-y divide-border/60">
                      {active.movers_up.map((m) => (
                        <li key={m.id}>
                          <button type="button" onClick={() => onCategory(m.name)} className="flex w-full items-center justify-between gap-3 rounded-lg px-2 py-2.5 text-left transition-colors hover:bg-muted/60">
                            <div className="min-w-0">
                              <p className="truncate text-sm font-medium">{zh ? m.name_zh ?? catName(m.name, zh) : m.name}</p>
                              <p className="tnum text-xs text-muted-foreground">{vsUsual(m.cents, m.usual_cents)}</p>
                            </div>
                            <Badge variant="secondary" className="tnum shrink-0 gap-0.5 whitespace-nowrap bg-amber-50 text-amber-700 dark:bg-amber-400/15 dark:text-amber-300">
                              <ArrowUpRight className="size-3" />+{money(m.delta_cents, cur)}
                            </Badge>
                          </button>
                        </li>
                      ))}
                    </ul>
                  </div>
                )}
                {active.movers_down.length > 0 && (
                  <div>
                    <p className="mb-2 flex items-center gap-1.5 text-xs font-semibold text-emerald-700 dark:text-emerald-400">
                      <TrendingDown className="size-3.5" />{zh ? "比平时少" : "Lower than usual"}
                    </p>
                    <ul className="-mx-2 divide-y divide-border/60">
                      {active.movers_down.map((m) => (
                        <li key={m.id}>
                          <button type="button" onClick={() => onCategory(m.name)} className="flex w-full items-center justify-between gap-3 rounded-lg px-2 py-2.5 text-left transition-colors hover:bg-muted/60">
                            <div className="min-w-0">
                              <p className="truncate text-sm font-medium">{zh ? m.name_zh ?? catName(m.name, zh) : m.name}</p>
                              <p className="tnum text-xs text-muted-foreground">{vsUsual(m.cents, m.usual_cents)}</p>
                            </div>
                            <Badge variant="secondary" className="tnum shrink-0 gap-0.5 whitespace-nowrap bg-emerald-50 text-emerald-700 dark:bg-emerald-400/15 dark:text-emerald-300">
                              <ArrowDownRight className="size-3" />−{money(Math.abs(m.delta_cents), cur)}
                            </Badge>
                          </button>
                        </li>
                      ))}
                    </ul>
                  </div>
                )}
              </>
            )}
          </CardContent>
        </Card>

        <Card className="flat">
          <CardHeader>
            <CardDescription>{month(active.month, false)}</CardDescription>
            <CardTitle className="text-base font-semibold">{zh ? "最大的几笔支出" : "Largest charges"}</CardTitle>
          </CardHeader>
          <CardContent>
            {active.top_charges.length === 0 ? (
              <p className="text-sm text-muted-foreground">{zh ? `${month(active.month, false)}没有支出记录。` : `No expenses recorded in ${month(active.month, false)}.`}</p>
            ) : (
              <ul className="-mx-2 divide-y divide-border/60">
                {active.top_charges.map((t) => (
                  <li key={t.id}>
                    <button type="button" onClick={() => onSearchTxn(t.merchant)} className="flex w-full items-center gap-3 rounded-lg px-2 py-2.5 text-left transition-colors hover:bg-muted/60">
                      <MerchantLogo name={t.merchant} logo={t.logo} />
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-sm font-medium">{t.merchant}</p>
                        <p className="truncate text-xs text-muted-foreground">{day(t.date, false)} · {zh ? t.category_name_zh ?? catName(t.category_name, zh) : t.category_name}</p>
                      </div>
                      <span className="tnum shrink-0 text-sm font-semibold">{money(t.amount_cents, cur, true)}</span>
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </CardContent>
        </Card>
      </Reveal>
      <ShareCardDialog open={shareOpen} onOpenChange={setShareOpen} d={d} brief={active} />
    </div>
  );
}

function StatCell({ label, value, sub, tone }: { label: string; value: string; sub?: string; tone?: "good" | "bad" }) {
  return (
    <div className="rounded-xl bg-muted/50 px-4 py-3">
      <p className="text-xs text-muted-foreground">{label}</p>
      <p className={cn("figure mt-1 text-[28px]", tone === "good" && "text-emerald-700 dark:text-emerald-400", tone === "bad" && "text-destructive")}>{value}</p>
      {sub && <p className="tnum mt-0.5 truncate text-[11px] text-muted-foreground">{sub}</p>}
    </div>
  );
}
