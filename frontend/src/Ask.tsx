import { EASE_OUT } from "@/lib/motion";
import { useScrollFade } from "@/useScrollFade";
import { BRAND } from "@/brand";
import { track } from "@/analytics";
import { goPlus } from "@/plus";
import { useEffect, useRef, useState, useMemo } from "react";
import { AnimatePresence, motion } from "motion/react";
import { ArrowUp, Brain, Check, ChevronDown, RotateCcw, Sparkles, Target } from "lucide-react";
import { postJson, type ApiError, type GoalSpec, type MemoryFact } from "@/api";
import MerchantLogo from "@/components/MerchantLogo";
import MemoryPanel, { MemoryChip } from "@/components/MemoryPanel";
import { Odometer } from "@/components/motion";
import AnswerCards, { Tip, type Card as AnswerCard } from "@/components/AnswerCards";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { day, money, pretty, symbol } from "@/format";
import { ASK_EXAMPLES_ZH, useAppLang, useLang } from "@/i18n";
import { cn } from "@/lib/utils";
import { TextShimmer } from "@/components/fx/TextShimmer";

export type AskAnswer = {
  question: string; intent: string; router: "rules" | "llm"; currency: string; as_of: string;
  headline: string | null; answer: string; verdict?: "yes" | "comfortable" | "splurge" | "big" | "stretch" | "tight" | "no";
  facts: { label: string; value: string }[]; method: string[];
  transactions: { id: string; date: string; name: string; merchant: string | null; display_name?: string | null; amount_cents: number; category_name: string; account_name: string; logo?: string | null }[];
  items: { merchant: string; date?: string; amount_cents: number; prior_avg_cents?: number; variable?: boolean; logo?: string | null }[];
  suggestions: string[];
  followups: string[];
  tools?: { name: string; args: Record<string, unknown> }[];
  checked?: boolean;
  widgets?: AnswerCard[];
  tip?: string;
  goal?: GoalSpec;
  asks_left?: number | null;
  memory?: { fact: string; duplicate: boolean };
  /** When a Plus feature answered with the gate instead of the engine: which feature, so the upsell can name it. */
  plus_gate?: string;
  memory_note?: { facts: string[]; text: string };
};

type Turn = { id: number; question: string; state: "loading" | "done" | "error"; res?: AskAnswer; err?: ApiError };

const examplesFor = (cur: string) => {
  const d = symbol(cur);
  return [
    // short questions first: the typewriter loops these in a 266px-wide input, and a sentence that never
    // finishes reads as broken rather than alive — the longer ones still appear as chips below
    "How am I doing financially?",
    `Can I afford a ${d}1,199 iPhone?`,
    "How am I doing financially?",
    "What am I paying for subscriptions?",
    "How can I save more each month?",
    "What if I lose my job?",
    "What bills are due in the next 2 weeks?",
    "Which credit card is best for my spending?",
  ];
};
const reduceMotion = () => typeof window !== "undefined" && !!window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;

/** Types an example question out, holds it, erases it, then moves to the next one. */
function useTypewriter(active: boolean, list: string[]): string {
  const [text, setText] = useState("");
  useEffect(() => {
    if (!active) return;
    if (reduceMotion()) { setText(list[0]); return; }
    let i = 0, n = 0, deleting = false, timer = 0;
    const tick = () => {
      const full = list[i];
      if (!deleting) {
        n += 1;
        setText(full.slice(0, n));
        if (n === full.length) { deleting = true; timer = window.setTimeout(tick, 2200); return; }
        timer = window.setTimeout(tick, 38 + Math.random() * 40);
      } else {
        n -= 2;
        setText(full.slice(0, Math.max(0, n)));
        if (n <= 0) { deleting = false; n = 0; i = (i + 1) % list.length; timer = window.setTimeout(tick, 380); return; }
        timer = window.setTimeout(tick, 16);
      }
    };
    timer = window.setTimeout(tick, 500);
    return () => window.clearTimeout(timer);
  }, [active, list]);
  return text;
}

