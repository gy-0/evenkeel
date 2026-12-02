import { EASE_IN_OUT, moveDuration } from "@/lib/motion";
import { AnimatePresence, motion } from "motion/react";
import { ArrowDownLeft, CalendarClock, ChevronRight, Landmark, ShoppingBag, TriangleAlert, X } from "lucide-react";
import { useState } from "react";
import MerchantLogo from "./MerchantLogo";
import type { Attention } from "@/api";
import { money } from "@/format";
import { useLang } from "@/i18n";
import { cn } from "@/lib/utils";

export type NeedItem = { key: string; kind: string; title: string; body: string; onOpen?: () => void; data?: Attention; cents?: number; unit?: "year" };

/** Turns the backend's alerts into "needs you" rows, in the app's language. Items with a cta open wherever `open` sends them. */
export const attentionItems = (items: Attention[], zh: boolean, open?: (cta: string) => void): NeedItem[] =>
  items.map((a) => ({ key: a.dedupe, kind: a.kind, title: zh ? a.title_zh ?? a.title : a.title, body: zh ? a.body_zh ?? a.body : a.body,
    onOpen: a.cta && open ? () => open(a.cta!) : undefined, data: a }));

const DISMISSED = "plainsight.dismissed-attention.v1";
const GLYPH: Record<string, typeof ShoppingBag> = { spend_pace: ShoppingBag, low_balance: TriangleAlert, safe_short: TriangleAlert, bill_tomorrow: CalendarClock, income: ArrowDownLeft, income_review: ArrowDownLeft, move: Landmark };

/**
 * "Needs you": each item shows who it is about (the merchant's own logo) and the figure that
 * matters (the yearly cost of a price rise, this month against the usual, the bill), instead of a tinted icon.
 * Figures come from the server's alerts; dismissing is remembered as before. A dismissed row fades in the first
 * 30% of the move while the rows below slide up into its place one after another, 30ms apart, and the card's edge
 * follows them; a row that was waiting behind arrives after half the move. Moves are transforms only.
 */
