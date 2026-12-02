import { useEffect, useRef, useState } from "react";
import { createTheater, prefersReducedMotion, staticReason, type TheaterHandle, type TheaterStats } from "./engine";
import { posterUrl } from "./poster";

export type ScenePanel = {
  id: string;
  eyebrow: string;
  title: string;
  body: string;
  note?: string;
  /** Optional accent for the eyebrow and the active rail item. */
  accent?: string;
};

export type SceneProps = {
  /** Two or three narrative panels. Each panel gets one viewport of scroll. */
  panels: ScenePanel[];
  label: string;
  className?: string;
  style?: React.CSSProperties;
  showRail?: boolean;
  onActiveChange?: (index: number) => void;
  onProgress?: (progress: number) => void;
  onStats?: (stats: TheaterStats) => void;
};

const CSS = `
.ps-scene {
  --ps-bg: var(--scene-bg, #090a1a);
  --ps-ink: var(--scene-ink, #eef0fa);
  --ps-dim: var(--scene-dim, rgba(238, 240, 250, 0.72));
  --ps-line: var(--scene-line, rgba(238, 240, 250, 0.16));
  --ps-accent: var(--scene-accent, #b3a6ff);
  --ps-edge: var(--scene-edge, rgba(3, 3, 12, 0.55));
  --ps-bottom: var(--scene-bottom, rgba(4, 4, 14, 0.62));
  --ps-scrim: var(--scene-scrim, rgba(4, 4, 14, 0.94));
  --ps-scrim-mid: var(--scene-scrim-mid, rgba(4, 4, 14, 0.62));
  --ps-clear: var(--scene-clear, rgba(4, 4, 14, 0));
  --ps-ink-shadow: var(--scene-ink-shadow, rgba(4, 4, 14, 0.55));
  --ps-rail-bg: var(--scene-rail-bg, rgba(9, 10, 26, 0.55));
  --ps-hover: var(--scene-hover, rgba(255, 255, 255, 0.06));
  --ps-active: var(--scene-active, rgba(255, 255, 255, 0.08));
  position: relative;
  height: calc(var(--ps-count, 3) * 100vh);
  background: var(--ps-bg);
  color: var(--ps-ink);
  isolation: isolate;
}
@supports (height: 1svh) {
  .ps-scene { height: calc(var(--ps-count, 3) * 100svh); }
}
.ps-scene * { box-sizing: border-box; }
.ps-scene__stage {
  position: sticky;
  top: 0;
  z-index: 0;
  height: 100vh;
  height: 100svh;
  overflow: hidden;
  background: var(--ps-bg);
}
.ps-scene__canvas,
.ps-scene__poster,
.ps-scene__vignette {
  position: absolute;
  inset: 0;
  width: 100%;
  height: 100%;
}
.ps-scene__canvas { display: block; z-index: 1; transition: opacity 700ms ease; }
.ps-scene__poster {
  z-index: 0;
  background-position: center;
  background-size: cover;
  transition: opacity 700ms ease;
}
.ps-scene__vignette {
  z-index: 2;
  pointer-events: none;
  background:
    radial-gradient(120% 90% at 50% 40%, transparent 42%, var(--ps-edge) 100%),
    linear-gradient(to top, var(--ps-bottom) 0%, transparent 34%);
}
.ps-scene__meta {
  position: absolute;
  z-index: 3;
  top: clamp(20px, 3vw, 36px);
  left: clamp(20px, 4vw, 56px);
  display: flex;
  gap: 14px;
  align-items: center;
  font-family: var(--font-num, ui-monospace, SFMono-Regular, Menlo, monospace);
  font-size: 11px;
  letter-spacing: 0.08em;
  color: var(--ps-dim);
  font-variant-numeric: tabular-nums;
}
.ps-scene__meta span:last-child::before {
  content: "";
  display: inline-block;
  width: 5px;
  height: 5px;
  margin-right: 6px;
  border-radius: 999px;
  background: var(--ps-accent);
  vertical-align: 1px;
}
.ps-scene__panels {
  position: relative;
  z-index: 1;
  margin-top: -100vh;
  margin-top: -100svh;
}
.ps-scene__panel {
  position: relative;
  display: flex;
  align-items: flex-end;
  height: 100vh;
  height: 100svh;
  padding: 0 clamp(22px, 5vw, 76px) clamp(58px, 11vh, 122px);
}
.ps-scene__panel::before {
  content: "";
  position: absolute;
  inset: auto 0 0 0;
  height: 72%;
  pointer-events: none;
  background: linear-gradient(to top, var(--ps-scrim) 0%, var(--ps-scrim-mid) 34%, var(--ps-clear) 100%);
}
.ps-scene__inner {
  position: relative;
  width: min(760px, 100%);
  padding-right: clamp(0px, 8vw, 120px);
}
.ps-scene__eyebrow {
  margin: 0 0 16px;
  font-family: var(--font-sans, ui-sans-serif, system-ui, sans-serif);
  font-size: 13px;
  font-weight: 600;
  letter-spacing: 0.02em;
  color: var(--ps-accent);
}
.ps-scene__title {
  margin: 0;
  max-width: 15ch;
  font-family: var(--font-display, "Instrument Serif", ui-serif, Georgia, "Songti SC", "STSong", serif);
  font-size: clamp(2.55rem, 5.4vw, 5.35rem);
  font-weight: 400;
  line-height: 0.96;
  letter-spacing: -0.025em;
  text-wrap: balance;
  color: var(--ps-ink);
  text-shadow: 0 2px 32px var(--ps-ink-shadow);
}
.ps-scene__body {
  margin: 22px 0 0;
  max-width: 48ch;
  font-family: var(--font-sans, ui-sans-serif, system-ui, sans-serif);
  font-size: clamp(1rem, 1.25vw, 1.13rem);
  line-height: 1.55;
  color: var(--ps-dim);
  text-wrap: pretty;
}
.ps-scene__note {
  margin: 18px 0 0;
  max-width: 52ch;
  font-family: var(--font-sans, ui-sans-serif, system-ui, sans-serif);
  font-size: 12.5px;
  line-height: 1.5;
  color: color-mix(in oklab, var(--ps-dim) 70%, transparent);
}
.ps-scene__rail {
  position: fixed;
  z-index: 40;
  top: 50%;
  right: clamp(12px, 2vw, 26px);
  transform: translateY(-50%);
  display: flex;
  flex-direction: column;
  gap: 2px;
  padding: 6px;
  border: 1px solid var(--ps-line);
  border-radius: 999px;
  background: var(--ps-rail-bg);
  backdrop-filter: blur(14px);
  -webkit-backdrop-filter: blur(14px);
}
.ps-scene__rail[hidden] { display: none; }
.ps-scene__rail-btn {
  display: flex;
  align-items: center;
  gap: 10px;
  min-height: 34px;
  padding: 6px 10px;
  border: 0;
  border-radius: 999px;
  background: transparent;
  color: var(--ps-dim);
  font-family: var(--font-sans, ui-sans-serif, system-ui, sans-serif);
  font-size: 11px;
  text-align: left;
  cursor: pointer;
  transition: color 180ms ease, background-color 180ms ease;
}
.ps-scene__rail-btn:hover { color: var(--ps-ink); background: var(--ps-hover); }
.ps-scene__rail-btn:focus-visible { outline: 2px solid var(--ps-accent); outline-offset: 2px; }
.ps-scene__rail-btn[aria-current="step"] { color: var(--ps-ink); background: var(--ps-active); }
.ps-scene__rail-label { white-space: nowrap; }
@media (max-width: 700px) {
  .ps-scene__panel { padding: 0 22px clamp(64px, 12vh, 96px); }
  .ps-scene__inner { padding-right: 34px; }
  .ps-scene__title { font-size: clamp(2.25rem, 10.5vw, 3.45rem); max-width: 12ch; }
  .ps-scene__body { margin-top: 16px; font-size: 15.5px; max-width: 36ch; }
  .ps-scene__meta { top: 18px; left: 22px; }
  .ps-scene__rail { right: 10px; padding: 5px; gap: 0; }
  .ps-scene__rail-btn { min-height: 30px; padding: 5px 8px; }
  .ps-scene__rail-label { display: none; }
}
@media (prefers-reduced-motion: reduce) {
  .ps-scene__canvas, .ps-scene__poster, .ps-scene__rail-btn { transition: none; }
}
`;

