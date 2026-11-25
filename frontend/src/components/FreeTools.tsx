import { useEffect, useRef, useState } from "react";
import { motion } from "motion/react";
import type { Copy, Lang } from "@/copy";
import { cn } from "@/lib/utils";

const usd = (n: number) => "$" + Math.round(n).toLocaleString("en-US");
const grouped = (n: number) => Math.round(n).toLocaleString("en-US");

/** Money inputs are formatted when resting; while editing, punctuation is ignored and the text is never rewritten underneath the caret. */
function MoneyField({ label, value, onChange }: { label: string; value: number; onChange: (n: number) => void }) {
  const input = useRef<HTMLInputElement>(null);
  useEffect(() => {
    if (input.current && document.activeElement !== input.current) input.current.value = grouped(value);
  }, [value]);
  return (
    <label className="block text-sm">
      <span className="text-[#5b6b82]">{label}</span>
      <div className="mt-1 flex items-center rounded-xl border bg-white px-3 transition-colors focus-within:border-emerald-400">
        <span className="text-[#8792a2]">$</span>
        <input ref={input} type="text" inputMode="numeric" autoComplete="off" defaultValue={grouped(value)}
          onChange={(e) => {
            const raw = e.target.value.replace(/[^0-9]/g, "").slice(0, 9);
            onChange(Number(raw || 0));
          }}
          onBlur={(e) => { e.currentTarget.value = grouped(value); }}
          className="tnum h-10 w-full bg-transparent px-1.5 text-base outline-none sm:text-sm" />
      </div>
    </label>
  );
}

/** The planner's purchase math, without a bank: the same rules Ask uses, on numbers you type in. */
function Afford({ c, lang }: { c: Copy["tools"]; lang: Lang }) {
  const [income, setIncome] = useState(5200);
  const [essentials, setEssentials] = useState(3400);
  const [savings, setSavings] = useState(12000);
  const [price, setPrice] = useState(1199);
  const left = income - essentials;
  const cushion = essentials > 0 ? savings / essentials : 99;
  const after = essentials > 0 ? (savings - price) / essentials : 99;
  const share = left > 0 ? price / left : Infinity;
  const zh = lang === "zh";
  let tone = "text-emerald-700", head: string, body: string;
  if (price > savings) {
    tone = "text-rose-600"; head = zh ? "现在不行" : "Not right now";
    body = zh ? `${usd(price)} 超过了你能动用的 ${usd(savings)} 存款。` : `${usd(price)} is more than the ${usd(savings)} you could spend.`;
  } else if (left <= 0 || after < 3) {
    tone = "text-amber-600"; head = zh ? "有点吃力" : "It's a stretch";
    body = left <= 0
      ? (zh ? `你现在每月花的已经和赚的一样多，这笔钱只能从存款里出，存款会只够撑 ${after.toFixed(1)} 个月必需开支。` : `You already spend what you earn each month, so this comes straight out of savings, leaving ${after.toFixed(1)} months of essentials.`)
      : (zh ? `买完后存款只够撑 ${after.toFixed(1)} 个月必需开支，低于常说的 3 个月安全线。` : `Afterwards your savings cover ${after.toFixed(1)} months of essentials, under the usual 3-month floor.`);
  } else if (share <= 0.1) {
    head = zh ? "轻松" : "Comfortably";
    body = zh ? `只占你每月结余 ${usd(left)} 的 ${Math.round(share * 100)}%。` : `It's ${Math.round(share * 100)}% of the ${usd(left)} you keep each month.`;
  } else if (share <= 1) {
    head = zh ? "可以" : "Yes";
    body = zh ? `占每月结余 ${usd(left)} 的 ${Math.round(share * 100)}%，存款仍能撑 ${after.toFixed(1)} 个月。` : `It's ${Math.round(share * 100)}% of the ${usd(left)} you keep each month, and your savings still cover ${after.toFixed(1)} months.`;
  } else {
    tone = "text-sky-700"; head = zh ? "可以，但属于大额" : "Yes, but it's a big one";
    body = zh ? `相当于你 ${share.toFixed(1)} 个月的结余。存款仍能撑 ${after.toFixed(1)} 个月，建议等下一笔收入到账再买。` : `It's ${share.toFixed(1)} months of what you keep. Your savings still cover ${after.toFixed(1)} months; buying after your next payday keeps the cushion intact.`;
  }
  const field = (label: string, v: number, set: (n: number) => void) => <MoneyField label={label} value={v} onChange={set} />;
  return (
    <div className="grid gap-6 md:grid-cols-2">
      <div className="space-y-3">
        {field(c.income, income, setIncome)}
        {field(c.essentials, essentials, setEssentials)}
        {field(c.savings, savings, setSavings)}
        {field(c.price, price, setPrice)}
      </div>
      <div className="flex flex-col justify-center rounded-2xl border bg-white p-6" aria-live="polite">
        <p className="text-xs font-medium uppercase tracking-wide text-[#5b6b82]">{c.verdictTitle}</p>
        <motion.p key={head} initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} className={cn("mt-2 font-display text-4xl leading-none", tone)}>{head}</motion.p>
        <p className="mt-3 text-[15px] leading-relaxed text-[#1a2b3f]">{body}</p>
        <div className="mt-5 h-2.5 rounded-full bg-[#eef2f6]">
          <motion.div animate={{ width: `${Math.min(100, (Math.max(0, after) / 12) * 100)}%` }} transition={{ duration: 0.5 }} className={cn("h-full rounded-full", after < 3 ? "bg-amber-500" : after < 6 ? "bg-teal-500" : "bg-emerald-500")} />
        </div>
        <p className="mt-1.5 text-xs text-[#5b6b82]">{zh ? `存款能撑的月数：${cushion.toFixed(1)} → ${Math.max(0, after).toFixed(1)}` : `Months of essentials covered: ${cushion.toFixed(1)} → ${Math.max(0, after).toFixed(1)}`}</p>
        <p className="mt-4 border-t pt-3 text-xs leading-relaxed text-[#5b6b82]">
          {zh ? "计算方法：每月结余 = 到手收入 − 必需开支；现金缓冲 = 可动用存款 ÷ 每月必需开支。不假设投资收益、税率变化或未来加薪。"
            : "How this was worked out: monthly leftover is take-home pay minus essentials; the cushion is spendable savings divided by one month of essentials. No investment return, tax change or future raise is assumed."}
        </p>
      </div>
    </div>
  );
}

