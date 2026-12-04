import { useCallback, useEffect, useState } from "react";
import confetti from "canvas-confetti";
import { AnimatePresence, motion, useMotionValue, useTransform } from "motion/react";
import { Check, Flag, Flame, RotateCcw, Sparkles } from "lucide-react";
import AccountBadge from "@/components/AccountBadge";
import { day, money } from "@/format";
import { cn } from "@/lib/utils";

export type ReviewCardItem = {
  id: string;
  date: string;
  merchant: string;
  amount_cents: number;
  currency: string;
  account_name: string;
  institution: string;
  bucketLabel: string;
  reason?: string;
};

/**
 * Gamified 3D swipe-card deck for clearing monthly close exceptions ("待确认"):
 * drag right (or press →) to confirm, drag left (or press ←) to flag, with spring tilt,
 * live stamp feedback, combo streak counter, and a confetti celebration when cleared.
 */
export default function SwipeReviewDeck({
  items,
  zh,
  onDone,
}: {
  items: ReviewCardItem[];
  zh: boolean;
  onDone?: () => void;
}) {
  const [index, setIndex] = useState(0);
  const [confirmed, setConfirmed] = useState(0);
  const [flagged, setFlagged] = useState(0);
  const [streak, setStreak] = useState(0);
  const [history, setHistory] = useState<("confirm" | "flag")[]>([]);

  const remaining = items.slice(index);
  const total = items.length;
  const cleared = index >= total;

  const act = useCallback((choice: "confirm" | "flag") => {
    setIndex((curr) => {
      if (curr >= total) return curr;
      const next = curr + 1;
      if (next >= total && !window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
        void confetti({ particleCount: 70, spread: 68, origin: { y: 0.65 } });
      }
      return next;
    });
    setHistory((h) => [...h, choice]);
    if (choice === "confirm") {
      setConfirmed((c) => c + 1);
      setStreak((s) => s + 1);
    } else {
      setFlagged((f) => f + 1);
      setStreak((s) => s + 1);
    }
  }, [total]);

  const undo = useCallback(() => {
    if (index === 0) return;
    const last = history[history.length - 1];
    setIndex((i) => Math.max(0, i - 1));
    setHistory((h) => h.slice(0, -1));
    if (last === "confirm") setConfirmed((c) => Math.max(0, c - 1));
    if (last === "flag") setFlagged((f) => Math.max(0, f - 1));
    setStreak(0);
  }, [index, history]);

  useEffect(() => {
    if (cleared) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement || e.target instanceof HTMLSelectElement) return;
      if (e.key === "ArrowRight") { e.preventDefault(); act("confirm"); }
      else if (e.key === "ArrowLeft") { e.preventDefault(); act("flag"); }
      else if ((e.key === "z" || e.key === "Z") && (e.metaKey || e.ctrlKey)) { e.preventDefault(); undo(); }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [cleared, act, undo]);

  if (!total) return null;
  const pct = Math.round((Math.min(index, total) / total) * 100);

  return (
    <div className="swipe-deck-stage rounded-[26px] border border-white/80 p-5 shadow-[var(--shadow-card)] sm:p-6" data-testid="swipe-review-deck">
      <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
        <div>
          <p className="flex items-center gap-1.5 text-sm font-semibold">
            <Sparkles className="size-4 text-[var(--acc)]" aria-hidden="true" />
            {zh ? "快速划卡确认" : "Quick swipe review"}
          </p>
          <p className="mt-0.5 text-xs text-muted-foreground">
            {zh ? "右滑或按 → 确认无误，左滑或按 ← 标记待查" : "Swipe right (→) to confirm, left (←) to flag for follow-up"}
          </p>
        </div>
        <div className="flex items-center gap-2">
          {streak >= 2 && !cleared && (
            <motion.span initial={{ scale: 0.7, opacity: 0 }} animate={{ scale: 1, opacity: 1 }}
              className="inline-flex items-center gap-1 rounded-full bg-amber-500/12 px-2.5 py-1 text-xs font-semibold text-amber-600 dark:text-amber-400">
              <Flame className="size-3.5 fill-current" aria-hidden="true" />
              {zh ? `${streak} 连击` : `${streak} streak`}
            </motion.span>
          )}
          <span className="tnum rounded-full bg-card px-2.5 py-1 text-xs font-medium text-muted-foreground shadow-xs ring-1 ring-border">
            {Math.min(index, total)} / {total}
          </span>
        </div>
      </div>

      {/* Tactile progress bar */}
      <div className="mb-5 h-1.5 overflow-hidden rounded-full bg-[var(--recessed)]">
        <motion.div className="h-full rounded-full bg-[linear-gradient(90deg,var(--emerald-beacon),var(--acc))]"
          initial={false} animate={{ width: `${pct}%` }} transition={{ type: "spring", stiffness: 320, damping: 30 }} />
      </div>

      {cleared ? (
        <motion.div initial={{ opacity: 0, scale: 0.94 }} animate={{ opacity: 1, scale: 1 }}
          className="flex flex-col items-center rounded-[22px] bg-card px-6 py-8 text-center shadow-[var(--shadow-raise)] ring-1 ring-border/70">
          <span className="grid size-14 place-items-center rounded-full bg-emerald-500/12 text-emerald-600">
            <Check className="size-7" strokeWidth={2.5} aria-hidden="true" />
          </span>
          <h3 className="mt-3 text-lg font-semibold">{zh ? "本月待确认全部清空！" : "All items reviewed!"}</h3>
          <p className="mt-1 text-sm text-muted-foreground">
            {zh ? `已确认 ${confirmed} 笔 · 标记待查 ${flagged} 笔` : `${confirmed} confirmed · ${flagged} flagged for review`}
          </p>
          <div className="mt-4 flex flex-wrap justify-center gap-2">
            <button type="button" onClick={() => { setIndex(0); setConfirmed(0); setFlagged(0); setStreak(0); setHistory([]); }}
              className="inline-flex h-9 items-center gap-1.5 rounded-full bg-[var(--recessed)] px-4 text-xs font-medium text-foreground/80 hover:bg-[var(--acc-soft)] hover:text-[var(--acc)]">
              <RotateCcw className="size-3.5" aria-hidden="true" />{zh ? "再玩一次" : "Review again"}
            </button>
            {onDone && (
              <button type="button" onClick={onDone}
                className="inline-flex h-9 items-center gap-1.5 rounded-full bg-primary px-4 text-xs font-medium text-primary-foreground shadow-sm hover:opacity-95">
                {zh ? "进入导出归档" : "Continue to export"}
              </button>
            )}
          </div>
        </motion.div>
      ) : (
        <>
          <div className="relative mx-auto h-[238px] w-full max-w-[420px] select-none">
            <AnimatePresence initial={false}>
              {remaining.slice(0, 3).reverse().map((item, idx, arr) => {
                const depth = arr.length - 1 - idx;
                const isTop = depth === 0;
                return (
                  <SwipeCard key={item.id} item={item} depth={depth} isTop={isTop} zh={zh} onSwipe={act} />
                );
              })}
            </AnimatePresence>
          </div>
          <div className="mt-5 flex items-center justify-center gap-3">
            <motion.button whileHover={{ scale: 1.06 }} whileTap={{ scale: 0.93 }} type="button" onClick={() => act("flag")}
              className="inline-flex h-11 items-center gap-2 rounded-full bg-card px-5 text-sm font-medium text-amber-600 shadow-[var(--shadow-card)] ring-1 ring-amber-500/25 hover:bg-amber-50 dark:hover:bg-amber-950/30">
              <Flag className="size-4" aria-hidden="true" />{zh ? "标记待查" : "Flag"}
            </motion.button>
            {index > 0 && (
              <motion.button whileHover={{ scale: 1.08 }} whileTap={{ scale: 0.92 }} type="button" onClick={undo} aria-label={zh ? "撤销上一张" : "Undo"}
                className="grid size-10 place-items-center rounded-full bg-[var(--recessed)] text-muted-foreground hover:text-foreground">
                <RotateCcw className="size-4" aria-hidden="true" />
              </motion.button>
            )}
            <motion.button whileHover={{ scale: 1.06 }} whileTap={{ scale: 0.93 }} type="button" onClick={() => act("confirm")}
              className="swipe-confirm-btn inline-flex h-11 items-center gap-2 rounded-full px-6 text-sm font-medium hover:opacity-95">
              <Check className="size-4" strokeWidth={2.5} aria-hidden="true" />{zh ? "确认无误" : "Confirm"}
            </motion.button>
          </div>
        </>
      )}
    </div>
  );
}