export default function NeedsYou({ items, max = 3, memberDismissed, onSyncDismissed, cur = "USD" }: {
  items: NeedItem[]; max?: number; memberDismissed?: string[]; onSyncDismissed?: (keys: string[]) => void; cur?: string;
}) {
  const { zh } = useLang();
  const [gap, setGap] = useState(-1); // where the last dismissed row was, so the rows below close up from there
  const [localGone, setGone] = useState<string[]>(() => { try { return JSON.parse(localStorage.getItem(DISMISSED) || "[]"); } catch { return []; } });
  const gone = memberDismissed ? Array.from(new Set([...memberDismissed, ...localGone])) : localGone;
  const visible = items.filter((a) => !gone.includes(a.key));
  // The money move keeps its seat every day. On alert-heavy days (rent due tomorrow, a price rise,
  // spending running hot) `max` alerts would otherwise crowd it out of the list entirely — yet the
  // move is the one row that pays the reader every year, and the surface the business earns from.
  // So when slicing would drop it, the third alert yields instead. Dismissal filtering happens first,
  // so a dismissed alert still reveals the ones behind it.
  let shown = visible.slice(0, max);
  const firstMove = visible.find((a) => a.kind === "move");
  if (firstMove && !shown.some((a) => a.kind === "move")) {
    shown = [...visible.filter((a) => a.kind !== "move").slice(0, max - 1), firstMove];
  }
  const dismiss = (k: string) => {
    setGap(shown.findIndex((a) => a.key === k));
    const next = [...gone, k].slice(-200);
    setGone(next);
    try { localStorage.setItem(DISMISSED, JSON.stringify(next)); } catch { /* ignore */ }
    if (memberDismissed && onSyncDismissed) onSyncDismissed(next);
  };
  const m = (c: number) => money(c, cur);
  const t = moveDuration("indicator");

  return (
    <section aria-label={zh ? "需要你处理" : "Needs you"}>
      <div className="mb-3 flex items-baseline gap-2">
        <h2 className="text-[15px] font-semibold">{zh ? "需要你处理" : "Needs you"}</h2>
        {shown.length > 0 && <span className="tnum text-[13px] text-muted-foreground">{shown.length}</span>}
      </div>
      {shown.length === 0 ? (
        <p className="surface px-5 py-4 text-sm text-muted-foreground">{zh ? "今天没有要你处理的事。" : "Nothing needs you today."}</p>
      ) : (
        <motion.ul layout="size" transition={{ duration: t, ease: EASE_IN_OUT }} style={{ borderRadius: 20 }} className="surface relative overflow-hidden">
          <AnimatePresence initial={false} mode="popLayout">
            {shown.map((a, i) => {
              const d = a.data;
              const who = d?.merchant;
              const Glyph = GLYPH[a.kind] ?? CalendarClock;
              const figure = a.kind === "price_up" && d?.cents ? { text: `+${m(d.cents)}`, sub: zh ? "/年" : "/yr", tone: "text-[var(--negative)]" }
                : a.kind === "bill_tomorrow" && d?.cents ? { text: m(d.cents), sub: zh ? "明天" : "tomorrow", tone: "" }
                : a.kind === "unusual" && d?.cents ? { text: m(d.cents), sub: "", tone: "text-[var(--negative)]" }
                : a.kind === "income" && d?.cents ? { text: `+${m(d.cents)}`, sub: "", tone: "text-[var(--positive)]" }
                : a.kind === "move" && a.cents ? { text: m(a.cents), sub: zh ? "/年" : "/yr", tone: "text-[var(--positive)]" }
                : null;
              const body = (
                <>
                  {who ? <MerchantLogo name={who} logo={d?.logo} className="mt-0.5" />
                    : <span className="mt-0.5 grid size-9 shrink-0 place-items-center rounded-full bg-muted text-foreground/70"><Glyph className="size-[18px]" strokeWidth={1.75} /></span>}
                  <span className="min-w-0 flex-1">
                    <span className="flex items-start justify-between gap-3">
                      <span className="text-[15px] font-medium leading-snug">{a.title}</span>
                      {figure && <span className={cn("tnum shrink-0 text-[15px] font-semibold leading-snug", figure.tone)}>{figure.text}<span className="ml-0.5 text-[12px] font-normal text-muted-foreground">{figure.sub}</span></span>}
                    </span>
                    {a.kind === "price_up" && d?.from_cents != null && d?.to_cents != null ? (
                      <span className="mt-1.5 flex items-center gap-2 text-[13px] text-muted-foreground">
                        <span className="tnum rounded-md bg-muted px-1.5 py-0.5 line-through decoration-foreground/30">{money(d.from_cents, cur, true)}</span>
                        <span aria-hidden="true">→</span>
                        <span className="tnum rounded-md bg-muted px-1.5 py-0.5 font-medium text-foreground">{money(d.to_cents, cur, true)}</span>
                        <span>{zh ? "每次" : "a charge"}</span>
                      </span>
                    ) : a.kind === "spend_pace" && d?.cents && d?.usual_cents ? (
                      <span className="mt-2 block">
                        <span className="relative block h-1.5 rounded-full bg-muted" aria-hidden="true">
                          <span className="absolute inset-y-0 left-0 rounded-full bg-foreground" style={{ width: `${Math.min(100, (d.cents / Math.max(d.cents, d.usual_cents * 1.6)) * 100)}%` }} />
                          <span className="absolute -top-1 h-3.5 w-0.5 rounded bg-[var(--negative)]" style={{ left: `${(d.usual_cents / Math.max(d.cents, d.usual_cents * 1.6)) * 100}%` }} />
                        </span>
                        <span className="tnum mt-1.5 flex justify-between text-[12px] text-muted-foreground">
                          <span>{zh ? `已花 ${m(d.cents)}` : `${m(d.cents)} so far`}</span>
                          <span>{zh ? `往常到今天 ${m(d.usual_cents)}` : `usually ${m(d.usual_cents)} by today`}</span>
                        </span>
                      </span>
                    ) : (
                      <span className="mt-0.5 block text-[13px] leading-snug text-muted-foreground">{a.body}</span>
                    )}
                  </span>
                  {a.onOpen && <ChevronRight className="mt-2 size-4 shrink-0 text-muted-foreground/60" aria-hidden="true" />}
                </>
              );
              return (
                <motion.li key={a.key} data-need={a.kind} layout="position"
                  transition={{ layout: { duration: t, ease: EASE_IN_OUT, delay: Math.max(0, i - gap) * 0.03 } }}
                  initial={{ opacity: 0 }} animate={{ opacity: 1, transition: { delay: t * 0.5, duration: t * 0.45, ease: "linear" } }}
                  exit={{ opacity: 0, transition: { duration: t * 0.3, ease: "linear" } }}
                  className="group relative overflow-hidden border-b border-border last:border-b-0">
                  {/* swipe left to dismiss, as in Mail: the row slides over a "Dismiss" backing */}
                  <div aria-hidden="true" className="absolute inset-0 flex items-center justify-end bg-[var(--negative)] px-5 text-sm font-medium text-white">{zh ? "忽略" : "Dismiss"}</div>
                  {/* pan-y: vertical scrolling stays native, but a horizontal gesture belongs to the drag —
                      without this the browser can claim the swipe as scroll before motion ever sees it */}
                  <motion.div drag="x" dragDirectionLock dragConstraints={{ left: 0, right: 0 }} dragElastic={{ left: 0.7, right: 0 }} dragSnapToOrigin
                    onDragEnd={(_, info) => { if (info.offset.x < -96 || info.velocity.x < -600) dismiss(a.key); }}
                    className="relative bg-card [touch-action:pan-y]" data-swipe-row>
                  {a.onOpen
                    ? <button type="button" onClick={a.onOpen} className="press flex w-full items-start gap-3.5 px-5 py-4 pr-12 text-left transition-colors hover:bg-muted/40">{body}</button>
                    : <div className="flex items-start gap-3.5 px-5 py-4 pr-12">{body}</div>}
                  </motion.div>
                  <button type="button" onClick={() => dismiss(a.key)} aria-label={zh ? `忽略：${a.title}` : `Dismiss ${a.title}`}
                    className="hit-expand absolute right-3 top-3.5 grid size-7 place-items-center rounded-full text-muted-foreground/50 transition-colors hover:bg-muted hover:text-foreground">
                    <X className="size-3.5" />
                  </button>
                </motion.li>
              );
            })}
          </AnimatePresence>
        </motion.ul>
      )}
    </section>
  );
}