const SUBS: [string, number][] = [
  ["Netflix", 17.99], ["Spotify", 11.99], ["YouTube Premium", 13.99], ["Amazon Prime", 14.99], ["Disney+", 9.99], ["Max", 16.99],
  ["Hulu", 9.99], ["Apple iCloud+", 2.99], ["ChatGPT Plus", 20], ["Adobe Creative Cloud", 59.99], ["Gym membership", 40], ["Audible", 14.95],
];

function Subscriptions({ c, lang }: { c: Copy["tools"]; lang: Lang }) {
  const [on, setOn] = useState<Record<string, boolean>>({ Netflix: true, Spotify: true, "Amazon Prime": true, "Apple iCloud+": true });
  const [prices, setPrices] = useState<Record<string, number>>(Object.fromEntries(SUBS));
  const month = SUBS.reduce((s, [n]) => s + (on[n] ? prices[n] : 0), 0);
  return (
    <div className="grid gap-6 md:grid-cols-[1.4fr_1fr]">
      <div>
        <p className="mb-3 text-sm text-[#5b6b82]">{c.subsP} {lang === "zh" ? "价格可以改成你实际付的。" : "Edit any price to match yours."}</p>
        <ul className="grid gap-2 sm:grid-cols-2">
          {SUBS.map(([n]) => (
            <li key={n} className={cn("flex items-center gap-2 rounded-xl border bg-white px-3 py-2 transition-colors", on[n] && "border-emerald-300 bg-emerald-50/50")}>
              <input type="checkbox" className="size-4 accent-emerald-600" checked={!!on[n]} onChange={(e) => setOn({ ...on, [n]: e.target.checked })} aria-label={n} />
              <span className="flex-1 truncate text-sm">{n}</span>
              <span className="text-xs text-[#8792a2]">$</span>
              <input type="number" step="0.01" min={0} value={prices[n]} onChange={(e) => setPrices({ ...prices, [n]: Math.max(0, Number(e.target.value) || 0) })}
                className="tnum w-16 bg-transparent text-right text-base outline-none sm:text-sm" aria-label={`${n} price`} />
            </li>
          ))}
        </ul>
      </div>
      <div className="flex flex-col justify-center rounded-2xl border bg-white p-6">
        <p className="tnum font-display text-6xl leading-none">{usd(month * 12)}</p>
        <p className="mt-1 text-[#5b6b82]">{c.perYear} · {usd(month)} {c.perMonth}</p>
        <p className="mt-4 text-sm leading-relaxed text-[#1a2b3f]">
          {lang === "zh" ? `这相当于每天 ${usd((month * 12) / 365)}。连接银行后，Plainsight 会自动找出你所有的订阅，并在涨价时提醒你。`
            : `That's ${usd((month * 12) / 365)} a day. Link a bank and Plainsight finds every subscription for you, and tells you when one goes up.`}
        </p>
      </div>
    </div>
  );
}

export default function FreeTools({ c, lang }: { c: Copy["tools"]; lang: Lang }) {
  const [tab, setTab] = useState<"afford" | "subs">("afford");
  return (
    <div>
      <div className="mb-6 inline-flex rounded-full border bg-white p-1">
        {(["afford", "subs"] as const).map((t) => (
          <button key={t} onClick={() => setTab(t)} className={cn("rounded-full px-4 py-1.5 text-sm font-medium transition-colors", tab === t ? "bg-[#0a2540] text-white" : "text-[#425466] hover:text-[#0a2540]")}>
            {t === "afford" ? c.afford : c.subs}
          </button>
        ))}
      </div>
      {tab === "afford" ? <Afford c={c} lang={lang} /> : <Subscriptions c={c} lang={lang} />}
    </div>
  );
}