function SwipeCard({ item, depth, isTop, zh, onSwipe }: { item: ReviewCardItem; depth: number; isTop: boolean; zh: boolean; onSwipe: (c: "confirm" | "flag") => void }) {
  const x = useMotionValue(0);
  const rotate = useTransform(x, [-220, 0, 220], [-14, 0, 14]);
  const confirmOpacity = useTransform(x, [24, 110], [0, 1]);
  const flagOpacity = useTransform(x, [-110, -24], [1, 0]);

  return (
    <motion.div
      style={{ x: isTop ? x : 0, rotate: isTop ? rotate : 0, zIndex: 30 - depth }}
      initial={{ scale: 0.92, y: 18, opacity: 0 }}
      animate={{ scale: 1 - depth * 0.055, y: depth * 12, opacity: 1 - depth * 0.18 }}
      exit={{ opacity: 0, scale: 0.9, transition: { duration: 0.18 } }}
      transition={{ type: "spring", stiffness: 380, damping: 28 }}
      drag={isTop ? "x" : false}
      dragConstraints={{ left: 0, right: 0 }}
      dragElastic={0.85}
      onDragEnd={(_, info) => {
        if (info.offset.x > 85 || info.velocity.x > 400) onSwipe("confirm");
        else if (info.offset.x < -85 || info.velocity.x < -400) onSwipe("flag");
      }}
      className={cn(
        "absolute inset-0 flex flex-col justify-between rounded-[24px] border border-white/90 bg-card p-5 shadow-[var(--shadow-float)]",
        isTop ? "cursor-grab active:cursor-grabbing" : "pointer-events-none",
      )}
    >
      {/* Live drag stamps */}
      {isTop && (
        <>
          <motion.span style={{ opacity: confirmOpacity }} className="pointer-events-none absolute left-5 top-5 rounded-xl border-2 border-emerald-500 bg-emerald-500/10 px-3 py-1 text-xs font-bold tracking-wide text-emerald-600">
            {zh ? "✓ 确认" : "✓ CONFIRM"}
          </motion.span>
          <motion.span style={{ opacity: flagOpacity }} className="pointer-events-none absolute right-5 top-5 rounded-xl border-2 border-amber-500 bg-amber-500/10 px-3 py-1 text-xs font-bold tracking-wide text-amber-600">
            {zh ? "⚑ 异常" : "⚑ FLAG"}
          </motion.span>
        </>
      )}

      <div className="flex items-start justify-between gap-3">
        <span className="inline-flex items-center rounded-full bg-[var(--acc-soft)] px-2.5 py-1 text-[11px] font-medium text-[var(--acc)]">
          {item.bucketLabel}
        </span>
        <span className="tnum text-xs text-muted-foreground">{day(item.date)}</span>
      </div>

      <div className="my-2">
        <p className="truncate text-lg font-semibold tracking-[-0.02em]">{item.merchant}</p>
        <p className="figure tnum mt-1 text-[38px] leading-none">
          {item.amount_cents >= 0 ? "+" : "−"}{money(Math.abs(item.amount_cents), item.currency, true)}
        </p>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border/60 pt-3">
        <AccountBadge name={item.account_name} bankName={item.institution} compact />
        {item.reason && <span className="truncate text-[11.5px] text-muted-foreground">{item.reason}</span>}
      </div>
    </motion.div>
  );
}
