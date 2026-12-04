import { useEffect, useRef, useSyncExternalStore } from "react";
import { cn } from "@/lib/utils";

/*
 * A twisting silk ribbon drawn with WebGL2, after the technique behind Stripe's hero wave
 * (our own implementation, not their code):
 *  - a finely subdivided strip in 3D, viewed in perspective;
 *  - the vertex shader twists the strip progressively along its length and lets the twist and the
 *    centreline drift with noise over time, so it never stops moving;
 *  - the fragment shader colours it from a palette along its length and draws hundreds of fibres whose
 *    thickness follows the screen-space derivative: where the ribbon faces you the fibres are fine
 *    threads, where it folds away they merge into solid colour.
 *
 * Brand v2: the palette is a prop so one shader can dress all three review directions; the loop stops
 * when the canvas leaves the viewport or the tab is hidden; reduced motion uses a static gradient; and a
 * missing WebGL2 context leaves a CSS gradient (.silk-fallback) instead of a hole.
 */

export type RibbonPalette = "aurora" | "nocturne" | "spectrum";

const PALETTES: Record<RibbonPalette, [number, number, number][]> = {
  // luminous multi-color aurora: brand sky blue weaving into mint teal, iris violet, coral & champagne gold
  aurora: [
    [0.24, 0.54, 0.98],
    [0.18, 0.78, 0.72],
    [0.54, 0.38, 0.96],
    [0.97, 0.48, 0.42],
    [0.98, 0.74, 0.28],
  ],
  // night: cooler, more luminous ends so it glows against blue-black
  nocturne: [
    [0.50, 0.28, 1.00],
    [0.86, 0.28, 0.94],
    [1.00, 0.38, 0.62],
    [0.36, 0.82, 1.00],
    [0.42, 0.96, 0.78],
  ],
  // bright editorial: cobalt, coral, mint, gold — flatter, less neon
  spectrum: [
    [0.20, 0.34, 0.92],
    [0.52, 0.30, 0.90],
    [0.96, 0.36, 0.26],
    [0.98, 0.68, 0.22],
    [0.22, 0.72, 0.56],
  ],
};

const VERT = `#version 300 es
in vec2 a_uv;
uniform float u_time;
uniform float u_aspect;
uniform float u_mobile;
uniform float u_tilt;
out vec2 v_uv;
out float v_depth;

float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float noise(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  vec2 u = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash(i), hash(i + vec2(1, 0)), u.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), u.x), u.y) * 2.0 - 1.0;
}

void main() {
  float u = a_uv.x, v = a_uv.y, t = u_time;
  float along = (u - 0.5) * 3.4;              // length of the ribbon
  float across = (v - 0.5) * 0.85;            // width of the ribbon

  // Twist around the ribbon's own axis: gentle at one end, rolling over towards the other.
  float twist = -0.9 + 2.6 * smoothstep(0.05, 1.0, u) + 0.55 * noise(vec2(u * 1.6, t * 0.22)) + 0.25 * sin(t * 0.35 + u * 2.0);

  // The centreline swoops through space.
  float cy = 0.30 * sin(u * 2.3 + t * 0.30) + 0.12 * noise(vec2(u * 2.0 + 4.0, t * 0.18));
  float cz = 0.45 * sin(u * 2.9 - t * 0.24) + 0.15 * noise(vec2(u * 1.3 - 2.0, t * 0.15));

  vec3 p = vec3(along, cy + across * cos(twist), cz + across * sin(twist));

  // Lay it diagonally across the hero, rising to the upper right.
  float a = u_tilt;
  p.xy = mat2(cos(a), sin(a), -sin(a), cos(a)) * p.xy;

  float persp = 2.6 / (2.6 - p.z);
  vec2 clip = p.xy * persp;
  // Phones get a more upright, slightly larger sweep so the colour still reaches the headline.
  float span = mix(1.12, 1.08, u_mobile);
  clip.x = clip.x / u_aspect * span + mix(0.04, 0.16, u_mobile);
  clip.y = clip.y * mix(1.30, 1.16, u_mobile) + 0.02;
  gl_Position = vec4(clip, 0.0, 1.0);
  v_uv = a_uv;
  v_depth = p.z;
}`;

