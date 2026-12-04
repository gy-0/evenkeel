import { useEffect, useRef, useState } from "react";
import { ArrowRight, ChevronDown, Download, FileArchive } from "lucide-react";
import { downloadApiFile, getJson, postJson, type ApiError, type Overview } from "@/api";
import { Button } from "@/components/ui/button";
import { track } from "@/analytics";
import { CATEGORY_LABELS, catName, day, money, month } from "@/format";
import { useLang } from "@/i18n";
import StatementCheck from "@/components/StatementCheck";
import CloseUpgradeChoice from "@/components/CloseUpgradeChoice";
import SwipeReviewDeck, { type ReviewCardItem } from "@/components/SwipeReviewDeck";
import AccountBadge from "@/components/AccountBadge";
import { cn } from "@/lib/utils";

type CurrencyBook = {
  currency: string;
  posted_count: number;
  pending_count: number;
  posted_in_cents: number;
  posted_out_cents: number;
  income_cents: number;
  spend_cents: number;
  other_in_cents: number;
  unclassified_out_cents: number;
  transfer_in_cents: number;
  transfer_out_cents: number;
  card_payment_in_cents: number;
  card_payment_out_cents: number;
  pending_in_cents: number;
  pending_out_cents: number;
  confirmed_income_cents?: number;
  confirmed_spend_cents?: number;
};
type Entry = {
  date: string;
  institution: string;
  account: string;
  description: string;
  currency: string | null;
  amount_cents: number | null;
  bucket: string;
  category?: string | null;
  filing_ref?: string;
  filing?: string | null;
  row_source: "demo_sample" | "member_sandbox" | "member_bank";
};
type Close = {
  month: string;
  source: "member" | "demo";
  available_months: string[];
  prior_untouched?: string;
  period_state?: "month_to_date" | "future" | "past";
  as_of?: string;
  currencies: CurrencyBook[];
  assets?: {
    rows: {
      currency: string;
      accounts: number;
      assets_open_cents: number;
      assets_close_cents: number;
      assets_net_cents: number;
      debt_open_cents: number;
      debt_close_cents: number;
      debt_net_cents: number;
      posted_net_cents: number;
      residual_cents: number;
      partial: boolean;
      items?: {
        name: string;
        owes: boolean;
        open_cents: number;
        close_cents: number;
        net_cents: number;
        entries_cents: number;
        unexplained_cents: number;
        has_entries?: boolean;
      }[];
    }[];
  } | null;
  rows: Entry[];
  coverage: {
    first_date: string | null;
    last_date: string | null;
    syncing: boolean;
    truncated: boolean;
    possible_overlap_banks?: string[];
    stale_banks: string[];
    missing_banks: string[];
    excluded_count: number;
    undated_count: number;
    history_days: number | null;
  };
};
const exceptionNames: Record<string, [string, string]> = {
  pending: ["Awaiting posting", "待入账"],
  other_in: ["Other money in", "其他入账"],
  unclassified_out: ["Unclassified outflow", "未归类出账"],
  excluded: ["Excluded from totals", "未计入合计"],
};

const bucketNames: Record<string, [string, string]> = {
  ...exceptionNames,
  income: ["Income", "收入"],
  spend: ["Spending", "开支"],
  transfer_in: ["Transfers in", "转入"],
  transfer_out: ["Transfers out", "转出"],
  card_payment_in: ["Card settlements in", "还款入账"],
  card_payment_out: ["Card settlements out", "还款出账"],
};

type PeriodControl = {period: string; onPeriod: (value: string) => void; step: number; onStep: (step: number) => void};
export default function MonthlyCloseStudio({ d, period, onPeriod, step, onStep, onLedger }: PeriodControl & { d: Overview; onLedger?: (month?: string) => void }) {
  const { L } = useLang();
  const section = useRef<HTMLElement>(null);
  useEffect(() => {
    if (window.location.hash === "#close") section.current?.scrollIntoView({ block: "start" });
  }, []);
  return (
    <section
      ref={section}
      id="close"
      data-testid="monthly-close"
      aria-labelledby="close-title"
      className="surface scroll-mt-20 overflow-hidden"
    >
      <div className="flex flex-wrap items-center justify-between gap-3 px-5 pt-5 sm:px-7 sm:pt-6">
        <div>
          <h2 id="close-title" className="text-[19px] font-semibold tracking-[-0.02em]">
            {L("Monthly close", "跨行月结")}
          </h2>
          <p className="mt-0.5 text-[13px] text-muted-foreground">
            {L("Review income, spending, and transfers cleanly.", "收支、转账与待入账一目了然。")}
          </p>
        </div>
      </div>
      {d.source.kind === "csv" ? (
        <div className="border-t p-5 sm:px-7">
          <h3 className="font-semibold">{L("Use the imported ledger", "核对导入的流水")}</h3>
          <p className="my-3 text-sm text-muted-foreground">
            {L(
              "The close package is for linked accounts. For this import, filter Transactions to the dates you need and choose Export CSV.",
              "月结包适用于已连接的账户。请在交易流水中按日期筛选这次导入的记录，再选择「导出 CSV」。",
            )}
          </p>
          {onLedger && (
            <Button variant="outline" onClick={() => onLedger()}>
              {L("Open transactions", "打开交易流水")} <ArrowRight />
            </Button>
          )}
        </div>
      ) : (
        <CloseBook onLedger={onLedger} d={d} period={period} onPeriod={onPeriod} step={step} onStep={onStep} />
      )}
    </section>
  );
}