export default function Ask({ body, hidden, prefill, endpoint = "/api/ask", onGoal, onMemory, onForgetMemory, onEditMemory, memory = [], onPrefillConsumed, fill, page, className }: {
  body: Record<string, unknown>; hidden: string[]; prefill?: { q: string; n: number } | null; endpoint?: string; onGoal?: (g: GoalSpec) => void; onPrefillConsumed?: () => void; fill?: boolean;
  /** What Plainsight remembers: passed with every question, visible and editable through the panel. */
  memory?: MemoryFact[]; onMemory?: (text: string) => void; onForgetMemory?: (id: string) => void; onEditMemory?: (id: string, text: string) => void;
  /** The full Ask page: a welcoming empty state and the input pinned to the bottom. */
  page?: boolean; className?: string;
}) {
  const [lang] = useAppLang();
  const zh = lang === "zh";
  const cur = (body as { currency?: string }).currency ?? "USD";
  const examples = useMemo(
    () => (zh ? ASK_EXAMPLES_ZH.map((x) => x.replace(/\$(?=\d)/g, symbol(cur))) : examplesFor(cur)),
    [zh, cur],
  );
  const chipsFade = useScrollFade<HTMLDivElement>();
  const [q, setQ] = useState("");
  const [turns, setTurns] = useState<Turn[]>([]);
  const [open, setOpen] = useState<Set<number>>(new Set());
  const [focused, setFocused] = useState(false);
  const [memoryOpen, setMemoryOpen] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  const thread = useRef<HTMLOListElement>(null);
  const nextId = useRef(1);
  const busy = turns.some((t) => t.state === "loading");
  const typed = useTypewriter(!q && !focused && turns.length === 0, examples);
  const last = turns[turns.length - 1];
  const root = useRef<HTMLDivElement>(null);
  // A question sent from the command palette: bring Ask into view and ask it.
  useEffect(() => {
    if (!prefill) return;
    if (!page) root.current?.scrollIntoView({ behavior: "smooth", block: "center" });
    ask(prefill.q);
    // Consumed once: without this a remount (a goal being added, a bank refresh) would silently re-ask the question.
    onPrefillConsumed?.();
  }, [prefill?.n]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    const el = thread.current?.lastElementChild as HTMLElement | null;
    el?.scrollIntoView({ behavior: reduceMotion() ? "auto" : "smooth", block: "nearest" });
  }, [turns.length, last?.state]);

  async function ask(question: string) {
    const text = question.trim();
    if (!text || busy) return;
    const id = nextId.current++;
    setQ("");
    setTurns((ts) => [...ts.slice(-19), { id, question: text, state: "loading" }]);
    try {
      const history = turns.filter((t) => t.state === "done" && t.res).slice(-6).map((t) => ({ question: t.question, answer: t.res!.answer }));
      track("ask_asked", { turn: history.length });   // that a question was asked; never the question itself
      const res = await postJson<AskAnswer>(endpoint, { ...body, question: text, hidden, history, memory });
      setTurns((ts) => ts.map((t) => (t.id === id ? { ...t, state: "done", res } : t)));
    } catch (e) {
      setTurns((ts) => ts.map((t) => (t.id === id ? { ...t, state: "error", err: e as ApiError } : t)));
    }
    input.current?.focus({ preventScroll: true });
  }

  function onKey(e: React.KeyboardEvent<HTMLInputElement>) {
    if (e.key === "ArrowUp" && !q && turns.length) { e.preventDefault(); setQ(turns[turns.length - 1].question); }
    else if (e.key === "Escape") setQ("");
  }

  const follow = last?.state === "done" ? (last.res!.followups.length ? last.res!.followups : last.res!.suggestions) : [];
  // The example list repeats one question so the typewriter loop breathes; chips must not.
  const chips = turns.length === 0 ? [...new Set(examples)].slice(0, page ? 6 : 4) : busy ? [] : follow;
  // Full-page Ask on a phone: no frame around the conversation, one swipeable row of follow-ups.
  const slim = !!page;

  return (
    <Card ref={root} className={cn("ask relative gap-0 overflow-visible p-0", fill && "flex h-full flex-col overflow-hidden", slim && "max-sm:rounded-none max-sm:border-0 max-sm:bg-transparent max-sm:shadow-none max-sm:ring-0 max-sm:overflow-visible", className)} aria-label="Ask about your money">
      <span className={cn("ask-aurora", busy && "on")} aria-hidden="true" />
      <div className={cn("relative flex items-start justify-between gap-3 px-4 pt-5 sm:px-6 sm:pt-6", slim && "max-sm:px-0 max-sm:pt-1")}>
        <div className="flex items-center gap-3">
          <span className={cn("ai-orb size-9 shrink-0", slim && "max-sm:size-7", busy && "is-thinking")} aria-hidden="true" />
          <div>
            <h2 className="font-semibold leading-tight">Ask {BRAND}</h2>
            <p className="flex items-center gap-x-1.5 text-xs text-muted-foreground">
              <span className="hidden min-[400px]:inline">{zh ? "你的私人财务规划师，每个数字都由程序核对。" : "Your planner. Every number checked."}</span>
            </p>
          </div>
        </div>
        <div className="flex items-center">
          {onMemory && (
            <Button variant="ghost" size="sm" onClick={() => setMemoryOpen((v) => !v)} aria-expanded={memoryOpen}
              className={cn(memoryOpen && "bg-accent")} title={zh ? `${BRAND} 记得的事` : `Things ${BRAND} remembers`}>
              <Brain /><span className="sr-only sm:not-sr-only">{zh ? "记得的事" : "Memory"}</span>
              {memory.length > 0 && <span className="rounded-full bg-[var(--tab-active)] px-1.5 text-[11px] font-semibold tabular-nums text-[var(--acc)]">{memory.length}</span>}
            </Button>
          )}
          {turns.length > 0 && (
            <Button variant="ghost" size="sm" onClick={() => { setTurns([]); setOpen(new Set()); input.current?.focus(); }}>
              <RotateCcw /><span className="sr-only sm:not-sr-only">{zh ? "新对话" : "New conversation"}</span>
            </Button>
          )}
        </div>
      </div>
      {onMemory && onForgetMemory && onEditMemory && (
        <MemoryPanel memory={memory} open={memoryOpen} onClose={() => setMemoryOpen(false)} zh={zh}
          onAdd={onMemory} onRemove={onForgetMemory} onEdit={onEditMemory} />
      )}

      {page && turns.length === 0 && (
        <div className="relative flex min-h-0 flex-1 flex-col items-center justify-center overflow-hidden px-6 py-4 text-center">
          <span className="ai-orb size-12 sm:size-16" aria-hidden="true" />
          <p className="mt-4 font-display text-[24px] leading-tight tracking-[-0.01em] sm:text-[36px]">{zh ? "关于你的钱，想知道什么？" : "What would you like to know about your money?"}</p>
          <p className="mt-2 hidden max-w-sm text-sm sm:block text-muted-foreground">{zh ? "能不能买、够不够用、钱去了哪。每个数字都有账可查。" : "Whether you can afford it, whether it's enough, where it went. Every number verified."}</p>
        </div>
      )}
      {turns.length > 0 && (
        <ol ref={thread} className={cn("ask-thread relative mt-4 flex flex-col gap-5 overflow-y-auto overscroll-contain px-4 pt-2 sm:px-6 [mask-image:linear-gradient(to_bottom,transparent,black_20px)]", slim && "max-sm:mt-2 max-sm:px-0", fill ? "min-h-0 flex-1" : "max-h-[min(72vh,760px)]")}>
          <AnimatePresence initial={false}>
            {turns.map((t, i) => {
              const latest = i === turns.length - 1;
              const expanded = latest || open.has(t.id);
              return (
                <motion.li key={t.id} className={cn("ask-turn flex flex-col gap-2", latest && "latest")}
                  initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.25, ease: "easeOut" }}>
                  <div className="ask-q flex justify-end"><span className="max-w-[85%] rounded-2xl rounded-br-md bg-primary px-4 py-2 text-sm text-primary-foreground">{t.question}</span></div>
                  {t.state === "loading" && (
                    <Thinking question={t.question} />
                  )}
                  {t.state === "error" && (
                    <div className="ask-a rounded-2xl rounded-tl-md bg-[var(--recessed)] px-4 py-3 text-sm">
                      <p className="text-destructive" role="alert">{t.err?.message ?? "Something went wrong."}</p>
                      <Button variant="link" size="sm" className="h-auto px-0" onClick={() => { setTurns((ts) => ts.filter((x) => x.id !== t.id)); ask(t.question); }}>{zh ? "再试一次" : "Try again"}</Button>
                    </div>
                  )}
                  {t.state === "done" && t.res && (expanded
                    ? <Answer res={t.res} latest={latest} onGoal={onGoal} onMemory={onMemory} zh={zh} member={endpoint.includes("/me/")} onCollapse={latest ? undefined : () => setOpen((s) => { const n = new Set(s); n.delete(t.id); return n; })} />
                    : (
                      <button className="ask-a ask-collapsed flex w-full items-baseline gap-3 rounded-2xl rounded-tl-md bg-[var(--recessed)] px-4 py-2.5 text-left text-sm hover:bg-[var(--tab-active)]"
                        onClick={() => setOpen((s) => new Set(s).add(t.id))} aria-expanded="false">
                        {t.res.headline && <b className={cn("tnum shrink-0 font-medium", verdictColor(t.res.verdict))}>{t.res.headline}</b>}
                        <span className="min-w-0 truncate text-muted-foreground">{t.res.answer}</span>
                        <ChevronDown className="ml-auto size-4 shrink-0 self-center text-muted-foreground" />
                      </button>
                    ))}
                </motion.li>
              );
            })}
          </AnimatePresence>
        </ol>
      )}

      <div className={cn("relative space-y-3 px-4 pb-5 pt-4 sm:px-6 sm:pb-6", slim && "max-sm:space-y-2 max-sm:px-0 max-sm:pb-2 max-sm:pt-2")}>
        {chips.length > 0 && (
          <div ref={chipsFade.ref} className={cn("chips flex items-center gap-2", chipsFade.fadeClass, (page && turns.length === 0) || slim ? "-mx-4 flex-nowrap overflow-x-auto px-4 [scrollbar-width:none] sm:mx-0 sm:flex-wrap sm:px-0 [&::-webkit-scrollbar]:hidden" : "flex-wrap")}>
            {turns.length > 0 && <span className={cn("text-xs text-muted-foreground", slim && "max-sm:hidden")}>{zh ? "接着问" : "Ask next"}</span>}
            {chips.map((s) => (
              <button key={s} onClick={() => ask(s)}
                className={cn("chip rounded-full border bg-background px-3 py-1.5 text-xs text-muted-foreground transition-colors hover:border-primary/40 hover:bg-accent hover:text-accent-foreground", ((page && turns.length === 0) || slim) && "shrink-0 whitespace-nowrap")}>
                {s}
              </button>
            ))}
          </div>
        )}
        <form className="ask-glow rounded-[22px]" onSubmit={(e) => { e.preventDefault(); ask(q); }}>
          <div className="relative flex items-center gap-2 rounded-[22px] bg-card py-2 pl-4 pr-2 shadow-[var(--shadow-card)] ring-1 ring-border">
            {turns.length === 0 && <span className="ask-shimmer" aria-hidden="true" />}
            <Sparkles className="size-4 shrink-0 text-[var(--acc)]" />
            <div className="relative min-w-0 flex-1">
              <input ref={input} value={q} onChange={(e) => setQ(e.target.value)} onKeyDown={onKey}
                onFocus={() => setFocused(true)} onBlur={() => setFocused(false)} maxLength={300}
                aria-label={zh ? "你的问题" : "Your question"} autoComplete="off" enterKeyHint="send"
                className="w-full bg-transparent py-2 text-base text-foreground outline-none" />
              {!q && (
                <span className="pointer-events-none absolute inset-0 flex items-center truncate text-base text-muted-foreground" aria-hidden="true">
                  {turns.length ? (zh ? "继续追问…" : "Ask a follow-up…") : focused ? (zh ? "关于你的钱，随便问…" : "Ask anything about your money…") : <>{typed}<span className="ml-px inline-block h-5 w-px animate-pulse bg-foreground" /></>}
                </span>
              )}
            </div>
            <Button type="submit" size="icon" className="ask-send size-9 shrink-0 rounded-xl" disabled={busy || !q.trim()} aria-label="Ask"><ArrowUp /></Button>
          </div>
        </form>
      </div>
    </Card>
  );
}

