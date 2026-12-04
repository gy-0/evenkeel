import { bankTotals, coverage, coverageText, hasBalance, missingBalance, txnAmount } from "@/lib/balanceCoverage";
import { EASE_OUT } from "@/lib/motion";
import { BRAND } from "@/brand";
import { useEffect, useMemo, useRef, useState } from "react";
import { Area, AreaChart, YAxis } from "recharts";
import { ChevronRight, Globe } from "lucide-react";
import type { Account, Overview, Txn } from "@/api";
import { PageHeader } from "@/components/AppShell";
import { Notice } from "@/components/ErrorBanner";
import MerchantLogo from "@/components/MerchantLogo";
import AccountBadge from "@/components/AccountBadge";
import { TIER_COLOR, utilTier } from "@/components/UtilizationArc";
import { HoverArrow, Odometer } from "@/components/motion";
import { Button } from "@/components/ui/button";
import { ChartContainer, ChartTooltip, ChartTooltipContent, type ChartConfig } from "@/components/ui/chart";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { useBottomSheet } from "@/components/ui/adaptive-sheet";
import { useSheetSide } from "@/components/Today";
import TxnSheet from "@/components/TxnSheet";
import { morph, sheetEl } from "@/lib/viewTransition";
import { AnimatePresence, motion } from "motion/react";
import Tilt from "react-parallax-tilt";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { catName, day, money } from "@/format";
import { cn } from "@/lib/utils";
import AccountChangeReview from "@/components/AccountChangeReview";
import BalanceHeader from "@/components/BalanceHeader";
import { useLang } from "@/i18n";
import { subtypeZh, txnName } from "@/lib/zh";
import { themeColor } from "@/theme";

const GROUPS = [
  { id: "cash", name: "Cash", zh: "现金", color: "var(--grp-cash, #10b981)" }, { id: "investments", name: "Investments", zh: "投资", color: "var(--grp-inv, #0ea5a8)" },
  { id: "credit", name: "Credit cards", zh: "信用卡", color: "var(--grp-credit, #f59e0b)" }, { id: "loans", name: "Loans", zh: "贷款", color: "var(--grp-loans, #ef4444)" }, { id: "other", name: "Other", zh: "其他", color: "var(--grp-other)" },
] as const;
const isDebt = (a: Account) => a.group === "credit" || a.group === "loans";
const SUBTYPE: Record<string, string> = { ira: "IRA", tfsa: "TFSA", rrsp: "RRSP", "credit card": "Credit card", brokerage: "Brokerage", student: "Student loan", auto: "Auto loan" };
const kindEn = (a: Account) => SUBTYPE[a.subtype ?? ""] ?? (a.subtype ? a.subtype[0].toUpperCase() + a.subtype.slice(1) : a.type);
/** An account's type ("Credit card", "Student loan") in the app's language. */
const kind = (a: Account, zh: boolean) => (zh ? subtypeZh(a.subtype, a.type) : kindEn(a));

type Bank = Overview["institutions"][number];
const noCsvBalance = (d: Overview) => d.source.kind === "csv" && !d.source.balance_known;
const csvNotice = (zh: boolean) => zh ? "导入的 CSV 只有交易记录，没有余额。" : "This CSV includes transactions but no balance.";
function bankStatus(bank: Bank | undefined, zh: boolean) {
  if (!bank) return null;
  if (bank.error) return zh ? "连接不可用，未计入合计" : "Connection unavailable, excluded from totals";
  const when = bank.synced_at ? new Date(bank.synced_at * 1000).toLocaleString(zh ? "zh-CN" : "en-US", { dateStyle: "medium", timeStyle: "short" }) : null;
  return [bank.stale && (zh ? "上次已知余额" : "Last known balances"), when && (zh ? "上次更新：" : "Last updated: ") + when].filter(Boolean).join(" · ");
}


