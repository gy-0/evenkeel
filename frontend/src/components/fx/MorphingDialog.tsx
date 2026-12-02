/**
 * A card that grows into its own detail view and shrinks back to where it came from. Structure adapted from
 * Motion Primitives' MorphingDialog (MIT, motion-primitives.com); the move itself is the shared card continuity
 * in lib/viewTransition.ts (opaque box, one scaled title and amount, content after half the move), the same one a
 * transaction row uses. Click-outside and Escape close it; focus returns to the card.
 */
import { createContext, useCallback, useContext, useEffect, useId, useMemo, useRef, useState, type CSSProperties, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { morph } from "@/lib/viewTransition";
import { cn } from "@/lib/utils";

type Ctx = { isOpen: boolean; setIsOpen: (o: boolean) => void; id: string; triggerRef: React.RefObject<HTMLButtonElement | null>; contentRef: React.RefObject<HTMLDivElement | null> };
const C = createContext<Ctx | null>(null);
const use = () => { const c = useContext(C); if (!c) throw new Error("MorphingDialog parts must sit inside <MorphingDialog>"); return c; };

export function MorphingDialog({ children }: { children: ReactNode }) {
  const [isOpen, setOpen] = useState(false);
  const id = useId();
  const triggerRef = useRef<HTMLButtonElement>(null);
  const contentRef = useRef<HTMLDivElement>(null);
  // Every open and close runs through the card continuity: the row grows into the card and back into the row.
  const setIsOpen = useCallback((o: boolean) => o
    ? morph(triggerRef.current, () => setOpen(true), () => contentRef.current, "open")
    : morph(contentRef.current, () => setOpen(false), () => triggerRef.current, "close"), []);
  // The card leaves the page the moment it closes, so focus goes back to the row from here.
  const wasOpen = useRef(false);
  useEffect(() => {
    if (wasOpen.current && !isOpen) triggerRef.current?.focus({ preventScroll: true });
    wasOpen.current = isOpen;
  }, [isOpen]);
  const value = useMemo(() => ({ isOpen, setIsOpen, id, triggerRef, contentRef }), [isOpen, id, setIsOpen]);
  return <C.Provider value={value}>{children}</C.Provider>;
}

export function MorphingDialogTrigger({ children, className, style, label }: { children: ReactNode; className?: string; style?: CSSProperties; label?: string }) {
  const { setIsOpen, isOpen, triggerRef } = use();
  return (
    <button ref={triggerRef} type="button" className={cn("relative cursor-pointer", className)} style={style}
      onClick={() => setIsOpen(!isOpen)} aria-haspopup="dialog" aria-expanded={isOpen} aria-label={label}>
      {children}
    </button>
  );
}

export function MorphingDialogContainer({ children }: { children: ReactNode }) {
  const { isOpen, setIsOpen, id } = use();
  const [mounted, setMounted] = useState(false);
  useEffect(() => { setMounted(true); return () => setMounted(false); }, []);
  if (!mounted) return null;
  // The backdrop dims with the move (the page underneath cross-fades in the transition's root layer).
  return isOpen ? createPortal(
    <>
      <div key={`bd-${id}`} className="fixed inset-0 z-50 bg-black/30 backdrop-blur-[2px]" onClick={() => setIsOpen(false)} />
      <div className="pointer-events-none fixed inset-0 z-50 flex items-end justify-center p-3 sm:items-center sm:p-6">{children}</div>
    </>, document.body) : null;
}

export function MorphingDialogContent({ children, className, style, labelledBy }: { children: ReactNode; className?: string; style?: CSSProperties; labelledBy?: string }) {
  const { setIsOpen, isOpen, contentRef: ref } = use();
  const close = useCallback(() => setIsOpen(false), [setIsOpen]);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") close(); };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [close]);
  useEffect(() => {
    if (isOpen) {
      document.body.style.overflow = "hidden";
      (ref.current?.querySelector("button, [href]") as HTMLElement | null)?.focus();
    }
    return () => { document.body.style.overflow = ""; };
  }, [isOpen]);
  return (
    <div ref={ref} role="dialog" aria-modal="true" aria-labelledby={labelledBy}
      className={cn("pointer-events-auto overflow-hidden", className)} style={style}>
      {children}
    </div>
  );
}

/** Content that only the open card has: the transition fades it in once the card has grown more than half. */
export function MorphingDialogReveal({ children, className }: { children: ReactNode; className?: string }) {
  return <div className={className}>{children}</div>;
}

export function useMorphingDialogClose() { const { setIsOpen } = use(); return () => setIsOpen(false); }
