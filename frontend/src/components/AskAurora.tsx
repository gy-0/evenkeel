import { useEffect, useRef } from "react";

/**
 * The living light behind the Ask section: one fullscreen WebGL pass, the way large marketing pages draw their
 * gradients (a noise field coloured through a palette, then film grain), not stacked CSS blurs.
 *
 * `energy` (0–1) is the demo's state: it rises while Ask is thinking, so the light brightens and quickens with
 * the orb, and settles once the answer is on screen. The pass renders at reduced resolution (the image is soft
 * by design), caps device pixel ratio, stops when the section is off screen or the tab is hidden, draws a single
 * still frame for reduced motion, and leaves the CSS fallback underneath when WebGL is unavailable.
 */

const VERT = `attribute vec2 p; void main(){ gl_Position = vec4(p, 0.0, 1.0); }`;

const FRAG = `
precision highp float;
uniform vec2 u_res;
uniform float u_time;
uniform float u_energy;
uniform vec2 u_focus;
uniform vec3 u_base, u_c1, u_c2, u_c3, u_c4;

vec3 permute(vec3 x){ return mod(((x * 34.0) + 1.0) * x, 289.0); }
float snoise(vec2 v){
  const vec4 C = vec4(0.211324865405187, 0.366025403784439, -0.577350269189626, 0.024390243902439);
  vec2 i = floor(v + dot(v, C.yy));
  vec2 x0 = v - i + dot(i, C.xx);
  vec2 i1 = (x0.x > x0.y) ? vec2(1.0, 0.0) : vec2(0.0, 1.0);
  vec4 x12 = x0.xyxy + C.xxzz; x12.xy -= i1;
  i = mod(i, 289.0);
  vec3 p = permute(permute(i.y + vec3(0.0, i1.y, 1.0)) + i.x + vec3(0.0, i1.x, 1.0));
  vec3 m = max(0.5 - vec3(dot(x0, x0), dot(x12.xy, x12.xy), dot(x12.zw, x12.zw)), 0.0);
  m = m * m; m = m * m;
  vec3 x = 2.0 * fract(p * C.www) - 1.0;
  vec3 h = abs(x) - 0.5;
  vec3 a0 = x - floor(x + 0.5);
  m *= 1.79284291400159 - 0.85373472095314 * (a0 * a0 + h * h);
  vec3 g; g.x = a0.x * x0.x + h.x * x0.y; g.yz = a0.yz * x12.xz + h.yz * x12.yw;
  return 130.0 * dot(m, g);
}
const mat2 R = mat2(0.8, 0.6, -0.6, 0.8);
float fbm(vec2 x){ float v = 0.5 * snoise(x); x = R * x * 2.02 + 17.0; v += 0.25 * snoise(x); x = R * x * 2.03 + 31.0; v += 0.125 * snoise(x); return v; }
float hash(vec2 p){ return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }

void main(){
  vec2 uv = gl_FragCoord.xy / u_res;
  float aspect = u_res.x / u_res.y;
  vec2 p = vec2(uv.x * aspect, uv.y);
  float t = u_time;

  // Domain-warped noise: the colours drift like silk rather than pulse.
  vec2 q = vec2(fbm(p * 0.42 + vec2(t * 0.05, -t * 0.03)), fbm(p * 0.42 + vec2(5.2 - t * 0.04, 1.3 + t * 0.05)));
  float f = fbm(p * 0.6 + 1.2 * q + vec2(t * 0.06, t * 0.02));
  f = clamp(f * 0.75 + 0.5, 0.0, 1.0);

  // Colour runs across the space like a spectrum, bent by the noise, so it reads as broad silk, not marble.
  float k = clamp(uv.x * 0.85 + uv.y * 0.3 + 0.7 * (f - 0.5) - 0.12, 0.0, 1.0);
  vec3 col = mix(u_c1, u_c2, smoothstep(0.0, 0.36, k));
  col = mix(col, u_c3, smoothstep(0.3, 0.66, k));
  col = mix(col, u_c4, smoothstep(0.78, 1.0, k));
  col *= 0.85 + 0.5 * f;

  // Where the light lives: a soft bloom behind the conversation and a ribbon that crosses the section.
  vec2 d = (uv - u_focus) * vec2(aspect, 1.0);
  float bloom = exp(-dot(d, d) * (2.6 - 1.0 * u_energy));
  float line = 0.92 - 0.8 * uv.x + 0.07 * sin(uv.x * 2.6 + t * 0.3) + 0.08 * q.x;
  float ribbon = exp(-pow((uv.y - line) * 7.0, 2.0)) * smoothstep(0.0, 0.35, uv.x);
  float mask = clamp(max(bloom, ribbon * 0.8) * (0.72 + 0.4 * u_energy), 0.0, 0.95);

  // Light adds to the dark rather than being painted over it, so warm hues glow instead of turning brown.
  vec3 c = u_base * (1.0 - 0.45 * mask) + col * mask * 0.95;
  // A little highlight on the brightest folds, and grain so the gradient reads as material, not banding.
  c += pow(max(f - 0.6, 0.0), 2.0) * mask * 0.6;
  // Sub-visible dither (about one 8-bit step) only to stop banding; real grain smears at half resolution.
  c += (hash(gl_FragCoord.xy) - 0.5) * (1.5 / 255.0);
  gl_FragColor = vec4(c, 1.0);
}`;

