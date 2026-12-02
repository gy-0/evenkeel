import { useEffect, useRef, useState } from "react";
import { BRAND } from "@/brand";
import { EASE_OUT } from "@/lib/motion";
import { AnimatePresence, motion } from "motion/react";
import { ArrowUp } from "lucide-react";
import { cn } from "@/lib/utils";
import MerchantLogo from "./MerchantLogo";

const MAYA_BANKS: [string, string][] = [["Chase", "chase.com"], ["Ally", "ally.com"], ["American Express", "americanexpress.com"], ["Fidelity", "fidelity.com"], ["Nelnet", "nelnet.com"]];

/** The same scripted answer in both languages the landing page speaks. */
type Bi = { en: string; zh: string };

/** A scripted run of Ask on the demo household. The answers are real outputs for Maya, not mock copy. */
export type DemoTurn = { q: Bi; steps: Bi[]; headline: Bi; tone: "good" | "note" | "warn"; answer: Bi; facts: { k: Bi; v: string }[] };

export const HERO_TURNS: DemoTurn[] = [
  {
    q: { en: "Should I spend $200 on dinner this week?", zh: "这周花 200 美元吃一顿晚饭，合适吗？" },
    steps: [
      { en: "Reading 6 accounts at 5 banks", zh: "读取 5 家银行的 6 个账户" },
      { en: "Comparing with your meals out", zh: "对照你平时的餐饮支出" },
      { en: "Checking bills due this week", zh: "检查本周到期的账单" },
    ],
    headline: { en: "Yes — but it's a splurge", zh: "可以，但属于奢侈一把" }, tone: "note",
    answer: {
      en: "It's 5.5× your typical meal out of $36.55, and takes eating out to $263.45 this month against your usual $113.01. Enjoy it, then keep the rest of the month's dinners in.",
      zh: "这顿是你平时一顿 $36.55 的 5.5 倍，会把本月餐饮推到 $263.45，而你平时只有 $113.01。吃可以，这个月剩下的晚饭收着点。",
    },
    facts: [
      { k: { en: "Typical meal out", zh: "平时一顿" }, v: "$36.55" },
      { k: { en: "Eating out, this month", zh: "本月餐饮" }, v: "$63.45 → $263.45" },
      { k: { en: "Free after bills", zh: "付完账单可动用" }, v: "$40,767.97" },
    ],
  },
  {
    q: { en: "I've got my eye on a $1,199 iPhone — is now the time?", zh: "我看上了 1,199 刀的 iPhone，现在适合买吗？" },
    steps: [
      { en: "Reading 6 accounts at 5 banks", zh: "读取 5 家银行的 6 个账户" },
      { en: "Averaging your last six months", zh: "按最近六个月取平均" },
      { en: "Checking debts and bills", zh: "核对债务与账单" },
    ],
    headline: { en: "Buy it — it's a big-ticket month", zh: "可以买，但属于大额支出" }, tone: "note",
    answer: {
      en: "Cash is fine: after the next 30 days of bills ($2,687.22) you'd still have $38,083.74. But it's 2.3 months of your savings ($530.47 a month). Clear the $489.61 at 24.49% on Blue Cash Preferred first, then buy after your next income lands.",
      zh: "现金没问题：付完未来 30 天的 $2,687.22 账单后还剩 $38,083.74。但这相当于你 2.3 个月的结余（每月 $530.47）。建议先还掉 Blue Cash Preferred 上 24.49% 利率的 $489.61，等下一笔收入到账再下单。",
    },
    facts: [
      { k: { en: "Monthly savings", zh: "每月结余" }, v: "$530.47" },
      { k: { en: "Emergency fund covers", zh: "应急金可撑" }, v: "8.6 → 8.4 months" },
      { k: { en: "High-interest debt", zh: "高息欠款" }, v: "$489.61 · 24.49%" },
    ],
  },
  {
    q: { en: "How am I doing financially?", zh: "我的财务状况怎么样？" },
    steps: [
      { en: "Reading 6 accounts at 5 banks", zh: "读取 5 家银行的 6 个账户" },
      { en: "Averaging your last six months", zh: "按最近六个月取平均" },
      { en: "Looking for expensive debt", zh: "找出高息债务" },
    ],
    headline: { en: "Solid cushion, thin margin", zh: "缓冲够厚，余量很薄" }, tone: "good",
    answer: {
      en: "Your cash covers 8.6 months of essentials, but you keep only 9% of what you earn and 2 of the last 6 months brought no income. Clearing the $489.61 on your Amex at 24.49% APR is the easiest win.",
      zh: "你的现金够覆盖 8.6 个月的必要开支，但你只留下收入的 9%，最近六个月里还有两个月没有收入。先还掉 Amex 上 24.49% 利率的 $489.61，是最容易的一步。",
    },
    facts: [
      { k: { en: "Income, monthly avg", zh: "月均收入" }, v: "$6,227.85" },
      { k: { en: "Spending, monthly avg", zh: "月均支出" }, v: "$5,697.38" },
      { k: { en: "Savings rate", zh: "储蓄率" }, v: "9%" },
    ],
  },
];

