import { useEffect, useRef, useState } from "react";

/** Watches a horizontal scroller and reports which edges can scroll further — the input for the
 *  .fade-l/.fade-r mask utilities, so a clipped row always shows a fade on the side with more content. */
export function useScrollFade<T extends HTMLElement>() {
  const ref = useRef<T>(null);
  const [edges, setEdges] = useState({ left: false, right: false });
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const update = () => {
      const left = el.scrollLeft > 4;
      const right = el.scrollLeft + el.clientWidth < el.scrollWidth - 4;
      setEdges((prev) => (prev.left === left && prev.right === right ? prev : { left, right }));
    };
    update();
    el.addEventListener("scroll", update, { passive: true });
    const ro = new ResizeObserver(update);
    ro.observe(el);
    return () => { el.removeEventListener("scroll", update); ro.disconnect(); };
  }, []);
  const fadeClass = `${edges.left ? "fade-l" : ""} ${edges.right ? "fade-r" : ""}`.trim();
  return { ref, fadeClass };
}
