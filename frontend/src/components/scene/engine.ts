/**
 * Scroll-driven shader theater.
 *
 * One fullscreen triangle, one fragment program, three procedural acts. The scroll
 * position is the timeline; the fragment shader crossfades between acts. No video,
 * no frame sequence, no network: the whole stage is generated on the GPU.
 *
 * The engine is deliberately framework-free so the React component and the
 * standalone motion lab render with the same code.
 */

export type TheaterStats = {
  mode: "shader" | "static";
  fps: number;
  frameMs: number;
  quality: number;
  dpr: number;
  width: number;
  height: number;
  frames: number;
  dropped: number;
};

export type TheaterSample = { mean: number; variance: number };

export type TheaterOptions = {
  canvas: HTMLCanvasElement;
  /** 2 or 3 acts. */
  sceneCount?: number;
  /** Hard cap on drawing-buffer pixels; the default is roughly a 2.4MP frame. */
  maxPixels?: number;
  maxDpr?: number;
  onStats?: (stats: TheaterStats) => void;
  onUnavailable?: (reason: string) => void;
};

export type TheaterHandle = {
  setProgress: (progress: number, snap?: boolean) => void;
  start: () => void;
  pause: () => void;
  resume: () => void;
  resize: () => void;
  stats: () => TheaterStats;
  sample: () => TheaterSample;
  dispose: () => void;
};

const VERT = `#version 300 es
precision highp float;
out vec2 vUv;
void main() {
  vec2 p = vec2(gl_VertexID == 1 ? 3.0 : -1.0, gl_VertexID == 2 ? 3.0 : -1.0);
  vUv = p * 0.5 + 0.5;
  gl_Position = vec4(p, 0.0, 1.0);
}`;

