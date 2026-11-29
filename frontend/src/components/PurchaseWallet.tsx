import { useEffect, useState } from "react";
import { getJson } from "@/api";
import { BUCKET_LABEL, pct, type CardTerms } from "@/cardlib";
import { money } from "@/format";

type Market = "us" | "ca";
type Card = Pick<CardTerms, "id" | "name" | "earn" | "base_rate_pct" | "reward_kind" | "point_value_cents" | "notes" | "notes_zh">;
const field = "mt-1 block min-h-11 w-full min-w-0 rounded-xl border border-input bg-card px-3 text-base";
function cents(input: string) {
  if (!/^\d{1,7}(?:\.\d{0,2})?$/.test(input)) return null;
  const [whole, fraction = ""] = input.split(".");
  return Number(whole) * 100 + Number(fraction.padEnd(2, "0"));
}

export default function PurchaseWallet({ zh, initialCountry }: { zh: boolean; initialCountry: Market }) {
  const [open, setOpen] = useState(() => window.location.hash === "#wallet");
  const [market, setMarket] = useState(initialCountry);
  return <details id="wallet" open={open} className="surface mt-7 px-5 sm:px-7" onToggle={e => setOpen(e.currentTarget.open)}>
    <summary className="cursor-pointer py-4 font-medium">{zh ? "这笔消费，用我已有的哪张卡？" : "Which of my cards should I use for this purchase?"}</summary>
    {open && <section aria-label={zh ? "比较已有的卡" : "Compare my cards"} className="max-w-2xl space-y-4 pb-6 text-sm">
      <p className="text-muted-foreground">{zh ? "选择至少两张你已有的卡。卡片选择和消费金额只留在此页面，不会保存。" : "Choose at least two cards you already own. Your selections and purchase amount stay on this page and aren’t saved."}</p>
      <label className="block max-w-52">{zh ? "发卡地区" : "Card market"}<select className={field} value={market} onChange={e => setMarket(e.target.value as Market)}><option value="us">{zh ? "美国" : "United States"}</option><option value="ca">{zh ? "加拿大" : "Canada"}</option></select></label>
      <WalletForm key={market} market={market} zh={zh} />
    </section>}
  </details>;
}

