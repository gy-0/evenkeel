import { createTheater, prefersReducedMotion, staticReason } from "./engine";
import { posterUrl } from "./poster";
const COPY = {
  en: {
    tag: "Standalone · illustrative data",
    stats: "Stats",
    hint: "Scroll to run the stage",
    "s1.eyebrow": "01 · Money in",
    "s1.title": "Income arrives in waves.",
    "s1.body": "Paychecks, transfers and refunds land on different days. Plainsight reads them as one flow, then asks what each one is for.",
    "s1.note": "Illustrative demo. Not your data.",
    "s2.eyebrow": "02 · Money out",
    "s2.title": "Every dollar gets a job.",
    "s2.body": "Rent, food, transport, card payments and savings leave the same pool. The stage makes the split visible before it becomes a surprise.",
    "s2.note": "Illustrative demo. Not your data.",
    "s3.eyebrow": "03 · What remains",
    "s3.title": "The gap is the truth.",
    "s3.body": "Safe to spend is what is left after bills, tax and a cushion. When the number is zero, the plan says zero.",
    "s3.note": "Illustrative demo. Not financial advice.",
    "rail.0": "Money in",
    "rail.1": "Money out",
    "rail.2": "What remains",
    "stats.title": "Stage stats",
    "stats.fps": "Frames per second",
    "stats.frame": "Frame time",
    "stats.mode": "Mode",
    "stats.quality": "Render scale",
    "stats.buffer": "Drawing buffer",
    "stats.frames": "Frames drawn",
    "stats.dropped": "Frames over 25 ms",
    "stats.note": "Measured live in this tab.",
    "stats.close": "Close",
    "mode.live": "Live shader",
    "mode.static": "Still frame",
    "mode.loading": "Loading",
    "mode.reduced": "Still · reduced motion",
    "mode.low": "Still · low-end device",
    "mode.nogl": "Still · WebGL unavailable",
    "mode.forced": "Still · forced",
    "mode.context": "Still · context lost",
    foot: "Generated on your GPU · no network requests · illustrative data"
  },
  zh: {
    tag: "独立演示 · 示例数据",
    stats: "性能",
    hint: "滚动运行舞台",
    "s1.eyebrow": "01 · 钱从哪来",
    "s1.title": "收入是一阵一阵来的。",
    "s1.body": "工资、转账和退款落在不同的日子。Plainsight 把它们看成一条流，再问每一笔要去哪。",
    "s1.note": "演示数据，不是你的账。",
    "s2.eyebrow": "02 · 钱到哪去",
    "s2.title": "每一块钱都有去处。",
    "s2.body": "房租、吃饭、通勤、还卡和储蓄从同一个池子里出去。先把拆分看清楚，月底才不会意外。",
    "s2.note": "演示数据，不是你的账。",
    "s3.eyebrow": "03 · 剩下多少",
    "s3.title": "差额才是真话。",
    "s3.body": "安全可花是扣掉账单、税和缓冲之后剩下的钱。该是零的时候，就显示零。",
    "s3.note": "演示数据，不构成建议。",
    "rail.0": "钱从哪来",
    "rail.1": "钱到哪去",
    "rail.2": "剩下多少",
    "stats.title": "舞台性能",
    "stats.fps": "每秒帧数",
    "stats.frame": "单帧耗时",
    "stats.mode": "模式",
    "stats.quality": "渲染比例",
    "stats.buffer": "绘制缓冲",
    "stats.frames": "已绘制帧",
    "stats.dropped": "超过 25ms 的帧",
    "stats.note": "在当前标签页实时测量。",
    "stats.close": "关闭",
    "mode.live": "实时着色器",
    "mode.static": "静态帧",
    "mode.loading": "加载中",
    "mode.reduced": "静态 · 减少动态",
    "mode.low": "静态 · 低端设备",
    "mode.nogl": "静态 · 无 WebGL",
    "mode.forced": "静态 · 强制",
    "mode.context": "静态 · 上下文丢失",
    foot: "由你的 GPU 实时生成 · 无网络请求 · 示例数据"
  }
};
const $ = (selector) => document.querySelector(selector);
const pad = (n) => String(n).padStart(2, "0");
const clamp = (v, lo, hi) => v < lo ? lo : v > hi ? hi : v;
const params = new URLSearchParams(location.search);
const media = window.matchMedia("(prefers-reduced-motion: reduce)");
const canvas = $("#stage-canvas");
const poster = $("#poster");
const deck = $("#deck");
const rail = $("#rail");
const railButtons = Array.from(rail.querySelectorAll("[data-go]"));
const sceneCount = $("#scene-count");
const modeLabel = $("#mode-label");
const hint = $("#hint");
const statsPanel = $("#stats");
const statsButton = $("#stats-btn");
const langButton = $("#lang-btn");
let lang = params.get("lang") === "zh" ? "zh" : "en";
let active = 0;
let progress = 0;
let mode = "loading";
let staticCase = null;
let theater = null;
const lowEnd = (() => {
  const nav = navigator;
  return !!nav.connection?.saveData || typeof nav.deviceMemory === "number" && nav.deviceMemory <= 2 || typeof navigator.hardwareConcurrency === "number" && navigator.hardwareConcurrency <= 2;
})();
function reasonText(reason) {
  const c = COPY[lang];
  if (reason === "forced") return c["mode.forced"];
  if (reason === "reduced-motion") return c["mode.reduced"];
  if (reason === "low-memory" || reason === "low-cpu" || reason === "save-data") return c["mode.low"];
  if (reason === "context-lost") return c["mode.context"];
  if (reason === "webgl2" || reason === "shader" || reason === "program" || reason === "link") return c["mode.nogl"];
  return c["mode.static"];
}
function setModeLabel() {
  const c = COPY[lang];
  modeLabel.textContent = mode === "shader" ? c["mode.live"] : mode === "static" ? reasonText(staticCase) : c["mode.loading"];
}
function applyLang(next) {
  lang = next;
  const c = COPY[lang];
  document.documentElement.lang = lang === "zh" ? "zh-CN" : "en";
  document.title = lang === "zh" ? "动效实验室 · Plainsight" : "Motion lab · Plainsight";
  document.querySelectorAll("[data-i18n]").forEach((el) => {
    const key = el.dataset.i18n;
    if (key && key in c) el.textContent = c[key];
  });
  langButton.textContent = lang === "zh" ? "EN" : "中文";
  langButton.setAttribute("aria-label", lang === "zh" ? "Switch to English" : "切换到中文");
  setModeLabel();
}
function setActive(next, force = false) {
  if (!force && next === active) return;
  active = next;
  sceneCount.textContent = `${pad(active + 1)} / 03`;
  railButtons.forEach((button, index) => {
    if (index === active) button.setAttribute("aria-current", "step");
    else button.removeAttribute("aria-current");
  });
  poster.style.backgroundImage = posterUrl(active);
  hint.style.opacity = progress > 0.02 ? "0" : "1";
}
function showStatic(reason) {
  mode = "static";
  staticCase = reason;
  theater?.dispose();
  theater = null;
  canvas.style.opacity = "0";
  poster.style.opacity = "1";
  hint.style.display = "none";
  setModeLabel();
}
function boot() {
  const forced = params.get("static") === "1" ? "forced" : null;
  const reason = forced ?? staticReason();
  if (reason) {
    showStatic(reason);
    return;
  }
  const dpr = Number(params.get("dpr"));
  theater = createTheater({
    canvas,
    sceneCount: 3,
    maxPixels: 24e5,
    maxDpr: Number.isFinite(dpr) && dpr > 0 ? Math.min(dpr, 2) : 2,
    onStats: updateStats,
    onUnavailable: (why) => showStatic(why)
  });
  if (!theater) {
    showStatic(lowEnd ? "low-memory" : "webgl2");
    return;
  }
  mode = "shader";
  theater.setProgress(progress, true);
  theater.start();
  canvas.style.opacity = "1";
  poster.style.opacity = "0";
  setModeLabel();
  updateStats(theater.stats());
}
function updateStats(stats) {
  const c = COPY[lang];
  const set = (id, value) => {
    const el = document.getElementById(id);
    if (el) el.textContent = value;
  };
  set("stat-fps", stats.fps ? stats.fps.toFixed(1) : "—");
  set("stat-frame", `${stats.frameMs.toFixed(1)} ms`);
  set("stat-mode", mode === "shader" ? c["mode.live"] : reasonText(staticCase));
  set("stat-quality", `${Math.round(stats.quality * 100)}%`);
  set("stat-buffer", `${stats.width}×${stats.height} (${stats.dpr.toFixed(2)}×)`);
  set("stat-frames", String(stats.frames));
  set("stat-dropped", String(stats.dropped));
}
function scrollUpdate() {
  const vh = window.innerHeight || 1;
  const rect = deck.getBoundingClientRect();
  const total = Math.max(1, rect.height - vh);
  progress = clamp(-rect.top / total, 0, 1);
  theater?.setProgress(progress);
  const next = Math.min(2, Math.max(0, Math.round(progress * 2)));
  setActive(next);
  hint.style.opacity = progress > 0.02 ? "0" : "1";
}
let scrollRaf = 0;
function onScroll() {
  if (!scrollRaf) scrollRaf = requestAnimationFrame(() => {
    scrollRaf = 0;
    scrollUpdate();
  });
}
function goTo(index) {
  const panelHeight = deck.offsetHeight / 3;
  const top = deck.getBoundingClientRect().top + window.scrollY + panelHeight * index;
  window.scrollTo({ top, behavior: prefersReducedMotion() ? "auto" : "smooth" });
}
function toggleStats(force) {
  const open = force ?? statsPanel.hidden;
  statsPanel.hidden = !open;
  statsButton.setAttribute("aria-pressed", open ? "true" : "false");
  if (open && theater) updateStats(theater.stats());
}
window.addEventListener("scroll", onScroll, { passive: true });
window.addEventListener("resize", onScroll);
window.addEventListener("orientationchange", onScroll);
railButtons.forEach((button) => button.addEventListener("click", () => goTo(Number(button.dataset.go || 0))));
statsButton.addEventListener("click", () => toggleStats());
$("#stats-close").addEventListener("click", () => toggleStats(false));
langButton.addEventListener("click", () => applyLang(lang === "zh" ? "en" : "zh"));
const io = new IntersectionObserver(([entry]) => {
  const on = entry.isIntersecting;
  rail.hidden = !on;
  if (on) theater?.resume();
  else theater?.pause();
}, { rootMargin: "120px 0px" });
io.observe(deck);
media.addEventListener("change", () => {
  if (media.matches) showStatic("reduced-motion");
});
document.addEventListener("visibilitychange", () => {
  if (document.hidden) theater?.pause();
  else if (!rail.hidden) theater?.resume();
});
window.__motionLab = {
  version: "1.0",
  mode: () => mode,
  reason: () => staticCase,
  stats: () => {
    const base = theater?.stats() ?? { mode: "static", fps: 0, frameMs: 0, quality: 0, dpr: 0, width: 0, height: 0, frames: 0, dropped: 0 };
    return { ...base, uiMode: mode, progress, active, lang };
  },
  sample: () => theater?.sample() ?? { mean: 0, variance: 0 },
  progress: () => progress,
  active: () => active,
  scene: goTo,
  lang: () => lang,
  setLang: applyLang
};
applyLang(lang);
setActive(0, true);
poster.style.backgroundImage = posterUrl(0);
poster.style.opacity = "1";
canvas.style.opacity = "0";
setModeLabel();
scrollUpdate();
if (params.get("stats") === "1") toggleStats(true);
window.setTimeout(boot, 220);