const FRAG = `#version 300 es
precision highp float;
in vec2 vUv;
out vec4 outColor;

uniform vec2 uRes;
uniform float uTime;
uniform float uProgress;
uniform float uSpan;

#define PI 3.14159265359

float hash21(vec2 p) {
  p = fract(p * vec2(123.34, 456.21));
  p += dot(p, p + 45.32);
  return fract(p.x * p.y);
}

float vnoise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  float a = hash21(i);
  float b = hash21(i + vec2(1.0, 0.0));
  float c = hash21(i + vec2(0.0, 1.0));
  float d = hash21(i + vec2(1.0, 1.0));
  return mix(mix(a, b, f.x), mix(c, d, f.x), f.y);
}

float fbm(vec2 p) {
  float s = 0.0;
  float a = 0.5;
  for (int i = 0; i < 3; i++) {
    s += a * vnoise(p);
    p *= 2.03;
    a *= 0.5;
  }
  return s;
}

vec3 base(vec2 uv, float t) {
  float d = length(uv * vec2(0.82, 1.0));
  vec3 c = mix(vec3(0.010, 0.016, 0.013), vec3(0.038, 0.058, 0.048), 1.0 - smoothstep(0.0, 1.0, d));
  float n = fbm(uv * 1.8 + vec2(t * 0.015, -t * 0.010));
  c += mix(vec3(0.010, 0.070, 0.052), vec3(0.080, 0.045, 0.012), smoothstep(0.32, 0.72, n)) * n * n * 0.70;
  return c;
}

// Act one: money arrives. Streams fall into a bright pool.
vec3 actIn(vec2 uv, float t, vec3 c) {

  // Two slow aurora bands behind the streams.
  for (int i = 0; i < 2; i++) {
    float fi = float(i);
    float y = 0.20 - fi * 0.19 + 0.045 * sin(uv.x * 2.2 + t * 0.22 + fi * 2.1);
    float band = exp(-abs(uv.y - y) * (11.0 - fi * 3.0));
    c += mix(vec3(0.06, 0.30, 0.22), vec3(0.28, 0.16, 0.05), fi) * band * (0.10 + 0.05 * sin(t * 0.3 + fi));
  }

  // Ledger rules.
  float rules = pow(abs(sin(uv.y * 34.0)), 70.0);
  c += vec3(0.22, 0.48, 0.38) * rules * 0.13;

  // Pool.
  vec2 pc = (uv - vec2(0.0, -0.30)) * vec2(1.15, 2.1);
  float pool = exp(-length(pc) * 8.5);
  c += vec3(0.10, 0.46, 0.34) * pool * 0.95;
  for (int i = 0; i < 3; i++) {
    float rr = 0.10 + float(i) * 0.09;
    float ripple = exp(-abs(length(pc) - rr) * 70.0);
    c += vec3(0.35, 1.00, 0.78) * ripple * 0.16;
  }

  // Streams: soft halo, hard core, travelling beads.
  for (int i = 0; i < 9; i++) {
    float fi = float(i);
    float lane = (fi - 4.0) * 0.044;
    float sway = sin(uv.y * 4.2 + t * 0.55 + fi * 1.7) * 0.015;
    float x = lane * (1.18 - 0.58 * smoothstep(-0.30, 0.44, uv.y)) + sway;
    float d = abs(uv.x - x);
    float w = 0.0014 + 0.0007 * (1.0 - abs(fi - 4.0) / 4.0);
    float core = exp(-d * d / (w * w));
    float halo = exp(-d * 95.0);
    float feed = 1.0 - smoothstep(-0.36, 0.46, uv.y);
    vec3 tint = mix(vec3(0.26, 0.96, 0.72), vec3(1.00, 0.72, 0.28), smoothstep(0.0, 8.0, fi));
    float pulse = 0.62 + 0.38 * sin(fi * 2.1 + t * 0.22);
    c += (core * 1.45 + halo * 0.20) * tint * (0.28 + 0.92 * feed) * pulse;
    float bead = pow(fract(uv.y * 2.3 + t * 0.34 + fi * 0.13), 18.0);
    c += (core + halo * 0.16) * tint * bead * 2.4 * feed;
  }

  // Horizon.
  float horizon = exp(-abs(uv.y + 0.19) * 110.0);
  c += vec3(0.48, 1.00, 0.80) * horizon * 0.34;
  c += vec3(0.20, 0.55, 0.42) * exp(-abs(uv.y + 0.19) * 12.0) * 0.10;
  return c;
}

// Act two: money leaves. Five wedges fan out from the same pool.
vec3 actOut(vec2 uv, float t, vec3 c) {
  vec2 p = uv - vec2(0.0, -0.12);
  float r = length(p);
  float a = atan(p.y, p.x + 0.00001);
  float fan = 1.0 - smoothstep(0.0, 2.96, abs(a - PI * 0.5));

  for (int i = 0; i < 5; i++) {
    float fi = float(i);
    float ang = mix(0.26, 2.88, (fi + 0.5) / 5.0);
    float w = 0.058 + 0.012 * sin(fi * 2.3);
    float wedge = 1.0 - smoothstep(w * 0.55, w, abs(a - ang));
    float halo = 1.0 - smoothstep(w, w * 2.2, abs(a - ang));
    float band = smoothstep(0.04, 0.09, r) * (1.0 - smoothstep(0.42 + 0.055 * fi, 0.60 + 0.035 * fi, r));
    float dash = 1.0 - smoothstep(0.10, 0.44, abs(fract(r * 7.5 - t * (0.55 + 0.08 * fi) + fi * 0.23) - 0.5));
    vec3 tint = mix(vec3(0.30, 0.97, 0.74), vec3(1.00, 0.70, 0.26), fi / 4.0);
    tint = mix(tint, vec3(0.38, 0.68, 1.00), smoothstep(2.0, 3.0, fi));
    c += wedge * band * (0.16 + 0.72 * dash) * tint * 0.78;
    c += halo * band * tint * 0.10;
    float edge = 1.0 - smoothstep(0.0, 0.008, abs(abs(a - ang) - w * 0.55));
    c += edge * band * tint * 0.50;
    // Beads sliding outward along the beam.
    float bead = pow(fract(r * 3.4 - t * 0.7 + fi * 0.19), 16.0);
    c += wedge * band * bead * tint * 1.6;
  }

  float core = exp(-r * 13.0) * fan;
  c += vec3(0.62, 1.00, 0.86) * core * 0.95;

  for (int i = 0; i < 3; i++) {
    float rr = 0.20 + float(i) * 0.10;
    float ring = exp(-abs(r - rr) * 90.0);
    c += ring * vec3(0.38, 0.78, 0.66) * 0.16 * fan;
  }
  // An arc linking the five destinations.
  float arc = exp(-abs(r - 0.56) * 140.0) * (1.0 - smoothstep(0.10, 0.16, abs(a - PI * 0.5)));
  c += arc * vec3(0.55, 0.90, 0.78) * 0.22;
  return c;
}

// Act three: what remains. Strata, a cushion, one residual line.
vec3 actLeft(vec2 uv, float t, vec3 c) {
  float y = uv.y;

  // Strata: eight thin lines with a slow drift.
  for (int i = 0; i < 8; i++) {
    float fi = float(i);
    float yy = -0.34 + fi * 0.079 + 0.016 * sin(uv.x * 2.2 + t * 0.24 + fi * 0.9);
    float line = exp(-abs(y - yy) * 110.0);
    float glow = exp(-abs(y - yy) * 13.0);
    vec3 tint = mix(vec3(0.20, 0.62, 0.50), vec3(0.98, 0.72, 0.30), fi / 7.0);
    c += line * tint * 0.34 + glow * tint * 0.035;
  }

  // The cushion: a hatched band under the lines.
  float band = smoothstep(-0.345, -0.315, y) * (1.0 - smoothstep(-0.10, -0.065, y));
  float hatch = pow(abs(sin((uv.x + uv.y) * 26.0)), 4.0);
  c += band * vec3(0.08, 0.28, 0.23) * (0.40 + 0.22 * hatch);
  c += band * vec3(0.20, 0.55, 0.44) * 0.10;
  float edgeTop = exp(-abs(y + 0.082) * 150.0);
  float edgeBottom = exp(-abs(y + 0.330) * 150.0);
  c += (edgeTop + edgeBottom) * vec3(0.35, 0.85, 0.68) * 0.28;

  // The residual: one hot line, an anamorphic flare, tiny ticks.
  float res = exp(-abs(y - 0.075) * 170.0);
  float bloom = exp(-abs(y - 0.075) * 13.0);
  float flare = exp(-abs(y - 0.075) * 34.0) * exp(-abs(uv.x) * 1.9);
  c += res * vec3(1.00, 0.80, 0.42) * 1.10;
  c += bloom * vec3(0.60, 0.40, 0.14) * 0.30;
  c += flare * vec3(1.00, 0.72, 0.28) * 0.22;
  float tick = smoothstep(0.86, 1.0, sin(uv.x * 190.0)) * exp(-abs(y - 0.075) * 60.0);
  c += tick * vec3(1.00, 0.86, 0.55) * 0.30;

  // Dust.
  float dust = pow(vnoise(uv * 12.0 + vec2(t * 0.20, -t * 0.10)), 7.0) * 0.14;
  c += dust * vec3(0.62, 0.96, 0.82);
  return c;
}

void main() {
  vec2 uv = (gl_FragCoord.xy - 0.5 * uRes) / min(uRes.x, uRes.y);
  float t = uTime;
  float x = clamp(uProgress, 0.0, 1.0) * uSpan;

  vec3 bg = base(uv, t);
  vec3 c;
  if (x <= 0.0) {
    c = actIn(uv, t, bg);
  } else if (x < 1.0) {
    c = mix(actIn(uv, t, bg), actOut(uv, t, bg), smoothstep(0.0, 0.78, x));
  } else if (x < 2.0) {
    c = mix(actOut(uv, t, bg), actLeft(uv, t, bg), smoothstep(1.0, 1.78, x));
  } else {
    c = actLeft(uv, t, bg);
  }

  // Brand palette: one colour matrix carries the acts' teal → violet, gold → pink and blue → cyan,
  // and the near-black green ground to navy, so the theater sits with the landing's ribbon and purple.
  c = max(mat3(0.5686, 0.4927, 0.1593, 0.7596, -0.2936, 0.5998, -0.4126, 0.8524, 0.5316) * c, 0.0);

  float vig = 1.0 - 0.44 * smoothstep(0.38, 1.22, length(uv * vec2(0.90, 1.0)));
  c *= vig;
  c = c / (1.0 + c * 0.30);
  c = pow(max(c, 0.0), vec3(0.88));
  c += (hash21(gl_FragCoord.xy + fract(t) * 357.0) - 0.5) * 0.020;
  outColor = vec4(c, 1.0);
}`;;