export default function Accounts({ d, onShowTransactions, onSearchTxn, initialOpen, onCloseOpen, initialGroup = "type", focusInstitution }: {
  d: Overview; onShowTransactions: (accountId: string) => void; onSearchTxn?: (q: string) => void; initialOpen?: string | null; onCloseOpen?: () => void;
  initialGroup?: "type" | "institution"; focusInstitution?: string | null;
}) {
  const cur = d.currency;
  const [by, setBy] = useState<"type" | "institution">(initialGroup);
  const [fxTarget, setFxTarget] = useState<string | null>(null);
  const { zh } = useLang();
  const [openId, setOpenId] = useState<string | null>(initialOpen ?? null);
  const open = d.accounts.find(a => a.id === openId) ?? null;
  useEffect(() => {
    if (initialOpen) setOpenId(initialOpen);
  }, [initialOpen]);
  useEffect(() => {
    if (focusInstitution) {
      setBy("institution");
      requestAnimationFrame(() => {
        document.getElementById(`inst-${focusInstitution}`)?.scrollIntoView({ behavior: "smooth", block: "start" });
      });
    }
  }, [focusInstitution]);
  const inst = useMemo(() => Object.fromEntries(d.institutions.map((i) => [i.id, i])), [d.institutions]);
  const instOf = (a: Account) => (a.institution_id ? inst[a.institution_id] : d.institutions.length === 1 ? d.institutions[0] : undefined);
  const c = coverage(d);
  const net = d.net_worth.net_cents;
  const home = d.accounts.filter(hasBalance).filter((a) => a.currency === cur);
  // The balance scale: assets grow from the left, debts from the right, both against the same denominator —
  // total assets. What neither side reaches is the net worth, visible for the first time as the gap in the
  // middle. (Debts stored as positive cents; debt groups are credit and loans.)
  const scaleGroups = GROUPS.map((g) => ({ ...g, name: zh ? g.zh : g.name, cents: home.filter((a) => a.group === g.id).reduce((s, a) => s + a.balance_cents, 0) })).filter((g) => g.cents > 0);
  const assetGroups = scaleGroups.filter((g) => g.id === "cash" || g.id === "investments" || g.id === "other");
  const debtGroups = scaleGroups.filter((g) => g.id === "credit" || g.id === "loans");
  const assetsTotal = assetGroups.reduce((s, g) => s + g.cents, 0);
  const debtsTotal = debtGroups.reduce((s, g) => s + g.cents, 0);
  const scaleDenom = Math.max(assetsTotal, debtsTotal, 1);
  const netPositive = assetsTotal - debtsTotal;
  const synthetic = d.institutions.filter((i) => i.synthetic);
  const missing = d.institutions.filter(bank => bank.error && !bank.duplicate).map(bank => bank.name);
  const unknown = net === null || c.status === "unavailable" || noCsvBalance(d) || ((missing.length > 0 || !!d.source.missing?.length) && !d.accounts.length);

  const sections: {key: string; title: string; bank: Bank | null; accounts: Account[]}[] = by === "type"
    ? GROUPS.map((g) => ({ key: g.id, title: zh ? g.zh : g.name, bank: null, accounts: d.accounts.filter((a) => a.group === g.id) }))
    : d.institutions.filter(i => !i.duplicate).map((i) => ({ key: i.id, title: i.name, bank: i, accounts: d.accounts.filter((a) => instOf(a)?.id === i.id) }));

  if (by === "institution") sections.push({key: "__unassigned", title: zh ? "机构未注明" : "Institution not listed", bank: null, accounts: d.accounts.filter(a => !instOf(a) || instOf(a)?.duplicate)});

  const toggle = (
          <ToggleGroup type="single" size="sm" value={by} onValueChange={(v) => v && setBy(v as "type" | "institution")} className="rounded-full bg-muted p-0.5">
            <ToggleGroupItem value="type" className="h-7 whitespace-nowrap rounded-full px-3 text-xs data-[state=on]:bg-background data-[state=on]:text-foreground data-[state=on]:shadow-xs">{zh ? "按类型" : "By type"}</ToggleGroupItem>
            <ToggleGroupItem value="institution" className="h-7 whitespace-nowrap rounded-full px-3 text-xs data-[state=on]:bg-background data-[state=on]:text-foreground data-[state=on]:shadow-xs">{zh ? "按机构" : "By institution"}</ToggleGroupItem>
          </ToggleGroup>
  );
  return (
    <div>
      <PageHeader title={zh ? "账户" : "Accounts"} description={zh ? `${d.institutions.length} 家机构的 ${d.accounts.length} 个账户` : `${d.accounts.length} accounts at ${d.institutions.length} ${d.institutions.length === 1 ? "institution" : "institutions"}`}
        />
      {synthetic.length > 0 && <div className="mb-4"><Notice>{zh ? `${synthetic.map((i) => i.name).join("、")}：Plaid 沙盒测试银行，里面是 ${BRAND} 生成的演示数据。` : `${synthetic.map((i) => i.name).join(", ")}: Plaid Sandbox test ${synthetic.length === 1 ? "bank" : "banks"} filled with ${BRAND}'s synthetic demo data.`}</Notice></div>}

      {/* A CSV without balances (or a bank that failed before any account loaded) has no net worth to show. */}
      {unknown ? <p className="mb-6 text-sm text-muted-foreground">{noCsvBalance(d) ? csvNotice(zh) : (zh ? "目前没有可计入净资产的余额。" : "No balances count toward net worth yet.")}</p> : <>
      {c.status === "partial" && <p className="mb-2 text-sm text-muted-foreground">{coverageText(c.counted,c.total,zh)}</p>}
      <BalanceHeader id="networth" label={c.status === "partial" ? (zh ? "已知净资产" : "Partial net worth") : (zh ? "净资产" : "Net worth")} cents={net} currency={cur} asOf={d.as_of}
        series={(d.net_worth.daily ?? []).map((p) => ({ date: p.date, cents: p.net_cents }))} />
      <section className="recessed mb-8 p-5">
        <div className="flex items-baseline justify-between gap-4 text-sm">
          <span className="text-muted-foreground">{zh ? "资产" : "Assets"} <b className="tnum ml-1 font-medium text-foreground">{money(d.net_worth.assets_cents, cur)}</b></span>
          <span className="text-muted-foreground">{zh ? "负债" : "Debts"} <b className="tnum ml-1 font-medium text-foreground">{money(d.net_worth.liabilities_cents, cur)}</b></span>
        </div>
        {/* The scale: assets reach right from the left, debts left from the right, both measured against total
            assets. The space neither side covers IS the net worth — thin gap, thin margin, wide gap, solid ground. */}
        <div className="mt-3" data-testid="networth-scale">
          <div className="flex h-2.5 overflow-hidden rounded-full" title={zh ? "全长是全部资产；债务从右端吃掉的部分有多大，剩下没被吃掉的就是净资产" : "The full length is everything you own; debts eat in from the right — what survives uneaten on the left is the net worth"}>
            {/* Debts consume assets from the right end. The asset colours surviving on the left ARE the net
                worth — no arithmetic, just length. Composition is compressed proportionally into the stretch. */}
            {netPositive > 0 && assetGroups.map((g) => (
              <div key={g.id} className="h-full first:rounded-l-full" style={{ width: `${(g.cents / Math.max(assetsTotal, 1)) * (netPositive / Math.max(assetsTotal, 1)) * 100}%`, background: g.color }} title={`${g.name} ${money(g.cents, cur)}`} />
            ))}
            {debtGroups.map((g, i) => (
              <div key={g.id} className={cn("h-full", i === debtGroups.length - 1 && "rounded-r-full")} style={{ width: `${Math.min(g.cents / Math.max(assetsTotal, 1), 1) * 100}%`, background: g.color }} title={`${g.name} ${money(g.cents, cur)}`} />
            ))}
          </div>
          <div className="relative mt-2 flex text-[11px] leading-tight text-muted-foreground" style={{ height: "2.8em" }}>
            {/* The label hangs exactly where the debts stop eating — the boundary IS the net worth. */}
            <span className="absolute top-0 h-2 w-px bg-foreground/40" style={{ left: `calc(${Math.max(netPositive / Math.max(assetsTotal, 1), 0) * 100}% - 0.5px)` }} aria-hidden="true" />
            {/* anchored along its own width as far as the marker is along the bar, so near either end it stays inside the card */}
            <span className="obsidian-pill absolute top-2 tnum whitespace-nowrap px-2.5 py-0.5 text-[11px] font-medium" style={{ left: `${Math.max(netPositive / Math.max(assetsTotal, 1), 0) * 100}%`, transform: `translateX(-${Math.min(Math.max(netPositive / Math.max(assetsTotal, 1), 0), 1) * 100}%)` }} data-testid="networth-gap">
              {netPositive >= 0 ? (zh ? `净资产 ${money(netPositive, cur)}` : `Net worth ${money(netPositive, cur)}`) : (zh ? `资不抵债 ${money(netPositive, cur)}` : `Underwater ${money(netPositive, cur)}`)}
            </span>
          </div>
        </div>
        <div className="mt-3 flex flex-wrap gap-x-5 gap-y-1.5 text-xs text-muted-foreground">
          {[...assetGroups, ...debtGroups].map((g) => (
            <span key={g.id} className="flex items-center gap-1.5 whitespace-nowrap"><span className="size-2 rounded-full" style={{ background: g.color }} />{g.name}<span className="tnum font-medium text-foreground">{money(g.cents, cur)}</span><span>{Math.round((g.cents / scaleDenom) * 100)}%</span></span>
          ))}
        </div>
        {/* A reference currency matters to people who live across currencies; everyone else never sees this row. */}
        {d.review?.fx_per_usd && (fxTarget || zh || (d.other_currencies?.length ?? 0) > 0) && (
          <div className="mt-5 flex flex-wrap items-center justify-between gap-3 border-t pt-4 text-xs">
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="flex items-center gap-1 text-muted-foreground"><Globe className="size-3.5" />{zh ? "参考币种：" : "Reference view:"}</span>
              {[null, "USD", "CAD", "CNY"].filter((c, idx, arr) => c !== cur && arr.indexOf(c) === idx).map((c) => (
                <button key={c ?? "orig"} type="button" onClick={() => setFxTarget(c)}
                  className={cn("h-6 shrink-0 whitespace-nowrap rounded-full px-2.5 font-medium transition-colors",
                    fxTarget === c ? "bg-[var(--tab-active)] text-[var(--acc)]" : "border bg-background text-muted-foreground hover:text-foreground")}>
                  {c ?? (zh ? `仅 ${cur}` : `${cur} only`)}
                </button>
              ))}
            </div>
            {fxTarget && (() => {
              const rates = d.review!.fx_per_usd!;
              const toTarget = (cents: number, from: string) => {
                const rFrom = rates[from]; const rTo = rates[fxTarget];
                if (!rFrom || !rTo) return null;
                return Math.round((cents / rFrom) * rTo);
              };
              let combined = 0, skipped = 0;
              for (const a of d.accounts) {
                if (a.group === "other") continue;
                if (!hasBalance(a)) { skipped++; continue; }
                const conv = toTarget(isDebt(a) ? -a.balance_cents : a.balance_cents, a.currency);
                if (conv === null) skipped += 1; else combined += conv;
              }
              if (skipped >= d.accounts.filter(a => a.group !== "other").length) return <p>{zh ? "暂无可换算的余额" : "No balances to convert"}</p>;
              const formatted = money(combined, fxTarget);
              return (
                <p className="tnum text-muted-foreground">
                  {zh
                    ? <>估算合计：<b className="text-foreground">约 {formatted} {fxTarget}</b> · 按参考汇率{skipped ? `（${skipped} 个账户无法换算）` : ""}</>
                    : <>Estimated total: <b className="text-foreground">~{formatted} {fxTarget}</b> · indicative reference rate{skipped ? ` (${skipped} unmapped)` : ""}</>}
                </p>
              );
            })()}
          </div>
        )}
        {missing.length > 0 && <p className="mt-3 text-sm text-muted-foreground">{zh ? "合计不含：" : "Totals exclude: "}{missing.join(zh ? "、" : ", ")}</p>}
      </section></>}

      <div className="mb-3 flex items-center justify-between"><h2 className="type-h2">{zh ? "账户" : "Accounts"}</h2>{toggle}</div>
      <div className="space-y-6">
        {sections.filter((s) => s.accounts.length || s.bank?.error || s.bank?.stale).map((s) => {
          const status = bankStatus(s.bank ?? undefined, zh);
          return (
            <section key={s.key} id={by === "institution" ? `inst-${s.key}` : undefined} className="scroll-mt-20">
              <div className="mb-2 flex flex-wrap items-center justify-between gap-2 px-1">
                <h2 className="type-h3 flex items-center gap-2.5">
                  {s.bank && <span data-vt="logo" className="inline-flex shrink-0"><MerchantLogo name={s.bank.name} logo={s.bank.logo} size="sm" /></span>}
                  <span data-vt="title">{s.title}</span><span className="font-normal text-muted-foreground">{s.accounts.length}</span>
                </h2>
                {!noCsvBalance(d) && !s.bank?.error && <div className="tnum flex flex-wrap gap-x-3 text-sm font-medium">{[...bankTotals(s.accounts)].map(([currency, cents]) => <span key={currency}>{money(cents, currency, true)}</span>)}</div>}
              </div>
              {!noCsvBalance(d) && !s.bank?.error && s.accounts.some(a => !hasBalance(a)) && <p className="mb-2 px-1 text-xs text-muted-foreground">{coverageText(s.accounts.filter(hasBalance).length,s.accounts.length,zh)}</p>}
              {status && <p className="mb-2 px-1 text-xs text-muted-foreground">{status}</p>}
              {s.accounts.length > 0 && <ul className="grid grid-cols-1 gap-3.5 md:grid-cols-2">
                {s.accounts.map((a) => (
                  <li key={a.id}>
                    <AccountRow a={a} d={d} zh={zh} institution={instOf(a)} showInstitution={by === "type"} onOpen={() => setOpenId(a.id)} />
                  </li>
                ))}
              </ul>}
            </section>
          );
        })}
      </div>

      <AccountChangeReview d={d} zh={zh} />

      <AccountSheet key={open?.id} a={open} d={d} zh={zh} institution={open ? instOf(open) : undefined} onClose={() => { setOpenId(null); onCloseOpen?.(); }}
        onShowTransactions={(id) => { setOpenId(null); onCloseOpen?.(); onShowTransactions(id); }} onSearch={onSearchTxn} />
    </div>
  );
}

