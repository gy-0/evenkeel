import { Plus, Target, X } from "lucide-react";
import type { Goal, GoalSpec } from "@/api";
import { BlurFade } from "@/components/fx/BlurFade";
import { Ring } from "@/components/fx/Ring";
import { catName, money } from "@/format";
import { useAppLang } from "@/i18n";
import { cn } from "@/lib/utils";

/**
 * Goals, redesigned (preview, ?design=next): each monthly cap as a card with a ring for how much is spent and a
 * line for where the month's pace lands; suggestions as tiles; asking for a goal uses Ask's rainbow.
 * Every figure comes from the server's goal progress.
 */
const TONE = { over: "#f43f5e", at_risk: "#f59e0b", on_track: "#10b981" } as const;

export default function GoalsNext({ goals, suggestions = [], cur, onAdd, onRemove, onAsk, className }: {
  goals: Goal[]; suggestions?: GoalSpec[]; cur: string; onAdd?: (g: GoalSpec) => void; onRemove?: (i: number) => void; onAsk: () => void; className?: string;
}) {
  const zh = useAppLang()[0] === "zh";
  const askButton = (
    <span className="ask-glow inline-flex rounded-full">
      <button type="button" onClick={onAsk} className="inline-flex h-10 items-center gap-2 rounded-full bg-background px-4 text-sm font-medium transition-transform active:scale-[0.98]">
        <span className="ai-orb size-4" aria-hidden="true" />{zh ? "让 AI 帮我设" : "Ask for a goal"}
      </button>
    </span>
  );
  return (
    <div className={cn("space-y-5", className)} data-design="next">
      {goals.length === 0 && (
        <BlurFade>
          <section className="relative overflow-hidden rounded-3xl bg-card p-6 shadow-[0_1px_2px_rgba(10,37,64,0.05),0_20px_48px_-24px_rgba(10,37,64,0.25)] ring-1 ring-border">
            <div aria-hidden="true" className="pointer-events-none absolute -right-14 -top-20 size-56 rounded-full bg-violet-300/30 blur-3xl dark:bg-violet-400/10" />
            <div aria-hidden="true" className="pointer-events-none absolute -bottom-24 -left-10 size-56 rounded-full bg-emerald-300/25 blur-3xl dark:bg-emerald-400/10" />
            <div className="relative">
              <span className="grid size-12 place-items-center rounded-2xl bg-gradient-to-br from-emerald-400 to-teal-600 text-white shadow-lg shadow-emerald-500/25"><Target className="size-6" /></span>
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
        <ul className="grid gap-3 sm:grid-cols-2">
          {goals.map((g, i) => {
            const pct = Math.min(1, g.spent_cents / g.cents), pace = Math.min(1, g.pace_cents / g.cents);
            const color = TONE[(g.status as keyof typeof TONE)] ?? TONE.on_track;
            return (
              <BlurFade key={(g.id ?? g.label) + i} delay={i * 0.05}>
                <li className="rounded-3xl bg-card p-5 shadow-[0_1px_2px_rgba(10,37,64,0.05),0_10px_28px_-16px_rgba(10,37,64,0.22)] ring-1 ring-border">
                  <div className="flex items-center gap-4">
                    <Ring value={pct} color={color} size={56} stroke={6}>{Math.round(pct * 100)}%</Ring>
                    <div className="min-w-0 flex-1">
                      <p className="truncate font-semibold">{catName(g.label, zh)}</p>
                      <p className="tnum text-sm text-muted-foreground"><b className="font-semibold text-foreground">{money(g.spent_cents, cur)}</b> {zh ? "/" : "of"} {money(g.cents, cur)}</p>
                    </div>
                    {onRemove && <button type="button" onClick={() => onRemove(i)} aria-label={zh ? `删除 ${catName(g.label, zh)} 目标` : `Remove ${catName(g.label, zh)} goal`}
                      className="grid size-8 place-items-center rounded-full text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"><X className="size-4" /></button>}
                  </div>
                  <div className="relative mt-4 h-1.5 rounded-full bg-muted">
                    <div className="h-full rounded-full" style={{ width: `${pct * 100}%`, background: color }} />
                    <span className="absolute -top-1 h-3.5 w-0.5 rounded bg-foreground/50" style={{ left: `calc(${pace * 100}% - 1px)` }} title={zh ? "照这个速度月底会到这里" : "Where this month's pace lands"} />
                  </div>
                  <p className="mt-2 text-xs text-muted-foreground">{zh
                    ? (g.status === "over" ? `已超出 ${money(-g.left_cents, cur)}。` : g.status === "at_risk" ? `照这个速度会花到 ${money(g.pace_cents, cur)}，稍微慢一点。` : `进度正常，还剩 ${money(g.left_cents, cur)}。`)
                    : (g.status === "over" ? `Over by ${money(-g.left_cents, cur)}.` : g.status === "at_risk" ? `On pace for ${money(g.pace_cents, cur)}: slow down a little.` : `On track, ${money(g.left_cents, cur)} left.`)}</p>
                </li>
              </BlurFade>
            );
          })}
        </ul>
      )}

      {goals.length === 0 && suggestions.length > 0 && onAdd && (
        <BlurFade delay={0.08}>
          <section>
            <h3 className="mb-3 text-sm font-medium text-muted-foreground">{zh ? "按你的花销，一键设上限" : "Quick caps from your spending"}</h3>
            <ul className="grid gap-3 sm:grid-cols-3">
              {suggestions.map((s) => (
                <li key={s.label}>
                  <button type="button" onClick={() => onAdd(s)}
                    className="group flex w-full items-center justify-between gap-3 rounded-2xl bg-card p-4 text-left shadow-[0_1px_2px_rgba(10,37,64,0.05),0_8px_20px_-14px_rgba(10,37,64,0.2)] ring-1 ring-border transition-all hover:-translate-y-0.5 hover:ring-emerald-500/40 active:scale-[0.98]">
                    <span className="min-w-0">
                      <span className="block truncate text-sm font-semibold">{catName(s.label, zh)}</span>
                      <span className="tnum mt-0.5 block text-xs text-muted-foreground">{money(s.cents, cur)}{zh ? "/月" : "/mo"}</span>
                    </span>
                    <span className="grid size-8 shrink-0 place-items-center rounded-full bg-emerald-500/10 text-emerald-700 transition-colors group-hover:bg-emerald-500 group-hover:text-white dark:text-emerald-300"><Plus className="size-4" /></span>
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
