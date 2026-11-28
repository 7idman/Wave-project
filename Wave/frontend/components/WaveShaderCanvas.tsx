import { useEffect, useRef, useState } from "react";

interface WaveShaderCanvasProps {
  theme: "Light" | "Dark";
  className?: string;
}

const VERTEX_SHADER = `
attribute vec2 a_pos;
varying vec2 v_uv;
void main() {
  v_uv = a_pos * 0.5 + 0.5;
  gl_Position = vec4(a_pos, 0.0, 1.0);
}
`;

const FRAGMENT_SHADER = `
precision mediump float;
varying vec2 v_uv;
uniform float u_time;
uniform vec2 u_res;
uniform vec2 u_mouse;
uniform float u_dark;

void main() {
  vec2 st = v_uv;
  float aspect = u_res.x / max(u_res.y, 1.0);
  vec2 p = (st - 0.5) * vec2(aspect, 1.0);
  vec2 m = (u_mouse - 0.5) * vec2(aspect, 1.0);

  float dist = length(p - m);
  float ripple = exp(-dist * 2.2) * 0.14;

  // Spectral wave field echoing Wave brand stops (#36D9B0 mint, #38C9ED cyan, #9790F4 violet)
  float w1 = sin(p.x * 2.4 + u_time * 0.42 + cos(p.y * 1.9 - u_time * 0.31) * 1.3 + ripple * 4.0);
  float w2 = cos(p.x * 3.1 - u_time * 0.35 + sin(p.y * 2.4 + u_time * 0.27) * 1.1);
  float band = smoothstep(-0.75, 0.85, (w1 * 0.58 + w2 * 0.42));

  vec3 mint   = vec3(0.212, 0.851, 0.690); // #36D9B0
  vec3 cyan   = vec3(0.220, 0.788, 0.929); // #38C9ED
  vec3 violet = vec3(0.592, 0.565, 0.957); // #9790F4

  vec3 ribbon = mix(mint, cyan, smoothstep(0.1, 0.7, band));
  ribbon = mix(ribbon, violet, smoothstep(0.48, 0.96, st.x + sin(u_time * 0.2 + p.y) * 0.16));

  float crest = pow(clamp(1.0 - abs(w1 - w2) * 0.68, 0.0, 1.0), 3.0);

  vec3 darkGround  = vec3(0.027, 0.035, 0.055); // #07090E
  vec3 lightGround = vec3(0.953, 0.961, 0.980); // #F3F5FA

  vec3 darkCol  = mix(darkGround, ribbon * 0.44 + darkGround * 0.56, 0.22 + crest * 0.42 + ripple * 1.4);
  vec3 lightCol = mix(lightGround, ribbon * 0.32 + lightGround * 0.68, 0.14 + crest * 0.24 + ripple * 0.9);

  vec3 col = mix(lightCol, darkCol, u_dark);

  // Subtle vignette fade into canvas ground toward bottom and top edges
  float edgeFade = smoothstep(0.0, 0.22, st.y) * (1.0 - smoothstep(0.78, 1.0, st.y));
  vec3 ground = mix(lightGround, darkGround, u_dark);
  col = mix(ground, col, mix(0.45, 1.0, edgeFade));

  gl_FragColor = vec4(col, 1.0);
}
`;

