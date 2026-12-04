import { useState } from "react";
import { ArrowRight, Landmark } from "lucide-react";
import { DEFAULT_MEMBER_NAME } from "@/brand";
import type { ApiError, Member } from "@/api";
import { Brand } from "@/components/Brand";
import ErrorBanner from "@/components/ErrorBanner";
import ConnectProgress from "@/components/ConnectProgress";
import { Button } from "@/components/ui/button";
import { useAppLang } from "@/i18n";

export default function Onboarding({ member, canLink, busy, connecting, error, plusInterested, onPlusInterest, onDismiss, onLink, onDemo, onCsv, onSignOut }: {
  member: Member; canLink: boolean; busy: string | null; connecting?: string | null; error: ApiError | null;
  plusInterested?: boolean; onPlusInterest?: () => void;
  onDismiss: () => void; onLink: () => void; onDemo: () => void; onCsv: (text: string) => Promise<unknown>; onSignOut: () => void;
}) {
  const [lang, setLang] = useAppLang();
  const zh = lang === "zh";
  const [reading, setReading] = useState(false);
  const [fileIssue, setFileIssue] = useState<"size" | "empty" | "read" | null>(null);
  const blocked = !!busy || reading;
  const name = member.name && member.name !== DEFAULT_MEMBER_NAME ? member.name : null;
  const read = async (file?: File) => {
    if (!file) return;
    setFileIssue(null);
    onDismiss();
    if (!file.size) return setFileIssue("empty");
    if (file.size > 2_000_000) return setFileIssue("size");
    setReading(true);
    try { await onCsv(await file.text()); }
    catch { setFileIssue("read"); }
    finally { setReading(false); }
  };
  const link = "font-medium underline decoration-foreground/30 underline-offset-4 hover:decoration-foreground";
  return (
    <div className="min-h-dvh bg-background">
      <header className="mx-auto flex min-h-16 max-w-3xl flex-wrap items-center justify-between gap-2 px-5">
        <Brand />
        <div className="flex items-center">
          <Button variant="ghost" size="sm" lang={zh ? "en" : "zh-CN"} onClick={() => setLang(zh ? "en" : "zh")}>{zh ? "English" : "中文"}</Button>
          <Button variant="ghost" size="sm" disabled={blocked} onClick={onSignOut}>{zh ? "退出" : "Sign out"}</Button>
        </div>
      </header>
      <main className="mx-auto max-w-4xl px-5 pb-16 pt-8 sm:pt-12">
        <p className="text-sm font-medium text-muted-foreground">{zh ? "账户已创建" : "Your account is ready"}</p>
        <h1 className="mt-1.5 break-words font-display text-3xl leading-tight sm:text-4xl">{zh ? `欢迎${name ? `，${name}` : ""}。` : `Welcome${name ? `, ${name}` : ""}.`}</h1>
        <section aria-labelledby="first-bank" className="mt-7 rounded-[26px] bg-card p-5 shadow-[var(--shadow-card)] ring-1 ring-border sm:p-7">
          <h2 id="first-bank" className="flex items-center gap-3 font-display text-3xl"><span className="grid size-11 shrink-0 place-items-center rounded-full bg-[var(--tab-active)] text-[var(--acc)]"><Landmark aria-hidden="true" className="size-5" strokeWidth={1.5} /></span>{zh ? "连接第一家银行" : "Link your first bank"}</h2>
          <p className="mt-3 max-w-prose leading-relaxed text-muted-foreground">{zh ? "把余额和交易集中到一个界面，从第一家银行开始。通过 Plaid 授权，只读取你选择的账户。此授权不能付款或转账。" : "Start with one bank. Choose the accounts to share through Plaid, then see their balances and transactions together. This connection can’t make payments or move money."}</p>
          {connecting ? <div className="mt-4"><ConnectProgress bank={connecting} /></div> : <Button size="lg" className="mt-5 min-h-11 rounded-full" disabled={blocked || !canLink} onClick={onLink}>{zh ? "连接我的银行" : "Link my first bank"}<ArrowRight aria-hidden="true" /></Button>}
          {!canLink && <p className="mt-2 text-sm text-muted-foreground">{zh ? "暂时无法连接银行。你仍可使用下方的演示或导入 CSV。" : "Bank linking is unavailable here. You can still try the demo or import a CSV below."}</p>}
          <details className="recessed mt-5 px-4 open:pb-3">
            <summary className="cursor-pointer py-3 text-sm font-medium">{zh ? "何时能看到交易？如何断开连接？" : "When will transactions appear, and how do I disconnect?"}</summary>
            <div className="space-y-2 text-sm leading-relaxed text-muted-foreground">
              <p>{zh ? "余额可能先于交易明细显示。历史记录尚未到齐时，账单和可花金额仍可能变化。若首页提示正在同步，可点「立即刷新」查看进度。" : "Balances can appear before transaction history. Bills and safe-to-spend estimates can change as history arrives. If Home shows a sync notice, use Refresh now to check again."}</p>
              <p>{zh ? "在「我 → 隐私与数据」中断开单家银行；若要删除整个账户，请前往「设置」。" : "To disconnect one bank, open Me → Privacy & data. To delete your account, open Settings."} <a className={link} href={zh ? "/zh/privacy" : "/privacy"}>{zh ? "查看隐私政策" : "Read the privacy policy"}</a></p>
            </div>
          </details>
        </section>
        {error && <div className="mt-4"><ErrorBanner error={error} onDismiss={onDismiss} /></div>}
        <h2 className="mt-8 font-display text-2xl">{zh ? "暂时不连银行" : "Start without a bank connection"}</h2>
        <div className="mt-3 grid gap-3 sm:grid-cols-2 sm:gap-4">
          <section aria-labelledby="demo-path" className="recessed p-5">
            <h3 id="demo-path" className="font-medium">{zh ? "用示例数据体验" : "Explore a sample household"}</h3>
            <p className="mt-1 text-sm leading-relaxed text-muted-foreground">{zh ? "看看一个虚构家庭的账单和可花金额，不会改动你的账户。" : "Explore bills and spending with fictional transactions. Your account stays separate."}</p>
            <Button variant="outline" disabled={blocked} className="mt-3 min-h-11 rounded-full bg-card" onClick={onDemo}>{zh ? "先看看演示" : "Look around a demo first"}</Button>
          </section>
          <section aria-labelledby="csv-path" className="recessed p-5">
            <h3 id="csv-path" className="font-medium">{zh ? "导入交易 CSV" : "Import a transaction CSV"}</h3>
            <p id="csv-help" className="mt-1 text-sm leading-relaxed text-muted-foreground">{zh ? "上传银行导出的文件（最多 2 MB），含 Date、Description、Amount 列。只分析这份文件，不会自动同步。" : "Upload a bank export (up to 2 MB) with date, description and amount columns. The file is a snapshot; it won’t sync."}</p>
            <label className={`relative mt-3 inline-flex min-h-11 items-center rounded-full bg-card px-5 text-sm font-medium ring-1 ring-border focus-within:outline-2 focus-within:outline-offset-2 ${blocked ? "opacity-50" : "hover:bg-[var(--tab-active)] hover:text-[var(--acc)]"}`}>
              {zh ? "选择 CSV 文件" : "Choose a CSV file"}<input type="file" accept=".csv,text/csv" aria-describedby="csv-help" disabled={blocked} className="absolute inset-0 w-full cursor-pointer opacity-0" onChange={e => { const f = e.currentTarget.files?.[0]; e.currentTarget.value = ""; void read(f); }} />
            </label>
            {fileIssue && <p role="alert" className="mt-2 text-sm">{fileIssue === "size" ? (zh ? "文件超过 2 MB，请缩短导出的日期范围。" : "This file exceeds 2 MB. Export a shorter date range.") : fileIssue === "empty" ? (zh ? "文件为空，请选择含交易记录的 CSV。" : "This file is empty. Choose a CSV with transactions.") : (zh ? "无法读取文件，请重新选择。" : "Couldn’t read that file. Choose it again.")}</p>}
          </section>
        </div>
        <p role="status" className="mt-2 text-sm">{!connecting && (reading ? (zh ? "正在读取文件…" : "Reading your file…") : busy ? (zh ? "正在加载…" : "Loading…") : "")}</p>
        <footer className="mt-8 space-y-2 border-t pt-4 text-sm text-muted-foreground">
          <p data-testid="onboarding-matcher"><a href={zh ? "/zh/cards" : "/cards"} className={link}>{zh ? "看看你的消费配哪张信用卡" : "Find a credit card that fits your spending"}</a></p>
          {onPlusInterest && (plusInterested ? <p role="status" data-testid="onboarding-plus-noted">{zh ? "你的 Plus 意向已保存。" : "Your interest in Plus is saved."}</p> : <button type="button" data-testid="onboarding-plus-tellme" onClick={onPlusInterest} className={link}>{zh ? "登记 Plus 意向" : "Register interest in Plus"}</button>)}
        </footer>
      </main>
    </div>
  );
}
