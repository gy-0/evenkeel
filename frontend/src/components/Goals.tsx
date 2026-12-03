import { useLayoutEffect, useRef } from "react";
import { useReducedMotion } from "motion/react";
import { Plus, Target, X } from "lucide-react";
import type { Goal, GoalSpec } from "@/api";
import { BlurFade } from "@/components/fx/BlurFade";
import { Ring } from "@/components/fx/Ring";
import { catName, money } from "@/format";
import { useLang } from "@/i18n";
import { cn } from "@/lib/utils";
import { EASE_IN_OUT_CSS, moveDuration } from "@/lib/motion";

/**
 * Goals: each monthly cap as a card with a ring for how much is spent and a
 * line for where the month's pace lands; suggestions as tiles; asking for a goal uses Ask's rainbow.
 * Every figure comes from the server's goal progress.
 */
/* "On track" is the household doing something right — it earns the positive green, the same language
   Home's needs-you amounts already speak. Only alarm states were coloured before, which meant the ring
   punished attention and never rewarded it. */
const TONE = { over: "var(--negative)", at_risk: "var(--warning)", on_track: "var(--positive)" } as const;

export default function Goals({ goals, suggestions = [], cur, onAdd, onRemove, onAsk, className }: {
  goals: Goal[]; suggestions?: GoalSpec[]; cur: string; onAdd?: (g: GoalSpec) => void; onRemove?: (i: number) => void; onAsk: () => void; className?: string;
}) {
  const { zh } = useLang();
  const reduce = useReducedMotion();
  const list = useRef<HTMLUListElement>(null);
  // Layout continuity (patterns f/h): a tapped suggestion flies into its place in the goal list once the server
  // has worked out its figures; when a goal is removed the others slide into the gap. Positions are measured
  // before the change and played back with transforms after it.
  const flyFrom = useRef<{ label: string; rect: DOMRect } | null>(null);
  const before = useRef<Map<string, DOMRect> | null>(null);
  const keyOf = (g: Goal, i: number) => (g.id ?? g.label) + i;
  useLayoutEffect(() => {
    const ul = list.current;
    if (!ul || reduce) { flyFrom.current = null; before.current = null; return; }
    const d = moveDuration("indicator") * 1000;
    const f = flyFrom.current;
    const li = f && ul.querySelector<HTMLElement>(`[data-goal="${CSS.escape(f.label)}"]`);
    if (f && li) {
      flyFrom.current = null;
      const r = li.getBoundingClientRect();
      li.animate([
        { transformOrigin: "0 0", transform: `translate(${f.rect.left - r.left}px, ${f.rect.top - r.top}px) scale(${f.rect.width / r.width}, ${f.rect.height / r.height})` },
        { transformOrigin: "0 0", transform: "none" },
      ], { duration: d, easing: EASE_IN_OUT_CSS });
      // what only the goal card has arrives after half the flight; the card itself stays opaque
      [...li.children].forEach((c) => (c as HTMLElement).animate([{ opacity: 0 }, { opacity: 0, offset: 0.5 }, { opacity: 1 }], { duration: d, easing: "linear" }));
    }
    const old = before.current;
    if (old) {
      before.current = null;
      ul.querySelectorAll<HTMLElement>("[data-goal-key]").forEach((el, i) => {
        const was = old.get(el.dataset.goalKey!);
        if (!was) return;
        const now = el.getBoundingClientRect();
        const dx = was.left - now.left, dy = was.top - now.top;
        if (Math.abs(dx) < 1 && Math.abs(dy) < 1) return;
        el.animate([{ transform: `translate(${dx}px, ${dy}px)` }, { transform: "none" }], { duration: d, easing: EASE_IN_OUT_CSS, delay: i * 30 });
      });
    }
  }, [goals, reduce]);
  const remove = (i: number) => {
    const ul = list.current;
    if (ul) before.current = new Map([...ul.querySelectorAll<HTMLElement>("[data-goal-key]")].map((el) => [el.dataset.goalKey!, el.getBoundingClientRect()]));
    onRemove?.(i);
  };
  const askButton = (
    <span className="ask-glow inline-flex rounded-full">
      <button type="button" onClick={onAsk} className="inline-flex h-10 items-center gap-2 rounded-full bg-background px-4 text-sm font-medium transition-transform active:scale-[0.98]">
        <span className="ai-orb size-4" aria-hidden="true" />{zh ? "让 AI 帮我设" : "Ask for a goal"}
      </button>
    </span>
  );
  return (
    <div className={cn(goals.length === 0 ? "grid gap-5 lg:grid-cols-2 lg:items-start lg:gap-6" : "space-y-5", className)} data-testid="goals">
      {goals.length === 0 && (
        <BlurFade>
          <section className="relative overflow-hidden rounded-3xl bg-card p-6 [box-shadow:var(--shadow-card)]">
            <div className="relative">
              <span className="grid size-11 place-items-center rounded-full bg-[var(--tab-active)] text-[var(--acc)]"><Target className="size-5" strokeWidth={1.5} /></span>
              <h2 className="mt-4 text-lg font-semibold">{zh ? "给容易超支的类别设个上限" : "Put a cap on what runs away"}</h2>
              <p className="mt-1 max-w-md text-sm leading-relaxed text-muted-foreground">
                {zh ? "直接问就能设，比如“外出吃饭每月不超过 $300”。进度每天更新。" : "Just ask, e.g. “keep eating out under $300 a month”. Progress updates every day."}
              </p>
              <div className="mt-5">{askButton}</div>
            </div>
          </section>
        </BlurFade>
      )}

      {goals.length > 0 && (
        <ul ref={list} className="grid gap-3 sm:grid-cols-2">
          {goals.map((g, i) => {
            const pct = Math.min(1, g.spent_cents / g.cents), pace = Math.min(1, g.pace_cents / g.cents);
            const color = TONE[(g.status as keyof typeof TONE)] ?? TONE.on_track;
            return (
              <li key={keyOf(g, i)} data-goal={g.label} data-goal-key={g.id ?? g.label} className="rounded-3xl bg-card p-5 [box-shadow:var(--shadow-card)]">
                  <div className="flex items-center gap-4">
                    <Ring value={pct} color={color} size={56} stroke={6}>{Math.round(pct * 100)}%</Ring>
                    <div className="min-w-0 flex-1">
                      <p className="truncate font-semibold">{catName(g.label, zh)}</p>
                      <p className="tnum text-sm text-muted-foreground"><b className="font-semibold text-foreground">{money(g.spent_cents, cur)}</b> {zh ? "/" : "of"} {money(g.cents, cur)}</p>
                    </div>
                    {onRemove && <button type="button" onClick={() => remove(i)} aria-label={zh ? `删除 ${catName(g.label, zh)} 目标` : `Remove ${catName(g.label, zh)} goal`}
                      className="hit-expand grid size-8 place-items-center rounded-full text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"><X className="size-4" /></button>}
                  </div>
                  {/* the ring answers "how much of the cap is used"; this bar answers a different question —
                      "where will spending land at month-end (fill) against how much of the month has passed (tick)".
                      Fill past the tick means behind pace; fill short of it means ahead. */}
                  <div className="relative mt-4 h-2.5 rounded-full bg-muted" role="img"
                    aria-label={zh ? `按当前速度月底预计用掉上限的 ${Math.round(pace * 100)}%，本月时间已过 ${Math.round((g.month_progress ?? 0) * 100)}%` : `On pace for ${Math.round(pace * 100)}% of the cap at month-end; ${Math.round((g.month_progress ?? 0) * 100)}% of the month has passed`}>
                    <div className="h-full rounded-full" style={{ width: `${pace * 100}%`, background: color }} />
                    <span className="absolute top-[-7px] h-0 w-0 border-x-[4px] border-t-[5px] border-x-transparent border-t-foreground/60" style={{ left: `calc(${Math.min(100, (g.month_progress ?? 0) * 100)}% - 4px)` }} title={zh ? "本月时间走到这里" : "How far the month has gone"} />
                  </div>
                  <p className="mt-2 text-xs text-muted-foreground">{zh
                    ? (g.status === "over" ? `已超出 ${money(-g.left_cents, cur)}。` : g.status === "at_risk" ? `照这个速度会花到 ${money(g.pace_cents, cur)}，稍微慢一点。` : `进度正常，还剩 ${money(g.left_cents, cur)}。`)
                    : (g.status === "over" ? `Over by ${money(-g.left_cents, cur)}.` : g.status === "at_risk" ? `On pace for ${money(g.pace_cents, cur)}: slow down a little.` : `On track, ${money(g.left_cents, cur)} left.`)}</p>
              </li>
            );
          })}
        </ul>
      )}

      {goals.length === 0 && suggestions.length > 0 && onAdd && (
        <BlurFade delay={0.08}>
          <section>
            <h3 className="micro mb-3 lg:mt-1">{zh ? "按你的花销，一键设上限" : "Quick caps from your spending"}</h3>
            <ul className="grid gap-3 sm:grid-cols-3 lg:grid-cols-1">
              {suggestions.map((s) => (
                <li key={s.label}>
                  <button type="button" onClick={(e) => { flyFrom.current = { label: s.label, rect: e.currentTarget.getBoundingClientRect() }; onAdd(s); }}
                    className="recessed group flex w-full items-center justify-between gap-3 p-4 text-left transition-colors press hover:bg-[color-mix(in_oklab,var(--recessed),var(--acc)_6%)]">
                    <span className="min-w-0">
                      <span className="block truncate text-sm font-semibold">{catName(s.label, zh)}</span>
                      <span className="tnum mt-0.5 block text-[13px] text-[var(--ink-2)]">{money(s.cents, cur)}{zh ? "/月" : "/mo"}</span>
                    </span>
                    <span className="hit-expand grid size-8 shrink-0 place-items-center rounded-full bg-card text-[var(--acc)] shadow-[var(--shadow-card)] transition-colors group-hover:bg-[var(--acc)] group-hover:text-white"><Plus className="size-4" /></span>
                  </button>
                </li>
              ))}
            </ul>
          </section>
        </BlurFade>
      )}
      {goals.length > 0 && <div>{askButton}</div>}
    </div>
  );
}
