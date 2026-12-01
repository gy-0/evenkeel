import { useEffect, useRef, useState } from "react";
import { BRAND } from "@/brand";
import { EASE_OUT } from "@/lib/motion";
import { AnimatePresence, motion } from "motion/react";
import { ArrowUp } from "lucide-react";
import { cn } from "@/lib/utils";
import MerchantLogo from "./MerchantLogo";

const MAYA_BANKS: [string, string][] = [["Chase", "chase.com"], ["Ally", "ally.com"], ["American Express", "americanexpress.com"], ["Fidelity", "fidelity.com"], ["Nelnet", "nelnet.com"]];

/** A scripted run of Ask on the demo household. The answers are real outputs for Maya, not mock copy. */
export type DemoTurn = { q: string; steps: string[]; headline: string; tone: "good" | "note" | "warn"; answer: string; facts: [string, string][] };

export const HERO_TURNS: DemoTurn[] = [
  {
    q: "Should I spend $200 on dinner this week?",
    steps: ["Reading 6 accounts at 5 banks", "Comparing with your meals out", "Checking bills due this week"],
    headline: "Yes — but it's a splurge", tone: "note",
    answer: "It's 5.5× your typical meal out of $36.55, and takes eating out to $263.45 this month against your usual $113.01. Enjoy it, then keep the rest of the month's dinners in.",
    facts: [["Typical meal out", "$36.55"], ["Eating out, this month", "$63.45 → $263.45"], ["Free after bills", "$40,767.97"]],
  },
  {
    q: "我看上了 1,199 刀的 iPhone，现在适合买吗？",
    steps: ["Reading 6 accounts at 5 banks", "Averaging your last six months", "Checking debts and bills"],
    headline: "可以买，但属于大额支出", tone: "note",
    answer: "现金没问题：付完未来 30 天的 $2,687.22 账单后还剩 $38,083.74。但这相当于你 2.3 个月的结余（每月 $530.47）。建议先还掉 Blue Cash Preferred 上 24.49% 利率的 $489.61，等下一笔收入到账再下单。",
    facts: [["每月结余", "$530.47"], ["应急金可撑", "8.6 → 8.4 个月"], ["高息欠款", "$489.61 · 24.49%"]],
  },
  {
    q: "How am I doing financially?",
    steps: ["Reading 6 accounts at 5 banks", "Averaging your last six months", "Looking for expensive debt"],
    headline: "Solid cushion, thin margin", tone: "good",
    answer: "Your cash covers 8.6 months of essentials, but you keep only 9% of what you earn and 2 of the last 6 months brought no income. Clearing the $489.61 on your Amex at 24.49% APR is the easiest win.",
    facts: [["Income, monthly avg", "$6,227.85"], ["Spending, monthly avg", "$5,697.38"], ["Savings rate", "9%"]],
  },
];

type Phase = "typing" | "thinking" | "answer" | "hold";
const TONE = { good: "text-positive", note: "text-brand", warn: "text-warning" };
const cjk = (s: string) => /[぀-ヿ一-鿿]/.test(s);