function WalletForm({ market, zh }: { market: Market; zh: boolean }) {
  const [catalog, setCatalog] = useState<Card[]>([]);
  const [failed, setFailed] = useState(false);
  const [attempt, retry] = useState(0);
  const [ids, select] = useState<string[]>([]);
  const [category, changeCategory] = useState("groceries");
  const [amount, setAmount] = useState("");
  const [settings, setSettings] = useState<Record<string, { tier?: number; room?: string }>>({});
  useEffect(() => {
    let active = true;
    setFailed(false);
    getJson<Card[]>("/api/cards/wallet/" + market).then(cards => {
      if (active) setCatalog(cards.sort((a,b) => a.name.localeCompare(b.name)));
    }).catch(() => { if (active) setFailed(true); });
    return () => { active = false; };
  }, [market, attempt]);
  const cur = market === "ca" ? "CAD" : "USD";
  const spend = cents(amount);
  const rows = catalog.filter(c => ids.includes(c.id)).map(card => {
    const key = card.id + ":" + category;
    const options = card.earn.filter(e => e.bucket === category);
    const index = settings[key]?.tier ?? (options.length ? 0 : -1);
    const entry = options[index];
    const room = settings[key]?.room || "";
    const capped = entry?.cap_annual_cents != null;
    const remaining = capped && room ? cents(room) : 0;
    const eligible = spend !== null && remaining !== null ? (capped ? Math.min(remaining, spend, entry.cap_annual_cents!) : spend) : 0;
    // Catalogue rates already express cash-equivalent percent. Integer basis points prevent double valuation.
    const base = Math.round(card.base_rate_pct * 100);
    const rate = Math.round((entry?.rate_pct ?? card.base_rate_pct) * 100);
    const reward = Math.round((eligible * rate + ((spend ?? 0) - eligible) * base) / 10000);
    return { card, key, options, index, entry, room, capped, remaining, reward };
  });
  const valid = rows.length >= 2 && spend !== null && spend > 0 && rows.every(r => r.remaining !== null);
  const ranked = [...rows].sort((a,b) => b.reward - a.reward);
  return <>
    {failed ? <p role="alert">{zh ? "卡片目录未能载入。" : "The catalogue didn’t load."} <button className="underline" onClick={() => retry(attempt + 1)}>{zh ? "重试" : "Try again"}</button></p> :
      <label className="block">{zh ? "添加已有的卡" : "Add a card you own"}<select className={field} value="" disabled={!catalog.length} onChange={e => { if (e.target.value) select([...ids, e.target.value]); }}>
        <option value="">{catalog.length ? (zh ? "选择卡片…" : "Choose a card…") : (zh ? "正在载入…" : "Loading…")}</option>
        {catalog.filter(c => !ids.includes(c.id)).map(c => <option key={c.id} value={c.id}>{c.name}</option>)}
      </select></label>}
    <div className="grid gap-3 sm:grid-cols-2">
      <label>{zh ? "消费类别" : "Purchase category"}<select className={field} value={category} onChange={e => changeCategory(e.target.value)}>{Object.entries(BUCKET_LABEL).map(([k,v]) => <option key={k} value={k}>{zh ? v.zh : v.en}</option>)}</select></label>
      <label>{zh ? "消费金额" : "Purchase amount"} ({cur})<input className={field} inputMode="decimal" autoComplete="off" value={amount} placeholder="0.00" onChange={e => setAmount(e.target.value)} aria-invalid={!!amount && (!spend || spend < 0)} /></label>
    </div>
    {amount && !spend && <p role="status">{zh ? "请输入大于零的金额，最多七位整数、两位小数。" : "Enter a positive amount with up to seven digits and two decimal places."}</p>}
    {rows.map(({card,key,options,index,entry,capped,remaining,room}) => <div key={card.id} className="space-y-2 border-t pt-3">
      <div className="flex items-baseline justify-between gap-3"><strong>{card.name}</strong><button className="min-h-9 underline" aria-label={(zh ? "移除 " : "Remove ") + card.name} onClick={() => select(ids.filter(i => i !== card.id))}>{zh ? "移除" : "Remove"}</button></div>
      {options.length > 0 && <label className="block">{zh ? "适用比例" : "Applicable rate"}<select className={field} value={index} onChange={e => setSettings({...settings,[key]: {tier:Number(e.target.value)}})}>
        {options.map((v,i) => <option key={i} value={i}>{pct(v.rate_pct)} · {zh ? "类别比例" : "category rate"}{options.length > 1 ? " " + (i+1) : ""}</option>)}<option value={-1}>{pct(card.base_rate_pct)} · {zh ? "基础比例" : "base rate"}</option>
      </select></label>}
      {entry?.note && <p lang={(zh && entry.note_zh) ? "zh" : "en"} className="text-xs text-muted-foreground">{(zh && entry.note_zh) ? entry.note_zh : entry.note}</p>}
      {capped && <label className="block">{zh ? "本期剩余可获加成的消费额度" : "Eligible spend left before the cap"} ({cur})<input className={field} inputMode="decimal" autoComplete="off" placeholder="0.00" value={room} aria-invalid={remaining === null} onChange={e => setSettings({...settings,[key]: {...settings[key],room:e.target.value}})} />
        <span className="mt-1 block text-xs text-muted-foreground">{remaining === null ? (zh ? "请输入有效金额，最多两位小数。" : "Enter a valid amount with up to two decimal places.") : (zh ? "不知道剩余额度？留空将按基础比例估算。" : "Not sure what’s left? Leave blank to estimate at the base rate.")}</span></label>}
      <details><summary className="cursor-pointer text-muted-foreground">{zh ? "卡片细则" : "Card conditions"}</summary><p lang={(zh && card.notes_zh) ? "zh" : "en"} className="mt-1 text-xs text-muted-foreground">{(zh && card.notes_zh) ? card.notes_zh : card.notes}</p></details>
    </div>)}
    <div aria-live="polite" aria-atomic="true" className="rounded-xl bg-muted/50 p-4">
      {valid ? <><h2 className="font-medium">{zh ? "这笔消费的预计奖励" : "Estimated rewards on this purchase"}</h2>
        <ol className="mt-2 divide-y">{ranked.map(({card,reward}) => <li key={card.id} className="flex justify-between gap-4 py-2"><span>{card.name}{card.reward_kind !== "cash" && !!card.point_value_cents && <small className="block text-muted-foreground">{zh ? `每积分按 ${card.point_value_cents} 分估值` : `Points valued at ${card.point_value_cents}¢ each`}</small>}</span><strong className="tnum shrink-0">{money(reward,cur,true)}</strong></li>)}</ol>
        {ranked[0].reward === ranked[1].reward && <p>{zh ? "最高预计奖励并列。" : "The highest estimates are tied."}</p>}</> : <p>{zh ? "选择至少两张卡，填好金额后即可比较。" : "Choose at least two cards and enter the amount to compare."}</p>}
    </div>
    <p className="text-xs leading-relaxed text-muted-foreground">{zh ? "按全额还款估算，不计年费、开卡奖励和商户附加费。实际奖励取决于商户编码、活动资格及积分兑换方式。轮换类别按目录平均比例估算，不代表本期实际比例。" : "Assumes you pay in full. Excludes annual fees, welcome bonuses and merchant surcharges. Merchant coding, offer eligibility and point redemption can change the result. Rotating categories use catalogue averages, not this quarter’s actual rate."}</p>
  </>;
}
