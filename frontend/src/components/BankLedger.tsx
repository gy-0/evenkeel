import { bankTotals, coverage, coverageText, hasBalance, txnAmount } from "@/lib/balanceCoverage";
import { ArrowUpRight, ChevronDown, ChevronRight, CreditCard, Globe2, TrendingUp, Wallet } from "lucide-react";
import { useState } from "react";
import type { Account, Overview } from "@/api";
import type { Tab } from "@/components/AppShell";
import MerchantLogo from "@/components/MerchantLogo";
import AccountBadge from "@/components/AccountBadge";
import BankWallet, { type WalletBank } from "@/components/BankWallet";
import { BRAND } from "@/brand";
import CategoryIcon from "@/components/CategoryIcon";
import { TopMetaBar } from "@/components/kit";
import { NetChange, NetWorthDialog, NetWorthSpark, rangeLabel, sliceRange, type RangeKey } from "@/components/NetWorthChart";
import { HoverArrow, Odometer } from "@/components/motion";
import { catName, compact, day, money } from "@/format";
import { txnName } from "@/lib/zh";

const row = "group flex min-h-12 sm:min-h-14 w-full items-center gap-2.5 rounded-lg px-2 -mx-2 py-2 sm:py-2.5 text-left hover:bg-muted focus-visible:bg-muted focus-visible:outline-2 focus-visible:-outline-offset-2 active:bg-border motion-safe:transition-colors motion-safe:duration-100";

function bankTiming(d: Overview, banks: Overview["institutions"], zh: boolean) {
  if (d.source.kind === "demo") return zh ? "示例数据 · 未连接银行" : "Sample data · no live bank sync";
  if (d.source.kind === "csv") return zh ? "CSV 导入 · 不自动同步" : "CSV import · no live bank sync";
  const delayed = banks.filter(i => i.stale || i.error).length;
  if (delayed) return zh ? `${delayed} 家机构未能更新` : `${delayed} ${delayed === 1 ? 'institution' : 'institutions'} not updated`;
  if (!banks.length || banks.some(i => !i.synced_at)) return zh ? "同步时间不详" : "Sync time unknown";
  const oldest = Math.min(...banks.map(i => i.synced_at!));
  const date = new Date(oldest * 1000).toLocaleString(zh ? "zh-CN" : "en-US", { year: "numeric", month: "short", day: "numeric", hour: "numeric", minute: "2-digit" });
  return (banks.length === 1 ? (zh ? "上次同步：" : "Last bank sync: ") : (zh ? "最早的银行同步：" : "Oldest bank sync: ")) + date;
}
function ListHeading({ title, action, go }: { title: string; action: string; go: () => void }) {
  return <div className="flex items-center justify-between gap-2 sm:mb-1"><h2 className="type-h2">{title}</h2>
    <button type="button" onClick={go} className="group inline-flex min-h-11 items-center gap-1.5 rounded text-sm font-medium text-muted-foreground hover:text-foreground">{action}<HoverArrow className="size-2.5" /></button></div>;
}
/** A figure with its cents set small, the way the pass prints them: "$97,398" then ".55". */
/** A phone's pass tile is a third of the screen: the mock's short form ("$138k", the k small); the exact cents stay for screen readers and desktop. */
function Short({ text }: { text: string }) {
  const m = /^(.*?)(k)$/.exec(text);
  return m ? <>{m[1]}<small className="ml-px text-[0.62em] font-normal tracking-normal">{m[2]}</small></> : <>{text}</>;
}
/** The mock's tile form: one decimal under $100k ("$97.4k", "$15.7k"), whole thousands above ("$138k"). */
function tile(cents: number, cur: string) {
  const v = Math.abs(cents) / 100;
  if (v < 1000 || v >= 100_000) return compact(cents, cur);
  return compact(cents, cur).replace(/[\d.]+k$/, `${(v / 1000).toFixed(1).replace(/\.0$/, "")}k`);
}
function Cents({ text }: { text: string }) {
  const m = /^(.*?)(\.\d\d)$/.exec(text);
  return m ? <>{m[1]}<small className="text-[0.55em] tracking-normal">{m[2]}</small></> : <>{text}</>;
}
const dayLabel = (iso: string, today: string, zh: boolean) => {
  const gap = Math.round((Date.parse(today) - Date.parse(iso)) / 864e5);
  return gap === 0 ? (zh ? "今天" : "Today") : gap === 1 ? (zh ? "昨天" : "Yesterday") : day(iso, iso.slice(0, 4) !== today.slice(0, 4));
};