export default function AskDemo({ turns = HERO_TURNS, className }: { turns?: DemoTurn[]; className?: string }) {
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
    <div ref={root} className={cn("relative w-full", className)} aria-label={`Ask ${BRAND}, playing example questions`}>
      <div className="relative flex h-[460px] flex-col overflow-hidden rounded-[22px] border border-border bg-card/90 shadow-float backdrop-blur-xl sm:h-[470px]">
        <span className={cn("ask-aurora", phase === "thinking" && "on")} aria-hidden="true" />
        <div className="relative flex items-center gap-2.5 border-b border-border px-5 py-3.5">
          <span className={cn("ai-orb size-6", phase === "thinking" && "is-thinking")} aria-hidden="true" />
          <p className="text-sm font-semibold">Ask {BRAND}</p>
          <span className="ml-auto rounded-full bg-muted px-2 py-0.5 text-[11px] font-medium text-muted-foreground">Demo · Maya</span>
        </div>

        <div className="relative flex-1 space-y-4 overflow-hidden px-5 pt-5">
          <AnimatePresence>
            {!asked && (
              <motion.div key="ctx" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0, transition: { duration: 0.2 } }}
                className="absolute inset-x-5 top-1/2 flex -translate-y-1/2 flex-col items-center gap-3 text-center">
                <div className="flex -space-x-2">{MAYA_BANKS.map(([n, d]) => <MerchantLogo key={d} name={n} logo={`/api/logo/${d}`} size="sm" className="ring-2 ring-card" />)}</div>
                <p className="text-sm text-muted-foreground">6 accounts at 5 banks · a year of transactions<br />Ask anything. In any language.</p>
              </motion.div>
            )}
          </AnimatePresence>
          <AnimatePresence mode="wait">
            <motion.div key={i} className="space-y-4" exit={{ opacity: 0, y: -8, transition: { duration: 0.25 } }}>
              {asked && (
                <motion.div initial={{ opacity: 0, y: 10, scale: 0.98 }} animate={{ opacity: 1, y: 0, scale: 1 }} transition={{ duration: 0.35, ease: EASE_OUT }} className="flex justify-end">
                  <span className="max-w-[88%] rounded-2xl rounded-br-md bg-primary px-3.5 py-2 text-sm text-primary-foreground">{t.q}</span>
                </motion.div>
              )}
              {phase === "thinking" && (
                <div className="space-y-1.5">
                  {t.steps.slice(0, step + 1).map((s, k) => (
                    <motion.p key={s} initial={{ opacity: 0, y: 4 }} animate={{ opacity: 1, y: 0 }} className={cn("flex items-center gap-2 text-sm", k < step && "text-muted-foreground")}>
                      {k < step ? <span className="flex size-4 items-center justify-center rounded-full bg-positive/15 text-[10px] text-positive">✓</span> : <span className="ai-orb is-thinking size-4" />}
                      <span className={k === step ? "ai-shimmer font-medium" : ""}>{s}</span>
                    </motion.p>
                  ))}
                </div>
              )}
              {(phase === "answer" || phase === "hold") && (
                <div>
                  <motion.p initial={{ opacity: 0, y: 6, filter: "blur(6px)" }} animate={{ opacity: 1, y: 0, filter: "blur(0px)" }} transition={{ duration: 0.45, ease: EASE_OUT }}
                    className={cn("font-display text-[30px] leading-[1.1] tracking-[-0.01em]", TONE[t.tone])}>{t.headline}</motion.p>
                  <p className="mt-2 text-[14.5px] leading-relaxed text-foreground">
                    {words.slice(0, shown).join("")}
                    {shown < words.length && <span className="ml-0.5 inline-block h-3.5 w-1.5 translate-y-0.5 animate-pulse rounded-sm bg-positive/70" />}
                  </p>
                  {phase === "hold" && (
                    <div className="mt-4 grid grid-cols-3 gap-2">
                      {t.facts.map(([k, v], n) => (
                        <motion.div key={k} initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: n * 0.07 }} className="rounded-xl bg-muted px-2.5 py-2">
                          <p className="text-[10.5px] leading-snug text-muted-foreground">{k}</p>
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
            <div className="flex items-center gap-2 rounded-2xl bg-card py-2 pl-4 pr-2">
              <span className="min-w-0 flex-1 truncate py-1.5 text-[15px]">
                {phase === "typing" ? <>{t.q.slice(0, typed)}<span className="ml-px inline-block h-4 w-px translate-y-0.5 animate-pulse bg-positive" /></> : <span className="text-muted-foreground">Ask a follow-up…</span>}
              </span>
              <span className={cn("flex size-8 items-center justify-center rounded-xl transition-colors", phase === "typing" && typed > 0 ? "bg-primary text-primary-foreground" : "bg-muted text-muted-foreground")}><ArrowUp className="size-4" /></span>
            </div>
          </div>
        </div>
      </div>
      <div className="mt-3 flex justify-center gap-1.5" aria-hidden="true">
        {turns.map((_, k) => <span key={k} className={cn("h-1 rounded-full transition-all duration-300", k === i ? "w-6 bg-primary" : "w-1.5 bg-border")} />)}
      </div>
    </div>
  );
}