const clamp = (v: number, lo: number, hi: number) => (v < lo ? lo : v > hi ? hi : v);

export function prefersReducedMotion(): boolean {
  return typeof window !== "undefined" && !!window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
}

/** Why a device gets the still frame instead of the live stage. `null` means motion is allowed. */
export function staticReason(): string | null {
  if (typeof window === "undefined") return "server";
  if (prefersReducedMotion()) return "reduced-motion";
  const nav = navigator as Navigator & {
    deviceMemory?: number;
    connection?: { saveData?: boolean };
  };
  if (nav.connection?.saveData) return "save-data";
  if (typeof nav.deviceMemory === "number" && nav.deviceMemory <= 2) return "low-memory";
  if (typeof nav.hardwareConcurrency === "number" && nav.hardwareConcurrency <= 2) return "low-cpu";
  return null;
}

function compile(gl: WebGL2RenderingContext, type: number, source: string): WebGLShader | null {
  const shader = gl.createShader(type);
  if (!shader) return null;
  gl.shaderSource(shader, source);
  gl.compileShader(shader);
  if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
    console.error("Scene shader failed:", gl.getShaderInfoLog(shader));
    gl.deleteShader(shader);
    return null;
  }
  return shader;
}

export function createTheater(options: TheaterOptions): TheaterHandle | null {
  const { canvas, sceneCount = 3, maxPixels = 2_400_000, maxDpr = 2 } = options;
  const context = canvas.getContext("webgl2", {
    alpha: false,
    antialias: false,
    depth: false,
    stencil: false,
    powerPreference: "low-power",
    preserveDrawingBuffer: false,
    desynchronized: true,
  });
  if (!context) {
    options.onUnavailable?.("webgl2");
    return null;
  }
  const gl = context;

  const vs = compile(gl, gl.VERTEX_SHADER, VERT);
  const fs = compile(gl, gl.FRAGMENT_SHADER, FRAG);
  if (!vs || !fs) {
    if (vs) gl.deleteShader(vs);
    if (fs) gl.deleteShader(fs);
    options.onUnavailable?.("shader");
    return null;
  }
  const program = gl.createProgram();
  if (!program) {
    options.onUnavailable?.("program");
    return null;
  }
  gl.attachShader(program, vs);
  gl.attachShader(program, fs);
  gl.linkProgram(program);
  gl.deleteShader(vs);
  gl.deleteShader(fs);
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
    console.error("Scene program failed:", gl.getProgramInfoLog(program));
    gl.deleteProgram(program);
    options.onUnavailable?.("link");
    return null;
  }
  gl.useProgram(program);

  const vao = gl.createVertexArray();
  gl.bindVertexArray(vao);

  const uRes = gl.getUniformLocation(program, "uRes");
  const uTime = gl.getUniformLocation(program, "uTime");
  const uProgress = gl.getUniformLocation(program, "uProgress");
  const uSpan = gl.getUniformLocation(program, "uSpan");
  gl.uniform1f(uSpan, Math.max(1, sceneCount - 1));

  let target = 0;
  let progress = 0;
  let firstProgress = true;
  let time = 0;
  let frames = 0;
  let dropped = 0;
  let fps = 0;
  let fpsFrames = 0;
  let fpsStart = 0;
  let last = 0;
  let raf = 0;
  let running = false;
  let disposed = false;
  let quality = 1;
  let frameEma = 16.7;
  let lastQualityChange = 0;
  let startedAt = 0;
  let cssW = 1;
  let cssH = 1;
  let effectiveDpr = 1;

  const stats = (): TheaterStats => ({
    mode: "shader",
    fps,
    frameMs: frameEma,
    quality,
    dpr: effectiveDpr,
    width: canvas.width,
    height: canvas.height,
    frames,
    dropped,
  });

  function resize() {
    const rect = canvas.getBoundingClientRect();
    cssW = Math.max(2, Math.round(rect.width || canvas.clientWidth || 1));
    cssH = Math.max(2, Math.round(rect.height || canvas.clientHeight || 1));
    const dpr = Math.min(window.devicePixelRatio || 1, maxDpr);
    let w = cssW * dpr;
    let h = cssH * dpr;
    const cap = Math.sqrt(maxPixels / (w * h));
    if (cap < 1) {
      w *= cap;
      h *= cap;
    }
    w = Math.max(2, Math.round(w * quality));
    h = Math.max(2, Math.round(h * quality));
    if (canvas.width !== w || canvas.height !== h) {
      canvas.width = w;
      canvas.height = h;
    }
    effectiveDpr = w / cssW;
    gl.viewport(0, 0, canvas.width, canvas.height);
  }

  function render(now: number) {
    const dt = last ? Math.min(100, Math.max(0.1, now - last)) : 16.7;
    last = now;
    time += dt / 1000;
    frames++;
    if (dt > 25) dropped++;
    frameEma = frameEma * 0.92 + dt * 0.08;

    if (fpsStart === 0) fpsStart = now;
    fpsFrames++;
    if (now - fpsStart >= 500) {
      fps = (fpsFrames * 1000) / (now - fpsStart);
      fpsStart = now;
      fpsFrames = 0;
      options.onStats?.(stats());
    }

    const k = firstProgress ? 1 : 1 - Math.exp((-dt / 1000) * 9);
    progress += (target - progress) * k;
    if (Math.abs(target - progress) < 0.0005) progress = target;
    firstProgress = false;

    // A slow stage loses pixels before it loses the story. The ladder is the same
    // idea the reference deck uses: step down, never below half resolution.
    if (now - startedAt > 2500 && now - lastQualityChange > 1500 && frameEma > 21 && quality > 0.56) {
      quality = Math.max(0.56, quality - 0.14);
      lastQualityChange = now;
      frameEma = 16.7;
      resize();
    } else if (now - startedAt > 2500 && now - lastQualityChange > 3000 && frameEma < 13.5 && quality < 1) {
      quality = Math.min(1, quality + 0.14);
      lastQualityChange = now;
      frameEma = 16.7;
      resize();
    }

    gl.uniform2f(uRes, canvas.width, canvas.height);
    gl.uniform1f(uTime, time);
    gl.uniform1f(uProgress, progress);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  }

  function loop(now: number) {
    if (!running) return;
    raf = requestAnimationFrame(loop);
    render(now);
  }

  function start() {
    if (running || disposed) return;
    running = true;
    if (!startedAt) startedAt = performance.now();
    last = 0;
    raf = requestAnimationFrame(loop);
  }

  function pause() {
    running = false;
    if (raf) cancelAnimationFrame(raf);
    raf = 0;
    last = 0;
  }

  function sample(): TheaterSample {
    render(performance.now());
    const size = Math.min(48, canvas.width, canvas.height);
    const x = Math.max(0, Math.floor((canvas.width - size) / 2));
    const y = Math.max(0, Math.floor((canvas.height - size) / 2));
    const pixels = new Uint8Array(size * size * 4);
    gl.readPixels(x, y, size, size, gl.RGBA, gl.UNSIGNED_BYTE, pixels);
    let sum = 0;
    let sumSq = 0;
    const n = size * size;
    for (let i = 0; i < n; i++) {
      const l = (pixels[i * 4] * 0.2126 + pixels[i * 4 + 1] * 0.7152 + pixels[i * 4 + 2] * 0.0722) / 255;
      sum += l;
      sumSq += l * l;
    }
    const mean = sum / n;
    return { mean, variance: Math.max(0, sumSq / n - mean * mean) };
  }

  function onContextLost(event: Event) {
    event.preventDefault();
    pause();
    options.onUnavailable?.("context-lost");
  }

  const onResize = () => resize();
  canvas.addEventListener("webglcontextlost", onContextLost);
  window.addEventListener("resize", onResize, { passive: true });
  window.addEventListener("orientationchange", onResize, { passive: true });
  resize();

  const handle: TheaterHandle = {
    setProgress(next, snap = false) {
      target = clamp(next, 0, 1);
      if (snap) {
        progress = target;
        firstProgress = false;
      }
    },
    start,
    pause,
    resume: start,
    resize,
    stats,
    sample,
    dispose() {
      if (disposed) return;
      disposed = true;
      pause();
      window.removeEventListener("resize", onResize);
      window.removeEventListener("orientationchange", onResize);
      canvas.removeEventListener("webglcontextlost", onContextLost);
      gl.deleteVertexArray(vao);
      gl.deleteProgram(program);
      gl.getExtension("WEBGL_lose_context")?.loseContext();
    },
  };

  return handle;
}