const hex = (h: string) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16) / 255);
// Teal, sky, rose, blush: a warm-cool spectrum, deliberately not the blue-to-violet every AI page uses.
// On navy the warm end must be rose: orange or yellow, dimmed toward the dark, turns brown.
const PALETTE = { base: "#0a2540", c1: "#19c5b0", c2: "#4da3ff", c3: "#ff6b9a", c4: "#ffc2d6" };

export default function AskAurora({ energy = 0, className }: { energy?: number; className?: string }) {
  const host = useRef<HTMLDivElement>(null);
  const target = useRef(energy);
  target.current = energy;

  useEffect(() => {
    // A fresh canvas per mount: a context released on unmount can't be revived, and React may mount twice.
    const box = host.current;
    if (!box) return;
    const el = document.createElement("canvas");
    el.className = "absolute inset-0 size-full opacity-0 transition-opacity duration-1000 data-[ready]:opacity-100";
    box.appendChild(el);
    const gl = el.getContext("webgl", { antialias: false, alpha: false, premultipliedAlpha: false, powerPreference: "low-power" });
    if (!gl) { el.remove(); return; }   // the CSS gradient underneath stays as the picture

    const compile = (type: number, src: string) => {
      const s = gl.createShader(type)!;
      gl.shaderSource(s, src);
      gl.compileShader(s);
      return gl.getShaderParameter(s, gl.COMPILE_STATUS) ? s : null;
    };
    const vs = compile(gl.VERTEX_SHADER, VERT);
    const fs = compile(gl.FRAGMENT_SHADER, FRAG);
    if (!vs || !fs) { el.remove(); return; }
    const prog = gl.createProgram()!;
    gl.attachShader(prog, vs);
    gl.attachShader(prog, fs);
    gl.linkProgram(prog);
    if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) { el.remove(); return; }
    gl.useProgram(prog);

    const buf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, buf);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
    const loc = gl.getAttribLocation(prog, "p");
    gl.enableVertexAttribArray(loc);
    gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0);

    const u = (n: string) => gl.getUniformLocation(prog, n);
    const uRes = u("u_res"), uTime = u("u_time"), uEnergy = u("u_energy"), uFocus = u("u_focus");
    for (const [k, v] of Object.entries(PALETTE)) gl.uniform3fv(u(`u_${k}`), hex(v));

    const still = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    let w = 0, h = 0, raf = 0, on = false, last = performance.now(), clock = 7.0, e = target.current;

    const resize = () => {
      const r = el.getBoundingClientRect();
      // Half resolution, capped: the field is blurred by nature, so pixels beyond this are wasted battery.
      const scale = Math.min(window.devicePixelRatio || 1, 1.5) * 0.5;
      w = Math.max(2, Math.round(r.width * scale));
      h = Math.max(2, Math.round(r.height * scale));
      if (el.width !== w || el.height !== h) { el.width = w; el.height = h; }
      gl.viewport(0, 0, w, h);
      gl.uniform2f(uRes, w, h);
      // The conversation sits to the right on wide screens and below the copy on phones.
      gl.uniform2f(uFocus, r.width >= 1024 ? 0.72 : 0.5, r.width >= 1024 ? 0.5 : 0.3);
    };
    const draw = () => {
      gl.uniform1f(uTime, clock);
      gl.uniform1f(uEnergy, e);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
    };
    const frame = (now: number) => {
      const dt = Math.min(0.05, (now - last) / 1000);
      last = now;
      e += (target.current - e) * Math.min(1, dt * 2.2);   // ease toward the demo's state
      clock += dt * (0.55 + 1.1 * e);
      draw();
      raf = requestAnimationFrame(frame);
    };
    const start = () => { if (on || still) return; on = true; last = performance.now(); raf = requestAnimationFrame(frame); };
    const stop = () => { on = false; cancelAnimationFrame(raf); };

    resize();
    draw();
    el.dataset.ready = "1";
    const ro = new ResizeObserver(() => { resize(); draw(); });
    ro.observe(el);
    let visible = false;
    const io = new IntersectionObserver(([x]) => { visible = x.isIntersecting; if (visible && !document.hidden) start(); else stop(); }, { rootMargin: "80px 0px" });
    io.observe(el);
    const onVis = () => { if (document.hidden) stop(); else if (visible) start(); };
    document.addEventListener("visibilitychange", onVis);

    return () => {
      stop();
      ro.disconnect();
      io.disconnect();
      document.removeEventListener("visibilitychange", onVis);
      gl.getExtension("WEBGL_lose_context")?.loseContext();
      el.remove();
    };
  }, []);

  return (
    <div ref={host} className={className} aria-hidden="true" data-ask-aurora>
      <div className="ask-stage-fallback absolute inset-0" />
    </div>
  );
}