function CloseBook({ d, period: ym, onPeriod: setYm, step, onStep: setStep, onLedger }: { d: Overview; onLedger?: (month: string) => void } & PeriodControl) {
  const { L } = useLang();
  const demo = d.source.kind === "demo",
    persona = d.source.persona?.id;
  // One selected month drives the worksheet, trend figures, and download.
  const [book, setBook] = useState<Close | null>(null);
  const opened = useRef(false);
  useEffect(() => {
    if (book && !opened.current) {
      opened.current = true;
      track(demo ? "sample_open" : "member_close_open");
    }
  }, [book, demo]);
  const [months, setMonths] = useState([ym]);
  const [failed, setFailed] = useState(false),
    [retry, setRetry] = useState(0);
  const [reviewMode, setReviewMode] = useState<"deck" | "list">("deck");
  const stepNav = useRef<HTMLElement>(null);
  const advance = (next: number) => {
    setStep(next);
    stepNav.current?.querySelectorAll("button")[next]?.focus();
  };
  useEffect(() => {
    let active = true;
    setFailed(false);
    setBook(null);
    async function read() {
      if (demo && !persona) throw Error();
      const data = demo
        ? await postJson<Close>("/api/month-close", { persona_id: persona, month: ym })
        : await getJson<Close>("/api/me/month-close?month=" + ym);
      if (!data || data.month !== ym || data.source !== (demo ? "demo" : "member")) throw Error();
      if (active) {
        setBook(data);
        setMonths([...new Set([...data.available_months, ym])].sort().reverse());
      }
    }
    void read().catch(() => {
      if (active) setFailed(true);
    });
    return () => {
      active = false;
    };
  }, [demo, persona, ym, retry, d]);
  const labels = [L("Check totals", "核对收支"), L("Review entries", "复核明细"), L("Export", "导出归档")];
  const queue = book?.rows.filter((r) => !r.filing && Object.prototype.hasOwnProperty.call(exceptionNames, r.bucket)) ?? [];
  const reviewCards = book?.rows.filter((r) => !r.filing && (r.bucket === "income" || Object.prototype.hasOwnProperty.call(exceptionNames, r.bucket))) ?? [];
  return (
    <>
      <div className="flex flex-wrap items-center justify-between gap-3 px-5 py-4 sm:px-7">
        <nav ref={stepNav} className="inline-flex max-w-full flex-wrap items-center gap-0.5 rounded-2xl bg-[var(--recessed)] p-1 sm:rounded-full" aria-label={L("Close steps", "对账步骤")}>
          {labels.map((label, i) => (
            <button
              key={i}
              type="button"
              aria-current={i === step ? "step" : undefined}
              onClick={() => setStep(i)}
              className={cn(
                "flex items-center gap-1 whitespace-nowrap rounded-full px-2.5 py-1.5 text-[12px] font-medium transition-colors motion-reduce:transition-none sm:gap-1.5 sm:px-3.5 sm:text-[12.5px]",
                i === step
                  ? "bg-card text-foreground shadow-xs ring-1 ring-black/5 dark:ring-white/10"
                  : "text-muted-foreground hover:text-foreground",
              )}
            >
              <span className="tnum text-[11px] opacity-65" aria-hidden="true">{i + 1}.</span>
              {label}
            </button>
          ))}
        </nav>

        <div className="flex items-center gap-2.5">
          <label className="inline-flex items-center gap-2 text-xs text-muted-foreground">
            <span className="sr-only">{L("Close month", "对账月份")}</span>
            <select
              className="h-9 rounded-full border border-border/80 bg-card px-3.5 text-[13px] font-medium text-foreground focus:border-[var(--acc)] focus:outline-none"
              value={ym}
              onChange={(e) => {
                setYm(e.target.value);
                setBook(null);
              }}
            >
              {months.map((m) => (
                <option key={m} value={m}>
                  {month(m, false)}
                </option>
              ))}
            </select>
          </label>
          <span className="hidden rounded-full bg-[var(--recessed)] px-2.5 py-1 text-[11.5px] text-muted-foreground sm:inline-flex">
            {demo ? L("Sample", "示例") : L("Live banks", "真实银行")}
          </span>
        </div>
      </div>
      {book?.prior_untouched && book.prior_untouched !== ym && (
        <p className="border-t border-border/60 bg-[var(--acc-soft)]/35 px-5 py-2.5 text-[13px] text-muted-foreground sm:px-7">
          {L(
            `${month(book.prior_untouched, false)} hasn’t been reviewed yet.`,
            `${month(book.prior_untouched, false)}还未复核归档。`,
          )}{" "}
          <button
            type="button"
            onClick={() => setYm(book.prior_untouched!)}
            className="font-semibold text-[var(--acc)] hover:underline"
          >
            {L("Close it now →", "现在归档 →")}
          </button>
        </p>
      )}
      <div className="space-y-5 border-t border-border/60 p-5 sm:p-7">
        {failed ? (
          <div role="alert">
            <p className="mb-3 text-sm">{L("This month’s ledger couldn’t be loaded.", "未能读取这个月的流水。")}</p>
            <Button variant="outline" onClick={() => setRetry((r) => r + 1)}>
              {L("Try again", "重试")}
            </Button>
          </div>
        ) : !book || book.month !== ym ? (
          <p role="status" className="py-6 text-center text-sm text-muted-foreground">{L("Reading ledger…", "正在读取流水…")}</p>
        ) : step === 0 ? (
          <>
            <Coverage book={book} />
            {book.currencies.map((c) => (
              <CurrencySheet key={c.currency} c={c} rows={book.rows.filter((r) => r.currency === c.currency)} />
            ))}
            <div className="space-y-2.5">
              <AssetMovement book={book} d={d} />
              <details className="group/stmt rounded-2xl border border-border/70 bg-card/70">
                <summary className="flex cursor-pointer list-none items-center justify-between gap-3 px-4 py-3 text-[13.5px] font-medium text-foreground [&::-webkit-details-marker]:hidden">
                  <span>{L("Compare with bank statement balance", "核对银行账单期末余额")}</span>
                  <ChevronDown className="size-4 text-muted-foreground transition-transform group-open/stmt:rotate-180" aria-hidden="true" />
                </summary>
                <div className="border-t border-border/60 px-4 pb-4 pt-3">
                  <StatementCheck d={d} month={ym} />
                </div>
              </details>
            </div>
            {!book.rows.length && (
              <p className="text-sm text-muted-foreground">
                {L(
                  "No entries for this month in the available ledger.",
                  "当前可见流水中没有这个月的记录。",
                )}
              </p>
            )}
            <div className="pt-1">
              <Button className="rounded-full px-5" onClick={() => advance(queue.length ? 1 : 2)}>
                {queue.length
                  ? L(
                      queue.length === 1 ? "Review 1 flagged entry" : `Review ${queue.length} flagged entries`,
                      `复核 ${queue.length} 笔待查流水`,
                    )
                  : L("View export options", "查看导出选项")}{" "}
                <ArrowRight />
              </Button>
            </div>
          </>
        ) : step === 1 ? (
          <div className="space-y-5">
            {reviewCards.length > 0 && (
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="seg inline-flex" role="tablist" aria-label={L("Review view", "复核视图")}>
                  <button type="button" role="tab" aria-selected={reviewMode === "deck"} onClick={() => setReviewMode("deck")}
                    className={cn("seg-btn px-3.5 py-1.5 text-xs font-medium", reviewMode === "deck" && "bg-card text-foreground shadow-xs")}>
                    {L("Swipe cards", "划卡确认")}
                  </button>
                  <button type="button" role="tab" aria-selected={reviewMode === "list"} onClick={() => setReviewMode("list")}
                    className={cn("seg-btn px-3.5 py-1.5 text-xs font-medium", reviewMode === "list" && "bg-card text-foreground shadow-xs")}>
                    {L("List view", "明细列表")}
                  </button>
                </div>
                {reviewMode === "deck" && (
                  <Button variant="outline" size="sm" onClick={() => advance(2)}>
                    {L("View export options", "查看导出选项")} <ArrowRight />
                  </Button>
                )}
              </div>
            )}
            {reviewCards.length > 0 && reviewMode === "deck" ? (
              <SwipeReviewDeck
                key={ym}
                monthLabel={month(ym, false)}
                zh={L("en", "zh") === "zh"}
                items={reviewCards.map((r, idx): ReviewCardItem => ({
                  id: `${r.filing_ref ?? idx}-${r.date}`,
                  date: r.date,
                  merchant: r.description,
                  amount_cents: r.amount_cents ?? 0,
                  currency: r.currency ?? d.currency,
                  account_name: r.account,
                  institution: r.institution,
                  bucket: r.bucket,
                  filing_ref: r.filing_ref,
                  bucketLabel: L(bucketNames[r.bucket]?.[0] ?? r.bucket, bucketNames[r.bucket]?.[1] ?? r.bucket),
                  reason: r.category ? catName(r.category, L("en", "zh") === "zh") : undefined,
                }))}
                onPersist={book.source === "member" ? async (item, choice) => {
                  if (!item.filing_ref) return;
                  const filing = choice === "confirm" ? (item.bucket === "income" ? "INCOME" : "GENERAL_MERCHANDISE") : "OTHER_CREDIT";
                  const updated = await postJson<Close>("/api/me/month-close/filing", {
                    month: book.month,
                    ref: item.filing_ref,
                    previous: null,
                    filing,
                  });
                  if (updated && updated.source === "member" && updated.month === book.month) {
                    setBook((current) => (current?.month === updated.month ? updated : current));
                  }
                } : undefined}
                onDone={() => advance(2)}
              />
            ) : (
              <Queue
                key={ym}
                book={book}
                onBook={(updated) => setBook((current) => (current?.month === updated.month ? updated : current))}
                onNext={() => advance(2)}
              />
            )}
          </div>
        ) : (
          <Package onLedger={onLedger} key={ym} ym={ym} demo={demo} persona={persona} plus={d.member?.plan === "plus"} />
        )}
      </div>
    </>
  );
}