const pad = (n: number) => String(n).padStart(2, "0");

export function Scene({
  panels,
  label,
  className,
  style,
  showRail = true,
  onActiveChange,
  onProgress,
  onStats,
}: SceneProps) {
  const items = panels.slice(0, 3);
  const count = items.length;
  const rootRef = useRef<HTMLElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const theaterRef = useRef<TheaterHandle | null>(null);
  const progressRef = useRef(0);
  const activeRef = useRef(0);
  const visibleRef = useRef(false);
  const callbacks = useRef({ onActiveChange, onProgress, onStats });
  callbacks.current = { onActiveChange, onProgress, onStats };

  const [mode, setMode] = useState<"pending" | "shader" | "static">("pending");
  const [active, setActive] = useState(0);
  const [visible, setVisible] = useState(false);

  useEffect(() => {
    if (count < 2) {
      setMode("static");
      return;
    }
    const canvas = canvasRef.current;
    if (!canvas) {
      setMode("static");
      return;
    }
    if (staticReason()) {
      setMode("static");
      return;
    }

    let cancelled = false;
    let theater: TheaterHandle | null = null;
    let idleId = 0;
    let timerId = 0;
    const w = window as Window & {
      requestIdleCallback?: (cb: () => void, opts?: { timeout: number }) => number;
      cancelIdleCallback?: (id: number) => void;
    };

    const boot = () => {
      if (cancelled || theater) return;
      theater = createTheater({
        canvas,
        sceneCount: count,
        onStats: (s) => callbacks.current.onStats?.(s),
        onUnavailable: () => {
          if (cancelled) return;
          theater?.dispose();
          theater = null;
          theaterRef.current = null;
          setMode("static");
        },
      });
      if (!theater) {
        setMode("static");
        return;
      }
      theaterRef.current = theater;
      theater.setProgress(progressRef.current, true);
      if (visibleRef.current) theater.start();
      setMode("shader");
    };

    if (w.requestIdleCallback) idleId = w.requestIdleCallback(boot, { timeout: 900 });
    else timerId = window.setTimeout(boot, 300);

    const mq = window.matchMedia?.("(prefers-reduced-motion: reduce)");
    const onMotionChange = () => {
      if (!mq?.matches) return;
      theater?.dispose();
      theater = null;
      theaterRef.current = null;
      setMode("static");
    };
    mq?.addEventListener?.("change", onMotionChange);

    return () => {
      cancelled = true;
      if (idleId && w.cancelIdleCallback) w.cancelIdleCallback(idleId);
      if (timerId) window.clearTimeout(timerId);
      mq?.removeEventListener?.("change", onMotionChange);
      theater?.dispose();
      theaterRef.current = null;
    };
  }, [count]);

  useEffect(() => {
    const el = rootRef.current;
    if (!el) return;
    let raf = 0;

    const update = () => {
      raf = 0;
      const vh = window.innerHeight || 1;
      const rect = el.getBoundingClientRect();
      const total = Math.max(1, rect.height - vh);
      const progress = Math.min(1, Math.max(0, -rect.top / total));
      progressRef.current = progress;
      theaterRef.current?.setProgress(progress);
      const index = Math.min(count - 1, Math.max(0, Math.round(progress * (count - 1))));
      if (index !== activeRef.current) {
        activeRef.current = index;
        setActive(index);
        callbacks.current.onActiveChange?.(index);
      }
      callbacks.current.onProgress?.(progress);
    };
    const schedule = () => {
      if (!raf) raf = requestAnimationFrame(update);
    };

    window.addEventListener("scroll", schedule, { passive: true });
    window.addEventListener("resize", schedule);
    update();

    const io = new IntersectionObserver(
      ([entry]) => {
        const on = entry.isIntersecting;
        visibleRef.current = on;
        setVisible(on);
        if (on) theaterRef.current?.resume();
        else theaterRef.current?.pause();
      },
      { rootMargin: "120px 0px" },
    );
    io.observe(el);

    const onVisibility = () => {
      if (document.hidden) theaterRef.current?.pause();
      else if (visibleRef.current) theaterRef.current?.resume();
    };
    document.addEventListener("visibilitychange", onVisibility);

    return () => {
      window.removeEventListener("scroll", schedule);
      window.removeEventListener("resize", schedule);
      document.removeEventListener("visibilitychange", onVisibility);
      io.disconnect();
      if (raf) cancelAnimationFrame(raf);
    };
  }, [count]);

  const goTo = (index: number) => {
    const el = rootRef.current;
    if (!el) return;
    const panelHeight = el.offsetHeight / Math.max(1, count);
    const top = el.getBoundingClientRect().top + window.scrollY + panelHeight * index;
    window.scrollTo({ top, behavior: prefersReducedMotion() ? "auto" : "smooth" });
  };

  return (
    <section
      ref={rootRef}
      className={["ps-scene", className].filter(Boolean).join(" ")}
      style={{ ...style, ["--ps-count" as string]: String(count) }}
      aria-label={label}
    >
      <style>{CSS}</style>
      <div className="ps-scene__stage">
        <div
          className="ps-scene__poster"
          aria-hidden="true"
          style={{ backgroundImage: posterUrl(active), opacity: mode === "shader" ? 0 : 1 }}
        />
        <canvas
          ref={canvasRef}
          className="ps-scene__canvas"
          aria-hidden="true"
          style={{ opacity: mode === "shader" ? 1 : 0 }}
        />
        <div className="ps-scene__vignette" aria-hidden="true" />
        <div className="ps-scene__meta" aria-hidden="true">
          <span>{pad(active + 1)} / {pad(count)}</span>
          <span>{mode === "shader" ? "Live" : mode === "static" ? "Still" : "Loading"}</span>
        </div>
      </div>
      <div className="ps-scene__panels">
        {items.map((panel) => (
          <article key={panel.id} id={panel.id} className="ps-scene__panel" aria-labelledby={`${panel.id}-title`}>
            <div className="ps-scene__inner">
              <p className="ps-scene__eyebrow" style={panel.accent ? { color: panel.accent } : undefined}>{panel.eyebrow}</p>
              <h2 id={`${panel.id}-title`} className="ps-scene__title">{panel.title}</h2>
              <p className="ps-scene__body">{panel.body}</p>
              {panel.note ? <p className="ps-scene__note">{panel.note}</p> : null}
            </div>
          </article>
        ))}
      </div>
      {showRail && count > 1 ? (
        <nav className="ps-scene__rail" aria-label="Scenes" hidden={!visible}>
          {items.map((panel, index) => (
            <button
              key={panel.id}
              type="button"
              className="ps-scene__rail-btn"
              aria-current={index === active ? "step" : undefined}
              onClick={() => goTo(index)}
            >
              <span className="ps-scene__rail-label">{panel.eyebrow}</span>
            </button>
          ))}
        </nav>
      ) : null}
    </section>
  );
}

export default Scene;
