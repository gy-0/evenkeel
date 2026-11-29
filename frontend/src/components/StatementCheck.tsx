import { hasBalance } from "@/lib/balanceCoverage";
import { useEffect, useRef, useState } from "react";
import { getJson, postJson, type Account, type Overview } from "@/api";
import { day, money } from "@/format";
import { useAppLang } from "@/i18n";

const url = "/api/me/statement-check";
type Binding = {item_id: string; institution_id: string; account_id: string; currency: string};
type Ref = Omit<Binding, "institution_id"> & {day: string; cents: number; result?: {estimate_cents: number|null; comparison: string}};
type Data = {accounts: Binding[]; refs: Ref[]};
type Props = {d: Overview; month: string};
const control = "min-h-11 max-w-full min-w-0 rounded-lg border bg-background px-3 text-base";
const identity = (r: Omit<Ref, "cents">) => JSON.stringify([r.item_id,r.account_id,r.currency,r.day]);
function parseAmount(s: string) {
  if (!/^-?[0-9]{1,12}([.][0-9]{1,2})?$/.test(s.trim())) return null;
  const [whole, fraction = ""] = s.trim().replace("-", "").split(".");
  return (s.trim().startsWith("-") ? -1 : 1) * Number(whole + fraction.padEnd(2, "0"));
}

