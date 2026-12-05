import { useEffect, useState } from "react";
import { CalendarCheck2, CheckCircle2, Clock, Download, FileSpreadsheet, Globe2, Loader2, ReceiptText } from "lucide-react";
import { downloadApiFile, getJson, postJson, type Overview, type TaxPack } from "@/api";
import { Button } from "@/components/ui/button";
import { Odometer } from "@/components/motion";
import { day, money } from "@/format";
import { cn } from "@/lib/utils";

/** Deterministic Year-End Tax & Freelance Deduction Command Center.
 *  Every dollar traces back to posted transactions in the ledger; exports a CPA-ready CSV. */
export default function TaxPackPanel({
  d,
  zh,
  onAsk,
}: {
  d: Overview;
  zh: boolean;
  onAsk?: (q: string) => void;
}) {
  const [pack, setPack] = useState<TaxPack | null>(null);
  const [loading, setLoading] = useState(true);
  const [downloading, setDownloading] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const L = (en: string, cnText: string) => (zh ? cnText : en);
  const cur = d.currency;

  const isMember = d.source.kind === "account";
  const personaId = d.source.persona?.id ?? "maya";

  useEffect(() => {
    let active = true;
    setLoading(true);
    setErr(null);
    const req = isMember
      ? getJson<TaxPack>("/api/me/tax-pack")
      : postJson<TaxPack>("/api/tax-pack", { source: d.source.kind === "csv" ? "demo" : "demo", persona_id: personaId });
    req
      .then((res) => { if (active) setPack(res); })
      .catch(() => { if (active) setErr(L("Could not build the tax pack right now.", "暂时无法生成年度报税包。")); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [isMember, personaId, d.source.kind, d.as_of]); // eslint-disable-line react-hooks/exhaustive-deps

  const exportCsv = async () => {
    if (!pack || downloading) return;
    setDownloading(true);
    try {
      if (isMember) {
        await downloadApiFile(`/api/me/tax-pack/csv?year=${pack.year}`, `tax-pack-${pack.year}.csv`, undefined, "text/csv");
      } else {
        await downloadApiFile("/api/tax-pack/csv", `tax-pack-${pack.year}.csv`, { source: "demo", persona_id: personaId, year: pack.year }, "text/csv");
      }
    } catch {
      setErr(L("CSV export failed. Please try again.", "CSV 导出失败，请重试。"));
    } finally {
      setDownloading(false);
    }
  };

  if (loading) {
    return (
      <div className="surface flex items-center gap-3 rounded-[24px] p-6 text-sm text-muted-foreground">
        <Loader2 className="size-4 animate-spin text-[var(--acc)]" />
        {L("Scanning posted transactions for deductions and tax payments…", "正在扫描全年已入账流水，整理可抵扣开支与预缴税款…")}
      </div>
    );
  }
  if (err || !pack) {
    return <p className="text-sm text-muted-foreground">{err ?? L("No tax data available.", "暂无报税数据。")}</p>;
  }

  return (
    <div className="space-y-6" data-testid="tax-pack-panel">
      {/* Header & CPA CSV Download */}
      <section className="surface rounded-[26px] p-5 sm:p-7">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="min-w-0">
            <div className="inline-flex items-center gap-1.5 rounded-full bg-[var(--tab-active)] px-3 py-1 text-[11.5px] font-semibold text-[var(--acc)]">
              <FileSpreadsheet className="size-3.5" aria-hidden="true" />
              {pack.year} · {zh ? pack.form_hint_zh : pack.form_hint_en}
            </div>
            <h2 className="mt-2.5 text-[20px] font-semibold tracking-[-0.02em] text-foreground sm:text-[22px]">
              {L("Year-end tax & deduction command pack", "年度报税与抵扣一键打包")}
            </h2>
            <p className="mt-1 max-w-2xl text-[13.5px] leading-relaxed text-muted-foreground">
              {L(
                "Every income inflow, deductible expense, and estimated tax payment below is summed straight from your posted ledger rows.",
                "以下每一笔收入、可抵扣成本和已缴预估税，全部由程序从已入账银行流水精确汇总，可直接发给会计师。",
              )}
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <Button onClick={exportCsv} disabled={downloading} className="h-10 rounded-full px-4" data-testid="tax-pack-export">
              {downloading ? <Loader2 className="size-4 animate-spin" /> : <Download className="size-4" />}
              {L("Download CPA CSV", "下载会计师 CSV")}
            </Button>
            {onAsk && (
              <Button
                variant="outline"
                className="h-10 rounded-full px-4"
                onClick={() => onAsk(zh ? `帮我分析一下我 ${pack.year} 年的报税情况和最该注意的抵扣项` : `Review my ${pack.year} tax deductions and quarterly estimated tax gap`)}
              >
                <span className="ai-orb size-3.5" aria-hidden="true" />
                {L("Ask CFO", "问私人 CFO")}
              </Button>
            )}
          </div>
        </div>

        {/* 4 Clean KPI Cards */}
        <dl className="mt-6 grid grid-cols-2 gap-3 lg:grid-cols-4">
          <div className="rounded-2xl border border-border/70 bg-[var(--recessed)]/45 p-4">
            <dt className="text-[12px] font-medium text-muted-foreground">{L("YTD Gross Income", "年度总收入")}</dt>
            <dd className="figure tnum mt-1.5 text-[24px] leading-none text-foreground">
              <Odometer value={money(pack.gross_income_cents, cur)} />
            </dd>
            <p className="mt-1.5 text-[11.5px] text-muted-foreground">{L(`${pack.income_sources.length} sources`, `${pack.income_sources.length} 个收入来源`)}</p>
          </div>

          <div className="rounded-2xl border border-emerald-500/20 bg-emerald-500/[0.06] p-4">
            <dt className="text-[12px] font-medium text-emerald-700 dark:text-emerald-300">{L("Deductible Expenses", "已识别可抵扣成本")}</dt>
            <dd className="figure tnum mt-1.5 text-[24px] leading-none text-emerald-700 dark:text-emerald-300">
              <Odometer value={money(pack.total_deductible_cents, cur)} />
            </dd>
            <p className="mt-1.5 text-[11.5px] text-muted-foreground">
              {L(`≈ ${money(pack.estimated_tax_savings_cents, cur)} est. tax saved`, `按 ${pack.estimated_rate_pct}% 税率约省税 ${money(pack.estimated_tax_savings_cents, cur)}`)}
            </p>
          </div>

          <div className="rounded-2xl border border-border/70 bg-[var(--recessed)]/45 p-4">
            <dt className="text-[12px] font-medium text-muted-foreground">{L("Tax Paid YTD", "今年已缴预估税")}</dt>
            <dd className="figure tnum mt-1.5 text-[24px] leading-none text-foreground">
              <Odometer value={money(pack.tax_paid_ytd_cents, cur)} />
            </dd>
            <p className="mt-1.5 text-[11.5px] text-muted-foreground">{L(`${pack.tax_payments.length} payments found`, `检测到 ${pack.tax_payments.length} 笔缴税`)}</p>
          </div>

          <div className={cn(
            "rounded-2xl border p-4",
            pack.remaining_tax_cents > 0 ? "border-amber-500/25 bg-amber-500/[0.06]" : "border-[var(--acc)]/20 bg-[var(--acc)]/[0.06]",
          )}>
            <dt className="text-[12px] font-medium text-muted-foreground">{L("Remaining Reserve", "建议补留税款")}</dt>
            <dd className="figure tnum mt-1.5 text-[24px] leading-none text-foreground">
              <Odometer value={money(pack.remaining_tax_cents, cur)} />
            </dd>
            <p className="mt-1.5 text-[11.5px] text-muted-foreground">
              {pack.self_employed
                ? L(`Est. rate ${pack.estimated_rate_pct}% (1099 / self-emp)`, `按自雇预估税率 ${pack.estimated_rate_pct}%`)
                : L("W-2 / T4 withheld at source", "工资源头已预扣税")}
            </p>
          </div>
        </dl>
      </section>

      {/* Two-column breakdown: Deductible Buckets + Quarterly Schedule */}
      <div className="grid gap-5 lg:grid-cols-12">
        <section className="surface rounded-[24px] p-5 sm:p-6 lg:col-span-7">
          <div className="flex items-center justify-between gap-2">
            <h3 className="flex items-center gap-2 text-[15.5px] font-semibold">
              <ReceiptText className="size-4 text-[var(--acc)]" aria-hidden="true" />
              {L("Deductible expense buckets", "可抵扣成本分类明细")}
            </h3>
            <span className="tnum text-[12px] text-muted-foreground">{pack.deductible_rows.length} {L("rows", "笔流水")}</span>
          </div>
          {pack.deductions.length === 0 ? (
            <p className="mt-4 text-sm text-muted-foreground">{L("No business/tax deductible categories matched in this year yet.", "本年度暂未匹配到典型可抵扣商业支出。")}</p>
          ) : (
            <ul className="mt-4 divide-y divide-border/60">
              {pack.deductions.map((b) => {
                const share = pack.total_deductible_cents > 0 ? Math.max(4, Math.round((b.deductible_cents / pack.total_deductible_cents) * 100)) : 0;
                return (
                  <li key={b.id} className="py-3 first:pt-0 last:pb-0">
                    <div className="flex items-baseline justify-between gap-3">
                      <div className="min-w-0">
                        <p className="truncate text-[14px] font-medium text-foreground">
                          {zh ? b.label_zh : b.label_en}
                          {b.deduction_pct < 100 && (
                            <span className="ml-2 rounded-full bg-[var(--recessed)] px-2 py-0.5 text-[10.5px] font-semibold text-muted-foreground">
                              {b.deduction_pct}%
                            </span>
                          )}
                        </p>
                        <p className="tnum text-[12px] text-muted-foreground">
                          {L(`${b.count} transactions · ${money(b.gross_cents, cur)} gross`, `${b.count} 笔 · 原始支出 ${money(b.gross_cents, cur)}`)}
                        </p>
                      </div>
                      <span className="tnum shrink-0 text-[15px] font-semibold text-foreground">{money(b.deductible_cents, cur)}</span>
                    </div>
                    <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-[var(--recessed)]" aria-hidden="true">
                      <span className="block h-full rounded-full bg-[var(--acc)]" style={{ width: `${share}%` }} />
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
        </section>

        <section className="flex flex-col gap-5 lg:col-span-5">
          <div className="surface rounded-[24px] p-5 sm:p-6">
            <h3 className="flex items-center gap-2 text-[15.5px] font-semibold">
              <CalendarCheck2 className="size-4 text-[var(--acc)]" aria-hidden="true" />
              {L("Quarterly estimated-tax rhythm", "季度预缴税节奏")}
            </h3>
            <ul className="mt-4 space-y-2.5">
              {pack.quarters.map((q) => (
                <li key={q.quarter} className="flex items-center justify-between gap-3 rounded-2xl bg-[var(--recessed)]/55 px-3.5 py-2.5">
                  <div className="flex items-center gap-2.5">
                    {q.status === "paid" ? (
                      <CheckCircle2 className="size-4 shrink-0 text-emerald-600 dark:text-emerald-400" aria-hidden="true" />
                    ) : (
                      <Clock className={cn("size-4 shrink-0", q.status === "past_due" ? "text-amber-600" : "text-muted-foreground")} aria-hidden="true" />
                    )}
                    <div>
                      <p className="text-[13.5px] font-semibold text-foreground">{q.quarter}</p>
                      <p className="text-[11.5px] text-muted-foreground">{L("Due", "截止")} {day(q.due_date, true)}</p>
                    </div>
                  </div>
                  <div className="text-right">
                    <p className="tnum text-[13.5px] font-semibold text-foreground">
                      {q.paid_cents > 0 ? money(q.paid_cents, cur) : (q.target_cents > 0 ? money(q.target_cents, cur) : "—")}
                    </p>
                    <p className={cn(
                      "text-[11px] font-medium",
                      q.status === "paid" ? "text-emerald-600 dark:text-emerald-400" : q.status === "past_due" ? "text-amber-600" : "text-muted-foreground",
                    )}>
                      {q.status === "paid" ? L("Paid", "已缴") : q.status === "past_due" ? L("Check status", "已过截止日") : L("Upcoming", "待缴")}
                    </p>
                  </div>
                </li>
              ))}
            </ul>
          </div>

          <div className="surface rounded-[24px] p-5">
            <h3 className="flex items-center gap-2 text-[14px] font-semibold text-foreground">
              <Globe2 className="size-4 text-[var(--acc)]" aria-hidden="true" />
              {L("Cross-border filing check", "跨境多币种申报提示")}
            </h3>
            <p className="mt-2 text-[12.5px] leading-relaxed text-muted-foreground">
              {zh ? pack.cross_border.note_zh : pack.cross_border.note_en}
            </p>
            <p className="mt-3 border-t border-border/60 pt-2.5 text-[11.5px] leading-relaxed text-muted-foreground">
              {zh ? pack.disclaimer_zh : pack.disclaimer_en}
            </p>
          </div>
        </section>
      </div>
    </div>
  );
}