const FRAG = `#version 300 es
precision highp float;
in vec2 v_uv;
in float v_depth;
uniform float u_time;
uniform float u_alpha;
uniform vec3 u_c0;
uniform vec3 u_c1;
uniform vec3 u_c2;
uniform vec3 u_c3;
uniform vec3 u_c4;
out vec4 outColor;

vec3 palette(float x) {
  x = clamp(x, 0.0, 1.0) * 4.0;
  if (x < 1.0) return mix(u_c0, u_c1, x);
  if (x < 2.0) return mix(u_c1, u_c2, x - 1.0);
  if (x < 3.0) return mix(u_c2, u_c3, x - 2.0);
  return mix(u_c3, u_c4, x - 3.0);
}

void main() {
  const float FIBRES = 220.0;
  float f = v_uv.y * FIBRES;
  float d = fwidth(f);                              // how compressed the fibres are on screen
  float thickness = clamp(0.06 + d * 0.85, 0.06, 1.0);
  float line = abs(sin(f * 3.14159265));
  float fibre = (1.0 - smoothstep(0.0, thickness, line));   // 1 on a fibre, 0 between fibres
  float body = clamp(d * 0.85, 0.0, 1.0);           // folds read as solid colour

  float shade = 0.5 + 0.5 * clamp(v_depth, -1.0, 1.0);
  float travel = v_uv.x * 0.60 + v_uv.y * 0.42 + 0.06 + 0.05 * sin(u_time * 0.20 + v_uv.y * 3.0);
  vec3 col = palette(travel);
  // A narrow specular band makes the fold read as silk rather than a flat gradient.
  float sheen = smoothstep(0.44, 0.50, v_uv.y) * (1.0 - smoothstep(0.54, 0.62, v_uv.y));
  col += sheen * 0.12;
  col = mix(col, col * 0.82, 1.0 - shade);          // a touch darker where the ribbon turns away

  float alpha = max(fibre, body);
  alpha = clamp(alpha * 1.22, 0.0, 1.0);
  alpha *= smoothstep(0.0, 0.04, v_uv.y) * (1.0 - smoothstep(0.96, 1.0, v_uv.y));   // soft side edges
  alpha *= smoothstep(0.0, 0.10, v_uv.x) * (1.0 - smoothstep(0.82, 1.0, v_uv.x));   // fade at both ends
  alpha *= u_alpha;
  outColor = vec4(col * alpha, alpha);
}`;

const motionQuery = "(prefers-reduced-motion: reduce)";
function subscribeMotion(onChange: () => void) {
  const query = window.matchMedia(motionQuery);
  query.addEventListener("change", onChange);
  return () => query.removeEventListener("change", onChange);
}
const reducedMotion = () => window.matchMedia(motionQuery).matches;