function AssetMovement({ book, d }: { book: Close; d: Overview }) {
  const { L } = useLang();
  const rows = book.assets?.rows;
  if (!rows?.length) return null;
  const line = (en: string, zh: string, cents: number, currency: string, strong?: boolean, signed?: boolean) => (
    <div key={en} className={cn("flex items-baseline justify-between gap-3 py-1.5 tabular-nums", strong && "border-t border-foreground/15 pt-2 font-semibold")}>
      <dt className={cn("text-sm", strong ? "" : "text-muted-foreground")}>{L(en, zh)}</dt>
      <dd className="text-sm">{signed && cents > 0 ? "+" : ""}{money(cents, currency, true)}</dd>
    </div>
  );
  const summaryLine = rows
    .map((r) => `${r.currency} · ${r.accounts === 1 ? L("1 acct", "1 账户") : L(`${r.accounts} accts`, `${r.accounts} 个账户`)} · ${(r.assets_net_cents > 0 ? "+" : "") + money(r.assets_net_cents, r.currency, true)}`)
    .join(" / ");
  return (
    <details data-testid="asset-movement" className="group/assets rounded-2xl border border-border/70 bg-card/70">
      <summary className="flex cursor-pointer list-none items-center justify-between gap-3 px-4 py-3 text-[13.5px] font-medium text-foreground [&::-webkit-details-marker]:hidden">
        <div className="flex min-w-0 flex-wrap items-center gap-x-2.5 gap-y-0.5">
          <span>{L("How your assets and debts moved", "资产与欠款的变动")}</span>
          <span className="tnum text-[12px] font-normal text-muted-foreground">{summaryLine}</span>
        </div>
        <ChevronDown className="size-4 shrink-0 text-muted-foreground transition-transform group-open/assets:rotate-180" aria-hidden="true" />
      </summary>
      <div className="space-y-4 border-t border-border/60 px-4 pb-4 pt-3.5">
        <p className="text-xs leading-relaxed text-muted-foreground">
          {L(
            "Reconstructed from visible entries — estimates, never statement values.",
            "由可见流水向前回放估算——只是估算，绝非对账单数字。",
          )}
        </p>
        {rows.map((r) => (
          <div key={r.currency} className="rounded-xl border border-border/60 bg-[var(--recessed)]/35 p-4">
            <p className="mb-2 flex flex-wrap items-baseline gap-x-2 text-sm font-medium">
              <span>{r.currency}</span>
              <span className="font-normal text-muted-foreground">
                {r.accounts === 1 ? L("1 account", "1 个账户") : L(`${r.accounts} accounts`, `${r.accounts} 个账户`)}
              </span>
              {r.partial && (
                <span className="text-xs text-[var(--warning)]">
                  {L("partial: some accounts have no transaction evidence", "不完整：部分账户无流水佐证")}
                </span>
              )}
            </p>
            <dl>
              {line("Cash and investments at month start", "月初现金与投资", r.assets_open_cents, r.currency)}
              {line("Cash and investments at month end", "月末现金与投资", r.assets_close_cents, r.currency)}
              {line("Net change in assets", "资产净变化", r.assets_net_cents, r.currency, true, true)}
              {line("Owed at month start", "月初欠款", r.debt_open_cents, r.currency)}
              {line("Owed at month end", "月末欠款", r.debt_close_cents, r.currency)}
              {line("Net change in what is owed", "欠款净变化", r.debt_net_cents, r.currency, true, true)}
              {line("Posted income minus spending", "已入账收入减支出", r.posted_net_cents, r.currency, false, true)}
              {line("Unexplained difference", "未解释差额", r.residual_cents, r.currency, true, true)}
            </dl>
            {!!r.items?.length && (
              <div className="mt-3 border-t border-foreground/10 pt-3">
                <p className="mb-1 text-xs font-medium">{L("Account by account", "逐账户")}</p>
                <ul className="divide-y divide-foreground/5">
                  {r.items.map((m, i) => {
                    const entriesMovementCents = m.owes ? -m.entries_cents : m.entries_cents;
                    const part = (en: string, zh: string, cents: number) => (
                      <div key={en} className="flex items-baseline justify-between gap-3">
                        <dt className="min-w-0 flex-1 leading-snug">{L(en, zh)}</dt>
                        <dd className="shrink-0">{(cents > 0 ? "+" : "") + money(cents, r.currency, true)}</dd>
                      </div>
                    );
                    const clean = m.name.replace(/\s*[•·]+\s*\d+\s*$/, "").trim().toLowerCase();
                    const acct = d.accounts.find((a) => a.name.toLowerCase() === clean || m.name.toLowerCase().includes(a.name.toLowerCase()));
                    const bank = acct ? d.institutions.find((inst) => inst.id === acct.institution_id) : undefined;
                    return (
                      <li key={i} className="py-2.5 tabular-nums">
                        <div className="flex items-center justify-between gap-3">
                          <AccountBadge
                            name={m.name}
                            bankName={bank?.name}
                            bankLogo={bank?.logo}
                            mask={acct?.mask}
                            group={acct?.group ?? (m.owes ? (/loan|mortgage/i.test(m.name) ? "loans" : "credit") : (/invest|ira|401k|brokerage|rrsp|tfsa/i.test(m.name) ? "investments" : "cash"))}
                          />
                          <span className="text-[13px] font-semibold">
                            {m.net_cents === 0 ? "—" : (m.net_cents > 0 ? "+" : "") + money(m.net_cents, r.currency, true)}
                          </span>
                        </div>
                        <div className="mt-0.5 flex items-baseline justify-between gap-3 text-xs text-muted-foreground">
                          <span className="truncate">
                            {money(m.open_cents, r.currency, true)} → {money(m.close_cents, r.currency, true)}
                          </span>
                          {!m.has_entries && (
                            <span className="shrink-0 text-[var(--warning)]">{L("no ledger evidence", "无流水佐证")}</span>
                          )}
                        </div>
                        {Number.isFinite(m.entries_cents) && Number.isFinite(m.unexplained_cents) && (
                          <dl className="mt-1 space-y-0.5 text-[11px] text-muted-foreground">
                            {part("Explained by posted entries", "由已入账流水解释", entriesMovementCents)}
                            {part("Unexplained difference", "未解释差额", m.unexplained_cents)}
                          </dl>
                        )}
                      </li>
                    );
                  })}
                </ul>
                <p className="mt-2 text-[11px] leading-relaxed text-muted-foreground">
                  {L(
                    "Posted entries include transfers and card settlements that moved this account's balance.",
                    "这里的已入账流水包括改变该账户余额的转账与信用卡还款。",
                  )}
                </p>
              </div>
            )}
          </div>
        ))}
      </div>
    </details>
  );
}

