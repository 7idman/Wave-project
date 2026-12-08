import { useEffect, useRef } from "react";

interface WaveAmbientCanvasProps {
  theme: "Light" | "Dark";
  paused?: boolean;
  momentum?: number;
}

const VERT_SRC = `#version 300 es
in vec2 a_pos;
out vec2 v_uv;
void main() {
  v_uv = a_pos * 0.5 + 0.5;
  gl_Position = vec4(a_pos, 0.0, 1.0);
}`;

const FRAG_SRC = `#version 300 es
precision highp float;
in vec2 v_uv;
out vec4 fragColor;

uniform vec2 u_res;
uniform float u_time;
uniform vec2 u_mouse;
uniform float u_dark;
uniform float u_momentum;

float hash(vec2 p) {
  return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453123);
}

float noise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  vec2 u = f * f * (3.0 - 2.0 * f);
  return mix(
    mix(hash(i + vec2(0.0, 0.0)), hash(i + vec2(1.0, 0.0)), u.x),
    mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), u.x),
    u.y
  );
}

float fbm(vec2 p) {
  float v = 0.0;
  float a = 0.52;
  mat2 rot = mat2(0.80, -0.60, 0.60, 0.80);
  for (int i = 0; i < 4; i++) {
    v += a * noise(p);
    p = rot * p * 2.04;
    a *= 0.5;
  }
  return v;
}

void main() {
  vec2 uv = gl_FragCoord.xy / max(u_res, vec2(1.0));
  float aspect = u_res.x / max(u_res.y, 1.0);
  vec2 p = vec2((uv.x - 0.5) * aspect, uv.y - 0.5);
  vec2 m = vec2((u_mouse.x - 0.5) * aspect, u_mouse.y - 0.5);

  float t = u_time * 0.14;
  float mouseDist = length(p - m);
  float cursorField = exp(-mouseDist * 2.6) * 0.24;
  vec2 warp = p + normalize(p - m + 1e-4) * cursorField * 0.16;

  float q = fbm(warp * 1.65 + vec2(t * 0.55, -t * 0.32));
  float r = fbm(warp * 2.15 + q * 1.35 + vec2(-t * 0.25, t * 0.42));
  float waveBand = sin(warp.y * 5.2 + r * 3.8 - warp.x * 2.4 - t * 1.4);
  float ribbon = smoothstep(-0.35, 0.88, waveBand * 0.5 + 0.5) * smoothstep(1.2, 0.18, length(p * vec2(0.7, 1.0)));

  // Subtle bathymetric micro-grid shimmer responsive to pointer
  vec2 gridUv = warp * 14.0;
  vec2 gridCell = abs(fract(gridUv - 0.5) - 0.5) / max(fwidth(gridUv), vec2(0.001));
  float gridLine = 1.0 - min(min(gridCell.x, gridCell.y), 1.0);
  float gridMask = gridLine * (0.018 + cursorField * 0.14) * smoothstep(0.95, 0.15, mouseDist);

  float posShift = clamp(u_momentum, -1.0, 1.0);
  vec3 trendTint = posShift >= 0.0
    ? mix(vec3(0.09, 0.52, 0.44), vec3(0.14, 0.78, 0.56), posShift)
    : mix(vec3(0.39, 0.34, 0.91), vec3(0.76, 0.26, 0.36), -posShift * 0.65);

  if (u_dark > 0.5) {
    vec3 base = vec3(0.028, 0.033, 0.055);
    vec3 indigo = vec3(0.24, 0.21, 0.68);
    vec3 cyan = vec3(0.08, 0.36, 0.52);
    vec3 col = base;
    col = mix(col, indigo * 0.52, smoothstep(0.25, 0.92, r) * 0.62);
    col += trendTint * ribbon * 0.24;
    col += cyan * pow(clamp(q * r, 0.0, 1.0), 1.6) * 0.32;
    col += vec3(0.45, 0.42, 0.96) * cursorField * 0.28;
    col += vec3(0.55, 0.62, 0.98) * gridMask;
    // Slight film grain dithering to eliminate banding on 4K displays
    float dither = (hash(gl_FragCoord.xy + fract(u_time)) - 0.5) * (1.5 / 255.0);
    fragColor = vec4(clamp(col + dither, 0.0, 1.0), 1.0);
  } else {
    vec3 base = vec3(0.968, 0.974, 0.992);
    vec3 iris = vec3(0.86, 0.87, 0.98);
    vec3 pearlCyan = vec3(0.84, 0.94, 0.96);
    vec3 col = base;
    col = mix(col, iris, smoothstep(0.32, 0.92, r) * 0.42);
    col = mix(col, pearlCyan, ribbon * 0.30);
    col -= vec3(0.04, 0.03, 0.01) * cursorField * 0.35;
    col = mix(col, vec3(0.38, 0.35, 0.91), gridMask * 0.45);
    fragColor = vec4(clamp(col, 0.0, 1.0), 1.0);
  }
}`;

