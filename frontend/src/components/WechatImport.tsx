import { useMemo, useRef, useState } from "react";
import { AlertTriangle, CheckCircle2, FileSpreadsheet, Loader2, Upload } from "lucide-react";
import { postJson, type ApiError, type WechatEntry, type WechatImportResult } from "@/api";
import { Button } from "@/components/ui/button";
import { CATEGORY_LABELS, catName, day, money } from "@/format";
import { useAppLang } from "@/i18n";
import { cn } from "@/lib/utils";

const MAX_BYTES = 4_000_000;
const FLOW: Record<WechatEntry["flow"], [string, string]> = {
  income: ["Income", "收入"], expense: ["Spending", "支出"], refund: ["Refund", "退款"], neutral: ["Neutral", "中性"],
};
const NEUTRAL_KINDS: { key: "transfer" | "investment" | "card_payment"; en: string; zh: string }[] = [
  { key: "transfer", en: "Transfers", zh: "转账/提现" },
  { key: "investment", en: "Investments", zh: "理财/基金" },
  { key: "card_payment", en: "Card payments", zh: "信用卡还款" },
];

function readDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => typeof reader.result === "string" ? resolve(reader.result) : reject(new Error("empty"));
    reader.onerror = () => reject(reader.error ?? new Error("read failed"));
    reader.readAsDataURL(file);
  });
}

