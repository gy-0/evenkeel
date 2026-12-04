import { useCallback, useEffect, useRef, useState } from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";
import MerchantLogo from "@/components/MerchantLogo";
import { Chip } from "@/components/fx/TiltCard";
import { day, money } from "@/format";
import { cn } from "@/lib/utils";

export type WalletAccount = {
  id: string; name: string; mask: string | null; cents: number; currency: string;
  group?: "cash" | "credit" | "investments" | "loans" | "other";
  limit_cents?: number | null; available_cents?: number | null; apr?: number | null;
};
export type WalletBank = { id: string; name: string; logo?: string | null; color?: string | null; cents: number | null; dueDate?: string | null; accounts: WalletAccount[] };

/** A figure set the way the pass prints it: dollars in the light figure face, cents small. */
function Figure({ text }: { text: string }) {
  const m = /^(.*?)(\.\d\d)$/.exec(text);
  return m ? <>{m[1]}<small className="text-[0.55em] tracking-normal opacity-80">{m[2]}</small></> : <>{text}</>;
}

/** Fine architectural orbital guilloché lines etched softly across the brushed metal face. */
function CardGuilloche() {
  return (
    <svg viewBox="0 0 360 226" preserveAspectRatio="none" className="wallet-guilloche" aria-hidden="true">
      <g fill="none" stroke="currentColor" strokeWidth="0.75">
        <ellipse cx="290" cy="40" rx="190" ry="120" opacity="0.55" />
        <ellipse cx="290" cy="40" rx="150" ry="92" opacity="0.45" />
        <ellipse cx="290" cy="40" rx="110" ry="66" opacity="0.35" />
        <ellipse cx="60" cy="210" rx="165" ry="95" opacity="0.32" />
      </g>
    </svg>
  );
}

/** Minimal contactless NFC wave icon beside the machined EMV chip. */
function ContactlessMark() {
  return (
    <svg viewBox="0 0 18 18" className="size-3.5 opacity-65" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" aria-hidden="true">
      <path d="M5.5 6.8a3.2 3.2 0 0 1 0 4.4" />
      <path d="M8.5 4.8a6 6 0 0 1 0 8.4" />
      <path d="M11.5 2.8a8.8 8.8 0 0 1 0 12.4" />
    </svg>
  );
}

/**
 * Today's 3D physical metal wallet: each linked bank is a sculpted anodized card floating on an airy sky stage.
 * One card faces you with interactive 3D tilt and specular reflection; its neighbours fan back in true 3D depth.
 */