function Coverage({ book }: { book: Close }) {
  const { L } = useLang(),
    c = book.coverage;
  const warnings: string[] = [];
  if (c.syncing) warnings.push(L("Bank history still syncing", "银行流水仍在同步"));
  if (c.truncated) warnings.push(L("History truncated", "部分历史超出范围"));
  if (c.undated_count > 0) warnings.push(L(`${c.undated_count} undated`, `${c.undated_count} 笔日期不明`));
  if (c.possible_overlap_banks?.length) warnings.push(L(`Check the logins for ${c.possible_overlap_banks.join(", ")}`, `请核对 ${c.possible_overlap_banks.join("、")} 的登录连接`));
  if (c.stale_banks.length) warnings.push(L(`Not refreshed: ${c.stale_banks.join(", ")}`, `尚未更新：${c.stale_banks.join("、")}`));
  if (c.missing_banks.length) warnings.push(L(`Unavailable: ${c.missing_banks.join(", ")}`, `未读取：${c.missing_banks.join("、")}`));
  if (c.excluded_count > 0) warnings.push(L(`${c.excluded_count} excluded`, `${c.excluded_count} 笔未计入`));

  return (
    <div className="flex flex-wrap items-center gap-2 text-[12px] text-muted-foreground">
      {book.period_state === "month_to_date" && (
        <span className="inline-flex items-center gap-1.5 rounded-full bg-[var(--acc-soft)] px-2.5 py-0.5 font-medium text-[var(--acc)]">
          {L("Month to date", "本月至今")} · {day(book.as_of ?? null)}
        </span>
      )}
      <span className="rounded-full bg-[var(--recessed)] px-2.5 py-0.5">
        {L("Records", "可见")} {day(c.first_date)} {L("to", "至")} {day(c.last_date)}
      </span>
      {book.rows.some((r) => r.row_source === "member_sandbox") && (
        <span className="rounded-full bg-amber-500/12 px-2.5 py-0.5 font-medium text-amber-700 dark:text-amber-300">
          {L("Sandbox records", "含沙盒模拟")}
        </span>
      )}
      {warnings.map((w) => (
        <span key={w} className="rounded-full bg-amber-500/12 px-2.5 py-0.5 font-medium text-amber-700 dark:text-amber-300">{w}</span>
      ))}
    </div>
  );
}

