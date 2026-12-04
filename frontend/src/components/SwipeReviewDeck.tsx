import { useCallback, useEffect, useState } from "react";
import confetti from "canvas-confetti";
import { AnimatePresence, motion, useMotionValue, useTransform } from "motion/react";
import { Award, Check, Flag, Flame, RotateCcw, Sparkles } from "lucide-react";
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
  bucket?: string;
  filing_ref?: string;
  reason?: string;
};

/** Subtle synthesized tactile click via Web Audio — zero external assets, respects reduced motion. */
function playTick(kind: "confirm" | "flag" | "clear") {
  try {
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const Ctx = window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!Ctx) return;
    const ctx = new Ctx();
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = kind === "clear" ? "triangle" : "sine";
    const now = ctx.currentTime;
    if (kind === "confirm") {
      osc.frequency.setValueAtTime(520, now);
      osc.frequency.exponentialRampToValueAtTime(780, now + 0.065);
    } else if (kind === "flag") {
      osc.frequency.setValueAtTime(360, now);
      osc.frequency.exponentialRampToValueAtTime(240, now + 0.08);
    } else {
      osc.frequency.setValueAtTime(523.25, now);
      osc.frequency.setValueAtTime(659.25, now + 0.08);
      osc.frequency.setValueAtTime(783.99, now + 0.16);
    }
    gain.gain.setValueAtTime(0.045, now);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + (kind === "clear" ? 0.28 : 0.09));
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + (kind === "clear" ? 0.3 : 0.1));
    setTimeout(() => void ctx.close().catch(() => {}), 350);
  } catch { /* ignore audio autoplay blocks */ }
}

/**
 * Gamified 3D swipe-card deck for clearing monthly close entries ("待确认"):
 * - Drag right (→) to confirm, drag left (←) to flag, with real-time tilt + live stamps + synthesized tactile pop.
 * - Persists member confirmations to the real ledger when onPersist is supplied.
 * - Finishes with a Monthly Close Passport Seal + confetti burst.
 */
export default function SwipeReviewDeck({
  items,
  monthLabel,
  zh,
  onPersist,
  onDone,
}: {
  items: ReviewCardItem[];
  monthLabel?: string;
  zh: boolean;
  onPersist?: (item: ReviewCardItem, choice: "confirm" | "flag") => Promise<void> | void;
  onDone?: () => void;
}) {
  const [index, setIndex] = useState(0);
  const [confirmed, setConfirmed] = useState(0);
  const [flagged, setFlagged] = useState(0);
  const [streak, setStreak] = useState(0);
  const [bestStreak, setBestStreak] = useState(0);
  const [history, setHistory] = useState<("confirm" | "flag")[]>([]);

  const remaining = items.slice(index);
  const total = items.length;
  const cleared = index >= total;

  const act = useCallback((choice: "confirm" | "flag") => {
    const activeItem = items[index];
    if (!activeItem) return;
    if (onPersist) void Promise.resolve(onPersist(activeItem, choice)).catch(() => {});

    const next = index + 1;
    setIndex(next);
    setHistory((h) => [...h, choice]);
    if (choice === "confirm") setConfirmed((c) => c + 1);
    else setFlagged((f) => f + 1);
    setStreak((s) => {
      const ns = s + 1;
      setBestStreak((b) => Math.max(b, ns));
      return ns;
    });

    if (next >= total) {
      playTick("clear");
      if (!window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
        void confetti({ particleCount: 75, spread: 72, origin: { y: 0.62 } });
      }
    } else {
      playTick(choice);
    }
  }, [index, items, onPersist, total]);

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
        <motion.div initial={{ opacity: 0, scale: 0.92, rotate: -2 }} animate={{ opacity: 1, scale: 1, rotate: 0 }}
          transition={{ type: "spring", stiffness: 340, damping: 22 }}
          className="relative overflow-hidden rounded-[24px] border border-white/90 bg-card px-6 py-7 text-center shadow-[var(--shadow-float)]">
          {/* Monthly Close Passport Seal */}
          <div className="mx-auto flex size-16 items-center justify-center rounded-full border-2 border-dashed border-emerald-500/50 bg-emerald-500/10 text-emerald-600 shadow-inner">
            <Award className="size-8" aria-hidden="true" />
          </div>
          {monthLabel && (
            <span className="mt-3 inline-flex items-center rounded-full bg-[var(--acc-soft)] px-3 py-0.5 text-[11px] font-semibold text-[var(--acc)]">
              {zh ? `${monthLabel} · 通关印章` : `${monthLabel} · Close stamp`}
            </span>
          )}
          <h3 className="mt-2 text-lg font-semibold tracking-[-0.02em]">{zh ? "本月待确认全部清空！" : "Monthly close cleared!"}</h3>
          <p className="mt-1 text-sm text-muted-foreground">
            {zh
              ? `已确认 ${confirmed} 笔 · 标记待查 ${flagged} 笔${bestStreak >= 2 ? ` · 最高 ${bestStreak} 连击` : ""}`
              : `${confirmed} confirmed · ${flagged} flagged${bestStreak >= 2 ? ` · ${bestStreak}x streak` : ""}`}
          </p>
          <div className="mt-5 flex flex-wrap justify-center gap-2.5">
            <button type="button" onClick={() => { setIndex(0); setConfirmed(0); setFlagged(0); setStreak(0); setHistory([]); }}
              className="inline-flex h-9 items-center gap-1.5 rounded-full bg-[var(--recessed)] px-4 text-xs font-medium text-foreground/80 hover:bg-[var(--acc-soft)] hover:text-[var(--acc)]">
              <RotateCcw className="size-3.5" aria-hidden="true" />{zh ? "再玩一次" : "Review again"}
            </button>
            {onDone && (
              <button type="button" onClick={onDone}
                className="swipe-confirm-btn inline-flex h-9 items-center gap-1.5 rounded-full px-5 text-xs font-medium hover:opacity-95">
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
