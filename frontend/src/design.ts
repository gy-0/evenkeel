/** A theme colour as a concrete value, for SVG attributes and chart libraries that can't read CSS variables. */
export function themeColor(name: string, fallback: string): string {
  try { return getComputedStyle(document.documentElement).getPropertyValue(name).trim() || fallback; } catch { return fallback; }
}
