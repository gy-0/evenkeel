import { useEffect, useState } from "react";

/**
 * The redesign preview. A visit with ?design=next (or ?design=classic) picks a design and remembers it; once someone
 * has used the switch, a small toggle stays on screen so the two can be compared on the same data. Everyone else gets
 * the current design: nothing changes for them until the owner approves an item.
 */
const KEY = "plainsight.design";
const SEEN = "plainsight.design.preview";
type Design = "next" | "classic";

/** The preview restyles the whole app through CSS variables (see `html.design-next` in index.css). */
function mark(d: Design) {
  try {
    document.documentElement.classList.toggle("design-next", d === "next");
    // Preview of the accent colour: ?accent=iris|ocean|sunset picks one and remembers it.
    const q = new URLSearchParams(window.location.search).get("accent");
    if (q && ACCENTS.includes(q)) localStorage.setItem("plainsight.accent", q);
    document.documentElement.dataset.accent = localStorage.getItem("plainsight.accent") || "iris";
  } catch { /* ignore */ }
}
export const ACCENTS = ["iris", "ocean", "sunset"];

function read(): Design {
  const d = readStored();
  mark(d);
  return d;
}

function readStored(): Design {
  try {
    const p = new URLSearchParams(window.location.search).get("design");
    if (p === "next" || p === "classic") {
      localStorage.setItem(KEY, p);
      localStorage.setItem(SEEN, "1");
    }
    return localStorage.getItem(KEY) === "next" ? "next" : "classic";
  } catch {
    return "classic";
  }
}

export function previewing(): boolean {
  try { return localStorage.getItem(SEEN) === "1"; } catch { return false; }
}

const listeners = new Set<(d: Design) => void>();
let current: Design | null = null;

export function setDesign(d: Design) {
  current = d;
  mark(d);
  try { localStorage.setItem(KEY, d); } catch { /* ignore */ }
  listeners.forEach((f) => f(d));
}

/** True when the redesign is switched on for this browser. */
export function useNext(): boolean {
  const [d, setD] = useState<Design>(() => (current ??= read()));
  useEffect(() => { listeners.add(setD); return () => { listeners.delete(setD); }; }, []);
  return d === "next";
}

// Apply the preview's look before the first paint, not only once a component asks.
if (typeof window !== "undefined") current ??= read();

/** A theme colour as a concrete value, for SVG attributes and chart libraries that can't read CSS variables. */
export function themeColor(name: string, fallback: string): string {
  try { return getComputedStyle(document.documentElement).getPropertyValue(name).trim() || fallback; } catch { return fallback; }
}
