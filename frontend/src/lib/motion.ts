/**
 * The one easing curve every expand, collapse and indicator move uses: the interface continuity spec's
 * fast-start, slow-settle curve (owner, 2026-12-03). It is index.css's --ease-out, so CSS transitions and
 * Motion animations move the same way. Movement inside one screen uses EASE_IN_OUT.
 */
export const EASE_OUT = [0.32, 0.72, 0, 1] as const;
export const EASE_IN_OUT = [0.45, 0, 0.55, 1] as const;
/** The in-screen curve as a CSS string, for Web Animations (element.animate). */
export const EASE_IN_OUT_CSS = `cubic-bezier(${EASE_IN_OUT.join(",")})`;

// Whether the last thing the person did was a key press or a pointer: keyboard-driven moves run shorter.
let keyboard = false;
if (typeof window !== "undefined") {
  window.addEventListener("keydown", () => { keyboard = true; }, true);
  window.addEventListener("pointerdown", () => { keyboard = false; }, true);
}

/** Seconds for a move of this kind. A phone gets the full time; a desktop two thirds of it; a key press less again. */
export function moveDuration(kind: "indicator" | "sheet" | "highlight"): number {
  const phone = typeof window !== "undefined" && window.matchMedia("(pointer: coarse)").matches;
  const base = kind === "indicator" ? 0.42 : kind === "highlight" ? 0.27 : 0.55;
  const t = phone ? base : base * (2 / 3);
  return keyboard ? t * 0.7 : t;
}
