/**
 * A card that grows into its own detail view and shrinks back to where it came from (shared-layout animation).
 * Adapted from Motion Primitives' MorphingDialog (MIT, motion-primitives.com): same structure, our styling, a
 * built-in click-outside, and focus returned to the card on close.
 */
import { AnimatePresence, MotionConfig, motion, type Transition } from "motion/react";
import { createContext, useCallback, useContext, useEffect, useId, useMemo, useRef, useState, type CSSProperties, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { cn } from "@/lib/utils";

type Ctx = { isOpen: boolean; setIsOpen: (o: boolean) => void; id: string; triggerRef: React.RefObject<HTMLButtonElement | null> };
const C = createContext<Ctx | null>(null);
const use = () => { const c = useContext(C); if (!c) throw new Error("MorphingDialog parts must sit inside <MorphingDialog>"); return c; };

export function MorphingDialog({ children, transition = { type: "spring", bounce: 0.05, duration: 0.4 } }: { children: ReactNode; transition?: Transition }) {
  const [isOpen, setIsOpen] = useState(false);
  const id = useId();
  const triggerRef = useRef<HTMLButtonElement>(null);
  const value = useMemo(() => ({ isOpen, setIsOpen, id, triggerRef }), [isOpen, id]);
  return <C.Provider value={value}><MotionConfig transition={transition}>{children}</MotionConfig></C.Provider>;
}

export function MorphingDialogTrigger({ children, className, style, label }: { children: ReactNode; className?: string; style?: CSSProperties; label?: string }) {
  const { setIsOpen, isOpen, id, triggerRef } = use();
  return (
    <motion.button ref={triggerRef} type="button" layoutId={`md-${id}`} className={cn("relative cursor-pointer", className)} style={style}
      onClick={() => setIsOpen(!isOpen)} aria-haspopup="dialog" aria-expanded={isOpen} aria-label={label}>
      {children}
    </motion.button>
  );
}

export function MorphingDialogContainer({ children }: { children: ReactNode }) {
  const { isOpen, setIsOpen, id } = use();
  const [mounted, setMounted] = useState(false);
  useEffect(() => { setMounted(true); return () => setMounted(false); }, []);
  if (!mounted) return null;
  return createPortal(
    <AnimatePresence initial={false} mode="sync">
      {isOpen && (
        <>
          <motion.div key={`bd-${id}`} className="fixed inset-0 z-50 bg-black/30 backdrop-blur-[2px]" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} onClick={() => setIsOpen(false)} />
          <div className="pointer-events-none fixed inset-0 z-50 flex items-end justify-center p-3 sm:items-center sm:p-6">{children}</div>
        </>
      )}
    </AnimatePresence>, document.body);
}

export function MorphingDialogContent({ children, className, style, labelledBy }: { children: ReactNode; className?: string; style?: CSSProperties; labelledBy?: string }) {
  const { setIsOpen, isOpen, id, triggerRef } = use();
  const ref = useRef<HTMLDivElement>(null);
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
    } else { document.body.style.overflow = ""; triggerRef.current?.focus(); }
    return () => { document.body.style.overflow = ""; };
  }, [isOpen, triggerRef]);
  return (
    <motion.div ref={ref} layoutId={`md-${id}`} role="dialog" aria-modal="true" aria-labelledby={labelledBy}
      className={cn("pointer-events-auto overflow-hidden", className)} style={style}>
      {children}
    </motion.div>
  );
}

/** Content that should appear once the card has grown (fades in, never morphs). */
export function MorphingDialogReveal({ children, className }: { children: ReactNode; className?: string }) {
  return (
    <motion.div className={className} initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0, transition: { delay: 0.12, duration: 0.25 } }} exit={{ opacity: 0, transition: { duration: 0.08 } }}>
      {children}
    </motion.div>
  );
}

export function useMorphingDialogClose() { const { setIsOpen } = use(); return () => setIsOpen(false); }