function verdictColor(v?: AskAnswer["verdict"]) {
  return v === "yes" || v === "comfortable"
    ? "text-positive"
    : v === "tight" || v === "stretch"
      ? "text-warning"
      : v === "no" ? "text-negative" : "";
}

/** What Ask is doing while the model and the calculations run, in the order it really does them. */
function steps(q: string, zh = false): string[] {
  const s = q.toLowerCase();
  const pick = (en: [string, string], cn: [string, string]) => (zh ? cn : en);
  const mid =
    /afford|should i|buy|worth|买|值得/.test(s) ? pick(["Comparing it with how you usually spend", "Checking bills before your next payday"], ["对比你平时的花法", "核对下次进账前要付的账单"]) :
    /cancel|取消|退订/.test(s) ? pick(["Finding that subscription in your recurring charges", "Adding up what cancelling saves over a year"], ["在固定扣款里找到这项订阅", "算一算取消后一年能省多少"]) :
    /subscri|订阅|会员/.test(s) ? pick(["Separating subscriptions from everyday bills", "Checking each one for price rises"], ["把订阅和日常账单分开", "逐项检查有没有涨价"]) :
    /bill|due|upcoming|账单|待付/.test(s) ? pick(["Collecting every recurring charge", "Ordering them by what's due first"], ["汇总每一笔固定扣款", "按到期先后排好"]) :
    /interest|apr|apy|利息|利率/.test(s) ? pick(["Reading the rate on each debt and deposit", "Costing the debt and crediting the savings"], ["读取每笔欠款和存款的利率", "算出欠款的成本和存款的收益"]) :
    /paycheck|payday|get paid|发工资|工资/.test(s) ? pick(["Looking for steady paycheques in your income", "Working out when the next one lands"], ["在收入里找固定的工资", "推算下一笔什么时候到"]) :
    /invest|401k|ira|brokerage|投资/.test(s) ? pick(["Reading your investment accounts", "Separating growth from contributions"], ["读取你的投资账户", "把增值和存入分开"]) :
    /net worth|净资产/.test(s) ? pick(["Adding up every asset", "Subtracting every debt"], ["加总每一项资产", "减去每一笔欠款"]) :
    /rent|房租/.test(s) ? pick(["Finding the rent in your recurring charges", "Checking it against last month"], ["在固定扣款里找到房租", "和上个月对比"]) :
    /save|saving|budget|存|预算/.test(s) ? pick(["Averaging your last six months", "Separating what you keep from what you spend"], ["取最近六个月的平均", "把留下的和花掉的分开"]) :
    /doing|health|财务/.test(s) ? pick(["Averaging your last six months", "Measuring your cushion against the essentials"], ["取最近六个月的平均", "用必要开支衡量你的安全垫"]) :
    /income|earn|收入|赚/.test(s) ? pick(["Picking income out from transfers and refunds", "Comparing the rhythm month by month"], ["把收入和转账、退款区分开", "逐月比较节奏"]) :
    /biggest|largest|最大|大额/.test(s) ? pick(["Ranking this month's transactions by size", "Checking them against your usual"], ["按金额给本月交易排序", "和你平时的水平对比"]) :
    /grocer|restaurant|eat|dining|菜|饭|吃/.test(s) ? pick(["Pulling every transaction in that category", "Comparing with your usual month"], ["找出这个类别的每一笔交易", "和你平常的月份对比"]) :
    pick(["Finding the transactions that matter", "Checking what's coming up"], ["找出相关的交易", "看看接下来要付什么"]);
  return [zh ? "读取你的账户" : "Reading your accounts", ...mid, zh ? "写出回答，核对数字" : "Writing it up, numbers checked"];
}