// Transparent reference FX rates to USD for optional multi-currency consolidated preview.
// Native per-currency balances remain the exact source of truth; conversion is opt-in and explicitly labeled.
const FX_TO_USD: Record<string, number> = { USD: 1, CAD: 0.725, CNY: 0.138, EUR: 1.08, GBP: 1.27 };
function convertCents(cents: number, from: string, to: string): number | null {
  const f = FX_TO_USD[from.toUpperCase()], t = FX_TO_USD[to.toUpperCase()];
  return f && t ? Math.round((cents * f) / t) : null;
}

export default function BankLedger({ d, zh, unknown, onTab, onInstitution, onTransaction }: {
  d: Overview; zh: boolean; unknown: boolean; onTab: (tab: Tab) => void; onInstitution: (id: string) => void; onTransaction: (id: string, account: string) => void;
}) {
  const [traceOpen, setTraceOpen] = useState(false);
  const [consolidateFx, setConsolidateFx] = useState(false);
  const [hoveredBank, setHoveredBank] = useState<string | null>(null);
  const cur = d.currency, csv = d.source.kind === "csv", missing = d.source.missing ?? [];
  const c = coverage(d);
  const banks = d.institutions.filter(i => !i.duplicate);
  const bankId = (a: Account) => a.institution_id ?? (banks.length === 1 ? banks[0].id : undefined);
  const bankName = (name: string) => csv && zh ? "CSV 导入" : name;
  const { assets_cents: assets, liabilities_cents: debts, net_cents: net } = d.net_worth;
  const recent = [...d.transactions].sort((a,b) => b.date.localeCompare(a.date)).slice(0,5);
  const days = recent.reduce<[string, typeof recent][]>((out, t) => { const last = out[out.length - 1]; if (last?.[0] === t.date) last[1].push(t); else out.push([t.date, [t]]); return out; }, []);
  const accountMap = new Map(d.accounts.map(a => [a.id, a]));
  const other = d.accounts.some(a => a.currency === cur && a.group === "other");
  const secondaryCurrencies = Array.from(
    d.accounts
      .filter(a => a.currency && a.currency !== cur && a.group !== "other" && hasBalance(a))
      .reduce((map, a) => {
        const signed = a.group === "credit" || a.group === "loans" ? -(a.balance_cents ?? 0) : (a.balance_cents ?? 0);
        map.set(a.currency!, (map.get(a.currency!) ?? 0) + signed);
        return map;
      }, new Map<string, number>()),
  );

  // The curve and the change beside the figure are both the backend's daily series, read as is.
  const series = d.net_worth.daily ?? [];
  const [range, setRange] = useState<RangeKey>("1y");
  const [chartOpen, setChartOpen] = useState(false);
  const inRange = sliceRange(series, range);
  const showCurve = !unknown && inRange.length >= 8;

  // Each bank's share of the assets held (cash and investments; debts are not holdings), for the strip above the list: its own colour, its own length.
  const held = banks.map(i => ({ i, cents: d.accounts.filter(a => bankId(a) === i.id && (a.group === "cash" || a.group === "investments") && a.currency === cur && hasBalance(a) && (a.balance_cents ?? 0) > 0)
    .reduce((n, a) => n + (a.balance_cents ?? 0), 0) })).filter(x => x.cents > 0);
  const heldTotal = held.reduce((n, x) => n + x.cents, 0);
  // Today's wallet: each bank as a card carrying its net total in the ledger currency (as the institutions list shows
  // it) and each account's own balance, debts signed negative the same way the totals count them. Credit cards also
  // carry their limit, available credit, APR and next predicted payment date directly onto the card face.
  const wallet: WalletBank[] = banks.filter(i => !i.error).map(i => {
    const own = d.accounts.filter(a => bankId(a) === i.id && a.group !== "other");
    const t = bankTotals(own), noBalance = csv && !d.source.balance_known;
    const dueMatch = d.upcoming.find(r => r.next_date >= d.as_of && (r.merchant.toLowerCase().includes(i.name.toLowerCase()) || own.some(a => a.group === "credit" && r.merchant.toLowerCase().includes(a.name.replace(/\s*[•·]+\s*\d+\s*$/, "").toLowerCase()))));
    return { id: i.id, name: bankName(i.name), logo: i.logo, color: i.color, cents: noBalance ? null : t.get(cur) ?? null,
      dueDate: dueMatch?.next_date ?? null,
      accounts: noBalance ? [] : own.filter(hasBalance).map(a => ({ id: a.id, name: a.name.replace(/\s*[•·]+\s*\d+\s*$/, ""), mask: a.mask, currency: a.currency!,
        group: a.group, limit_cents: a.limit_cents ?? null, available_cents: a.available_cents ?? null, apr: a.apr ?? null,
        cents: a.group === "credit" || a.group === "loans" ? -(a.balance_cents ?? 0) : (a.balance_cents ?? 0) })).sort((x, y) => Math.abs(y.cents) - Math.abs(x.cents)) };
  }).sort((x, y) => Math.abs(y.cents ?? 0) - Math.abs(x.cents ?? 0));

  // The first screen's lower corners and strip, read straight off the overview: sync status, next income, this week's bills.
  const status = d.source.kind === "demo" ? { word: zh ? "示例账本" : "Sample ledger", tone: "acc" } : d.source.kind === "csv" ? { word: zh ? "已导入" : "Imported", tone: "acc" }
    : banks.some(i => i.stale || i.error) ? { word: zh ? "部分未更新" : "Partly behind", tone: "warn" } : { word: zh ? "已同步" : "Synced", tone: "acc" };
  const nextIn = d.cash.safe?.next_income ?? null;
  const weekEnd = new Date(Date.parse(d.as_of) + 7 * 864e5).toISOString().slice(0, 10);
  const weekBills = d.upcoming.filter(r => r.kind !== "tax" && r.next_date >= d.as_of && r.next_date <= weekEnd);
  const counted = d.accounts.filter(a => a.group !== "other" && hasBalance(a)).length;
  // A linked bank puts a delay note above Today, and a bank that failed to update adds its alert too; on a phone the
  // card stack yields that room so the pass, with the latest transaction, still ends on the first screen.
  const crowd = d.source.kind !== "account" ? 0 : banks.some(i => i.stale || i.error) ? 2 : 1;
  // With nothing above it, Today is exactly one phone screen and the stack takes whatever height is left.
  const fill = crowd === 0 && !missing.length && !other;
  const latest = recent[0];
  const latestAcct = latest && (csv && zh ? "导入账户" : latest.account_name?.replace(/\s*••\s*\S+\s*$/, ""));

  const secondaryConverted = secondaryCurrencies.reduce((sum, [secCur, secCents]) => {
    const cVal = convertCents(secCents, secCur, cur);
    return cVal !== null ? sum + cVal : sum;
  }, 0);
  const displayNet = consolidateFx && secondaryCurrencies.length > 0 && typeof net === "number" ? net + secondaryConverted : net;
  const countedAccounts = d.accounts.filter((a) => a.currency === cur && a.group !== "other" && hasBalance(a));
  const [dollars, centsPart] = (() => { const t = money(displayNet, cur, true), m = /^(.*?)(\.\d\d)$/.exec(t); return m ? [m[1], m[2]] : [t, ""]; })();
  const [, sign, digits] = /^(\D*)(.*)$/.exec(dollars) ?? ["", "", dollars];
  const basis = c.status === "partial" ? coverageText(c.counted, c.total, zh) : csv ? (zh ? "按导入余额计算" : "From imported balances") : null;

  return <>
    {/* Today's first screen is one composition (owner, 2026-12-03, after the airy blue reference): the figure and how
        it moved, the wallet of bank cards you can swipe through, a strip of what's next, and the pass at the bottom
        carrying cash, assets, debts and the latest transaction. */}
    <section aria-labelledby="net-position" className={"relative flex flex-col lg:grid lg:grid-cols-12 lg:items-stretch lg:gap-6 sm:mb-4 " + (fill ? "max-sm:h-[calc(100svh-var(--today-chrome))]" : "")} data-crowd={crowd === 2 || undefined} data-testid="home-position">
      {/* Left 7 cols on desktop: Atmospheric Sky Bento Stage with giant Net Worth + 3D Bank Wallet */}
      <div className="flex flex-col max-sm:min-h-0 max-sm:flex-1 lg:col-span-7 lg:bento-stage lg:p-7">
        <TopMetaBar trailing={<time dateTime={d.as_of}>{day(d.as_of)}</time>}><h1 id="net-position">{c.status === "partial" ? (zh ? "已知净资产" : "Partial net worth") : (zh ? "总净资产" : "Total net worth")}{!unknown && counted > 0 && <span> · {zh ? `${counted} 个账户` : `${counted} ${counted === 1 ? "account" : "accounts"}`}</span>}{!unknown && <span> · {cur}</span>}</h1></TopMetaBar>
        {unknown ? <div className="mt-2"><p className="font-display text-3xl">{zh ? "暂无余额" : "Balances unavailable"}</p>
          <p className="mt-2 text-sm text-muted-foreground">{csv ? (zh ? "导入的 CSV 没有余额，仍可查看交易。" : "Your CSV has no balance. Its transactions are listed below.") : (zh ? "目前没有可计入净资产的余额。" : "No balances count toward net worth yet.")}</p></div> :
        <>
          <div className="mt-2">
            <button
              type="button"
              onClick={() => setTraceOpen((v) => !v)}
              aria-expanded={traceOpen}
              data-testid="position-amount"
              className="hero-metric group inline-flex items-baseline text-left transition-opacity hover:opacity-85 focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-ring"
              title={zh ? "点击查看由哪些账户逐笔加总而成" : "Click to trace exact account breakdown"}
            >
              {sign && <span className="mr-[0.06em] align-[0.38em] text-[0.5em] text-[var(--ink-2)]">{sign}</span>}
              <Odometer value={digits} />
              {centsPart && <small className="text-[0.5em] tracking-[-0.01em] text-[var(--ink-3)]">{centsPart}</small>}
              <ChevronDown className={"ml-2 size-4 shrink-0 self-center text-muted-foreground/60 transition-transform duration-200 group-hover:text-[var(--acc)] " + (traceOpen ? "rotate-180 text-[var(--acc)]" : "")} aria-hidden="true" />
            </button>
            {traceOpen && countedAccounts.length > 0 && (
              <div data-testid="networth-trace" className="mt-3 rounded-2xl border border-border/70 bg-card/90 p-3.5 shadow-[var(--shadow-card)]">
                <p className="mb-2 flex items-center justify-between text-[11.5px] font-medium text-muted-foreground">
                  <span>{zh ? `数字溯源 · ${countedAccounts.length} 个账户实时加总` : `Traced directly from ${countedAccounts.length} live accounts`}</span>
                  <span className="tnum text-foreground">{money(net, cur, true)}</span>
                </p>
                <ul className="divide-y divide-border/50 text-[12.5px]">
                  {countedAccounts.map((a) => {
                    const isDebt = a.group === "credit" || a.group === "loans";
                    const signed = isDebt ? -(a.balance_cents ?? 0) : (a.balance_cents ?? 0);
                    return (
                      <li key={a.id} className="flex items-center justify-between gap-2 py-1.5">
                        <span className="truncate text-foreground/85">{a.name}{a.mask ? ` ·•${a.mask}` : ""}</span>
                        <span className={"tnum shrink-0 font-medium " + (isDebt ? "text-negative" : "text-foreground")}>
                          {signed >= 0 ? "+" : ""}{money(signed, cur, true)}
                        </span>
                      </li>
                    );
                  })}
                </ul>
              </div>
            )}
          </div>
          {(basis || d.other_currencies?.length) ? <p className="mt-1 text-xs text-muted-foreground">{basis ?? (zh ? "按账户余额计算" : "From account balances")} · {consolidateFx && secondaryCurrencies.length > 0 ? (zh ? `已按参考汇率折合 ${cur}（仅估算，原币种如下）` : `Consolidated estimate in ${cur} via reference FX`) : `${cur}${d.other_currencies?.length ? (zh ? "，不含其他币种" : " only; other currencies excluded") : ""}`}</p> : null}
          {secondaryCurrencies.length > 0 && (
            <div className="mt-2 flex flex-wrap items-center gap-1.5" data-testid="secondary-currencies">
              {secondaryCurrencies.map(([secCur, secCents]) => (
                <button key={secCur} type="button" onClick={() => onTab("money/accounts")}
                  className="tnum inline-flex items-center gap-1.5 rounded-full border border-border/80 bg-card/80 px-2.5 py-1 text-[11.5px] font-medium text-foreground shadow-2xs transition-colors hover:border-[var(--acc)]/40 hover:text-[var(--acc)]">
                  <span className="text-muted-foreground">{secCur}</span>
                  <span>{money(secCents, secCur, true)}</span>
                </button>
              ))}
              <button
                type="button"
                data-testid="fx-consolidate-toggle"
                onClick={() => setConsolidateFx((v) => !v)}
                className={"inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-[11.5px] font-medium transition-colors " + (consolidateFx ? "bg-[var(--acc)] text-white" : "bg-[var(--recessed)] text-foreground/80 hover:bg-[var(--tab-active)] hover:text-[var(--acc)]")}
              >
                <Globe2 className="size-3" aria-hidden="true" />
                {consolidateFx ? (zh ? "分开显示各币种" : "Split currencies") : (zh ? `按参考汇率折合 ${cur}` : `Unify in ${cur}`)}
              </button>
            </div>
          )}
        </>}
        <div className="mt-3 flex items-end justify-between gap-4">
          <div className="min-w-0">
            <p className={"status-hi leading-tight " + (status.tone === "warn" ? "!text-warning" : "")}>{status.word}</p>
            <p className="mt-0.5 text-xs text-muted-foreground" data-testid="bank-timing">{bankTiming(d,banks,zh)}{d.source.kind === "account" && banks.length > 0 && <> · <a className="inline-block py-1 font-medium text-foreground underline underline-offset-4" href="#ledger-banks" onClick={e => { e.preventDefault(); document.getElementById("ledger-banks")?.focus(); }}>{zh ? "查看各家机构" : "View institutions"}</a></>}</p>
          </div>
          {showCurve && <NetChange corner from={inRange[0].net_cents} to={inRange[inRange.length - 1].net_cents} cur={cur} zh={zh} note={rangeLabel(range, zh)} testId="net-change" />}
        </div>
        {!unknown && <BankWallet banks={wallet} cur={cur} zh={zh} onOpen={onInstitution} className="-mx-4 mt-2 sm:mx-auto lg:mt-auto" fill={fill} tight={crowd === 2} />}
        {!unknown && missing.length > 0 && <p className="mt-3 text-sm text-muted-foreground">{zh ? "合计不含：" : "Total excludes: "}{missing.join(zh ? "、" : ", ")}</p>}
        {other && <p className="mt-2 text-sm text-muted-foreground">{zh ? "未分类的账户不计入净资产。" : "Unclassified accounts are excluded from net worth."}</p>}
      </div>

      {/* Right 5 cols on desktop: Sculpted Luminous Blue Pass Card + Upcoming Rhythm */}
      <div className="flex flex-col max-sm:mt-auto lg:col-span-5 lg:justify-between lg:gap-4">
        {!unknown && <div className="pass-card mt-4 flex flex-1 flex-col justify-between px-5 pb-4 pt-4 max-sm:mt-auto sm:mt-6 sm:px-7 sm:pt-6 lg:mt-0" data-testid="pass-card">
          <div>
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0">
                <p className="pass-label flex items-center gap-2 text-[12px] font-medium">{zh ? `${BRAND} 总账` : `${BRAND} ledger`}{d.source.kind === "demo" && <span className="pass-glass rounded-full px-2.5 py-0.5 text-[11px] font-medium text-[var(--acc-deep)]">{zh ? "示例" : "Demo"}</span>}</p>
                <p className="today-roomy mt-1 text-[19px] font-medium leading-tight tracking-[-0.015em] sm:text-[22px]">{zh ? "所有的钱，一屏看清" : "All your money, in one place"}</p>
              </div>
              <button type="button" onClick={() => onTab("money/accounts")} aria-label={zh ? "查看所有账户" : "See all accounts"} className="pass-glass press grid size-9 shrink-0 place-items-center rounded-full shadow-xs"><ArrowUpRight className="size-4" aria-hidden="true" /></button>
            </div>
            <dl className="pass-rule mt-4 grid grid-cols-3 border-t pt-4">{([[zh ? "现金" : "Cash", d.cash.balance_cents, Wallet], [zh ? "资产" : "Assets", assets, TrendingUp], [zh ? "负债" : "Liabilities", debts, CreditCard]] as const).map(([label,cents,Icon], i) =>
              <div key={label} className={"min-w-0 " + (i ? "pass-rule border-l pl-3 sm:pl-4" : "")}><dt className="pass-label flex items-center gap-1 text-[11.5px] sm:text-[12.5px]"><Icon className="size-3.5 shrink-0" aria-hidden="true" />{label}</dt><dd className="figure mt-1.5 whitespace-nowrap text-[18px] leading-none min-[420px]:text-[21px] sm:text-[1.4rem] xl:text-[1.55rem]">{typeof cents === "number" && <span className="sm:hidden" aria-hidden="true"><Short text={tile(cents, cur)} /></span>}<span className={typeof cents === "number" ? "sr-only sm:not-sr-only" : undefined}><Cents text={money(typeof cents === "number" ? cents : null,cur,true)} /></span></dd></div>)}</dl>
          </div>
          {(latest || showCurve) && <div>
            <div className="pass-perf -mx-5 mt-4 sm:-mx-7" aria-hidden="true" />
            <div className="mt-3 flex items-end justify-between gap-3">
              {latest ? <button type="button" data-testid="pass-latest" onClick={() => onTransaction(latest.id, latest.account_id)} className="min-w-0 rounded-lg text-left">
                <span className="pass-label block text-[11.5px]">{zh ? "最近一笔" : "Latest"} · {latest.pending ? (zh ? "待入账" : "pending") : dayLabel(latest.date, d.as_of, zh)}</span>
                <span className="block truncate text-[15px] font-medium sm:text-base">{txnName(latest, zh)}</span>
                <span className="pass-label tnum block truncate text-[11.5px]">{txnAmount(latest, d, zh)}{latestAcct && ` · ${latestAcct}`}</span>
              </button> : <span />}
              {showCurve && <div className="shrink-0">
                <div className="hidden sm:block"><NetWorthSpark onPass points={series} range={range} zh={zh} onOpen={() => setChartOpen(true)} /></div>
                <div className="sm:hidden"><NetWorthSpark onPass mini points={series} range={range} zh={zh} onOpen={() => setChartOpen(true)} /></div>
              </div>}
            </div>
          </div>}
        </div>}

        {!unknown && (nextIn || weekBills.length > 0) && <button type="button" onClick={() => onTab("plan")} data-testid="today-strip"
          className="today-roomy group mt-3 flex items-center justify-between gap-3 rounded-full border border-border/70 bg-card/90 px-4 py-2.5 text-left text-[13px] shadow-[var(--shadow-card)] backdrop-blur-md transition-all hover:border-[var(--acc)]/40 hover:shadow-[var(--shadow-raise)] lg:mt-0">
          {nextIn ? <span className="flex min-w-0 items-center gap-2.5">
            <span className="inline-flex shrink-0 items-center rounded-full bg-emerald-500/12 px-2.5 py-1 text-[11px] font-semibold text-emerald-700 dark:text-emerald-300">
              {zh ? "进账" : "Payday"}
            </span>
            <span className="truncate font-medium">{day(nextIn.date, nextIn.date.slice(0, 4) !== d.as_of.slice(0, 4))}</span>
          </span> : <span />}
          {weekBills.length > 0 && <span className="flex shrink-0 items-center gap-2">
            <span className="inline-flex items-center gap-1 rounded-full bg-amber-500/12 px-2.5 py-1 text-[11px] font-semibold text-amber-700 dark:text-amber-300">
              <span className="tnum">{weekBills.length}</span>
              {zh ? "笔账单" : weekBills.length === 1 ? "bill" : "bills"}
            </span>
            <span className="tnum font-semibold text-foreground">{money(weekBills.reduce((n, b) => n + b.amount_cents, 0), cur, true)}</span>
            <ChevronRight className="size-3.5 text-muted-foreground transition-transform group-hover:translate-x-0.5 group-hover:text-[var(--acc)]" aria-hidden="true" />
          </span>}
        </button>}
      </div>
      {showCurve && <NetWorthDialog open={chartOpen} onOpenChange={setChartOpen} points={series} cur={cur} zh={zh} range={range} onRange={setRange} />}
    </section>
    <div className="grid grid-cols-[minmax(0,1fr)] gap-6 lg:grid-cols-12">
      <section data-testid="home-recent" className="surface rounded-[26px] p-5 sm:p-6 lg:col-span-7"><ListHeading title={zh ? "最近交易" : "Recent transactions"} action={zh ? "所有交易" : "All activity"} go={() => onTab("money/transactions")} />
        <ul>{days.map(([date, txns]) => <li key={date}>
          <h3 className="pt-2 text-xs font-medium text-muted-foreground sm:pb-1 sm:pt-3"><time dateTime={date}>{dayLabel(date, d.as_of, zh)}</time></h3>
          <ul className="divide-y divide-border/60">{txns.map(t => {
          const a = accountMap.get(t.account_id), bank = a && banks.find(i => i.id === bankId(a));
          return <li key={JSON.stringify([t.account_id,t.id])}><button type="button" className={row} onClick={() => onTransaction(t.id, t.account_id)}>
            <MerchantLogo name={txnName(t,zh)} logo={t.logo} size="sm"/><span className="min-w-0 flex-1"><span className="block truncate text-sm font-medium">{txnName(t,zh)}</span>
              <span className="mt-0.5 flex min-w-0 flex-wrap items-center gap-1.5 text-xs text-muted-foreground">
                <AccountBadge name={csv && zh ? "导入账户" : (t.account_name || a?.name)} bankName={bank?.name} bankLogo={bank?.logo} mask={a?.mask} group={a?.group} compact />
                <span className="hidden items-center gap-1 sm:inline-flex"><CategoryIcon category={t.category} /><span>{catName(t.category_name,zh)}</span></span>
              </span></span>
            <span className="max-w-[45%] text-right"><span className={"figure tnum block text-[15px] font-medium " + (t.pending ? "text-foreground/55 underline decoration-dashed decoration-foreground/30 underline-offset-4" : t.amount_cents > 0 ? "text-positive" : "")}>{txnAmount(t,d,zh)}</span>
              <span className="block text-[11px] text-muted-foreground">{t.pending && (zh ? "待入账" : "Pending")}</span></span><ChevronRight aria-hidden="true" className="size-4 shrink-0 text-muted-foreground/60 group-hover:text-foreground" /></button></li>;
        })}</ul></li>)}</ul>{!recent.length && <p className="py-4 text-sm text-muted-foreground">{zh ? "暂无交易记录。" : "No transactions yet."}</p>}
      </section>
      <section id="ledger-banks" tabIndex={-1} aria-label={zh ? "金融机构" : "Institutions"} className="surface scroll-mt-16 rounded-[26px] p-5 outline-none sm:p-6 lg:col-span-5" data-testid="home-institutions"><ListHeading title={csv ? (zh ? "导入账户" : "Imported account") : (zh ? "金融机构" : "Institutions")} action={zh ? "所有账户" : "All accounts"} go={() => onTab("money/accounts")} />
        {held.length > 1 && heldTotal > 0 && <div className="mb-1.5 mt-2 flex h-2.5 gap-0.5 overflow-hidden rounded-full" aria-hidden="true" data-testid="bank-strip">
          {held.map(({ i, cents }) => (
            <span
              key={i.id}
              onMouseEnter={() => setHoveredBank(i.id)}
              onMouseLeave={() => setHoveredBank(null)}
              className="bank-seg h-full cursor-pointer rounded-full transition-opacity duration-150"
              style={{ flexGrow: cents, background: i.color ?? "var(--muted-foreground)", opacity: hoveredBank && hoveredBank !== i.id ? 0.32 : 1 }}
            />
          ))}
        </div>}
        <ul className="divide-y">{banks.map(i => {
          const accounts = d.accounts.filter(a => bankId(a) === i.id);
          const included = accounts.filter(a => a.group !== "other");
          const totals = bankTotals(included);
          const counted = included.filter(hasBalance).length;
          const isLit = hoveredBank === i.id;
          return <li key={i.id}><button type="button" onMouseEnter={() => setHoveredBank(i.id)} onMouseLeave={() => setHoveredBank(null)} className={row + (isLit ? " bg-muted/80" : "")} onClick={() => i.error ? onTab("privacy") : onInstitution(i.id)}>
            <MerchantLogo name={bankName(i.name)} logo={i.logo} size="sm"/><span className="min-w-0 flex-1"><span className="block break-words text-sm font-semibold">{bankName(i.name)}</span>
              <span className="block text-xs text-muted-foreground">{i.error ? (zh ? "连接不可用" : "Connection unavailable") : zh ? accounts.length + " 个账户" : accounts.length + (accounts.length === 1 ? " account" : " accounts")}{counted < included.length && !csv && ` · ${coverageText(counted,included.length,zh)}`}{i.stale && (zh ? " · 上次余额" : " · Last known")}{i.synced_at ? ` · ${zh ? "同步于" : "Synced"} ${new Date(i.synced_at * 1000).toLocaleDateString(zh ? "zh-CN" : "en-US", { month: "short", day: "numeric" })}` : ""}</span></span>
            <span className="text-right">{!(csv && !d.source.balance_known) && totals.size > 0 && !i.error ? [...totals].map(([currency, cents]) => <span className="block" key={currency}><span className="tnum font-medium">{money(cents,currency,true)}</span><small className="block text-xs text-muted-foreground">{currency}{zh ? " 净额" : " net"}</small></span>) : <span aria-label={zh ? "暂无余额" : "Balance unavailable"}>—</span>}</span>
            <ChevronRight aria-hidden="true" className="size-4 shrink-0 text-muted-foreground group-hover:text-foreground" /></button></li>;
        })}</ul>{!banks.length && <p className="py-4 text-sm text-muted-foreground">{zh ? "暂无机构信息。" : "No institutions to show."}</p>}
      </section>
    </div>
  </>;
}
