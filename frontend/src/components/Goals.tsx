import { Plus, Target, X } from "lucide-react";
import type { Goal, GoalSpec } from "@/api";
import { BlurFade } from "@/components/fx/BlurFade";
import { Ring } from "@/components/fx/Ring";
import { catName, money } from "@/format";
import { useLang } from "@/i18n";
import { cn } from "@/lib/utils";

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
  const askButton = (
    <span className="ask-glow inline-flex rounded-full">
      <button type="button" onClick={onAsk} className="inline-flex h-10 items-center gap-2 rounded-full bg-background px-4 text-sm font-medium transition-transform active:scale-[0.98]">
        <span className="ai-orb size-4" aria-hidden="true" />{zh ? "让 AI 帮我设" : "Ask for a goal"}
      </button>
    </span>
  );
  return (
    <div className={cn("space-y-5", className)} data-testid="goals">
      {goals.length === 0 && (
        <BlurFade>
          <section className="relative overflow-hidden rounded-3xl bg-card p-6 [box-shadow:var(--shadow-card)]">
            <div className="relative">
              <span className="grid size-10 place-items-center rounded-[12px] bg-[var(--acc-soft)] text-[var(--acc-ink)]"><Target className="size-5" strokeWidth={1.75} /></span>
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
                <li className="rounded-3xl bg-card p-5 [box-shadow:var(--shadow-card)]">
                  <div className="flex items-center gap-4">
                    <Ring value={pct} color={color} size={56} stroke={6}>{Math.round(pct * 100)}%</Ring>
                    <div className="min-w-0 flex-1">
                      <p className="truncate font-semibold">{catName(g.label, zh)}</p>
                      <p className="tnum text-sm text-muted-foreground"><b className="font-semibold text-foreground">{money(g.spent_cents, cur)}</b> {zh ? "/" : "of"} {money(g.cents, cur)}</p>
                    </div>
                    {onRemove && <button type="button" onClick={() => onRemove(i)} aria-label={zh ? `删除 ${catName(g.label, zh)} 目标` : `Remove ${catName(g.label, zh)} goal`}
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
                    className="group flex w-full items-center justify-between gap-3 rounded-2xl bg-card p-4 text-left [box-shadow:var(--shadow-card)] transition-all press">
                    <span className="min-w-0">
                      <span className="block truncate text-sm font-semibold">{catName(s.label, zh)}</span>
                      <span className="tnum mt-0.5 block text-xs text-muted-foreground">{money(s.cents, cur)}{zh ? "/月" : "/mo"}</span>
                    </span>
                    <span className="hit-expand grid size-8 shrink-0 place-items-center rounded-full bg-muted text-foreground transition-colors group-hover:bg-foreground group-hover:text-background"><Plus className="size-4" /></span>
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