function Thinking({ question }: { question: string }) {
  const { zh } = useLang();
  const list = steps(question, zh);
  const [n, setN] = useState(0);
  useEffect(() => {
    const t = window.setInterval(() => setN((x) => Math.min(x + 1, list.length - 1)), 1300);
    return () => window.clearInterval(t);
  }, [list.length]);
  return (
    <div className="ask-a flex w-full max-w-sm flex-col gap-1.5 rounded-2xl rounded-tl-md bg-card px-4 py-3 shadow-[var(--shadow-card)]" role="status" aria-label={zh ? "正在计算" : "Working it out"}>
      {list.slice(0, n + 1).map((label, i) => (
        <motion.p key={label} initial={{ opacity: 0, y: 4 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.25 }}
          className={cn("flex items-center gap-2 text-sm", i < n ? "text-muted-foreground" : "")}>
          {i < n
            ? <span className="flex size-4 items-center justify-center rounded-full bg-foreground/[0.08] text-[10px] text-foreground">✓</span>
            : <span className="ai-orb is-thinking size-4" />}
          {i === n ? <TextShimmer className="font-medium">{label}</TextShimmer> : <span className={i === n ? "ai-shimmer font-medium" : ""}>{label}</span>}
        </motion.p>
      ))}
    </div>
  );
}