function seriesOf(d: Overview, a: Account, days: number) {
  const s = d.balances?.series?.[a.id] ?? [];
  const ds = d.balances?.days ?? [];
  const n = Math.min(days, s.length);
  return s.slice(-n).map((v, i) => ({ date: ds[ds.length - n + i], value: v }));
}

function Sparkline({ points, up }: { points: number[]; up: boolean }) {
  // A flat line (a savings balance or a loan that hasn't moved) says nothing; leave the space quiet.
  if (points.length < 2 || Math.max(...points) - Math.min(...points) < Math.max(100, Math.abs(points[0]) * 0.002)) return <span className="hidden w-24 sm:block" />;
  const min = Math.min(...points), max = Math.max(...points), span = max - min || 1, w = 96, h = 28;
  const path = points.map((v, i) => `${i ? "L" : "M"}${((i / (points.length - 1)) * w).toFixed(1)},${(h - 2 - ((v - min) / span) * (h - 4)).toFixed(1)}`).join(" ");
  return (
    <svg viewBox={`0 0 ${w} ${h}`} className="hidden h-7 w-24 sm:block" aria-hidden="true">
      <path d={path} fill="none" stroke={up ? themeColor("--acc", "#4A84E8") : themeColor("--ink-3", "#A3ACB9")} strokeWidth="1.5" strokeLinejoin="round" strokeLinecap="round" />
    </svg>
  );
}