const SPEND_SWATCHES = [
  "bg-[var(--acc)]",
  "bg-cyan-500",
  "bg-violet-500",
  "bg-amber-500",
  "bg-rose-400",
  "bg-slate-400",
] as const;

function CategoryBreakdown({ rows, currency }: { rows: Entry[]; currency: string }) {
  const { L, zh } = useLang();
  const flows = rows.filter(
    (r) => r.amount_cents != null && (r.bucket === "income" || r.bucket === "spend" || r.bucket === "other_in" || r.bucket === "unclassified_out"),
  );
  if (!flows.length) return null;
  const label = (r: Entry) => {
    if (r.bucket === "income") return L("Income", "收入");
    if (r.category && CATEGORY_LABELS[r.category]) return catName(CATEGORY_LABELS[r.category], zh);
    return r.bucket === "other_in" ? L("Other money in", "其他入账") : L("Unclassified", "未归类");
  };
  const sums = new Map<string, number>();
  for (const r of flows) {
    const key = label(r);
    sums.set(key, (sums.get(key) ?? 0) + (r.amount_cents ?? 0));
  }
  const inflows = [...sums.entries()].filter(([, v]) => v > 0).sort((a, b) => b[1] - a[1]);
  const outflows = [...sums.entries()].filter(([, v]) => v < 0).sort((a, b) => Math.abs(b[1]) - Math.abs(a[1]));
  const topOut = outflows.slice(0, 5);
  const restOut = outflows.slice(5);
  const restOutTotal = restOut.reduce((s, [, v]) => s + v, 0);
  const spendItems: [string, number][] = restOut.length > 0
    ? [...topOut, [L(`${restOut.length} other`, `其余 ${restOut.length} 类`), restOutTotal]]
    : topOut;
  const totalOutAbs = Math.max(spendItems.reduce((s, [, v]) => s + Math.abs(v), 0), 1);

  return (
    <div
      className="space-y-4 rounded-2xl border border-border/60 bg-card/60 p-4 sm:p-5"
      data-testid={"flow-breakdown-" + currency}
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-[13.5px] font-semibold tracking-[-0.01em] text-foreground">
          {L("Where the money came from and went", "钱从哪来、到哪去")}
        </p>
        {inflows.length > 0 && (
          <div className="flex flex-wrap items-center gap-1.5">
            {inflows.map(([name, total]) => (
              <span
                key={name}
                className="tnum inline-flex items-center gap-1.5 rounded-full border border-emerald-500/20 bg-emerald-500/10 px-2.5 py-0.5 text-[12px] font-medium text-emerald-700 dark:text-emerald-300"
              >
                <span className="size-1.5 rounded-full bg-emerald-500" aria-hidden="true" />
                {name} +{money(total, currency, true)}
              </span>
            ))}
          </div>
        )}
      </div>

      {spendItems.length > 0 && (
        <>
          {/* Single unified stacked proportion bar */}
          <div
            className="flex h-3 w-full gap-0.5 overflow-hidden rounded-full bg-[var(--recessed)] p-0.5"
            role="img"
            aria-label={L("Spending share by category", "各类支出占比")}
          >
            {spendItems.map(([name, total], i) => {
              const pct = (Math.abs(total) / totalOutAbs) * 100;
              return (
                <span
                  key={name}
                  title={`${name}: ${money(Math.abs(total), currency, true)} (${Math.round(pct)}%)`}
                  className={cn(
                    "h-full rounded-full transition-colors motion-reduce:transition-none",
                    SPEND_SWATCHES[i % SPEND_SWATCHES.length],
                  )}
                  style={{ width: `${Math.max(pct, 2.5)}%` }}
                />
              );
            })}
          </div>

          {/* Spacious, scannable legend grid with percentages */}
          <ul className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-3">
            {spendItems.map(([name, total], i) => {
              const pct = Math.round((Math.abs(total) / totalOutAbs) * 100);
              return (
                <li
                  key={name}
                  className="flex items-center justify-between gap-3 rounded-xl bg-[var(--recessed)]/45 px-3.5 py-2.5"
                >
                  <div className="flex min-w-0 items-center gap-2.5">
                    <span
                      className={cn("size-2.5 shrink-0 rounded-full", SPEND_SWATCHES[i % SPEND_SWATCHES.length])}
                      aria-hidden="true"
                    />
                    <span className="truncate text-[13.5px] font-medium text-foreground">{name}</span>
                  </div>
                  <div className="flex shrink-0 items-baseline gap-2 tabular-nums">
                    <span className="text-[13.5px] font-semibold text-foreground">
                      {money(Math.abs(total), currency, true)}
                    </span>
                    <span className="rounded-full bg-card px-1.5 py-0.5 text-[11px] font-medium text-muted-foreground">
                      {pct < 1 ? "<1%" : `${pct}%`}
                    </span>
                  </div>
                </li>
              );
            })}
          </ul>
        </>
      )}
    </div>
  );
}