export default function BankWallet({ banks, cur, zh, onOpen, className, fill = false, tight = false }: {
  banks: WalletBank[]; cur: string; zh: boolean; onOpen: (id: string) => void; className?: string;
  /** Today fills one phone screen: the card takes the height left over. */ fill?: boolean;
  /** Alerts sit above Today: the card gives up room so the pass stays on the first screen. */ tight?: boolean;
}) {
  const track = useRef<HTMLDivElement>(null);
  const [active, setActive] = useState(0);
  const activeRef = useRef(0);

  // Each slot's distance from the centre, in card widths, drives its 3D depth, perspective angle and scale:
  // the active card levitates front-and-centre; neighbouring cards fan back in true 3D perspective.
  const paint = useCallback(() => {
    const el = track.current;
    if (!el) return;
    const mid = el.scrollLeft + el.clientWidth / 2;
    let best = 0, bestD = Infinity;
    [...el.children].forEach((slot, i) => {
      const s = slot as HTMLElement;
      const d = (s.offsetLeft + s.offsetWidth / 2 - mid) / s.offsetWidth;
      const clamped = Math.max(-1.6, Math.min(1.6, d));
      const a = Math.min(Math.abs(d), 2);
      s.style.setProperty("--x", `${-Math.sign(d) * Math.min(a, 1) * 18}%`);
      s.style.setProperty("--ry", `${-clamped * 22}deg`);
      s.style.setProperty("--tz", `${-Math.min(a, 1.4) * 68}px`);
      s.style.setProperty("--s", `${1 - Math.min(a, 1.4) * 0.11}`);
      s.style.setProperty("--dim", `${Math.min(a, 1) * 0.55}`);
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

  const onTiltMove = (e: React.PointerEvent<HTMLButtonElement>, isActive: boolean) => {
    if (!isActive || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const el = e.currentTarget;
    const r = el.getBoundingClientRect();
    const px = Math.min(1, Math.max(0, (e.clientX - r.left) / r.width));
    const py = Math.min(1, Math.max(0, (e.clientY - r.top) / r.height));
    el.style.setProperty("--tilt-y", `${(px - 0.5) * 11}deg`);
    el.style.setProperty("--tilt-x", `${(0.5 - py) * 9}deg`);
    el.style.setProperty("--gx", `${px * 100}%`);
    el.style.setProperty("--gy", `${py * 100}%`);
    el.parentElement?.style.setProperty("--tx", `${(px - 0.5) * 14}px`);
  };

  const onTiltLeave = (e: React.PointerEvent<HTMLButtonElement>) => {
    const el = e.currentTarget;
    el.style.setProperty("--tilt-y", "0deg");
    el.style.setProperty("--tilt-x", "0deg");
    el.style.setProperty("--gx", "28%");
    el.style.setProperty("--gy", "18%");
    el.parentElement?.style.setProperty("--tx", "0px");
  };

  if (!banks.length) return null;
  const label = (i: number) => (zh ? `第 ${i + 1} 张，共 ${banks.length} 张` : `Card ${i + 1} of ${banks.length}`);
  return (
    <div className={cn("bank-wallet relative", className)} data-fill={fill || undefined} data-tight={tight || undefined} data-testid="bank-wallet" role="region" aria-roledescription={zh ? "银行卡钱包" : "wallet"} aria-label={zh ? "已连接的银行" : "Your banks"}>
      <div className="wallet-stage-glow" aria-hidden="true" />
      <div ref={track} className="wallet-track" tabIndex={-1}
        onKeyDown={(e) => { if (e.key === "ArrowRight") { e.preventDefault(); go(Math.min(active + 1, banks.length - 1)); } if (e.key === "ArrowLeft") { e.preventDefault(); go(Math.max(active - 1, 0)); } }}>
        {banks.map((b, i) => {
          const shown = b.accounts.slice(0, 2), more = b.accounts.length - shown.length;
          const isActive = i === active;
          const credit = b.accounts.find((a) => a.group === "credit" && a.limit_cents && a.limit_cents > 0);
          const creditOnly = !!credit && b.accounts.every((a) => a.group === "credit");
          const usedPct = credit && credit.limit_cents ? Math.min(100, Math.round((Math.abs(credit.cents) / credit.limit_cents) * 100)) : null;
          const availCents = credit && credit.limit_cents ? (credit.available_cents ?? Math.max(0, credit.limit_cents - Math.abs(credit.cents))) : null;
          return (
            <div key={b.id} className="wallet-slot" style={{ "--c": b.color ?? "var(--acc)" } as React.CSSProperties} aria-roledescription={zh ? "银行卡" : "card"} aria-label={label(i)}>
              <div className="wallet-shadow" aria-hidden="true" />
              <button type="button" data-bank={b.id} aria-current={isActive ? "true" : undefined}
                aria-label={`${b.name}${b.cents !== null ? `, ${money(b.cents, cur, true)}` : ""}${isActive ? (zh ? "，打开这家银行" : ", open this bank") : (zh ? "，切换到这张" : ", bring forward")}`}
                onClick={() => (isActive ? onOpen(b.id) : go(i))}
                onPointerMove={(e) => onTiltMove(e, isActive)}
                onPointerLeave={onTiltLeave}
                onPointerCancel={onTiltLeave}
                className="wallet-card focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--acc)]">
                <CardGuilloche />
                <span className="relative z-[1] flex items-center gap-2.5">
                  <MerchantLogo name={b.name} logo={b.logo} size="sm" className="size-7 ring-[1.5px] ring-white/85 shadow-sm" />
                  <span className="min-w-0 flex-1 truncate text-left text-[13.5px] font-medium tracking-[-0.01em]">{b.name}</span>
                  <span className="flex shrink-0 items-center gap-1.5">
                    <ContactlessMark />
                    <span className="block scale-[0.72] origin-right"><Chip finish="champagne" /></span>
                  </span>
                </span>
                <span className="relative z-[1] block text-left">
                  <span className="wallet-label block opacity-75">{creditOnly ? (zh ? "当前账单欠款" : "Statement balance") : (zh ? "这家合计" : "Total here")}</span>
                  <span className="wallet-figure tnum block leading-none">{b.cents !== null ? <Figure text={money(b.cents, cur, true)} /> : "—"}</span>
                </span>
                {creditOnly && credit && credit.limit_cents ? (
                  <span className="wallet-accts relative z-[1] grid gap-1.5 text-left">
                    <span className="flex items-center gap-2">
                      <span className="h-[3.5px] flex-1 overflow-hidden rounded-full bg-white/22">
                        <span className="block h-full rounded-full bg-white/90" style={{ width: `${Math.max(4, usedPct ?? 0)}%` }} />
                      </span>
                      <span className="tnum text-[10px] font-medium opacity-85">{usedPct}%</span>
                    </span>
                    <span className="flex flex-wrap items-baseline justify-between gap-x-2 gap-y-0.5 text-[10.5px] opacity-85">
                      <span className="tnum truncate">{zh ? "可用" : "Avail"} {availCents !== null ? money(availCents, credit.currency) : "—"} / {money(credit.limit_cents, credit.currency)}</span>
                      <span className="tnum shrink-0">{b.dueDate ? `${zh ? "还款" : "Due"} ${day(b.dueDate)}` : credit.apr ? `${credit.apr.toFixed(1)}% APR` : credit.mask ? `··${credit.mask}` : ""}</span>
                    </span>
                  </span>
                ) : (
                  <span className="wallet-accts relative z-[1] grid grid-cols-[minmax(0,1fr)] gap-0.5 text-left">
                    {shown.map((a) => <span key={a.id} className="wallet-acct flex min-w-0 items-baseline justify-between gap-3"><span className="min-w-0 truncate opacity-82">{a.name}{a.mask ? ` ··${a.mask}` : ""}</span><span className="tnum shrink-0 font-medium">{money(a.cents, a.currency, true)}</span></span>)}
                    {more > 0 && <span className="wallet-more opacity-70">{zh ? `还有 ${more} 个账户` : `+${more} more ${more === 1 ? "account" : "accounts"}`}</span>}
                  </span>
                )}
              </button>
            </div>
          );
        })}
      </div>
      {banks.length > 1 && <div className="relative z-[1] flex items-center justify-center gap-3">
        <button type="button" onClick={() => go(Math.max(active - 1, 0))} disabled={active === 0} aria-label={zh ? "上一张" : "Previous card"}
          className="hidden size-7 place-items-center rounded-full bg-card text-muted-foreground shadow-[var(--shadow-card)] transition-colors hover:text-foreground disabled:opacity-30 sm:grid"><ChevronLeft className="size-4" aria-hidden="true" /></button>
        <div className="flex items-center gap-1.5" data-testid="wallet-dots">
          {banks.map((b, i) => <button key={b.id} type="button" onClick={() => go(i)} aria-label={`${b.name} · ${label(i)}`} aria-current={i === active ? "true" : undefined}
            className="hit-expand grid h-3 place-items-center"><span className={cn("block h-1.5 rounded-full transition-all duration-300", i === active ? "w-5 bg-[var(--acc)]" : "w-1.5 bg-foreground/20")} /></button>)}
        </div>
        <button type="button" onClick={() => go(Math.min(active + 1, banks.length - 1))} disabled={active === banks.length - 1} aria-label={zh ? "下一张" : "Next card"}
          className="hidden size-7 place-items-center rounded-full bg-card text-muted-foreground shadow-[var(--shadow-card)] transition-colors hover:text-foreground disabled:opacity-30 sm:grid"><ChevronRight className="size-4" aria-hidden="true" /></button>
      </div>}
    </div>
  );
}