/** Reveals an answer the way it would be spoken: a few words at a time (characters, for Chinese and Japanese). */
function Streamed({ text, live }: { text: string; live: boolean }) {
  const parts = useRef<string[]>([]);
  parts.current = /[\u3040-\u30ff\u4e00-\u9fff]/.test(text) ? Array.from(text) : text.split(/(?<=\s)/);
  const [n, setN] = useState(live ? 0 : parts.current.length);
  useEffect(() => {
    if (!live) return;
    const cjk = /[\u3040-\u30ff\u4e00-\u9fff]/.test(text);
    const t = window.setInterval(() => setN((x) => { if (x >= parts.current.length) { window.clearInterval(t); return x; } return x + (cjk ? 3 : 2); }), 28);
    return () => window.clearInterval(t);
  }, [text, live]);
  return <>{parts.current.slice(0, n).join("")}{n < parts.current.length && <span className="ml-0.5 inline-block h-4 w-1.5 translate-y-0.5 animate-pulse rounded-sm bg-foreground/60" />}</>;
}

function GoalButton({ goal, onGoal, currency }: { goal: GoalSpec; onGoal: (g: GoalSpec) => void; currency: string }) {
  const { zh } = useLang();
  const [done, setDone] = useState(false);
  const monthly = money(goal.cents, currency);
  return (
    <motion.div initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.4, ease: EASE_OUT }}
      className={cn("mt-4 overflow-hidden rounded-2xl border transition-colors", "border-transparent bg-muted")}>
      <div className="flex items-center gap-4 px-4 py-3.5 sm:px-5">
        <span className={cn("flex size-10 shrink-0 items-center justify-center rounded-xl", "bg-card text-foreground/75 shadow-[0_0_0_1px_var(--border)]")}>
          {done ? <Check className="size-5" /> : <Target className="size-5" />}
        </span>
        <div className="min-w-0 flex-1">
          <p className="text-xs font-medium text-muted-foreground">{done ? (zh ? "已开始跟踪" : "Now tracking") : (zh ? "建议的目标" : "Proposed goal")}</p>
          <p className="mt-0.5 truncate text-sm font-medium">{goal.label} · <span className="tnum text-base">{monthly}</span>{zh ? "/月" : "/mo"}</p>
        </div>
        <Button size="sm" className={cn("shrink-0 rounded-full px-4", done && "pointer-events-none opacity-0")} onClick={() => { onGoal(goal); setDone(true); }}>
          {zh ? "开始跟踪" : "Track it"}
        </Button>
      </div>
      {done && <p className="border-t px-4 py-2 text-xs text-muted-foreground sm:px-5">{zh ? "已放进「规划 → 目标」，每个月会更新进度。" : "Tracked under Plan → Goals. Progress against this cap updates every month."}</p>}
    </motion.div>
  );
}

