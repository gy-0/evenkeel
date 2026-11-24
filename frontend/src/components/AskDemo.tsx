import { useEffect, useRef, useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import { ArrowUp } from "lucide-react";
import { cn } from "@/lib/utils";
import MerchantLogo from "./MerchantLogo";

const MAYA_BANKS: [string, string][] = [["Chase", "chase.com"], ["Ally", "ally.com"], ["American Express", "americanexpress.com"], ["Fidelity", "fidelity.com"], ["Nelnet", "nelnet.com"]];

/** A scripted run of Ask on the demo household, using answers captured from real calculations for Maya. */
export type DemoTurn = { q: string; steps: string[]; headline: string; tone: "good" | "note" | "warn"; answer: string; facts: [string, string][] };

export const HERO_TURNS: DemoTurn[] = [
  {
    q: "Should I spend $200 on dinner this week?",
    steps: ["Reading 6 accounts at 5 banks", "Comparing with your meals out", "Checking bills due this week"],
    headline: "Yes — but it's a splurge", tone: "note",
    answer: "It's 5.0× your typical meal out of $39.88, and takes eating out to $200 this month against your usual $146.91. It uses 5% of the $4,227.30 you usually have left each month.",
    facts: [["Typical meal out", "$39.88"], ["Eating out, this month", "$0 → $200"], ["Share of leftover", "5%"]],
  },
  {
    q: "Can I afford a $1,199 iPhone right now?",
    steps: ["Reading 6 accounts at 5 banks", "Averaging your last six months", "Checking debts and bills"],
    headline: "Yes, but it's a big one", tone: "note",
    answer: "Shopping would reach $1,504.11 this month against your usual $443.67, using 28% of the $4,227.30 you usually keep. Your income is irregular, so I'd wait until the next client payment lands.",
    facts: [["Kept each month", "$4,227.30"], ["Cushion", "14.5 → 14.3 months"], ["Free after bills", "$65,259.52"]],
  },
  {
    q: "How am I doing financially?",
    steps: ["Reading 6 accounts at 5 banks", "Averaging your last six months", "Looking for expensive debt"],
    headline: "Strong cushion, one loose end", tone: "good",
    answer: "Your cash covers 14.5 months of essentials and you keep about 42% of what you earn. The main loose end is $656.39 on Blue Cash Preferred at 24.49% APR; income is irregular, so the cushion matters.",
    facts: [["Income, monthly avg", "$10,089.04"], ["Spending, monthly avg", "$5,861.74"], ["Savings rate", "42%"]],
  },
];

export const ZH_TURNS: DemoTurn[] = [
  {
    q: "这周花 200 刀吃顿晚饭，你建议吗？",
    steps: ["读取 5 家银行的 6 个账户", "对比你平时外出吃饭的花费", "检查这周要付的账单"],
    headline: "可以，但算奢侈一顿", tone: "note",
    answer: "这顿 $200 是你平时一次外食 $39.88 的 5 倍，会让本月外食达到 $200（平常整月约 $146.91）。它只用掉每月通常结余的 5%，想吃可以，后面几顿收着点。",
    facts: [["平时一顿外食", "$39.88"], ["本月外食", "$0 → $200"], ["占每月结余", "5%"]],
  },
  {
    q: "我看上了 1,199 刀的 iPhone，现在适合买吗？",
    steps: ["读取 5 家银行的 6 个账户", "计算你近 6 个月的平均收支", "检查负债和账单"],
    headline: "可以买，但属于大额支出", tone: "note",
    answer: "买下后，本月购物会达到 $1,504.11，而你通常整月只花 $443.67；这会用掉每月通常结余 $4,227.30 的 28%。你的收入不稳定，最好等下一笔客户款到账再下单。",
    facts: [["每月结余", "$4,227.30"], ["现金缓冲", "14.5 → 14.3 个月"], ["付完账单后可用", "$65,259.52"]],
  },
  {
    q: "我现在的财务状况怎么样？",
    steps: ["读取 5 家银行的 6 个账户", "计算你近 6 个月的平均收支", "查找高息负债"],
    headline: "缓冲扎实，有一处高息欠款", tone: "good",
    answer: "你的现金可以覆盖 14.5 个月的必需开支，而且大约能存下收入的 42%。主要漏洞是 Blue Cash Preferred 上 $656.39、利率 24.49% 的欠款；收入不稳定，所以这笔缓冲很重要。",
    facts: [["月均收入", "$10,089.04"], ["月均支出", "$5,861.74"], ["储蓄率", "42%"]],
  },
];

type Phase = "typing" | "thinking" | "answer" | "hold";
const TONE = { good: "text-emerald-700", note: "text-sky-700", warn: "text-amber-600" };
const cjk = (s: string) => /[぀-ヿ一-鿿]/.test(s);

export default function AskDemo({ turns = HERO_TURNS, className, lang = "en" }: { turns?: DemoTurn[]; className?: string; lang?: "en" | "zh" }) {
  const zh = lang === "zh";
  const [i, setI] = useState(0);
  const [phase, setPhase] = useState<Phase>("typing");
  const [typed, setTyped] = useState(0);
  const [step, setStep] = useState(0);
  const [shown, setShown] = useState(0);
  const [visible, setVisible] = useState(true);
  const root = useRef<HTMLDivElement>(null);
  const t = turns[i];
  const words = cjk(t.answer) ? Array.from(t.answer) : t.answer.split(/(?<=\s)/);

  // Only play while on screen.
  useEffect(() => {
    const el = root.current;
    if (!el) return;
    const io = new IntersectionObserver(([e]) => setVisible(e.isIntersecting), { threshold: 0.2 });
    io.observe(el);
    return () => io.disconnect();
  }, []);

  useEffect(() => {
    if (!visible) return;
    let id = 0;
    if (phase === "typing") {
      if (typed < t.q.length) id = window.setTimeout(() => setTyped((n) => n + 1), cjk(t.q) ? 70 : 32 + Math.random() * 30);
      else id = window.setTimeout(() => { setPhase("thinking"); setStep(0); }, 450);
    } else if (phase === "thinking") {
      if (step < t.steps.length - 1) id = window.setTimeout(() => setStep((n) => n + 1), 720);
      else id = window.setTimeout(() => { setPhase("answer"); setShown(0); }, 720);
    } else if (phase === "answer") {
      if (shown < words.length) id = window.setTimeout(() => setShown((n) => n + (cjk(t.answer) ? 3 : 2)), 30);
      else id = window.setTimeout(() => setPhase("hold"), 200);
    } else {
      id = window.setTimeout(() => { setI((n) => (n + 1) % turns.length); setTyped(0); setPhase("typing"); }, 5200);
    }
    return () => window.clearTimeout(id);
  }, [phase, typed, step, shown, visible, t, words.length, turns.length]);

  const asked = phase !== "typing";
  return (
    <div ref={root} className={cn("relative w-full text-[#0a2540]", className)} aria-label="Ask Plainsight, playing example questions">
      <div className="relative flex h-[460px] flex-col overflow-hidden rounded-[22px] border border-white/80 bg-white/90 shadow-float backdrop-blur-xl sm:h-[470px]">
        <span className={cn("ask-aurora", phase === "thinking" && "on")} aria-hidden="true" />
        <div className="relative flex items-center gap-2.5 border-b border-[#e3e8ee]/70 px-5 py-3.5">
          <span className={cn("ai-orb size-6", phase === "thinking" && "is-thinking")} aria-hidden="true" />
          <p className="text-sm font-semibold">{zh ? "问问 Plainsight" : "Ask Plainsight"}</p>
          <span className="ml-auto rounded-full bg-[#f1f4f8] px-2 py-0.5 text-[11px] font-medium text-[#5b6b82]">{zh ? "演示 · Maya" : "Demo · Maya"}</span>
        </div>

        <div className="relative flex-1 space-y-4 overflow-hidden px-5 pt-5">
          <AnimatePresence>
            {!asked && (
              <motion.div key="ctx" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0, transition: { duration: 0.2 } }}
                className="absolute inset-x-5 top-1/2 flex -translate-y-1/2 flex-col items-center gap-3 text-center">
                <div className="flex -space-x-2">{MAYA_BANKS.map(([n, d]) => <MerchantLogo key={d} name={n} logo={`/api/logo/${d}`} size="sm" className="ring-2 ring-white" />)}</div>
                <p className="text-sm text-[#5b6b82]">{zh ? <>5 家银行的 6 个账户 · 一整年的交易<br />随便问，用什么语言都行。</> : <>6 accounts at 5 banks · a year of transactions<br />Ask anything. In any language.</>}</p>
              </motion.div>
            )}
          </AnimatePresence>
          <AnimatePresence mode="wait">
            <motion.div key={i} className="space-y-4" exit={{ opacity: 0, y: -8, transition: { duration: 0.25 } }}>
              {asked && (
                <motion.div initial={{ opacity: 0, y: 10, scale: 0.98 }} animate={{ opacity: 1, y: 0, scale: 1 }} transition={{ duration: 0.35, ease: [0.25, 1, 0.5, 1] }} className="flex justify-end">
                  <span className="max-w-[88%] rounded-2xl rounded-br-md bg-[#0a2540] px-3.5 py-2 text-sm text-white">{t.q}</span>
                </motion.div>
              )}
              {phase === "thinking" && (
                <div className="space-y-1.5">
                  {t.steps.slice(0, step + 1).map((s, k) => (
                    <motion.p key={s} initial={{ opacity: 0, y: 4 }} animate={{ opacity: 1, y: 0 }} className={cn("flex items-center gap-2 text-sm", k < step && "text-[#5b6b82]")}>
                      {k < step ? <span className="flex size-4 items-center justify-center rounded-full bg-emerald-500/15 text-[10px] text-emerald-700">✓</span> : <span className="ai-orb is-thinking size-4" />}
                      <span className={k === step ? "ai-shimmer font-medium" : ""}>{s}</span>
                    </motion.p>
                  ))}
                </div>
              )}
              {(phase === "answer" || phase === "hold") && (
                <div>
                  <motion.p initial={{ opacity: 0, y: 6, filter: "blur(6px)" }} animate={{ opacity: 1, y: 0, filter: "blur(0px)" }} transition={{ duration: 0.45, ease: [0.25, 1, 0.5, 1] }}
                    className={cn("font-display text-[30px] leading-[1.1] tracking-[-0.01em]", TONE[t.tone])}>{t.headline}</motion.p>
                  <p className="mt-2 text-[14.5px] leading-relaxed text-[#1a2b3f]">
                    {words.slice(0, shown).join("")}
                    {shown < words.length && <span className="ml-0.5 inline-block h-3.5 w-1.5 translate-y-0.5 animate-pulse rounded-sm bg-emerald-500/70" />}
                  </p>
                  {phase === "hold" && (
                    <div className="mt-4 grid grid-cols-3 gap-2">
                      {t.facts.map(([k, v], n) => (
                        <motion.div key={k} initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: n * 0.07 }} className="rounded-xl bg-[#f1f4f8] px-2.5 py-2">
                          <p className="text-[10.5px] leading-snug text-[#5b6b82]">{k}</p>
                          <p className="tnum text-[13px] font-semibold">{v}</p>
                        </motion.div>
                      ))}
                    </div>
                  )}
                </div>
              )}
            </motion.div>
          </AnimatePresence>
        </div>

        <div className="relative px-4 pb-4 pt-2">
          <div className="ask-glow rounded-2xl">
            <div className="flex items-center gap-2 rounded-2xl bg-white py-2 pl-4 pr-2">
              <span className="min-w-0 flex-1 truncate py-1.5 text-[15px]">
                {phase === "typing" ? <>{t.q.slice(0, typed)}<span className="ml-px inline-block h-4 w-px translate-y-0.5 animate-pulse bg-emerald-500" /></> : <span className="text-[#8792a2]">{zh ? "接着问…" : "Ask a follow-up…"}</span>}
              </span>
              <span className={cn("flex size-8 items-center justify-center rounded-xl text-white transition-colors", phase === "typing" && typed > 0 ? "bg-[#0a2540]" : "bg-[#c9d2dd]")}><ArrowUp className="size-4" /></span>
            </div>
          </div>
        </div>
      </div>
      <div className="mt-3 flex justify-center gap-1.5" aria-hidden="true">
        {turns.map((_, k) => <span key={k} className={cn("h-1 rounded-full transition-all duration-300", k === i ? "w-6 bg-[#0a2540]" : "w-1.5 bg-[#c9d2dd]")} />)}
      </div>
    </div>
  );
}
