import { useEffect, useState } from "react";
import { getJson } from "@/api";
import { BRAND } from "@/brand";
import { Brand } from "@/components/Brand";
import { cn } from "@/lib/utils";

/** The product's own pulse: anonymous daily counts of the funnel steps, newest first.
 *  No names, no amounts — only that the steps happened. Allowlisted operators only. */

type Row = { day: string; event: string; lang: string; count: number };

const ORDER = ["landing_viewed", "match_run", "match_shared", "demo_opened", "signup_started", "signed_up", "link_intent", "bank_linked",
  "sample_open", "sample_download", "member_close_open", "member_close_download", "ask_asked", "whatif_used", "card_picks_viewed", "csv_imported", "move_opened", "plus_intent", "page_viewed", "versus_page", "card_apply_clicked"];

const LABEL: Record<string, { en: string; zh: string }> = {
  landing_viewed: { en: "landing viewed", zh: "落地页访问" },
  match_run: { en: "card match run", zh: "匹配器计算" },
  match_shared: { en: "match shared", zh: "分享匹配结果" },
  demo_opened: { en: "demo opened", zh: "打开演示" },
  signup_started: { en: "signup started", zh: "开始注册" },
  signed_up: { en: "signed up", zh: "完成注册" },
  link_intent: { en: "link intent", zh: "连行意向" },
  bank_linked: { en: "bank linked", zh: "完成连行" },
  ask_asked: { en: "question asked", zh: "提问" },
  whatif_used: { en: "what-if used", zh: "用了推演" },
  card_picks_viewed: { en: "card picks viewed", zh: "看了卡片建议" },
  csv_imported: { en: "csv imported", zh: "导入 CSV" },
  move_opened: { en: "money move opened", zh: "打开行动建议" },
  sample_open: { en: "Sample close opened", zh: "打开月结样例" },
  sample_download: { en: "Sample ZIP delivered to browser", zh: "月结样例 ZIP 已送达浏览器" },
  member_close_open: { en: "Member close opened", zh: "打开会员月结" },
  member_close_download: { en: "Member ZIP delivered to browser", zh: "会员月结 ZIP 已送达浏览器" },
  plus_intent: { en: "Plus checkout requested", zh: "请求开通 Plus" },
  page_viewed: { en: "app page viewed", zh: "应用内页面" },
};

export default function Pulse({ lang }: { lang: "en" | "zh" }) {
  const zh = lang === "zh";
  const [rows, setRows] = useState<Row[] | null>(null);
  const [err, setErr] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    setRows(null);
    setErr(null);
    getJson<{ rows: Row[] }>("/api/me/funnel?days=30")
      .then((r) => { if (active) setRows(r.rows); })
      .catch((e) => { if (active) setErr(e?.code === "signed_out" || e?.code === "operator_only"
        ? (zh ? "请使用有运营权限的账户登录。" : "Sign in with an operator account.")
        : (zh ? "暂时无法读取计数，请稍后再试。" : "Counts unavailable. Try again later.")); });
    return () => { active = false; };
  }, [zh]);

  const days = [...new Set((rows ?? []).map((r) => r.day))].sort().reverse();
  const events = ORDER.filter((e) => (rows ?? []).some((r) => r.event === e));
  const at = (day: string, event: string) => (rows ?? []).filter((r) => r.day === day && r.event === event).reduce((a, r) => a + r.count, 0);
  const totals = events.map((e) => ({ e, total: days.reduce((a, d) => a + at(d, e), 0) }));

  return (
    <div className={cn("min-h-dvh bg-background text-foreground", zh && "lang-zh")}>
      <header className="border-b border-border">
        <div className="mx-auto flex h-16 max-w-4xl items-center justify-between px-5 sm:px-8">
          <a href={zh ? "/zh" : "/"} aria-label={BRAND}><Brand /></a>
          <span className="text-sm text-muted-foreground">{zh ? "产品脉搏 · 匿名聚合" : "product pulse · anonymous"}</span>
        </div>
      </header>
      <main className="mx-auto max-w-4xl px-5 pb-20 pt-10 sm:px-8">
        {!rows && <p role="status" className="text-sm text-muted-foreground">{err ?? (zh ? "正在核对访问权限…" : "Checking access…")}</p>}
        {rows && <>
        <h1 className="font-display text-3xl">{zh ? "过去 30 天的漏斗" : "The funnel, 30 days"}</h1>
        <p className="mt-2 text-sm text-muted-foreground">
          {zh ? "每格是当天记录的次数，不是人数。ZIP 送达不代表文件已打开，请求开通也不代表已付款。" : "Counts are events, not people. A ZIP delivered to a browser may never be opened. A checkout request is not a purchase."}
        </p>
        </>}
        {rows && rows.length === 0 && <p className="mt-8 text-sm text-muted-foreground">{zh ? "过去 30 天尚无记录。" : "No events recorded in the past 30 days."}</p>}
        {rows && rows.length > 0 && (
          <div className="mt-8 overflow-x-auto rounded-2xl border" data-testid="pulse-table">
            <table className="w-full min-w-[560px] text-sm">
              <thead>
                <tr className="border-b bg-muted/40 text-left">
                  <th className="px-4 py-2.5 font-medium text-muted-foreground">{zh ? "步骤" : "step"}</th>
                  {days.slice(0, 10).map((d) => <th key={d} className="tnum px-3 py-2.5 text-right font-medium text-muted-foreground">{d.slice(5)}</th>)}
                  <th className="tnum px-4 py-2.5 text-right font-medium">{zh ? "合计" : "total"}</th>
                </tr>
              </thead>
              <tbody className="divide-y">
                {totals.map(({ e, total }) => (
                  <tr key={e}>
                    <td className="px-4 py-2.5">{LABEL[e]?.[zh ? "zh" : "en"] ?? e}</td>
                    {days.slice(0, 10).map((d) => <td key={d} className="tnum px-3 py-2.5 text-right text-muted-foreground">{at(d, e) || "—"}</td>)}
                    <td className="tnum px-4 py-2.5 text-right font-medium">{total}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </main>
    </div>
  );
}