export function WaveShaderCanvas({ theme, className = "" }: WaveShaderCanvasProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [fallbackMode, setFallbackMode] = useState(false);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || typeof window === "undefined") return;

    const reducedMotion =
      typeof window.matchMedia === "function" &&
      window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (reducedMotion) {
      setFallbackMode(true);
      return;
    }

    const gl =
      (canvas.getContext("webgl2", { antialias: false, alpha: false, powerPreference: "low-power" }) ||
        canvas.getContext("webgl", { antialias: false, alpha: false })) as WebGLRenderingContext | null;
    if (!gl) {
      setFallbackMode(true);
      return;
    }

    const compile = (type: number, src: string) => {
      const sh = gl.createShader(type);
      if (!sh) return null;
      gl.shaderSource(sh, src);
      gl.compileShader(sh);
      if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS)) {
        gl.deleteShader(sh);
        return null;
      }
      return sh;
    };

    const vs = compile(gl.VERTEX_SHADER, VERTEX_SHADER);
    const fs = compile(gl.FRAGMENT_SHADER, FRAGMENT_SHADER);
    if (!vs || !fs) {
      if (vs) gl.deleteShader(vs);
      if (fs) gl.deleteShader(fs);
      setFallbackMode(true);
      return;
    }

    const prog = gl.createProgram();
    if (!prog) {
      gl.deleteShader(vs);
      gl.deleteShader(fs);
      setFallbackMode(true);
      return;
    }
    gl.attachShader(prog, vs);
    gl.attachShader(prog, fs);
    gl.linkProgram(prog);
    if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) {
      gl.deleteProgram(prog);
      gl.deleteShader(vs);
      gl.deleteShader(fs);
      setFallbackMode(true);
      return;
    }

    const buf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, buf);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);

    const posLoc = gl.getAttribLocation(prog, "a_pos");
    const uTime = gl.getUniformLocation(prog, "u_time");
    const uRes = gl.getUniformLocation(prog, "u_res");
    const uMouse = gl.getUniformLocation(prog, "u_mouse");
    const uDark = gl.getUniformLocation(prog, "u_dark");

    gl.useProgram(prog);
    gl.enableVertexAttribArray(posLoc);
    gl.vertexAttribPointer(posLoc, 2, gl.FLOAT, false, 0, 0);

    let rafId = 0;
    let visible = true;
    const pointer = { x: 0.56, y: 0.44, tx: 0.56, ty: 0.44 };
    const start = performance.now();

    const resize = () => {
      const rect = canvas.getBoundingClientRect();
      const dpr = Math.min(window.devicePixelRatio || 1, 1.75);
      const w = Math.max(1, Math.floor(rect.width * dpr));
      const h = Math.max(1, Math.floor(rect.height * dpr));
      if (canvas.width !== w || canvas.height !== h) {
        canvas.width = w;
        canvas.height = h;
      }
      gl.viewport(0, 0, w, h);
    };

    resize();
    const ro = typeof ResizeObserver === "function" ? new ResizeObserver(resize) : null;
    ro?.observe(canvas);

    const io =
      typeof IntersectionObserver === "function"
        ? new IntersectionObserver(
            (entries) => {
              visible = Boolean(entries[0]?.isIntersecting);
            },
            { threshold: 0.01 }
          )
        : null;
    io?.observe(canvas);

    const onPointer = (e: PointerEvent) => {
      const rect = canvas.getBoundingClientRect();
      if (!rect.width || !rect.height) return;
      pointer.tx = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
      pointer.ty = Math.max(0, Math.min(1, 1 - (e.clientY - rect.top) / rect.height));
    };
    window.addEventListener("pointermove", onPointer, { passive: true });

    const onContextLost = (ev: Event) => {
      ev.preventDefault();
      setFallbackMode(true);
    };
    canvas.addEventListener("webglcontextlost", onContextLost);

    const render = (now: number) => {
      if (visible && !document.hidden) {
        pointer.x += (pointer.tx - pointer.x) * 0.06;
        pointer.y += (pointer.ty - pointer.y) * 0.06;
        gl.useProgram(prog);
        gl.uniform1f(uTime, (now - start) * 0.001);
        gl.uniform2f(uRes, canvas.width, canvas.height);
        gl.uniform2f(uMouse, pointer.x, pointer.y);
        gl.uniform1f(uDark, theme === "Dark" ? 1.0 : 0.0);
        gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
      }
      rafId = window.requestAnimationFrame(render);
    };
    rafId = window.requestAnimationFrame(render);

    return () => {
      window.cancelAnimationFrame(rafId);
      window.removeEventListener("pointermove", onPointer);
      canvas.removeEventListener("webglcontextlost", onContextLost);
      ro?.disconnect();
      io?.disconnect();
      gl.deleteBuffer(buf);
      gl.deleteProgram(prog);
      gl.deleteShader(vs);
      gl.deleteShader(fs);
    };
  }, [theme]);

  if (fallbackMode) {
    return <div className={`wave-shader-fallback ${className}`.trim()} aria-hidden="true" />;
  }

  return (
    <canvas
      ref={canvasRef}
      className={`wave-shader-canvas ${className}`.trim()}
      aria-hidden="true"
    />
  );
}
