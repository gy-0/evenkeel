import { useCallback, useEffect, useRef, useState } from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";
import MerchantLogo from "@/components/MerchantLogo";
import { money } from "@/format";
import { cn } from "@/lib/utils";

export type WalletAccount = { id: string; name: string; mask: string | null; cents: number; currency: string };
export type WalletBank = { id: string; name: string; logo?: string | null; color?: string | null; cents: number | null; accounts: WalletAccount[] };

/** A figure set the way the pass prints it: dollars in the light figure face, cents small. */
function Figure({ text }: { text: string }) {
  const m = /^(.*?)(\.\d\d)$/.exec(text);
  return m ? <>{m[1]}<small className="text-[0.55em] tracking-normal opacity-80">{m[2]}</small></> : <>{text}</>;
}

/**
 * Today's wallet (owner, 2026-12-03): each linked bank is a card in its own colours, the way a phone wallet holds
 * them. One card faces you; its neighbours wait behind it on either side. Swipe (or use the arrow keys, the dots,
 * or tap a waiting card) to bring another forward; tap the card facing you to open that bank. The card carries what
 * you would have opened the bank's app for: its total and each account's balance, the same figures the ledger shows.
 */
export default function BankWallet({ banks, cur, zh, onOpen, className, fill = false, tight = false }: {
  banks: WalletBank[]; cur: string; zh: boolean; onOpen: (id: string) => void; className?: string;
  /** Today fills one phone screen: the card takes the height left over. */ fill?: boolean;
  /** Alerts sit above Today: the card gives up room so the pass stays on the first screen. */ tight?: boolean;
}) {
  const track = useRef<HTMLDivElement>(null);
  const [active, setActive] = useState(0);
  const activeRef = useRef(0);

  // Each slot's distance from the centre, in card widths, drives its depth: the card facing you is full size and
  // on top; the waiting ones shrink, dim and tuck in behind it. Written straight to style, once per frame.
  const paint = useCallback(() => {
    const el = track.current;
    if (!el) return;
    const mid = el.scrollLeft + el.clientWidth / 2;
    let best = 0, bestD = Infinity;
    [...el.children].forEach((slot, i) => {
      const s = slot as HTMLElement;
      const d = (s.offsetLeft + s.offsetWidth / 2 - mid) / s.offsetWidth;
      const a = Math.min(Math.abs(d), 2);
      s.style.setProperty("--x", `${-Math.sign(d) * Math.min(a, 1) * 22}%`);
      s.style.setProperty("--s", `${1 - Math.min(a, 1.4) * 0.1}`);
      s.style.setProperty("--dim", `${Math.min(a, 1) * 0.35}`);
      s.style.zIndex = String(100 - Math.round(a * 10));
      if (Math.abs(d) < bestD) { bestD = Math.abs(d); best = i; }
    });
    if (best !== activeRef.current) { activeRef.current = best; setActive(best); }
  }, []);

  useEffect(() => {
    const el = track.current;
    if (!el) return;
    let raf = 0;
    const onScroll = () => { cancelAnimationFrame(raf); raf = requestAnimationFrame(paint); };
    paint();
    el.addEventListener("scroll", onScroll, { passive: true });
    const ro = new ResizeObserver(paint);
    ro.observe(el);
    return () => { el.removeEventListener("scroll", onScroll); ro.disconnect(); cancelAnimationFrame(raf); };
  }, [paint, banks.length]);

  const go = (i: number) => {
    const el = track.current, slot = el?.children[i] as HTMLElement | undefined;
    if (!el || !slot) return;
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    el.scrollTo({ left: slot.offsetLeft + slot.offsetWidth / 2 - el.clientWidth / 2, behavior: reduce ? "auto" : "smooth" });
  };

  if (!banks.length) return null;
  const label = (i: number) => (zh ? `第 ${i + 1} 张，共 ${banks.length} 张` : `Card ${i + 1} of ${banks.length}`);
  return (
    <div className={cn("bank-wallet relative", className)} data-fill={fill || undefined} data-tight={tight || undefined} data-testid="bank-wallet" role="region" aria-roledescription={zh ? "银行卡钱包" : "wallet"} aria-label={zh ? "已连接的银行" : "Your banks"}>
      <div ref={track} className="wallet-track" tabIndex={-1}
        onKeyDown={(e) => { if (e.key === "ArrowRight") { e.preventDefault(); go(Math.min(active + 1, banks.length - 1)); } if (e.key === "ArrowLeft") { e.preventDefault(); go(Math.max(active - 1, 0)); } }}>
        {banks.map((b, i) => {
          const shown = b.accounts.slice(0, 2), more = b.accounts.length - shown.length;
          return (
            <div key={b.id} className="wallet-slot" aria-roledescription={zh ? "银行卡" : "card"} aria-label={label(i)}>
              <button type="button" data-bank={b.id} aria-current={i === active ? "true" : undefined}
                aria-label={`${b.name}${b.cents !== null ? `, ${money(b.cents, cur, true)}` : ""}${i === active ? (zh ? "，打开这家银行" : ", open this bank") : (zh ? "，切换到这张" : ", bring forward")}`}
                onClick={() => (i === active ? onOpen(b.id) : go(i))}
                className="wallet-card focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--acc)]"
                style={{ "--c": b.color ?? "var(--acc)" } as React.CSSProperties}>
                <span className="flex items-center gap-2">
                  <span className="grid size-7 shrink-0 place-items-center overflow-hidden rounded-full bg-white"><MerchantLogo name={b.name} logo={b.logo} size="sm" /></span>
                  <span className="min-w-0 flex-1 truncate text-left text-[13px] font-medium">{b.name}</span>
                  <span className="wallet-chip" aria-hidden="true" />
                </span>
                <span className="block text-left">
                  <span className="wallet-label block opacity-75">{zh ? "这家合计" : "Total here"}</span>
                  <span className="wallet-figure tnum block leading-none">{b.cents !== null ? <Figure text={money(b.cents, cur, true)} /> : "—"}</span>
                </span>
                <span className="wallet-accts grid grid-cols-[minmax(0,1fr)] gap-0.5 text-left">
                  {shown.map((a) => <span key={a.id} className="wallet-acct flex min-w-0 items-baseline justify-between gap-3"><span className="min-w-0 truncate opacity-80">{a.name}{a.mask ? ` ··${a.mask}` : ""}</span><span className="tnum shrink-0">{money(a.cents, a.currency, true)}</span></span>)}
                  {more > 0 && <span className="wallet-more opacity-70">{zh ? `还有 ${more} 个账户` : `+${more} more ${more === 1 ? "account" : "accounts"}`}</span>}
                </span>
              </button>
            </div>
          );
        })}
      </div>
      {banks.length > 1 && <div className="relative z-[1] flex items-center justify-center gap-3">
        <button type="button" onClick={() => go(Math.max(active - 1, 0))} disabled={active === 0} aria-label={zh ? "上一张" : "Previous card"}
          className="hidden size-7 place-items-center rounded-full border border-foreground/15 text-muted-foreground transition-colors hover:text-foreground disabled:opacity-30 sm:grid"><ChevronLeft className="size-4" aria-hidden="true" /></button>
        <div className="flex items-center gap-1.5" data-testid="wallet-dots">
          {banks.map((b, i) => <button key={b.id} type="button" onClick={() => go(i)} aria-label={`${b.name} · ${label(i)}`} aria-current={i === active ? "true" : undefined}
            className="hit-expand grid h-3 place-items-center"><span className={cn("block h-1.5 rounded-full transition-all duration-300", i === active ? "w-4 bg-[var(--acc)]" : "w-1.5 bg-foreground/20")} /></button>)}
        </div>
        <button type="button" onClick={() => go(Math.min(active + 1, banks.length - 1))} disabled={active === banks.length - 1} aria-label={zh ? "下一张" : "Next card"}
          className="hidden size-7 place-items-center rounded-full border border-foreground/15 text-muted-foreground transition-colors hover:text-foreground disabled:opacity-30 sm:grid"><ChevronRight className="size-4" aria-hidden="true" /></button>
      </div>}
    </div>
  );
}
