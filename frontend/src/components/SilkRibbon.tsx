import { useEffect, useRef } from "react";
import { cn } from "@/lib/utils";

/*
 * A twisting silk ribbon drawn with WebGL2, after the technique behind Stripe's hero wave
 * (our own implementation, not their code):
 *  - a finely subdivided strip in 3D, viewed in perspective;
 *  - the vertex shader twists the strip progressively along its length and lets the twist and the
 *    centreline drift with noise over time, so it never stops moving;
 *  - the fragment shader colours it from a palette along its length and lights it like satin: a soft
 *    sheen, broad bands and darker folds, dithered so the gradient never bands. There is deliberately no
 *    fine line texture, because any pattern near pixel spacing turns into moire on some screen.
 */

const VERT = `#version 300 es
in vec2 a_uv;
uniform float u_time;
uniform float u_aspect;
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
  float a = 0.52;
  p.xy = mat2(cos(a), sin(a), -sin(a), cos(a)) * p.xy;

  float persp = 2.6 / (2.6 - p.z);
  vec2 clip = p.xy * persp;
  clip.x = clip.x / u_aspect * 1.3 + 0.62;
  clip.y = clip.y * 1.3 + 0.22;
  gl_Position = vec4(clip, 0.0, 1.0);
  v_uv = a_uv;
  v_depth = p.z;
}`;

const FRAG = `#version 300 es
precision highp float;
in vec2 v_uv;
in float v_depth;
uniform float u_time;
out vec4 outColor;

vec3 palette(float x) {
  // A sheet of paper turning in the light: warm whites and soft fog, never darker than a pencil shadow.
  vec3 c0 = vec3(0.972, 0.968, 0.958);
  vec3 c1 = vec3(0.905, 0.899, 0.885);
  vec3 c2 = vec3(0.955, 0.950, 0.940);
  vec3 c3 = vec3(0.870, 0.863, 0.848);
  vec3 c4 = vec3(0.935, 0.930, 0.918);
  vec3 c5 = vec3(0.845, 0.838, 0.822);
  x = clamp(x, 0.0, 1.0) * 5.0;
  if (x < 1.0) return mix(c0, c1, x);
  if (x < 2.0) return mix(c1, c2, x - 1.0);
  if (x < 3.0) return mix(c2, c3, x - 2.0);
  if (x < 4.0) return mix(c3, c4, x - 3.0);
  return mix(c4, c5, x - 4.0);
}

float hash12(vec2 p) { vec3 p3 = fract(vec3(p.xyx) * .1031); p3 += dot(p3, p3.yzx + 33.33); return fract((p3.x + p3.y) * p3.z); }

void main() {
  // No fine line pattern at all: a line spacing near the pixel grid is what produces moire, and no filtering
  // removes it completely. The silk reads from light instead: a soft sheen that follows the twist, a few broad
  // satin bands, and a darker fold where the ribbon turns away.
  float shade = 0.5 + 0.5 * clamp(v_depth, -1.0, 1.0);
  vec3 col = palette(v_uv.x * 0.9 + 0.05 + 0.08 * sin(u_time * 0.2 + v_uv.y * 3.0));
  float across = v_uv.y * 2.0 - 1.0;
  float sheen = pow(1.0 - abs(across), 2.2);                                  // light along the middle of the ribbon
  float satin = 0.5 + 0.5 * sin(v_uv.y * 18.0 + v_uv.x * 6.0 + u_time * 0.25);  // broad, slow satin bands (wide enough never to alias)
  col = mix(col, col * 0.86, 1.0 - shade);
  col += vec3(1.0) * (0.035 * sheen + 0.02 * satin * sheen);
  // Dither by a fraction of one 8-bit step so the long gradient never shows bands.
  col += (hash12(gl_FragCoord.xy + fract(u_time) * 97.0) - 0.5) / 255.0;

  float alpha = 0.92;
  alpha *= smoothstep(0.0, 0.10, v_uv.y) * smoothstep(1.0, 0.90, v_uv.y);   // soft side edges
  alpha *= smoothstep(0.0, 0.10, v_uv.x) * smoothstep(1.0, 0.82, v_uv.x);   // fade at both ends
  outColor = vec4(col * alpha, alpha);
}`;

export default function SilkRibbon({ className }: { className?: string }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const canvas = ref.current;
    const gl = canvas?.getContext("webgl2", { antialias: true, premultipliedAlpha: true, alpha: true });
    if (!canvas || !gl) { canvas?.parentElement?.classList.add("silk-fallback"); return; }
    const sh = (type: number, src: string) => {
      const s = gl.createShader(type)!;
      gl.shaderSource(s, src);
      gl.compileShader(s);
      if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s) || "shader");
      return s;
    };
    const prog = gl.createProgram()!;
    gl.attachShader(prog, sh(gl.VERTEX_SHADER, VERT));
    gl.attachShader(prog, sh(gl.FRAGMENT_SHADER, FRAG));
    gl.linkProgram(prog);
    gl.useProgram(prog);

    // A strip of 320 x 48 quads.
    const NX = 320, NY = 48;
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
    gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, new Uint32Array(idx), gl.STATIC_DRAW);

    const uTime = gl.getUniformLocation(prog, "u_time"), uAspect = gl.getUniformLocation(prog, "u_aspect");
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);

    // Someone who asked for less motion gets the ribbon as a still; a hidden tab stops drawing.
    const still = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    let raf = 0, visible = true;
    const t0 = performance.now();
    const frame = () => {
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const w = Math.round(canvas.clientWidth * dpr), h = Math.round(canvas.clientHeight * dpr);
      if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h; }
      gl.viewport(0, 0, w, h);
      gl.clearColor(0, 0, 0, 0);
      gl.clear(gl.COLOR_BUFFER_BIT);
      gl.uniform1f(uTime, still ? 12 : (performance.now() - t0) / 1000 + 12);
      gl.uniform1f(uAspect, w / Math.max(1, h));
      gl.drawElements(gl.TRIANGLES, idx.length, gl.UNSIGNED_INT, 0);
      if (visible && !still && !document.hidden) raf = requestAnimationFrame(frame);
    };
    const io = new IntersectionObserver(([e]) => { visible = e.isIntersecting; cancelAnimationFrame(raf); if (visible) raf = requestAnimationFrame(frame); });
    io.observe(canvas);
    const onVis = () => { cancelAnimationFrame(raf); if (visible && !document.hidden) raf = requestAnimationFrame(frame); };
    document.addEventListener("visibilitychange", onVis);
    window.addEventListener("resize", onVis);
    raf = requestAnimationFrame(frame);
    return () => { cancelAnimationFrame(raf); io.disconnect(); document.removeEventListener("visibilitychange", onVis); window.removeEventListener("resize", onVis); };
  }, []);
  return <canvas ref={ref} className={cn("h-full w-full", className)} aria-hidden="true" />;
}