// Key private state to the active member, source and period, not just the React route.
export default function StatementCheck({d, month}: Props) {
  return <Check key={JSON.stringify([d.source.kind,d.member?.id,d.source.persona?.id,month,d.accounts.map(a=>[a.institution_id,a.id,a.currency])])} d={d} month={month}/>;
}
function Check({d, month}: Props) {
  const [lang] = useAppLang(); const L = (en: string, cn: string) => lang === "zh" ? cn : en;
  const member = d.source.kind === "account", demo = d.source.kind === "demo";
  const [data, setData] = useState<Data>({accounts:[], refs:[]});
  const [loaded, setLoaded] = useState(!member), [retry, setRetry] = useState(0);
  const [error, setError] = useState(false), [busy, setBusy] = useState(false);
  const [choice, setChoice] = useState(""), [picked, setPicked] = useState("");
  const [amount, setAmount] = useState("");
  const input = useRef<HTMLInputElement>(null);
  const [notice, setNotice] = useState("");
  const focusAmount = () => requestAnimationFrame(() => { input.current?.focus(); input.current?.select(); });
  useEffect(() => {
    if (!member) return;
    let active = true;
    getJson<Data>(url + "?month=" + encodeURIComponent(month)).then(v => {
      if (active) { setData(v); setLoaded(true); }
    }).catch(() => { if (active) setError(true); });
    return () => { active = false; };
  }, [member, month, retry, d]);
  const days = d.balances?.days ?? [];
  const candidates = d.accounts.flatMap(a => {
    if (!a.currency || a.group !== "credit" && a.group !== "cash") return [];
    const bindings = data.accounts.filter(b => b.account_id === a.id && b.currency === a.currency && b.institution_id === a.institution_id);
    if (member && bindings.length !== 1) return [];
    return [{a: {...a, currency: a.currency}, item_id: member ? bindings[0].item_id : a.institution_id ?? "demo"}];
  });
  const optionKey = (x: typeof candidates[number]) => JSON.stringify([x.item_id,x.a.id,x.a.currency]);
  const selection = candidates.find(x => optionKey(x) === choice) ?? candidates[0];
  function overlaps(a: Account | undefined) {
    const bank = d.institutions.find(b => b.id === a?.institution_id);
    return bank && "possible_overlap" in bank && bank.possible_overlap === true;
  }
  function estimate(a: Account | undefined, date: string) {
    if (!a || !hasBalance(a) || overlaps(a) || d.accounts.filter(x => x.id === a.id).length !== 1 || d.source.syncing) return null;
    const bank = d.institutions.find(i => i.id === a.institution_id);
    if (bank?.stale || bank?.error || bank?.duplicate || (member && (!bank?.synced_at || Date.now()/1000 - bank.synced_at > 86400))) return null;
    if (bank?.synced_at) {
      const sync = new Date(bank.synced_at * 1000);
      const last = [sync.getFullYear(), String(sync.getMonth()+1).padStart(2,"0"), String(sync.getDate()).padStart(2,"0")].join("-");
      if (date > last) return null;
    }
    const first = d.balances?.review_from?.[a.id], values = d.balances?.series?.[a.id];
    const n = values?.[days.indexOf(date)];
    return first && date >= first && values?.length === days.length && n !== undefined && Number.isSafeInteger(n) ? n : null;
  }
  const monthEnd = new Date(Date.UTC(Number(month.slice(0,4)),Number(month.slice(5)),0)).getUTCDate();
  const maxDay = [month + "-" + monthEnd, d.as_of].sort()[0];
  const closing = picked || days.filter(v => v.startsWith(month) && v <= maxDay && estimate(selection?.a, v) !== null).slice(-1)[0] || maxDay;
  const validDay = closing.startsWith(month + "-") && closing <= maxDay;
  const cents = parseAmount(amount);
  const draft = selection && {item_id:selection.item_id, account_id:selection.a.id, currency:selection.a.currency, day:closing};
  const exists = draft && data.refs.find(r => identity(r) === identity(draft));
  async function mutate(r: Ref, remove = false) {
    setBusy(true); setError(false); setNotice("");
    try {
      const key = {item_id:r.item_id, account_id:r.account_id, day:r.day, currency:r.currency};
      if (member && !remove) { setData(await postJson<Data>(url, {...key,cents:r.cents}, "PUT")); }
      else {
        if (member) await postJson(url,key,"DELETE");
        setData(prev => ({...prev,refs:[...prev.refs.filter(x => identity(x) !== identity(r)), ...(remove ? [] : [r])]}));
      }
      setNotice(remove ? L("Entry deleted.", "记录已删除。") : member ? L("Statement balance saved.", "账单余额已保存。") : L("Sample checked for this session.", "已核对此次演示记录。"));
      if (remove) {
        if (draft && identity(draft) === identity(r) && cents === r.cents) setAmount("");
        focusAmount();
      }
    } catch { setError(true); } finally { setBusy(false); }
  }
  if (!member && !demo) return null;
  return <section aria-labelledby="statement-check-title" className="mt-6 scroll-mt-16 border-t pt-5">
    <h3 id="statement-check-title" className="text-lg font-semibold">{L("Check a statement balance", "核对账单余额")}</h3>
    <p className="mt-1 text-sm text-muted-foreground">{member ? L("Compare the closing balance on your statement with the estimate for that day.", "用银行账单上的期末余额，与截止日的估算余额比较。") : L("Try a sample amount. It clears when you leave this month and stays out of downloads.", "输入示例金额试算。离开本月即清除，不计入下载文件。")}</p>
    {!loaded && !error && <p role="status">{L("Loading statement entries…", "正在加载账单记录…")}</p>}
    {error && <p role="alert" className="mt-2 text-sm">{L("Couldn’t finish that request. Try again.", "请求未完成，请重试。")}{!loaded && <button className={control} onClick={() => { setError(false); setRetry(v=>v+1); }}>{L("Retry", "重试")}</button>}</p>}
    <div className="mt-4 grid items-start gap-x-8 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
    {loaded && (!selection ? <p className="mt-3 text-sm">{L("No cash or credit card account available for this check.", "暂无可供核对的现金或信用卡账户。")}</p> : <form autoComplete="off" onSubmit={e => { e.preventDefault(); if (draft && validDay && cents !== null && !busy) void mutate({...draft,cents}); }}>
      <fieldset disabled={busy} className="grid min-w-0 grid-cols-2 gap-x-2 gap-y-3">
        <label className="col-span-2 grid min-w-0 gap-1 text-sm">{L("Statement account", "账单账户")}<select className={control} value={optionKey(selection)} onChange={e => {setNotice(""); setChoice(e.target.value); setAmount(""); setPicked("");}}>{candidates.map(x => <option key={optionKey(x)} value={optionKey(x)}>{[d.institutions.find(b=>b.id===x.a.institution_id)?.name,x.a.name,x.a.mask && "•• " + x.a.mask,x.a.currency].filter(Boolean).join(" · ")}</option>)}</select></label>
        <label className="grid min-w-0 gap-1 text-sm">{L("Statement closing date", "账单截止日")}<input type="date" className={control} min={month+"-01"} max={maxDay} value={closing} required onChange={e => {setPicked(e.target.value); setNotice("");}}/></label>
        <label className="grid min-w-0 gap-1 text-sm">{selection.a.group === "credit" ? L("Closing amount owed", "期末欠款") : L("Closing balance", "期末余额")} ({selection.a.currency})<input ref={input} className={control + " tabular-nums"} aria-describedby={amount && cents === null ? "statement-error" : selection.a.group === "credit" ? "statement-credit" : undefined} value={amount} inputMode="decimal" placeholder="0.00" maxLength={16} required aria-invalid={!!amount && cents === null} onChange={e=>{setAmount(e.target.value);setNotice("");}}/></label>
        {!!amount && cents === null && <p id="statement-error" role="status" className="col-span-2 text-sm">{L("Use digits and up to two decimal places, without commas.", "请输入数字，最多两位小数，不加千位分隔符。")}</p>}
        {selection.a.group === "credit" && <p id="statement-credit" className="col-span-2 text-sm text-muted-foreground">{L("Enter debt as a positive amount and a credit balance as negative.", "欠款填正数，溢缴款填负数。")}</p>}
        <button disabled={cents === null || !validDay || exists?.cents === cents} className="col-span-2 min-h-11 rounded-lg bg-foreground px-4 text-sm font-medium text-background disabled:opacity-50">{busy ? L("Working…", "处理中…") : exists ? L("Update balance", "更新余额") : member ? L("Save balance", "保存余额") : L("Check sample balance", "核对示例余额")}</button>
      </fieldset>
    </form>)}
    <div className="min-w-0" aria-live="polite">
    {notice && <p role="status" className="mt-3 text-sm font-medium lg:mt-0">{notice}</p>}
    {data.refs.map(r => {
      const candidate = candidates.find(x => x.a.id === r.account_id && x.a.currency === r.currency && x.item_id === r.item_id);
      const a = candidate?.a;
      const local = estimate(a,r.day);
      const n = overlaps(a) || r.result?.comparison === "possible_overlap" ? null : member && local !== null ? r.result?.estimate_cents ?? null : local;
      const delta = n === null ? null : r.cents - n;
      const signed = delta === null ? "—" : (delta > 0 ? "+" : "") + money(delta,r.currency,true);
      const reason = overlaps(a) || r.result?.comparison === "possible_overlap" ? L("No comparison: two bank connections may include this same account.", "无法比较：同一账户可能出现在两个银行连接中。") : a && !hasBalance(a) ? L("No comparison: the bank has not reported a usable balance.", "无法比较：银行尚未提供可用的余额。") : L("No comparison: the balance is out of date or posted history does not cover this day.", "无法比较：余额未更新，或已入账记录未覆盖当天。");
      return <article key={identity(r)} className="mt-2 border-t pt-3 text-sm">
        <h4 className="font-medium">{a?.name ?? L("Unavailable account", "不可用账户")} · {r.currency}</h4><p className="text-muted-foreground">{day(r.day)}</p>
        <dl className="mt-2 tabular-nums">{[[L("Statement", "账单余额"), money(r.cents,r.currency,true)], [L("Estimate", "估算余额"), money(n,r.currency,true)]].map(([label,value])=><div key={label} className="flex justify-between gap-3 py-0.5"><dt>{label}</dt><dd>{value}</dd></div>)}
        {delta !== null && <div className="mt-1 flex items-baseline justify-between gap-2 border-t pt-2"><dt>{delta > 0 ? L("Statement is higher", "账单高于估算") : delta < 0 ? L("Statement is lower", "账单低于估算") : L("Difference", "差额")}</dt><dd className="text-xl font-semibold">{signed}</dd></div>}</dl>
        {delta === null ? <p className="mt-2">{reason}</p> : delta === 0 ? <p>{L("Your entry matches the estimate.", "你输入的余额与估算一致。")}</p> : <p className="sr-only">{L("Statement minus estimate: ", "账单余额减去估算：")}{signed}</p>}
        <div className="flex gap-4">{candidate && <button disabled={busy} className="min-h-11 underline underline-offset-4" onClick={()=>{setChoice(optionKey(candidate));setPicked(r.day);setAmount((r.cents/100).toFixed(2));setNotice("");focusAmount();}}>{L("Edit amount", "修改金额")}</button>}
        <button disabled={busy} className="min-h-11 text-muted-foreground underline underline-offset-4" onClick={()=>void mutate(r,true)}>{L("Delete entry", "删除记录")}</button></div>
      </article>;
    })}</div></div>
    <details className="mt-2 mb-2 text-sm text-muted-foreground"><summary className="min-h-11 cursor-pointer py-3">{L("How the estimate is calculated", "估算余额是怎么算的？")}</summary>
    <p className="text-xs text-muted-foreground">{L("The estimate works back from the latest balance using posted transactions. Pending charges, posting times and missing history can cause differences. This is not a bank-certified reconciliation.", "估算按最新余额和已入账交易倒推。待入账交易、入账时间和缺失记录都可能造成差额。这不是银行认证的对账结果。")}</p></details>
  </section>;
}