function CurrencySheet({ c, rows = [] }: { c: CurrencyBook; rows?: Entry[] }) {
  const { L } = useLang();
  const netCents = c.income_cents - c.spend_cents;
  const line = (label: string, incoming: number | null, outgoing: number | null, bold = false) => (
    <tr className={cn("border-b border-border/60 last:border-0", bold && "font-semibold")} key={label}>
      <th scope="row" className={cn("py-2 text-left font-normal", bold && "font-semibold")}>
        {label}
      </th>
      {[incoming, outgoing].map((v, i) => (
        <td key={i} className="tnum py-2 pl-2 text-right">
          {v === null ? "—" : money(v, c.currency, true)}
        </td>
      ))}
    </tr>
  );
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2.5">
          <strong className="text-[16px] font-semibold tracking-[-0.01em]">{c.currency}</strong>
          <span className="rounded-full bg-[var(--recessed)] px-2.5 py-0.5 text-[11.5px] text-muted-foreground">
            {L(`${c.posted_count} posted · ${c.pending_count} pending`, `已入账 ${c.posted_count} 笔 · 待入账 ${c.pending_count} 笔`)}
          </span>
        </div>
        {(c.transfer_in_cents > 0 || c.transfer_out_cents > 0 || c.card_payment_out_cents > 0) && (
          <span className="text-[11.5px] text-muted-foreground">
            {L("Transfers & card payments kept separate", "转账与信用卡还款已自动隔离")}
          </span>
        )}
      </div>

      {/* 3 calm semantic-color KPI cards */}
      <dl className="grid grid-cols-1 gap-3 sm:grid-cols-3">
        <div className="rounded-2xl border border-emerald-500/20 bg-gradient-to-b from-emerald-500/[0.05] to-transparent px-4 py-3.5">
          <dt className="text-[12px] font-medium text-emerald-700 dark:text-emerald-300">{L("Income", "收入")}</dt>
          <dd className="figure tnum mt-1.5 text-[24px] leading-none text-foreground">
            {money(c.income_cents, c.currency, true)}
          </dd>
        </div>
        <div className="rounded-2xl border border-border/70 bg-[var(--recessed)]/45 px-4 py-3.5">
          <dt className="text-[12px] font-medium text-muted-foreground">{L("Spending", "开支")}</dt>
          <dd className="figure tnum mt-1.5 text-[24px] leading-none text-foreground">
            {money(c.spend_cents, c.currency, true)}
          </dd>
        </div>
        <div className={cn(
          "rounded-2xl border px-4 py-3.5",
          netCents >= 0
            ? "border-[var(--acc)]/20 bg-gradient-to-b from-[var(--acc)]/[0.05] to-transparent"
            : "border-rose-500/20 bg-gradient-to-b from-rose-500/[0.05] to-transparent",
        )}>
          <dt className="text-[12px] font-medium text-muted-foreground">{L("Net", "净结余")}</dt>
          <dd className={cn(
            "figure tnum mt-1.5 text-[24px] leading-none",
            netCents >= 0 ? "text-emerald-600 dark:text-emerald-400" : "text-rose-600 dark:text-rose-400",
          )}>
            {netCents > 0 ? "+" : ""}{money(netCents, c.currency, true)}
          </dd>
        </div>
      </dl>

      <CategoryBreakdown rows={rows} currency={c.currency} />

      {/* Clean, minimalist ledger summary table (non-zero & key lines only, airy spacing) */}
      <div className="rounded-2xl border border-border/60 bg-card/60 px-4 py-2.5">
        <table className="w-full text-[13px]">
          <thead>
            <tr className="border-b border-border/60 text-[11.5px] text-muted-foreground">
              <th className="py-2 text-left font-medium">{L("Ledger line", "流水类别")}</th>
              <th className="py-2 text-right font-medium">{L("Money in", "入账")}</th>
              <th className="py-2 text-right font-medium">{L("Money out", "出账")}</th>
            </tr>
          </thead>
          <tbody>
            {line(L("Income and spending", "收入与开支"), c.income_cents, c.spend_cents)}
            {(c.other_in_cents > 0 || c.unclassified_out_cents > 0) && line(L("Other activity", "其他收支"), c.other_in_cents, c.unclassified_out_cents)}
            {(c.transfer_in_cents > 0 || c.transfer_out_cents > 0) && line(L("Transfers", "账户转账"), c.transfer_in_cents, c.transfer_out_cents)}
            {(c.card_payment_in_cents > 0 || c.card_payment_out_cents > 0) && line(L("Card settlements", "信用卡还款"), c.card_payment_in_cents, c.card_payment_out_cents)}
            {line(L("All posted activity", "已入账合计"), c.posted_in_cents, c.posted_out_cents, true)}
            {(c.confirmed_income_cents || c.confirmed_spend_cents) ? line(L("Of which you confirmed", "其中您已确认"), c.confirmed_income_cents ?? 0, c.confirmed_spend_cents ?? 0) : null}
            {(c.pending_in_cents > 0 || c.pending_out_cents > 0) && line(L("Pending · not in total", "待入账 · 未计入合计"), c.pending_in_cents, c.pending_out_cents)}
          </tbody>
        </table>
      </div>
    </div>
  );
}