export default function WechatImport() {
  const [lang] = useAppLang();
  const zh = lang === "zh";
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<WechatImportResult | null>(null);
  const input = useRef<HTMLInputElement>(null);

  const choose = async (file: File | undefined) => {
    if (!file) return;
    setError(null);
    if (file.size > MAX_BYTES) {
      setError(zh ? "文件超过 4 MB，请从微信导出短一点的时间段。" : "This file is over 4 MB. Export a shorter date range from WeChat.");
      return;
    }
    setBusy(true);
    try {
      const dataUrl = await readDataUrl(file);
      const parsed = await postJson<WechatImportResult>("/api/import/wechat", { content_base64: dataUrl });
      setResult(parsed);
    } catch (e) {
      const err = e as ApiError;
      const detail = zh ? err.details_zh?.[0] : err.details?.[0];
      const base = (zh ? err.message_zh ?? err.message : err.message) ?? (zh ? "这个文件读不出来。" : "That file couldn't be read.");
      setError(detail ? `${base} ${detail}` : base);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="px-5 py-4">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between sm:gap-8">
        <div className="flex min-w-0 items-start gap-3">
          <span className="grid size-9 shrink-0 place-items-center rounded-[10px] bg-muted text-foreground/75"><FileSpreadsheet className="size-[18px]" strokeWidth={1.75} /></span>
          <div className="min-w-0">
            <p className="text-[15px] font-medium">{zh ? "微信支付账单" : "WeChat Pay bill"}</p>
            <p className="mt-0.5 max-w-xl text-[13px] leading-relaxed text-muted-foreground">
              {zh
                ? "导入微信导出的 .xlsx，按笔数、收支、退款、中性转账和商户分类看一遍。文件只在这次请求里解析，不写入账户或浏览器存储；商户/商品名称可能在服务器上用于自动分类，但不会发送金额、日期或交易单号。"
                : "Import the .xlsx WeChat exports to check its rows, income, spending, refunds, neutral moves and merchant categories. The file is parsed for this request only and is not stored in your account or browser; merchant/item names may be used for automatic categorization, but amounts, dates and order numbers are not sent."}
            </p>
          </div>
        </div>
        <div className="flex shrink-0 flex-wrap items-center gap-2">
          <input ref={input} type="file" accept=".xlsx,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" className="hidden"
            data-testid="wechat-import-input"
            onChange={(e) => { const f = e.currentTarget.files?.[0]; e.currentTarget.value = ""; void choose(f); }} />
          <Button variant="outline" className="h-10 rounded-full px-4 sm:h-9" disabled={busy} onClick={() => input.current?.click()}>
            {busy ? <Loader2 className="animate-spin" /> : <Upload />}{zh ? "选择 .xlsx" : "Choose .xlsx"}
          </Button>
        </div>
      </div>

      <p className="mt-2 pl-12 text-[12px] leading-relaxed text-muted-foreground">
        {zh ? "目前是预览，刷新后不会保留；保存到账户需要先定存储位置和删除策略。" : "This is a preview and is not kept after a refresh. Storing it in your account needs a storage and deletion decision first."}
      </p>

      {error && <p role="alert" className="mt-3 pl-12 text-[13px] leading-relaxed text-negative">{error}</p>}
      {busy && <p role="status" className="mt-3 pl-12 text-[13px] text-muted-foreground">{zh ? "正在读取账单…" : "Reading the bill…"}</p>}
      {result && <Result result={result} zh={zh} />}
    </div>
  );
}

function Result({ result, zh }: { result: WechatImportResult; zh: boolean }) {
  const notes = (zh ? result.notes_zh : result.notes).length ? (zh ? result.notes_zh : result.notes) : result.notes;
  const checks = [result.checks.count, result.checks.income, result.checks.expense, result.checks.neutral]
    .filter((c) => c != null) as { matches: boolean; count_matches?: boolean }[];
  const checksOk = checks.length > 0 && checks.every((c) => c.matches && c.count_matches !== false);
  const categories = useMemo(() => {
    const map = new Map<string, { count: number; cents: number }>();
    for (const entry of result.entries) {
      if (entry.flow !== "expense") continue;
      const id = entry.category || "OTHER";
      const row = map.get(id) ?? { count: 0, cents: 0 };
      row.count += 1;
      row.cents += entry.amount_cents;
      map.set(id, row);
    }
    return [...map.entries()].sort((a, b) => b[1].cents - a[1].cents);
  }, [result.entries]);
  const recent = useMemo(() => [...result.entries].sort((a, b) => b.at.localeCompare(a.at)).slice(0, 100), [result.entries]);
  const own = result.entries.filter((entry) => entry.own_account).length;
  const period = result.period.start && result.period.end
    ? `${day(result.period.start)} – ${day(result.period.end)}`
    : zh ? "未标注时间段" : "No period in the file";

  return (
    <div className="mt-4 space-y-4 border-t pt-4" aria-live="polite" data-testid="wechat-import-result">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <p className="text-[13px] text-muted-foreground">
          <span className="font-medium text-foreground">{result.summary.rows.toLocaleString()}</span> {zh ? "笔" : "rows"} · {period} · {result.currency}
          {result.skipped ? ` · ${result.skipped} ${zh ? "行跳过" : "skipped"}` : ""}
          {result.duplicates ? ` · ${result.duplicates} ${zh ? "笔重复" : "duplicates"}` : ""}
        </p>
        {checks.length > 0 && (
          <p className={cn("inline-flex items-center gap-1.5 text-[13px]", checksOk ? "text-muted-foreground" : "text-negative")}>
            {checksOk ? <CheckCircle2 className="size-4 text-positive" /> : <AlertTriangle className="size-4" />}
            {checksOk
              ? (zh ? "文件自带汇总与逐行加总一致" : "The file's own totals match the rows")
              : (zh ? "文件自带汇总与逐行加总不一致，以逐行为准" : "The file's totals differ from the rows; the rows are the record")}
          </p>
        )}
      </div>

      <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
        <Stat label={zh ? "收入" : "Money in"} bucket={result.summary.income} currency={result.currency} tone="positive" />
        <Stat label={zh ? "支出" : "Spending"} bucket={result.summary.expense} currency={result.currency}
          note={result.summary.refund_in.cents ? (zh ? `退款后净支出 ${money(result.summary.net_spending_cents, result.currency)}` : `Net after refunds ${money(result.summary.net_spending_cents, result.currency)}`) : undefined} />
        <Stat label={zh ? "退款" : "Refunds"} bucket={result.summary.refund_in} currency={result.currency}
          note={result.summary.refund_out.cents ? (zh ? `另有经营退款 ${money(result.summary.refund_out.cents, result.currency)}` : `${money(result.summary.refund_out.cents, result.currency)} business refunds out`) : undefined} />
        <Stat label={zh ? "中性转账" : "Neutral"} bucket={{ count: result.summary.neutral.count, cents: result.summary.neutral.cents }} currency={result.currency}
          note={zh ? "不计入收支" : "Never income or spending"} />
      </div>

      <div className="grid gap-3 sm:grid-cols-2">
        <section className="rounded-[16px] bg-muted/30 p-4" aria-label={zh ? "中性转账明细" : "Neutral moves"}>
          <h3 className="text-[13px] font-medium">{zh ? "中性转账" : "Neutral moves"}</h3>
          <p className="mt-1 text-[12px] leading-relaxed text-muted-foreground">
            {zh ? "这些是账户之间的移动，不是收入也不是消费。" : "Money moving between accounts, never income or spending."}
          </p>
          <dl className="mt-3 space-y-1.5 text-[13px]">
            {NEUTRAL_KINDS.map(({ key, en, zh: labelZh }) => {
              const bucket = result.summary.neutral.kinds[key];
              return (
                <div key={key} className="flex items-baseline justify-between gap-3">
                  <dt className="text-muted-foreground">{zh ? labelZh : en}</dt>
                  <dd className="tabular-nums">{money(bucket?.cents ?? 0, result.currency)} <span className="text-muted-foreground">· {bucket?.count ?? 0}</span></dd>
                </div>
              );
            })}
          </dl>
          <p className="mt-3 text-[12px] leading-relaxed text-muted-foreground">
            {zh
              ? `账单里的“/” ${result.summary.neutral.internal.count} 笔；自有账号 ${result.summary.neutral.own_account.count} 笔；退款冲正 ${result.summary.neutral.reversals.count} 笔。`
              : `${result.summary.neutral.internal.count} with “/” in the file; ${result.summary.neutral.own_account.count} own-account; ${result.summary.neutral.reversals.count} reversals.`}
            {own > 0 && (zh ? ` “哆啦A豆”命中共 ${own} 笔，全部按内部转账处理。` : ` ${own} rows name “哆啦A豆” and are all internal transfers.`)}
          </p>
        </section>

        <section className="rounded-[16px] bg-muted/30 p-4" aria-label={zh ? "支出分类" : "Spending by category"}>
          <h3 className="text-[13px] font-medium">{zh ? "支出分类" : "Spending by category"}</h3>
          {categories.length === 0
            ? <p className="mt-2 text-[13px] text-muted-foreground">{zh ? "没有可归类的支出。" : "No spending rows to categorize."}</p>
            : <dl className="mt-3 space-y-1.5 text-[13px]">
                {categories.slice(0, 8).map(([id, bucket]) => (
                  <div key={id} className="flex items-baseline justify-between gap-3">
                    <dt className="min-w-0 truncate text-muted-foreground">{catName(CATEGORY_LABELS[id] ?? id, zh)}</dt>
                    <dd className="shrink-0 tabular-nums">{money(bucket.cents, result.currency)} <span className="text-muted-foreground">· {bucket.count}</span></dd>
                  </div>
                ))}
              </dl>}
        </section>
      </div>

      <details className="rounded-[16px] border border-border/70">
        <summary className="cursor-pointer px-4 py-3 text-[13px] font-medium">
          {zh ? `交易明细（最近 ${recent.length} / ${result.entries.length} 笔）` : `Transactions (latest ${recent.length} of ${result.entries.length})`}
        </summary>
        <div className="max-h-80 overflow-auto border-t">
          <table className="w-full min-w-[560px] border-collapse text-left text-[12px]">
            <thead className="sticky top-0 bg-card text-muted-foreground">
              <tr>
                <th className="px-4 py-2 font-medium">{zh ? "日期" : "Date"}</th>
                <th className="px-3 py-2 font-medium">{zh ? "商户 / 商品" : "Merchant / item"}</th>
                <th className="px-3 py-2 font-medium">{zh ? "归类" : "Flow"}</th>
                <th className="px-4 py-2 text-right font-medium">{zh ? "金额" : "Amount"}</th>
              </tr>
            </thead>
            <tbody>
              {recent.map((entry) => {
                const flow = entry.own_account ? [ "Own account", "自有账号" ] : FLOW[entry.flow];
                const amount = entry.direction === "out" ? -entry.amount_cents : entry.amount_cents;
                return (
                  <tr key={entry.id} className="border-t border-border/60 align-top">
                    <td className="whitespace-nowrap px-4 py-2 text-muted-foreground">{day(entry.date)}</td>
                    <td className="px-3 py-2">
                      <span className="block font-medium">{entry.item || entry.counterparty || "—"}</span>
                      {entry.item && entry.counterparty && <span className="mt-0.5 block text-muted-foreground">{entry.counterparty}</span>}
                    </td>
                    <td className="px-3 py-2 text-muted-foreground">
                      {zh ? flow[1] : flow[0]}
                      {entry.category && entry.flow === "expense" && <span className="mt-0.5 block text-[11px]">{catName(CATEGORY_LABELS[entry.category] ?? entry.category, zh)}</span>}
                    </td>
                    <td className="whitespace-nowrap px-4 py-2 text-right tabular-nums">{money(amount, entry.currency)}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </details>

      {notes.length > 0 && <ul className="space-y-1 text-[12px] leading-relaxed text-muted-foreground">
        {notes.slice(0, 4).map((note) => <li key={note}>{note}</li>)}
      </ul>}
    </div>
  );
}

function Stat({ label, bucket, currency, note, tone }: { label: string; bucket: { count: number; cents: number }; currency: string; note?: string; tone?: "positive" }) {
  return (
    <div className="rounded-[16px] bg-muted/30 p-3">
      <p className="text-[12px] text-muted-foreground">{label}</p>
      <p className={cn("mt-0.5 text-[20px] font-semibold tabular-nums tracking-[-0.01em]", tone === "positive" && "text-positive")}>{money(bucket.cents, currency)}</p>
      <p className="mt-0.5 text-[11px] text-muted-foreground">{bucket.count} {note ? `· ${note}` : ""}</p>
    </div>
  );
}
