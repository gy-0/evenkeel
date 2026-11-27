/**
 * A small burst of confetti for rare good moments (setting a goal). canvas-confetti (ISC), the engine behind Magic
 * UI's Confetti; loaded only when needed; skipped for reduced motion. Colours follow the accent.
 */
export async function celebrate(origin: { x: number; y: number } = { x: 0.5, y: 0.75 }) {
  if (typeof window === "undefined" || window.matchMedia?.("(prefers-reduced-motion: reduce)").matches) return;
  const { default: confetti } = await import("canvas-confetti");
  const css = getComputedStyle(document.documentElement);
  const acc = css.getPropertyValue("--acc").trim();
  const probe = document.createElement("i");
  probe.style.color = acc || "#6366f1";
  document.body.append(probe);
  const accent = getComputedStyle(probe).color;
  probe.remove();
  const hex = (rgb: string) => "#" + (rgb.match(/\d+/g) ?? ["99", "102", "241"]).slice(0, 3).map((n) => Number(n).toString(16).padStart(2, "0")).join("");
  confetti({ particleCount: 70, spread: 70, startVelocity: 38, gravity: 1.1, ticks: 160, scalar: 0.9, origin,
    colors: [hex(accent), "#fbbf24", "#f472b6", "#60a5fa", "#34d399"], disableForReducedMotion: true, zIndex: 80 });
}