function AccountRow({ a, d, zh, institution, showInstitution, onOpen }: { a: Account; d: Overview; zh: boolean; institution?: Overview["institutions"][number]; showInstitution: boolean; onOpen: () => void }) {
  const pts = seriesOf(d, a, 90).map((p) => p.value);
  const debt = isDebt(a);
  const month = seriesOf(d, a, 31);
  const change = month.length > 1 ? month[month.length - 1].value - month[0].value : 0;
  const status = showInstitution ? bankStatus(institution, zh) : null;
  const good = debt ? change < 0 : change > 0;
  return (
    <Tilt
      tiltMaxAngleX={6}
      tiltMaxAngleY={6}
      perspective={950}
      glareEnable
      glareMaxOpacity={0.18}
      glarePosition="all"
      glareBorderRadius="24px"
      scale={1.012}
      transitionSpeed={450}
      className="h-full rounded-[24px]"
    >
    <button onClick={onOpen} className="surface press group flex h-full w-full flex-col justify-between gap-4 rounded-[24px] p-5 text-left transition-shadow duration-200 hover:shadow-[var(--shadow-raise)]">
      <div className="flex items-start justify-between gap-3">
        <div className="flex min-w-0 items-center gap-3">
          <MerchantLogo name={institution?.name ?? a.name} logo={institution?.logo} size="md" className="shrink-0 ring-1 ring-border/50" />
          <div className="min-w-0">
            <p className="truncate text-[15px] font-semibold tracking-[-0.015em]">{a.name}</p>
            <div className="mt-1 flex flex-wrap items-center gap-1.5">
              <AccountBadge name={showInstitution && institution ? institution.name : kind(a, zh)} bankName={institution?.name} bankLogo={institution?.logo} mask={a.mask} group={a.group} compact />
              {a.currency && a.currency !== d.currency && <span className="rounded-full bg-[var(--recessed)] px-2 py-0.5 text-[10.5px] font-medium text-muted-foreground">{a.currency}</span>}
            </div>
            {status && <p className="mt-1 text-xs text-muted-foreground">{status}</p>}
          </div>
        </div>
        <ChevronRight className="size-4 shrink-0 text-muted-foreground/50 transition-transform duration-200 group-hover:translate-x-0.5 group-hover:text-[var(--acc)]" />
      </div>

      {!hasBalance(a) && !noCsvBalance(d) && <span className="text-xs text-muted-foreground">{missingBalance(a,zh)}</span>}
      {hasBalance(a) && !noCsvBalance(d) && (
        <div className="flex items-end justify-between gap-4 border-t border-border/50 pt-3.5">
          <div>
            <p className="figure tnum text-[26px] leading-none">{money(debt ? -a.balance_cents : a.balance_cents, a.currency, true)}</p>
            {change !== 0 && <p className={cn("tnum mt-1 text-xs", good ? "text-positive" : "text-muted-foreground")}>{change > 0 ? "+" : "−"}{money(Math.abs(change), a.currency)} {zh ? "近 30 天" : "30d"}</p>}
          </div>
          {a.group === "credit" && a.limit_cents && a.limit_cents > 0 ? (
            <div className="w-28 shrink-0 text-right">
              <span className="tnum block text-[11px] font-medium text-muted-foreground">
                {Math.round((a.balance_cents / a.limit_cents) * 100)}% {zh ? "已用" : "used"}
              </span>
              <span className="mt-1 block h-2 w-full overflow-hidden rounded-full bg-muted" role="img"
                aria-label={zh ? `额度使用 ${Math.round((a.balance_cents / a.limit_cents) * 100)}%` : `${Math.round((a.balance_cents / a.limit_cents) * 100)}% of the limit used`}>
                <span className="block h-full rounded-full" style={{ width: `${Math.min(100, (a.balance_cents / a.limit_cents) * 100)}%`, backgroundColor: TIER_COLOR[utilTier(a.balance_cents / a.limit_cents)] }} />
              </span>
            </div>
          ) : (
            <Sparkline points={debt ? pts.map((v) => -v) : pts} up={debt ? pts[pts.length - 1] <= pts[0] : pts[pts.length - 1] >= pts[0]} />
          )}
        </div>
      )}
    </button>
    </Tilt>
  );
}