function Answer({ res, latest, onCollapse, onGoal, onMemory, zh, member }: { res: AskAnswer; latest: boolean; onCollapse?: () => void; onGoal?: (g: GoalSpec) => void; onMemory?: (text: string) => void; zh?: boolean; member?: boolean }) {
  const cur = res.currency;
  const moneyHeadline = !!res.headline && /^[−+-]?C?\$[\d,]/.test(res.headline);
  const [all, setAll] = useState(false);
  const cardsCoverItems = !!res.widgets?.some((w) => w.type === "timeline" || (w.type === "bars" && w.rows.some((r) => r.logo !== undefined)) || (w.type === "trend" && ["income", "cash_flow"].includes(res.intent)) || res.intent === "top_categories");
  const rows = [...(cardsCoverItems ? [] : res.items.map((i, n) => ({ key: i.merchant + n, kind: "item" as const, i }))), ...res.transactions.map((t) => ({ key: t.id, kind: "txn" as const, t }))];
  const shown = all ? rows : rows.slice(0, 4);
  return (
    <div className="ask-a rounded-2xl rounded-tl-md border bg-card p-4 sm:p-5" aria-live={latest ? "polite" : undefined}>
      {res.headline && (
        <motion.div initial={latest ? { opacity: 0, y: 6, filter: "blur(6px)" } : false} animate={{ opacity: 1, y: 0, filter: "blur(0px)" }} transition={{ duration: 0.45, ease: EASE_OUT }}
          className={cn("ask-head tnum break-words font-display text-[28px] leading-[1.12] tracking-[-0.01em] sm:text-4xl", verdictColor(res.verdict))}>
          {latest && moneyHeadline ? <Odometer value={res.headline} /> : res.headline}
        </motion.div>
      )}
      <p className="mt-3 max-w-[68ch] text-[15.5px] leading-[1.7] text-foreground/90"><Streamed text={res.answer} live={latest} /></p>
      {res.memory_note && (
        <motion.aside initial={latest ? { opacity: 0, y: 6 } : false} animate={{ opacity: 1, y: 0 }} transition={{ delay: latest ? 0.4 : 0, duration: 0.35 }}
          className="recessed mt-3 px-3.5 py-2.5">
          <p className="flex items-start gap-2 text-[13.5px] leading-snug text-foreground/85">
            <span className="mt-0.5 shrink-0"><Brain className="size-3.5 text-muted-foreground" /></span>
            <span>{res.memory_note.text}</span>
          </p>
        </motion.aside>
      )}
      {res.widgets?.length ? <AnswerCards cards={res.widgets} cur={cur} live={latest} zh={!!zh || /[\u4e00-\u9fff]/.test(res.answer)} /> : res.facts.some((f) => f.label !== "You asked about") && (
        <dl className="mt-4 grid grid-cols-2 gap-2 sm:grid-cols-3">
          {res.facts.filter((f) => f.label !== "You asked about").slice(0, 6).map((f, i) => (
            <motion.div key={f.label} initial={latest ? { opacity: 0, y: 6 } : false} animate={{ opacity: 1, y: 0 }} transition={{ delay: latest ? 0.5 + i * 0.06 : 0, duration: 0.3 }}
              className="recessed px-3 py-2">
              <dt className="text-[11px] leading-snug text-muted-foreground">{f.label}</dt>
              <dd className="tnum mt-0.5 text-[17px] font-light tracking-[-0.02em]">{f.value}</dd>
            </motion.div>
          ))}
        </dl>
      )}
      {res.tip && (
        <div className="space-y-1.5">
          <Tip text={res.tip} />
          {onMemory && <PinTip text={res.tip} zh={!!zh} onSave={onMemory} />}
        </div>
      )}
      {res.goal && onGoal && <GoalButton goal={res.goal} onGoal={onGoal} currency={cur} />}
      {res.memory && !res.memory.duplicate && onMemory && <MemoryChip fact={res.memory.fact} zh={!!zh} onSave={onMemory} />}
      {res.plus_gate && (
        <div className="recessed mt-4 px-4 py-3.5" data-testid="ask-plus-gate">
          <p className="text-sm text-muted-foreground">
            {zh ? "24 个月推演引擎是 Plus 的一部分。" : "The 24-month projection engine is part of Plus."}
          </p>
          {member && (
            <button type="button" onClick={() => { void goPlus("year"); }} data-testid="ask-gate-plus"
              className="mt-2 inline-flex h-9 items-center rounded-full bg-primary px-4 text-sm font-medium text-primary-foreground transition-transform hover:scale-[1.02]">
              {zh ? "了解 Plus" : "See Plus"}
            </button>
          )}
        </div>
      )}
      {typeof res.asks_left === "number" && res.asks_left <= 3 && (
        <p className="mt-3 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-muted-foreground">
          <span>{zh ? `本月免费额度还剩 ${res.asks_left} 次提问。` : `${res.asks_left} free answers left this month.`}</span>
          {member && <button type="button" onClick={() => { void goPlus("year"); }} className="font-medium text-foreground underline decoration-foreground/30 underline-offset-2 hover:decoration-foreground">{zh ? "Plus 不限次数 · 每年 $79.99" : "Unlimited Ask with Plus · $79.99 a year"}</button>}
        </p>
      )}
      {rows.length > 0 && (
        <>
          <p className="mt-5 border-t pt-4 text-xs font-semibold text-muted-foreground">{res.intent === "afford" ? (zh ? "还没扣的款" : "Still to clear") : (zh ? "这个回答用到的交易" : "Transactions behind the answer")}</p>
          <ul className="divide-y">
          {shown.map((r) => r.kind === "item" ? (
            <li key={r.key} className="flex items-center gap-3 py-2.5">
              <MerchantLogo name={r.i.merchant} logo={r.i.logo} size="sm" />
              <div className="min-w-0 flex-1"><p className="truncate text-sm font-medium">{pretty(r.i.merchant)}</p>{r.i.date && <p className="text-xs text-muted-foreground">{day(r.i.date, false)}</p>}</div>
              <span className="tnum text-sm font-medium">{r.i.variable ? "~" : ""}{money(r.i.amount_cents, cur, true)}</span>
            </li>
          ) : (
            <li key={r.key} className="flex items-center gap-3 py-2.5">
              <MerchantLogo name={r.t.display_name || r.t.merchant || r.t.name} logo={r.t.logo} size="sm" />
              <div className="min-w-0 flex-1"><p className="truncate text-sm font-medium">{r.t.display_name || pretty(r.t.merchant || r.t.name)}</p><p className="truncate text-xs text-muted-foreground">{day(r.t.date, false)} · {r.t.account_name}</p></div>
              <span className={cn("tnum text-sm font-medium", r.t.amount_cents > 0 && "text-positive")}>
                {r.t.amount_cents > 0 ? `+${money(r.t.amount_cents, cur, true)}` : money(-r.t.amount_cents, cur, true)}
              </span>
            </li>
          ))}
          </ul>
        </>
      )}
      {rows.length > 4 && <Button variant="link" size="sm" className="show-all h-auto px-0" onClick={() => setAll((v) => !v)}>{all ? (zh ? "收起" : "Show fewer") : (zh ? `显示全部 ${rows.length} 笔` : `Show all ${rows.length}`)}</Button>}
      <div className="mt-3 flex items-start justify-between gap-3">
        {res.method.length > 0 && (
          <Disclosure label={zh ? "怎么算出来的" : "How this was worked out"}>
            {res.widgets?.length ? (
              <dl className="mt-2 grid grid-cols-[auto_1fr] gap-x-4 gap-y-1 text-[13px]">
                {res.facts.map((f) => <div key={f.label} className="contents"><dt className="text-muted-foreground">{f.label}</dt><dd className="tnum font-medium">{f.value}</dd></div>)}
              </dl>
            ) : null}
            <ul className="mt-2 list-disc space-y-1 pl-5 text-muted-foreground">{res.method.map((m) => <li key={m}>{m}</li>)}</ul>
            <p className="mt-2 text-xs text-muted-foreground">
              {res.router === "llm"
                ? res.tools?.length
                  ? res.checked === false
                    ? (zh ? "措辞里出现了计算没有给出的数字，所以这里显示的是计算本身的原话。" : "The wording mentioned a number the calculation didn't produce, so you're seeing the calculation's own words instead.")
                    : (zh ? "这个回答里的每个数字都由你的账户算出，并在显示前核对过。" : "Every number in this answer was calculated from your accounts and checked before it was shown.")
                  : (zh ? `${BRAND} AI 读了你的问题并选了算法；它没有看到任何余额或金额。` : `${BRAND} AI read your question and picked the calculation; it saw no balances or amounts.`)
                : (zh ? "你的问题由规则匹配，没有用到 AI。每个数字都来自和 App 其他地方相同的计算。" : "Your question was matched by rules; no AI was used. Every number comes from the same calculation as the rest of the app.")}
            </p>
          </Disclosure>
        )}
        {onCollapse && <Button variant="ghost" size="xs" onClick={onCollapse}>{zh ? "收起" : "Collapse"}</Button>}
      </div>
    </div>
  );
}