export default function SilkRibbon({
  className,
  palette = "aurora",
  speed = 1,
  tilt = 0.52,
  opacity = 1,
}: {
  className?: string;
  palette?: RibbonPalette;
  speed?: number;
  tilt?: number;
  opacity?: number;
}) {
  const still = useSyncExternalStore(subscribeMotion, reducedMotion, () => true);
  const ref = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = ref.current;
    const host = canvas?.parentElement;
    if (!canvas || !host) return;

    host.classList.toggle("silk-fallback", still);
    if (still) return;
    const mobile = window.matchMedia("(max-width: 768px)").matches;
    let gl: WebGL2RenderingContext | null = null;
    try {
      gl = canvas.getContext("webgl2", { antialias: true, premultipliedAlpha: true, alpha: true, powerPreference: mobile ? "low-power" : "default" });
    } catch {
      gl = null;
    }
    if (!gl) { host.classList.add("silk-fallback"); return; }

    const sh = (type: number, src: string) => {
      const s = gl!.createShader(type)!;
      gl!.shaderSource(s, src);
      gl!.compileShader(s);
      if (!gl!.getShaderParameter(s, gl!.COMPILE_STATUS)) {
        const log = gl!.getShaderInfoLog(s);
        gl!.deleteShader(s);
        throw new Error(log || "shader");
      }
      return s;
    };

    const prog = gl.createProgram();
    if (!prog) { host.classList.add("silk-fallback"); return; }
    try {
      for (const [type, source] of [[gl.VERTEX_SHADER, VERT], [gl.FRAGMENT_SHADER, FRAG]] as const) {
        const shader = sh(type, source);
        gl.attachShader(prog, shader);
        gl.deleteShader(shader);
      }
      gl.linkProgram(prog);
      if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(prog) || "link");
    } catch (err) {
      // A shader this browser rejects must not take the hero's colour with it.
      gl.deleteProgram(prog);
      console.warn("[SilkRibbon] falling back to CSS gradient:", err);
      host.classList.add("silk-fallback");
      return;
    }
    gl.useProgram(prog);

    // A strip of quads; phones get a lighter mesh, which is invisible at their pixel density.
    const NX = mobile ? 220 : 320, NY = mobile ? 36 : 48;
    const uv: number[] = [];
    for (let j = 0; j <= NY; j++) for (let i = 0; i <= NX; i++) uv.push(i / NX, j / NY);
    const idx: number[] = [];
    for (let j = 0; j < NY; j++) for (let i = 0; i < NX; i++) {
      const a = j * (NX + 1) + i, b = a + 1, c = a + NX + 1, d = c + 1;
      idx.push(a, b, c, b, d, c);
    }
    const vbo = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, vbo);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(uv), gl.STATIC_DRAW);
    const loc = gl.getAttribLocation(prog, "a_uv");
    gl.enableVertexAttribArray(loc);
    gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0);
    const ibo = gl.createBuffer();
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, ibo);
    gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, new Uint16Array(idx), gl.STATIC_DRAW);

    const uTime = gl.getUniformLocation(prog, "u_time");
    const uAspect = gl.getUniformLocation(prog, "u_aspect");
    const uMobile = gl.getUniformLocation(prog, "u_mobile");
    const uAlpha = gl.getUniformLocation(prog, "u_alpha");
    const colors = PALETTES[palette];
    const uColors = colors.map((_, i) => gl.getUniformLocation(prog, `u_c${i}`));
    colors.forEach((c, i) => gl.uniform3f(uColors[i], c[0], c[1], c[2]));
    gl.uniform1f(uMobile, mobile ? 1 : 0);
    gl.uniform1f(uAlpha, opacity);
    gl.uniform1f(gl.getUniformLocation(prog, "u_tilt"), tilt);
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);

    const minInterval = mobile ? 1000 / 30 : 1000 / 60;
    let lastDraw = -Infinity;
    let raf = 0, onScreen = true, pageVisible = !document.hidden;
    const t0 = performance.now();

    const draw = () => {
      const dpr = Math.min(window.devicePixelRatio || 1, mobile ? 1.6 : 2);
      const w = Math.round(canvas.clientWidth * dpr), h = Math.round(canvas.clientHeight * dpr);
      if (w === 0 || h === 0) return;
      if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h; }
      gl!.viewport(0, 0, w, h);
      gl!.clearColor(0, 0, 0, 0);
      gl!.clear(gl!.COLOR_BUFFER_BIT);
      gl!.uniform1f(uTime, (performance.now() - t0) / 1000 * speed + 12);
      gl!.uniform1f(uAspect, w / Math.max(1, h));
      gl!.drawElements(gl!.TRIANGLES, idx.length, gl!.UNSIGNED_SHORT, 0);
    };

    const frame = (now: number) => {
      if (now - lastDraw >= minInterval - 0.5) { draw(); lastDraw = now; }
      raf = requestAnimationFrame(frame);
    };
    const play = () => {
      cancelAnimationFrame(raf);
      if (onScreen && pageVisible && !gl.isContextLost()) raf = requestAnimationFrame(frame);
    };

    const io = new IntersectionObserver(([e]) => { onScreen = e.isIntersecting; play(); }, { rootMargin: "160px" });
    io.observe(canvas);
    const onVisibility = () => { pageVisible = !document.hidden; play(); };
    document.addEventListener("visibilitychange", onVisibility);
    const onLost = () => {
      cancelAnimationFrame(raf);
      host.classList.add("silk-fallback");
    };
    canvas.addEventListener("webglcontextlost", onLost);
    play();

    return () => {
      cancelAnimationFrame(raf);
      io.disconnect();
      document.removeEventListener("visibilitychange", onVisibility);
      canvas.removeEventListener("webglcontextlost", onLost);
      gl.deleteBuffer(vbo);
      gl.deleteBuffer(ibo);
      gl.useProgram(null);
      gl.deleteProgram(prog);
    };
  }, [palette, speed, tilt, opacity, still]);

  return <canvas ref={ref} className={cn("h-full w-full", className)} aria-hidden="true" />;
}