export type Phase = "typing" | "thinking" | "answer" | "hold";
const TONE = { good: "text-positive", note: "text-brand", warn: "text-warning" };
const cjk = (s: string) => /[぀-ヿ一-鿿]/.test(s);

export default function AskDemo({ turns = HERO_TURNS, zh = false, className, night = false, onPhase }: {
  turns?: DemoTurn[]; zh?: boolean; className?: string;
  /** Glass card for the dark Ask stage. */
  night?: boolean;
  /** Lets the stage around the card breathe with it. */
  onPhase?: (p: Phase) => void;
}) {
  const [i, setI] = useState(0);
  const [phase, setPhase] = useState<Phase>("typing");
  const [typed, setTyped] = useState(0);
  const [step, setStep] = useState(0);
  const [shown, setShown] = useState(0);
  const [visible, setVisible] = useState(true);
  const root = useRef<HTMLDivElement>(null);
  const l = <T,>(b: { en: T; zh: T }) => (zh ? b.zh : b.en);
  const turn = turns[i];
  const q = l(turn.q);
  const steps = turn.steps.map(l);
  const headline = l(turn.headline);
  const answer = l(turn.answer);
  const facts = turn.facts.map((f) => [l(f.k), f.v] as [string, string]);
  const words = cjk(answer) ? Array.from(answer) : answer.split(/(?<=\s)/);

  // Switching language mid-sentence would splice two answers together, so start the run over.
  useEffect(() => { setI(0); setTyped(0); setStep(0); setShown(0); setPhase("typing"); }, [zh]);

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
      if (typed < q.length) id = window.setTimeout(() => setTyped((n) => n + 1), cjk(q) ? 70 : 32 + Math.random() * 30);
      else id = window.setTimeout(() => { setPhase("thinking"); setStep(0); }, 450);
    } else if (phase === "thinking") {
      if (step < steps.length - 1) id = window.setTimeout(() => setStep((n) => n + 1), 720);
      else id = window.setTimeout(() => { setPhase("answer"); setShown(0); }, 720);
    } else if (phase === "answer") {
      if (shown < words.length) id = window.setTimeout(() => setShown((n) => n + (cjk(answer) ? 3 : 2)), 30);
      else id = window.setTimeout(() => setPhase("hold"), 200);
    } else {
      id = window.setTimeout(() => { setI((n) => (n + 1) % turns.length); setTyped(0); setPhase("typing"); }, 5200);
    }
    return () => window.clearTimeout(id);
  }, [phase, typed, step, shown, visible, q, answer, words.length, steps.length, turns.length]);

  useEffect(() => { onPhase?.(phase); }, [phase, onPhase]);

  const asked = phase !== "typing";
  return (
    <div ref={root} className={cn("relative w-full", className)} aria-label={zh ? `Ask ${BRAND}，示例问题演示` : `Ask ${BRAND}, playing example questions`}>
      <div className={cn("relative flex h-[460px] flex-col overflow-hidden rounded-[22px] border backdrop-blur-xl sm:h-[470px]",
        night ? "ask-glass border-white/[0.12] text-white" : "border-border bg-card/90 shadow-float")}>
        <span className={cn("ask-aurora", phase === "thinking" && "on")} aria-hidden="true" />
        <div className={cn("relative flex items-center gap-2.5 border-b px-5 py-3.5", night ? "border-white/10" : "border-border")}>
          <span className={cn("ai-orb size-6", phase === "thinking" && "is-thinking")} aria-hidden="true" />
          <p className="text-sm font-semibold">Ask {BRAND}</p>
          <span className={cn("ml-auto rounded-full px-2 py-0.5 text-[11px] font-medium", night ? "bg-white/10 text-white/70" : "bg-muted text-muted-foreground")}>{zh ? "演示" : "Demo"} · Maya</span>
        </div>

        <div className="relative flex-1 space-y-4 overflow-hidden px-5 pt-5">
          <AnimatePresence>
            {!asked && (
              <motion.div key="ctx" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0, transition: { duration: 0.2 } }}
                className="absolute inset-x-5 top-1/2 flex -translate-y-1/2 flex-col items-center gap-3 text-center">
                <div className="flex -space-x-2">{MAYA_BANKS.map(([n, d]) => <MerchantLogo key={d} name={n} logo={`/api/logo/${d}`} size="sm" className={night ? "ring-2 ring-[var(--ask-ink)]" : "ring-2 ring-card"} />)}</div>
                <p className={cn("text-sm", night ? "text-white/60" : "text-muted-foreground")}>
                  {zh ? <>5 家银行的 6 个账户 · 一整年的交易<br />用任何语言提问。</> : <>6 accounts at 5 banks · a year of transactions<br />Ask anything. In any language.</>}
                </p>
              </motion.div>
            )}
          </AnimatePresence>
          <AnimatePresence mode="wait">
            <motion.div key={`${i}-${zh}`} className="space-y-4" exit={{ opacity: 0, y: -8, transition: { duration: 0.25 } }}>
              {asked && (
                <motion.div initial={{ opacity: 0, y: 10, scale: 0.98 }} animate={{ opacity: 1, y: 0, scale: 1 }} transition={{ duration: 0.35, ease: EASE_OUT }} className="flex justify-end">
                  <span className={cn("max-w-[88%] rounded-2xl rounded-br-md px-3.5 py-2 text-sm", night ? "ask-bubble text-white" : "bg-primary text-primary-foreground")}>{q}</span>
                </motion.div>
              )}
              {phase === "thinking" && (
                <div className="space-y-1.5">
                  {steps.slice(0, step + 1).map((s, k) => (
                    <motion.p key={s} initial={{ opacity: 0, y: 4 }} animate={{ opacity: 1, y: 0 }} className={cn("flex items-center gap-2 text-sm", k < step && (night ? "text-white/50" : "text-muted-foreground"))}>
                      {k < step ? <span className="flex size-4 items-center justify-center rounded-full bg-positive/15 text-[10px] text-positive">✓</span> : <span className="ai-orb is-thinking size-4" />}
                      <span className={k === step ? "ai-shimmer font-medium" : ""}>{s}</span>
                    </motion.p>
                  ))}
                </div>
              )}
              {(phase === "answer" || phase === "hold") && (
                <div>
                  <motion.p initial={{ opacity: 0, y: 6, filter: "blur(6px)" }} animate={{ opacity: 1, y: 0, filter: "blur(0px)" }} transition={{ duration: 0.45, ease: EASE_OUT }}
                    className={cn("font-display text-[30px] leading-[1.1] tracking-[-0.01em]", night ? "ask-verdict" : TONE[turn.tone])}>{headline}</motion.p>
                  <p className={cn("mt-2 text-[14.5px] leading-relaxed", night ? "text-white/85" : "text-foreground")}>
                    {words.slice(0, shown).join("")}
                    {shown < words.length && <span className="ml-0.5 inline-block h-3.5 w-1.5 translate-y-0.5 animate-pulse rounded-sm bg-positive/70" />}
                  </p>
                  {phase === "hold" && (
                    <div className="mt-4 grid grid-cols-3 gap-2">
                      {facts.map(([k, v], n) => (
                        <motion.div key={k} initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: n * 0.07 }} className={cn("rounded-xl px-2.5 py-2", night ? "bg-white/[0.06] ring-1 ring-white/[0.07]" : "bg-muted")}>
                          <p className={cn("text-[10.5px] leading-snug", night ? "text-white/55" : "text-muted-foreground")}>{k}</p>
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
            <div className={cn("flex items-center gap-2 rounded-2xl py-2 pl-4 pr-2", night ? "bg-[var(--ask-field)]" : "bg-card")}>
              <span className="min-w-0 flex-1 truncate py-1.5 text-[15px]">
                {phase === "typing" ? <>{q.slice(0, typed)}<span className="ml-px inline-block h-4 w-px translate-y-0.5 animate-pulse bg-positive" /></> : <span className={night ? "text-white/45" : "text-muted-foreground"}>{zh ? "接着问…" : "Ask a follow-up…"}</span>}
              </span>
              <span className={cn("flex size-8 items-center justify-center rounded-xl transition-colors", phase === "typing" && typed > 0 ? (night ? "ask-send text-white" : "bg-primary text-primary-foreground") : (night ? "bg-white/10 text-white/50" : "bg-muted text-muted-foreground"))}><ArrowUp className="size-4" /></span>
            </div>
          </div>
        </div>
      </div>
      <div className="mt-3 flex justify-center gap-1.5" aria-hidden="true" data-ask-dots>
        {turns.map((_, k) => <span key={k} className={cn("h-1 rounded-full transition-all duration-300", k === i ? cn("w-6", night ? "bg-white" : "bg-primary") : cn("w-1.5", night ? "bg-white/25" : "bg-border"))} />)}
      </div>
    </div>
  );
}