function PinTip({ text, zh, onSave }: { text: string; zh: boolean; onSave: (fact: string) => void }) {
  const [saved, setSaved] = useState(false);
  return (
    <button
      type="button"
      disabled={saved}
      onClick={() => { onSave(text.slice(0, 140)); setSaved(true); }}
      className={cn(
        "inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-[11.5px] font-medium transition-colors",
        saved
          ? "border-positive/30 bg-positive/10 text-positive"
          : "border-border bg-card text-muted-foreground hover:border-[var(--acc)]/40 hover:text-[var(--acc)]",
      )}
    >
      {saved ? <Check className="size-3" aria-hidden="true" /> : <Target className="size-3" aria-hidden="true" />}
      {saved ? (zh ? "已钉进我的财务计划" : "Pinned to my plan") : (zh ? "一键钉进我的财务计划" : "Pin to my plan")}
    </button>
  );
}

/** A disclosure that opens and closes with a smooth height animation, after Motion Primitives' Disclosure. */
function Disclosure({ label, children }: { label: string; children: React.ReactNode }) {
  const [open, setOpen] = useState(false);
  return (
    <div className="ask-method text-sm">
      <button type="button" onClick={() => setOpen((o) => !o)} aria-expanded={open} className="inline-flex items-center gap-1 font-medium text-[var(--acc-ink)]">
        {label}<ChevronDown className={cn("size-3.5 transition-transform duration-200", open && "rotate-180")} />
      </button>
      <AnimatePresence initial={false}>
        {open && (
          <motion.div initial={{ height: 0, opacity: 0 }} animate={{ height: "auto", opacity: 1 }} exit={{ height: 0, opacity: 0 }}
            transition={{ height: { type: "spring", bounce: 0, duration: 0.35 }, opacity: { duration: 0.2 } }} className="overflow-hidden">
            {children}
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
