import { useEffect, useState } from "react";

export type Theme = "light" | "dark" | "system";
const KEY = "plainsight.theme";
const listeners = new Set<(t: Theme) => void>();

export function getTheme(): Theme {
  try { return (localStorage.getItem(KEY) as Theme) || "system"; } catch { return "system"; }
}
export function isDark(t: Theme = getTheme()): boolean {
  return t === "dark" || (t === "system" && typeof matchMedia !== "undefined" && matchMedia("(prefers-color-scheme: dark)").matches);
}

let currentInApp = false;
/** The phone browser's bar colour: index.css's --background, as the hex a <meta name="theme-color"> needs
 *  (oklch(0.982 0.002 80) and oklch(0.155 0.004 70)). Change both together. */
const BROWSER_BAR = { light: "#faf9f8", dark: "#0d0c0a" } as const;

let mqBound = false;

/** The app follows the chosen theme; the marketing pages are designed light and stay light. */
export function applyTheme(inApp: boolean) {
  currentInApp = inApp;
  document.documentElement.classList.toggle("dark", inApp && isDark());
  document.querySelector('meta[name="theme-color"]')?.setAttribute("content", inApp && isDark() ? BROWSER_BAR.dark : BROWSER_BAR.light);
  if (!mqBound && typeof matchMedia !== "undefined") {
    mqBound = true;
    matchMedia("(prefers-color-scheme: dark)").addEventListener("change", () => {
      if (getTheme() === "system") applyTheme(currentInApp);
    });
  }
}

export function useTheme(): [Theme, (t: Theme) => void] {
  const [t, setT] = useState<Theme>(getTheme);
  useEffect(() => { const f = (x: Theme) => setT(x); listeners.add(f); return () => { listeners.delete(f); }; }, []);
  return [t, (x: Theme) => { try { localStorage.setItem(KEY, x); } catch { /* ignore */ } applyTheme(true); listeners.forEach((f) => f(x)); }];
}

/** A theme colour as a concrete value, for SVG attributes and chart libraries that can't read CSS variables. */
export function themeColor(name: string, fallback: string): string {
  try { return getComputedStyle(document.documentElement).getPropertyValue(name).trim() || fallback; } catch { return fallback; }
}
