import { useEffect, useState } from "react";

/**
 * One design. The ink-and-paper look that was previewed behind ?design=next is now the product: `index.html` puts
 * `design-next` on <html> before anything paints, and nothing switches it off. `useNext()` stays only so the
 * remaining call sites can be folded away file by file; it is always true.
 */
export function useNext(): boolean {
  return true;
}

/** A theme colour as a concrete value, for SVG attributes and chart libraries that can't read CSS variables. */
export function themeColor(name: string, fallback: string): string {
  try { return getComputedStyle(document.documentElement).getPropertyValue(name).trim() || fallback; } catch { return fallback; }
}

/** Re-render when the light/dark class on <html> changes, so concrete theme colours are read again. */
export function useThemeTick(): number {
  const [n, setN] = useState(0);
  useEffect(() => {
    const mo = new MutationObserver(() => setN((x) => x + 1));
    mo.observe(document.documentElement, { attributes: true, attributeFilter: ["class"] });
    return () => mo.disconnect();
  }, []);
  return n;
}
