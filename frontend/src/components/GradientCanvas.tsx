import { useEffect, useRef } from "react";
import { cn } from "@/lib/utils";

// A flowing four-colour mesh gradient, in the spirit of the WebGL gradient behind Stripe's hero.
// Rendered at a fraction of the display size (it is blurred anyway), paused off-screen, and drawn
// once without motion when the visitor prefers reduced motion.
const FRAG = `
precision mediump float;
uniform vec2 r;
uniform float t;
vec3 hex(float r, float g, float b) { return vec3(r, g, b) / 255.0; }
void main() {
  vec2 uv = gl_FragCoord.xy / r;
  vec3 c1 = hex(52.0, 211.0, 153.0);   // emerald
  vec3 c2 = hex(34.0, 211.0, 238.0);   // cyan
  vec3 c3 = hex(129.0, 140.0, 248.0);  // indigo
  vec3 c4 = hex(244.0, 114.0, 182.0);  // pink
  vec3 c5 = hex(251.0, 191.0, 36.0);   // amber
  float w1 = sin(uv.x * 2.6 + t * 0.22 + sin(uv.y * 1.8 + t * 0.17) * 1.6);
  float w2 = sin(uv.y * 3.1 - t * 0.16 + sin(uv.x * 2.2 - t * 0.11) * 1.3);
  float w3 = sin((uv.x + uv.y) * 2.0 + t * 0.13);
  vec3 a = mix(c1, c2, smoothstep(-1.0, 1.0, w1));
  vec3 b = mix(c3, c4, smoothstep(-1.0, 1.0, w2));
  vec3 col = mix(a, b, smoothstep(0.0, 1.0, uv.x * 0.9 + 0.15 * w3));
  col = mix(col, c5, smoothstep(0.55, 1.0, uv.y * 0.7 + 0.35 * sin(t * 0.1 + uv.x * 3.0)) * 0.55);
  gl_FragColor = vec4(col, 1.0);
}`;
const VERT = "attribute vec2 p; void main(){ gl_Position = vec4(p, 0.0, 1.0); }";

export default function GradientCanvas({ className }: { className?: string }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const canvas = ref.current;
    const gl = canvas?.getContext("webgl", { antialias: false, premultipliedAlpha: false });
    if (!canvas || !gl) return;
    const compile = (type: number, src: string) => { const s = gl.createShader(type)!; gl.shaderSource(s, src); gl.compileShader(s); return s; };
    const prog = gl.createProgram()!;
    gl.attachShader(prog, compile(gl.VERTEX_SHADER, VERT));
    gl.attachShader(prog, compile(gl.FRAGMENT_SHADER, FRAG));
    gl.linkProgram(prog);
    gl.useProgram(prog);
    const buf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, buf);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
    const loc = gl.getAttribLocation(prog, "p");
    gl.enableVertexAttribArray(loc);
    gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0);
    const uR = gl.getUniformLocation(prog, "r"), uT = gl.getUniformLocation(prog, "t");
    const scale = 0.35;
    const resize = () => {
      const w = Math.max(1, Math.round(canvas.clientWidth * scale)), h = Math.max(1, Math.round(canvas.clientHeight * scale));
      if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h; gl.viewport(0, 0, w, h); }
      gl.uniform2f(uR, w, h);
    };
    const still = !!window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
    let raf = 0, visible = true;
    const start = performance.now();
    const draw = () => {
      resize();
      gl.uniform1f(uT, still ? 8 : (performance.now() - start) / 1000 + 8);
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
      if (!still && visible) raf = requestAnimationFrame(draw);
    };
    const io = new IntersectionObserver(([e]) => { visible = e.isIntersecting; cancelAnimationFrame(raf); if (visible) draw(); });
    io.observe(canvas);
    draw();
    return () => { cancelAnimationFrame(raf); io.disconnect(); };
  }, []);
  return <canvas ref={ref} className={cn("h-full w-full", className)} aria-hidden="true" />;
}