const RANGES = [["1M", 31], ["3M", 92], ["6M", 183], ["1Y", 366]] as const;

function AccountSheet({ a, d, zh, institution, onClose, onShowTransactions, onSearch }: {
  a: Account | null; d: Overview; zh: boolean; institution?: Overview["institutions"][number]; onClose: () => void; onShowTransactions: (id: string) => void; onSearch?: (q: string) => void;
}) {
  const [range, setRange] = useState<string>("3M");
  // The tooltip arms only after the pointer actually moves over the chart — opening the sheet
  // often lands the click point inside the sparkline, which used to pop the tooltip over the balance figure.
  const [armed, setArmed] = useState(false);
  useEffect(() => { setArmed(false); }, [a?.id]);
  const [txn, setTxn] = useState<Txn | null>(null);
  // The row that was opened: the details grow out of it and shrink back into it.
  const rowEl = useRef<HTMLElement | null>(null);
  // On a phone the account comes up as a bottom drawer; on desktop it floats centred in the viewport.
  const isMobile = useSheetSide() === "bottom";
  const BS = useBottomSheet(isMobile);
  if (!a) return isMobile
    ? <BS.Root open={false} onOpenChange={() => onClose()}><BS.Content side="bottom" /></BS.Root>
    : <Dialog open={false} onOpenChange={() => onClose()}><DialogContent className="hidden" /></Dialog>;
  const balanceKnown = hasBalance(a) && !noCsvBalance(d);
  const status = bankStatus(institution, zh);
  const debt = isDebt(a);
  const days = RANGES.find(([k]) => k === range)?.[1] ?? 92;
  const pts = seriesOf(d, a, days);
  const first = pts[0]?.value ?? a.balance_cents;
  const change = balanceKnown && first !== null ? a.balance_cents - first : 0;
  const config = { value: { label: zh ? "余额" : "Balance", color: debt ? themeColor("--warning", "#f59e0b") : themeColor("--acc", "#4A84E8") } } satisfies ChartConfig;
  const txns = d.transactions.filter((t) => t.account_id === a.id).slice(0, 12);
  // "Credit used" only means something on a credit card; a chequing account's overdraft line is not a credit limit.
  const used = balanceKnown && a.group === "credit" && a.limit_cents ? Math.min(100, (a.balance_cents / a.limit_cents) * 100) : null;
  const od = a.overdraft_cents ?? null;
  const L = (en: string, cn: string) => (zh ? cn : en);
  const info: [string, string][] = [
    [L("Institution", "机构"), institution?.name ?? "—"], [L("Type", "类型"), kind(a, zh)], [L("Account", "账号"), a.mask ? `•• ${a.mask}` : "—"], [L("Currency", "币种"), a.currency ?? L("Unknown", "未知")],
    ...(status ? [[L("Bank update", "银行更新"), status] as [string, string]] : []),
    // when the bank counts the overdraft line as "available", show the account's own money, and the overdraft apart
    ...(balanceKnown && a.available_cents !== null ? [[L("Available", "可用"), money(od ? Math.min(a.available_cents, a.balance_cents) : a.available_cents, a.currency, true)] as [string, string]] : []),
    ...(balanceKnown && od ? [[L("Overdraft protection", "透支保护"), L(`Up to ${money(od, a.currency)} · borrowed, not counted as cash`, `最多 ${money(od, a.currency)} · 这是借来的钱，不算现金`)] as [string, string]] : []),
    ...(balanceKnown && a.group === "credit" && a.limit_cents ? [[L("Credit limit", "信用额度"), money(a.limit_cents, a.currency)] as [string, string]] : []),
    ...(balanceKnown && a.apr ? [[L("APR", "年利率"), `${a.apr.toFixed(2)}%`] as [string, string], [L("Rough yearly cost", "一年利息约"), money(Math.abs(a.balance_cents) * a.apr / 100, a.currency)] as [string, string]] : []),
    ...(balanceKnown && a.apy ? [[L("APY", "年化收益率"), `${a.apy.toFixed(2)}%`] as [string, string], [L("Rough yearly yield", "一年收益约"), money(Math.max(0, a.balance_cents) * a.apy / 100, a.currency)] as [string, string]] : []),
  ];
  const rangeText = zh
    ? (range === "1Y" ? "过去一年" : `过去 ${range.replace("M", "")} 个月`)
    : (range === "1Y" ? "the past year" : `the past ${range.replace("M", " month").replace("1 month", "month")}${range === "1M" ? "" : "s"}`);
  const headerInner = (
    <div className="flex items-center gap-3.5">
      <MerchantLogo name={institution?.name ?? a.name} logo={institution?.logo} size="lg" className="ring-2 ring-white/90 shadow-sm" />
      <div className="min-w-0">
        {isMobile ? (
          <>
            <BS.Title className="truncate text-lg">{a.name}</BS.Title>
            <BS.Description>{institution?.name ?? ""}{institution ? " · " : ""}{kind(a, zh)}{a.mask ? ` •• ${a.mask}` : ""}</BS.Description>
          </>
        ) : (
          <>
            <DialogTitle className="truncate text-xl font-medium tracking-[-0.02em] text-[var(--pass-ink)]">{a.name}</DialogTitle>
            <DialogDescription className="text-[13px] text-[var(--pass-ink)]/75">{institution?.name ?? ""}{institution ? " · " : ""}{kind(a, zh)}{a.mask ? ` •• ${a.mask}` : ""}</DialogDescription>
          </>
        )}
      </div>
    </div>
  );
  const bodyInner = (
    <div className="space-y-8 px-6 py-6 sm:px-7">
          {!balanceKnown ? <p className="text-sm text-muted-foreground">{noCsvBalance(d) ? csvNotice(zh) : missingBalance(a,zh)}</p> : <div className="space-y-5">
            <div className="min-w-0">
              <p className="text-sm text-muted-foreground">{debt ? L("Balance owed", "欠款") : L("Balance", "余额")}</p>
              <p className="hero-metric mt-1.5"><Odometer key={a.id} value={money(a.balance_cents, a.currency, true)} /></p>
              {pts.length > 1 && (
                <p className={cn("tnum mt-2 text-sm", (debt ? change < 0 : change > 0) ? "text-positive" : "text-muted-foreground")}>
                  {zh ? `${rangeText}${change >= 0 ? "增加" : "减少"}了 ${money(Math.abs(change), a.currency)}` : `${change >= 0 ? "+" : "−"}${money(Math.abs(change), a.currency)} over ${rangeText}`}
                </p>
              )}
            </div>
            {pts.length > 1 && (
              <div>
                <AnimatePresence mode="wait" initial={false}>
                <motion.div key={range} initial={{ opacity: 0, filter: "blur(2px)" }} animate={{ opacity: 1, filter: "blur(0px)" }} exit={{ opacity: 0, filter: "blur(2px)" }}
                  transition={{ duration: 0.18, ease: EASE_OUT }}>
                <div className="feather-x" onPointerMove={() => { if (!armed) setArmed(true); }}>
                  <ChartContainer config={config} className="aspect-auto h-20 w-full">
                  <AreaChart data={pts} margin={{ top: 4, right: 2, bottom: 2, left: 2 }}>
                    <defs><linearGradient id="acct-fill" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stopColor="var(--color-value)" stopOpacity={0.18} /><stop offset="100%" stopColor="var(--color-value)" stopOpacity={0} /></linearGradient></defs>
                    <YAxis hide domain={["auto", "auto"]} />
                    <ChartTooltip cursor={{ strokeDasharray: "3 3" }} active={armed} content={<ChartTooltipContent hideIndicator labelFormatter={(_, p) => day(p?.[0]?.payload?.date)}
                      formatter={(v) => <span className="tnum font-medium">{money(Number(v), a.currency, true)}</span>} />} />
                    <Area dataKey="value" type="monotone" stroke="var(--color-value)" strokeWidth={1.5} fill="url(#acct-fill)" isAnimationActive={false} />
                  </AreaChart>
                </ChartContainer>
                  </div>
                </motion.div>
                </AnimatePresence>
                <ToggleGroup type="single" size="sm" value={range} onValueChange={(v) => v && setRange(v)} className="seg mt-2 w-full justify-between">
                  {RANGES.map(([k]) => <ToggleGroupItem key={k} value={k} className="h-7 flex-1 whitespace-nowrap rounded-full px-0 text-[12px]">{zh ? (k === "1Y" ? "1年" : `${k.replace("M", "")}个月`) : k}</ToggleGroupItem>)}
                </ToggleGroup>
              </div>
            )}
          </div>}
          {balanceKnown && used !== null && (
            <div>
              <div className="flex justify-between text-sm"><span className="text-muted-foreground">{L("Credit used", "已用额度")}</span><span className="tnum font-medium">{zh ? `${money(a.limit_cents!, a.currency)} 的 ${Math.round(used)}%` : `${Math.round(used)}% of ${money(a.limit_cents!, a.currency)}`}</span></div>
              <div className="mt-2 h-2 overflow-hidden rounded-full bg-muted"><div className={cn("h-full rounded-full", used >= 30 ? "bg-warning" : "bg-foreground")} style={{ width: `${used}%` }} /></div>
              <p className="mt-1.5 text-xs text-muted-foreground">{L("Keeping cards under 30% of the limit helps your credit score.", "信用卡用量保持在额度的 30% 以下，对信用分有帮助。")}</p>
            </div>
          )}
          <div>
            <dl className="grid grid-cols-2 gap-x-6 gap-y-4 rounded-xl bg-muted/50 p-4 text-sm">
              {info.map(([k, v]) => <div key={k}><dt className="text-xs text-muted-foreground">{k}</dt><dd className="tnum mt-0.5 font-medium">{v}</dd></div>)}
            </dl>
            {balanceKnown && (a.apr || a.apy) && <p className="mt-2 text-xs leading-relaxed text-muted-foreground">{L("Yearly cost or yield is a simple estimate from today's balance and rate, before compounding, fees, payments or rate changes.", "一年的利息或收益按今天的余额和利率简单估算，没算复利、手续费、还款或利率变化。")}</p>}
          </div>
          <div>
            <div className="mb-2 flex items-center justify-between">
              <h3 className="type-h3">{L("Recent transactions", "最近交易")}</h3>
              {txns.length > 0 && <Button variant="ghost" size="sm" className="text-accent-foreground" onClick={() => onShowTransactions(a.id)}>{L("View all", "查看全部")} <HoverArrow /></Button>}
            </div>
            {txns.length === 0 ? <p className="text-sm text-muted-foreground">{zh ? `这个账户没有交易记录${a.group === "investments" ? "，它的价值随市场涨跌" : ""}。` : `No transactions on this account${a.group === "investments" ? "; its value moves with the market" : ""}.`}</p> : (
              <ul className="divide-y">
                {txns.map((t) => (
                  <li key={t.id}>
                    <button type="button" onClick={(e) => { const row = e.currentTarget; rowEl.current = row; morph(row, () => setTxn(t), sheetEl, "open"); }} aria-label={zh ? `打开 ${txnName(t, zh)} 的交易详情` : `Open transaction details for ${txnName(t, zh)}`}
                      className="press -mx-2 flex w-[calc(100%+1rem)] items-center gap-3 rounded-xl px-2 py-2.5 text-left transition-colors hover:bg-muted/50">
                    <span data-vt="logo" className="inline-flex shrink-0"><MerchantLogo name={t.display_name || t.merchant || t.name} logo={t.logo} size="sm" /></span>
                    <div className="min-w-0 flex-1"><p className="truncate text-sm font-medium"><span data-vt="title">{txnName(t, zh)}</span></p><p className="text-xs text-muted-foreground">{day(t.date, false)} · {catName(t.category_name, zh)}</p></div>
                    <span data-vt="amount" className={cn("tnum text-sm font-medium", t.amount_cents > 0 && t.category !== "TRANSFER_IN" && t.category !== "TRANSFER_OUT" && t.subcategory !== "LOAN_PAYMENTS_CREDIT_CARD_PAYMENT" && "text-positive")}>{txnAmount(t,d,zh)}</span>
                    <ChevronRight className="size-4 shrink-0 text-muted-foreground/50" aria-hidden="true" />
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </div>
    </div>
  );
  return (
    <>
    {isMobile ? (
      <BS.Root open onOpenChange={(o) => !o && onClose()}>
        <BS.Content side="bottom" className="w-full gap-0 overflow-y-auto p-0">
          <BS.Header className="border-b px-6 py-5">{headerInner}</BS.Header>
          {bodyInner}
        </BS.Content>
      </BS.Root>
    ) : (
      <Dialog open onOpenChange={(o) => !o && onClose()}>
        <DialogContent className="max-h-[86dvh] gap-0 overflow-y-auto rounded-[28px] border border-white/80 bg-card/98 p-0 shadow-[var(--shadow-float)] backdrop-blur-2xl sm:max-w-2xl">
          <DialogHeader className="move-atmo-head px-7 py-6 text-left">{headerInner}</DialogHeader>
          {bodyInner}
        </DialogContent>
      </Dialog>
    )}
    <TxnSheet t={txn} d={d} onClose={() => morph(sheetEl(), () => setTxn(null), () => rowEl.current?.isConnected ? rowEl.current : null, "close")} onSignUp={() => setTxn(null)}
      onSearch={(q) => { setTxn(null); if (onSearch) { onClose(); onSearch(q); } }} />
    </>
  );
}