function Queue({ book, onBook, onNext }: { book: Close; onBook: (updated: Close) => void; onNext: () => void }) {
  const { rows } = book;
  const { L, zh } = useLang(),
    [limit, setLimit] = useState(8),
    [filter, setFilter] = useState("");
  const [editing, setEditing] = useState("");
  const [choice, setChoice] = useState("");
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState("");
  const [notice, setNotice] = useState("");
  const alive = useRef(true);
  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
    };
  }, []);
  const filed = rows.filter((r) => r.filing);
  const filingLabel = (code: string) =>
    code === "OTHER_CREDIT" ? L("Other deposit (not income)", "其他入账（非收入）") : catName(CATEGORY_LABELS[code] ?? code, zh);
  async function save(row: Entry) {
    if (book.source !== "member" || !row.filing_ref || !choice || busy) return;
    setBusy(true);
    setFailed("");
    setNotice("");
    try {
      const updated = await postJson<Close>("/api/me/month-close/filing", {
        month: book.month,
        ref: row.filing_ref,
        previous: row.filing ?? null,
        filing: choice === "reset" ? null : choice,
      });
      if (!updated || updated.source !== "member" || updated.month !== book.month) throw Error();
      if (alive.current) {
        onBook(updated);
        setEditing("");
        setNotice(
          L(
            "Saved. This month’s worksheet and export now use the updated filing.",
            "已保存。本月工作表和导出文件现已采用更新后的归类。",
          ),
        );
      }
    } catch (e) {
      if (alive.current) setFailed((e as ApiError).code === "filing_changed" ? "stale" : "network");
    } finally {
      if (alive.current) setBusy(false);
    }
  }
  async function reload() {
    setBusy(true);
    try {
      const updated = await getJson<Close>("/api/me/month-close?month=" + book.month);
      if (!updated || updated.source !== "member" || updated.month !== book.month) throw Error();
      if (alive.current) {
        onBook(updated);
        setFailed("");
        setEditing("");
      }
    } catch {
      if (alive.current) setFailed("stale");
    } finally {
      if (alive.current) setBusy(false);
    }
  }
  // Income rows belong in the review queue too: the system files every deposit, but only the member
  // knows whether a credit is truly earned. Confirming income is what the tax set-aside and the income
  // rhythm elsewhere rest on, and the export keeps confirmed totals apart from inferred ones.
  const flagged = rows.filter((r) => !r.filing && (r.bucket === "income" || Object.prototype.hasOwnProperty.call(exceptionNames, r.bucket)));
  const emptyQueue = flagged.length === 0;
  const visible = !filter ? (emptyQueue ? rows : flagged) : filter === "filed" ? filed : rows.filter((r) => filter === "all" || r.bucket === filter);
  return (
    <>
      <div>
        <h3 className="text-lg font-semibold">{L("Entries to check", "待查流水")}</h3>
        <p className="mt-1 max-w-xl text-sm text-muted-foreground">
          {flagged.length
            ? L(
                "Compare these lines with your bank records. Income is the system's inference until you confirm it; other deposits can include refunds, and pending amounts can still change.",
                "请逐笔对照银行记录。收入在你确认前只是系统推断；其他入账可能包括退款；待入账金额仍可能变动。",
              )
            : L(
                "No pending, unclassified or excluded entries to check. Compare posted totals with your statement before filing.",
                "没有待入账、待分类或已排除的流水。归档前，请将已入账合计与银行对账单核对。",
              )}
          {!flagged.length && onNext && (
            <>
              {" "}
              <button type="button" onClick={onNext} className="font-medium text-foreground underline decoration-foreground/25 underline-offset-4 hover:decoration-foreground">
                {L("Go straight to export", "直接前往导出归档")}
              </button>
            </>
          )}
        </p>
      </div>
      <p role="status" className="text-sm">
        {notice}
      </p>
      {book.source === "demo" && (
        <p className="text-sm text-muted-foreground">
          {L(
            "Sample entries are read-only. Linked accounts can save classifications for the close.",
            "示例流水仅供查看。已连接的账户可保存月结专用归类。",
          )}
        </p>
      )}
      {rows.length > 0 && (
        <>
          <label className="flex flex-wrap items-center gap-2 text-sm">
            {L("Show", "筛选")}
            <select
              className="min-h-10 rounded-lg border bg-background px-3"
              aria-label={L("Show entries", "筛选流水")}
              value={filter}
              onChange={(e) => {
                setFilter(e.target.value);
                setLimit(8);
              }}
            >
              <option value="">{emptyQueue ? L("Entire month’s ledger", "本月全部流水") : L("All flagged entries", "全部待查流水")}</option>
              {(filed.length > 0 || filter === "filed") && (
                <option value="filed">{L("Saved close filings", "已保存的月结归类")}</option>
              )}
              <option value="all">{L("Entire month’s ledger", "本月全部流水")}</option>
              {Object.entries(bucketNames)
                .filter(([k]) => filter === k || rows.some((r) => r.bucket === k))
                .map(([k, n]) => (
                  <option key={k} value={k}>
                    {L(...n)}
                  </option>
                ))}
            </select>
          </label>
          <ul className="divide-y border-y">
            {visible.slice(0, limit).map((r, i) => (
              <li key={r.filing_ref ?? i} className="flex flex-wrap items-start justify-between gap-x-4 gap-y-1 py-3">
                <div className="min-w-0 flex-1 basis-44 break-words">
                  <p className="text-sm font-medium">{r.description}</p>
                  <p className="text-xs leading-relaxed text-muted-foreground">
                    {[day(r.date, false), r.institution, r.account].filter(Boolean).join(" · ")}
                  </p>
                </div>
                <div className="text-right">
                  <p className="tnum text-sm font-medium">
                    {r.currency && r.amount_cents !== null ? money(r.amount_cents, r.currency, true) : L("Unavailable", "金额不详")}
                  </p>
                  <p className="text-xs text-muted-foreground">{L(...(bucketNames[r.bucket] ?? exceptionNames.excluded))}</p>
                </div>
                {book.source === "member" &&
                  !r.filing_ref &&
                  ["pending", "excluded", "other_in", "unclassified_out"].includes(r.bucket) && (
                    <p className="w-full text-xs text-muted-foreground">
                      {r.bucket === "pending"
                        ? L("Wait for this entry to post before filing it.", "请待这笔交易正式入账后再归类。")
                        : L(
                            "This row lacks a reliable filing reference. Compare it with the bank statement instead.",
                            "这笔记录缺少可靠的归类依据，请与银行对账单核对。",
                          )}
                    </p>
                  )}
                {r.filing && (
                  <span className="w-full text-xs">
                    {L("Filed for close: ", "月结归类：")}
                    {filingLabel(r.filing)}
                  </span>
                )}
                {book.source === "member" &&
                  r.filing_ref &&
                  (editing !== r.filing_ref ? (
                    <div className="w-full">
                      <Button
                        size="sm"
                        variant="outline"
                        disabled={busy}
                        onClick={() => {
                          setEditing(r.filing_ref!);
                          setChoice(r.filing ?? "");
                          setFailed("");
                          setNotice("");
                        }}
                      >
                        {L("Edit close filing", "修改月结归类")}
                      </Button>
                    </div>
                  ) : (
                    <form
                      className="mt-2 w-full space-y-3 rounded-lg border p-3"
                      onSubmit={(e) => {
                        e.preventDefault();
                        void save(r);
                      }}
                    >
                      <label className="grid gap-1 text-sm font-medium">
                        {L("File this entry as", "将这笔流水归为")}
                        <select
                          autoFocus
                          disabled={busy}
                          className="min-h-10 rounded-md border bg-background px-2 text-base"
                          value={choice}
                          onChange={(e) => setChoice(e.target.value)}
                        >
                          <option value="" disabled>
                            {L("Choose a classification", "选择归类")}
                          </option>
                          {((r.amount_cents ?? 0) > 0
                            ? ["INCOME", "OTHER_CREDIT"]
                            : Object.keys(CATEGORY_LABELS).filter(
                                (k) => !["INCOME", "TRANSFER_IN", "TRANSFER_OUT", "OTHER", "LOAN_PAYMENTS"].includes(k),
                              )
                          ).map((code) => (
                            <option key={code} value={code}>
                              {filingLabel(code)}
                            </option>
                          ))}
                          {r.filing && <option value="reset">{L("Restore ledger classification", "恢复流水账中的归类")}</option>}
                        </select>
                      </label>
                      <p className="text-xs leading-relaxed text-muted-foreground">
                        {L(
                          "Changes this worksheet and its export only. Your bank record, transaction notes and other ledger edits stay unchanged.",
                          "仅修改月结工作表和导出文件。银行记录、交易备注及其他流水修改保持不变。",
                        )}
                      </p>
                      {failed && (
                        <p role="alert" className="text-sm">
                          {failed === "stale"
                            ? L("This entry changed. Reload before filing again.", "这笔流水已变更，请重新读取后再归类。")
                            : L(
                                "Couldn’t confirm the save. Reload to check, or try again.",
                                "未能确认保存结果。请重新读取以核实，或重试。",
                              )}
                        </p>
                      )}
                      <div className="flex flex-wrap gap-2">
                        <Button size="sm" type="submit" disabled={busy || !choice || choice === r.filing || failed === "stale"}>
                          {busy ? L("Working…", "处理中…") : L("Save filing", "保存归类")}
                        </Button>
                        {failed && (
                          <Button type="button" variant="outline" size="sm" disabled={busy} onClick={() => void reload()}>
                            {L("Reload entries", "重新读取流水")}
                          </Button>
                        )}
                        <Button type="button" variant="ghost" size="sm" disabled={busy} onClick={() => setEditing("")}>
                          {L("Cancel", "取消")}
                        </Button>
                      </div>
                    </form>
                  ))}
              </li>
            ))}
          </ul>
          {visible.length > limit && (
            <Button variant="outline" onClick={() => setLimit((n) => n + 12)}>
              {L("Show more entries", "查看更多流水")}
            </Button>
          )}
        </>
      )}
      <div>
        <Button onClick={onNext}>
          {L("View export options", "查看导出选项")} <ArrowRight />
        </Button>
      </div>
    </>
  );
}