export function WaveAmbientCanvas({ theme, paused = false, momentum = 0 }: WaveAmbientCanvasProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const stateRef = useRef({
    dark: theme === "Dark" ? 1 : 0,
    paused,
    momentum,
    targetX: 0.5,
    targetY: 0.58,
    curX: 0.5,
    curY: 0.58,
  });

  useEffect(() => {
    stateRef.current.dark = theme === "Dark" ? 1 : 0;
  }, [theme]);

  useEffect(() => {
    stateRef.current.paused = paused;
  }, [paused]);

  useEffect(() => {
    stateRef.current.momentum = momentum;
  }, [momentum]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;

    const prefersReduced =
      typeof window !== "undefined" &&
      typeof window.matchMedia === "function" &&
      window.matchMedia("(prefers-reduced-motion: reduce)").matches;

    let gl: WebGL2RenderingContext | null = null;
    try {
      gl = canvas.getContext("webgl2", {
        alpha: false,
        antialias: false,
        depth: false,
        stencil: false,
        powerPreference: "low-power",
      });
    } catch {
      gl = null;
    }

    if (!gl) return;

    const compile = (type: number, source: string) => {
      const sh = gl!.createShader(type);
      if (!sh) return null;
      gl!.shaderSource(sh, source);
      gl!.compileShader(sh);
      if (!gl!.getShaderParameter(sh, gl!.COMPILE_STATUS)) {
        gl!.deleteShader(sh);
        return null;
      }
      return sh;
    };

    const vs = compile(gl.VERTEX_SHADER, VERT_SRC);
    const fs = compile(gl.FRAGMENT_SHADER, FRAG_SRC);
    if (!vs || !fs) return;

    const prog = gl.createProgram();
    if (!prog) return;
    gl.attachShader(prog, vs);
    gl.attachShader(prog, fs);
    gl.linkProgram(prog);
    if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) {
      gl.deleteProgram(prog);
      return;
    }

    const vao = gl.createVertexArray();
    const vbo = gl.createBuffer();
    gl.bindVertexArray(vao);
    gl.bindBuffer(gl.ARRAY_BUFFER, vbo);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);

    const locPos = gl.getAttribLocation(prog, "a_pos");
    gl.enableVertexAttribArray(locPos);
    gl.vertexAttribPointer(locPos, 2, gl.FLOAT, false, 0, 0);

    const uRes = gl.getUniformLocation(prog, "u_res");
    const uTime = gl.getUniformLocation(prog, "u_time");
    const uMouse = gl.getUniformLocation(prog, "u_mouse");
    const uDark = gl.getUniformLocation(prog, "u_dark");
    const uMomentum = gl.getUniformLocation(prog, "u_momentum");

    const resize = () => {
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const w = Math.max(1, Math.floor(window.innerWidth * dpr));
      const h = Math.max(1, Math.floor(window.innerHeight * dpr));
      if (canvas.width !== w || canvas.height !== h) {
        canvas.width = w;
        canvas.height = h;
      }
    };
    resize();

    const onPointerMove = (e: PointerEvent) => {
      if (window.innerWidth > 0 && window.innerHeight > 0) {
        stateRef.current.targetX = e.clientX / window.innerWidth;
        stateRef.current.targetY = 1 - e.clientY / window.innerHeight;
      }
    };

    window.addEventListener("resize", resize, { passive: true });
    window.addEventListener("pointermove", onPointerMove, { passive: true });

    let rafId = 0;
    let simTime = 1.8;
    let lastTs = performance.now();

    const renderFrame = (now: number) => {
      const dt = Math.min(0.06, Math.max(0, (now - lastTs) / 1000));
      lastTs = now;
      const st = stateRef.current;
      if (!st.paused && !prefersReduced && !document.hidden) {
        simTime += dt;
      }
      st.curX += (st.targetX - st.curX) * 0.08;
      st.curY += (st.targetY - st.curY) * 0.08;

      gl!.viewport(0, 0, canvas.width, canvas.height);
      gl!.useProgram(prog);
      gl!.bindVertexArray(vao);
      gl!.uniform2f(uRes, canvas.width, canvas.height);
      gl!.uniform1f(uTime, simTime);
      gl!.uniform2f(uMouse, st.curX, st.curY);
      gl!.uniform1f(uDark, st.dark);
      gl!.uniform1f(uMomentum, Math.max(-1, Math.min(1, st.momentum / 5)));
      gl!.drawArrays(gl!.TRIANGLE_STRIP, 0, 4);

      if (!prefersReduced) {
        rafId = window.requestAnimationFrame(renderFrame);
      }
    };

    const onVisibility = () => {
      lastTs = performance.now();
      if (!document.hidden && !prefersReduced) {
        window.cancelAnimationFrame(rafId);
        rafId = window.requestAnimationFrame(renderFrame);
      }
    };

    document.addEventListener("visibilitychange", onVisibility);
    rafId = window.requestAnimationFrame(renderFrame);

    return () => {
      window.cancelAnimationFrame(rafId);
      window.removeEventListener("resize", resize);
      window.removeEventListener("pointermove", onPointerMove);
      document.removeEventListener("visibilitychange", onVisibility);
      gl?.deleteBuffer(vbo);
      gl?.deleteVertexArray(vao);
      gl?.deleteProgram(prog);
      gl?.deleteShader(vs);
      gl?.deleteShader(fs);
    };
  }, []);

  return (
    <div className="wave-ambient-layer" aria-hidden="true">
      <canvas ref={canvasRef} className="wave-ambient-canvas" />
      <div className="wave-ambient-scrim" />
    </div>
  );
}
