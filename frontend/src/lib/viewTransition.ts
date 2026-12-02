import { flushSync } from "react-dom";
import { moveDuration } from "@/lib/motion";

/**
 * Card continuity (pattern b): a row grows into its details panel and shrinks back into the same row.
 * Same-document View Transitions do the measuring and the moving; where they are missing, the update just
 * happens. Only the clicked row and the open panel carry names, so names stay unique.
 *
 * Shared parts, matched by `data-vt` inside each root: the root box itself ("card"), the logo, the title and the
 * amount. The box carries the panel's opaque background and grows its corner radius; content that only exists at
 * the start fades out in the first 30%, content that only exists at the end fades in after half the move; the
 * title and amount are one image scaled, never two cross-faded. Pointer input passes through to the real page,
 * so a second click mid-flight lands. Reduced motion: no move, a 150ms cross-fade.
 */
const PARTS = ["logo", "title", "amount"] as const;

function name(root: HTMLElement | null, on: boolean) {
  if (!root) return;
  root.style.viewTransitionName = on ? "vt-card" : "";
  for (const p of PARTS) {
    const el = root.querySelector<HTMLElement>(`[data-vt="${p}"]`);
    if (el) el.style.viewTransitionName = on ? `vt-${p}` : "";
  }
}

const visible = (el: Element) => {
  const r = el.getBoundingClientRect();
  return r.width > 0 && r.bottom > 0 && r.top < window.innerHeight;
};

// A new move started mid-flight skips the old one; only the latest move may clear the shared state.
let generation = 0;

export function morph(from: HTMLElement | null, update: () => void, to: () => HTMLElement | null, dir: "open" | "close") {
  const doc = document as Document & { startViewTransition?: (cb: () => void) => { finished: Promise<void> } };
  if (!doc.startViewTransition || !from || !from.isConnected || !visible(from)) { update(); return; }
  const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  const html = document.documentElement;
  const mine = ++generation;
  // Read the start box now: on closing it is gone by the time the end state exists.
  const r0 = getComputedStyle(from).borderTopLeftRadius;
  const fromBg = getComputedStyle(from).backgroundColor;
  html.dataset.morph = reduce ? "fade" : dir;
  html.style.setProperty("--morph-d", `${reduce ? 150 : Math.round(moveDuration("sheet") * 1000)}ms`);
  if (!reduce) name(from, true);
  let target: HTMLElement | null = null;
  const vt = doc.startViewTransition(() => {
    name(from, false);
    flushSync(update);
    target = to();
    if (target && dir === "open") target.setAttribute("data-morphed", "");
    if (!reduce && target && visible(target)) {
      html.style.setProperty("--morph-r0", r0);
      html.style.setProperty("--morph-r1", getComputedStyle(target).borderTopLeftRadius);
      // the moving box always wears the panel's own opaque background
      html.style.setProperty("--morph-bg", dir === "open" ? getComputedStyle(target).backgroundColor : fromBg);
      name(target, true);
    }
  });
  vt.finished.finally(() => {
    if (target !== from) name(target, false);
    if (mine === generation) delete html.dataset.morph;
  });
}

/** The open details panel (TxnSheet marks itself). */
export const sheetEl = () => document.querySelector<HTMLElement>("[data-vt-sheet]");

/** The open command palette, and whichever search box is on screen (sidebar field on a desktop, header icon on a phone). */
export const paletteEl = () => document.querySelector<HTMLElement>("[data-vt-palette]");
export const searchEl = () => [...document.querySelectorAll<HTMLElement>("[data-vt-search]")].find((e) => e.getBoundingClientRect().width > 0) ?? null;