function Package({ ym, demo, persona, plus, onLedger }: { onLedger?: (month: string) => void; ym: string; demo: boolean; persona?: string; plus: boolean }) {
  const { L } = useLang(),
    [busy, setBusy] = useState(false),
    [error, setError] = useState(false),
    [gated, setGated] = useState(false);
  const allowed = demo || (plus && !gated);
  async function download() {
    setBusy(true);
    setError(false);
    try {
      await downloadApiFile(
        demo ? "/api/month-close/export" : "/api/me/month-close/export?month=" + ym,
        (demo ? "sample-" : "") + "month-close-" + ym + ".zip",
        demo ? { persona_id: persona, month: ym } : undefined,
      );
      track(demo ? "sample_download" : "member_close_download");
    } catch (e) {
      if ((e as ApiError).code === "plan_limit" && !demo) setGated(true);
      else setError(true);
    } finally {
      setBusy(false);
    }
  }
  return (
    <>
      <div className="flex gap-3">
        <FileArchive aria-hidden="true" className="mt-1 size-6 shrink-0" />
        <div>
          <h3 className="text-lg font-semibold">{L("Monthly close package", "月结归档包")}</h3>
          <p className="mt-1 text-sm text-muted-foreground">{month(ym, false)} · ZIP</p>
        </div>
      </div>
      <ul className="divide-y border-y text-sm">
        {[
          L("Printable HTML summary · open in a browser", "可打印的 HTML 汇总 · 用浏览器打开"),
          L("Statement summary CSV · totals by currency", "对账汇总 CSV · 分币种收支"),
          L("Ledger CSV · the month’s individual entries", "流水 CSV · 本月交易明细"),
          L("Account activity CSV · inflows and outflows by account", "账户收支 CSV · 每个账户的流入与流出"),
          L("Balance movement CSV · reconstructed opening and closing by currency", "资产变动 CSV · 分币种重建的期初与期末"),
          L("Account movement CSV · the same reconstruction, account by account", "逐账户变动 CSV · 同一重建分解到每个账户"),
          ...(!demo ? [L("Saved balance checks · included when entered for this month", "已保存的余额核对 · 仅收录本月已填写的记录")] : []),
          L("Readme · coverage and calculation notes", "说明文件 · 覆盖范围与计算口径"),
        ].map((s) => (
          <li className="py-2.5" key={s}>
            {s}
          </li>
        ))}
      </ul>
      <p className="text-sm text-muted-foreground">
        {demo
          ? L("This download contains the fictional household’s records only.", "此示例仅包含演示家庭的模拟记录。")
          : allowed
            ? L("The files contain private financial activity. Store them somewhere private.", "文件含有个人财务记录，请妥善保存。")
            : L(
                "You can inspect this month for free. The packaged export for linked accounts requires Plus. The regular ledger CSV stays available in Transactions.",
                "免费版可核对本月流水。导出已连接账户的月结包需要 Plus；交易流水中的普通 CSV 仍可免费导出。",
              )}
      </p>
      {allowed ? (
        <Button disabled={busy} onClick={() => void download()}>
          <Download />
          {busy
            ? L("Preparing ZIP…", "正在生成 ZIP…")
            : demo
              ? L("Download sample ZIP", "下载示例 ZIP")
              : L("Download close ZIP", "下载月结 ZIP")}
        </Button>
      ) : (
        <CloseUpgradeChoice onLedger={onLedger} month={ym} />
      )}
      {error && (
        <p role="alert" className="text-sm">
          {L("Download failed. Check your connection and try again.", "下载失败，请检查网络后重试。")}
        </p>
      )}
    </>
  );
}
