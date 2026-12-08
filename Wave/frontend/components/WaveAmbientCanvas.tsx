import { useEffect, useRef } from "react";

interface WaveAmbientCanvasProps {
  theme: "Light" | "Dark";
  paused?: boolean;
  momentum?: number;
}

interface NodeDot {
  x: number;
  y: number;
  vx: number;
  vy: number;
  r: number;
  hue: "cyan" | "teal" | "gold";
}

export function WaveAmbientCanvas({ theme, paused = false, momentum = 0 }: WaveAmbientCanvasProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const pointerRef = useRef({ x: -9999, y: -9999, active: false });

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    let ctx: CanvasRenderingContext2D | null = null;
    try {
      ctx = canvas.getContext("2d", { alpha: false });
    } catch {
      ctx = null;
    }
    if (!ctx) return;

    const prefersReduced =
      typeof window !== "undefined" &&
      typeof window.matchMedia === "function" &&
      window.matchMedia("(prefers-reduced-motion: reduce)").matches;

    const shouldAnimate = !paused && !prefersReduced;
    const isDark = theme === "Dark";

    let width = Math.max(1, window.innerWidth);
    let height = Math.max(1, window.innerHeight);
    let dpr = Math.min(window.devicePixelRatio || 1, 2);

    const nodes: NodeDot[] = Array.from({ length: 44 }, (_, idx) => {
      const seed = (idx + 1) * 9301 + 49297;
      const rx = ((seed * 73) % 1000) / 1000;
      const ry = ((seed * 137) % 1000) / 1000;
      const angle = ((seed * 31) % 360) * (Math.PI / 180);
      const speed = 0.14 + (idx % 5) * 0.04;
      const hue = idx % 7 === 0 ? "gold" : idx % 2 === 0 ? "cyan" : "teal";
      return {
        x: rx * width,
        y: ry * height,
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed,
        r: 1.1 + (idx % 3) * 0.45,
        hue,
      };
    });

    const resize = () => {
      const prevW = width;
      const prevH = height;
      width = Math.max(1, window.innerWidth);
      height = Math.max(1, window.innerHeight);
      dpr = Math.min(window.devicePixelRatio || 1, 2);
      canvas.width = Math.floor(width * dpr);
      canvas.height = Math.floor(height * dpr);
      const scaleX = width / Math.max(1, prevW);
      const scaleY = height / Math.max(1, prevH);
      for (const n of nodes) {
        n.x *= scaleX;
        n.y *= scaleY;
      }
      if (!shouldAnimate) drawFrame(timeRef);
    };

    const onPointerMove = (e: PointerEvent) => {
      pointerRef.current = { x: e.clientX, y: e.clientY, active: true };
    };
    const onPointerLeave = () => {
      pointerRef.current.active = false;
    };

    let timeRef = 0.6;
    let rafId = 0;

    const drawFrame = (t: number) => {
      if (!ctx) return;
      ctx.save();
      ctx.scale(dpr, dpr);

      // 1. Deep Obsidian or Crisp Pearl Backdrop (zero monochrome purple wash)
      ctx.fillStyle = isDark ? "#070a10" : "#f3f6fb";
      ctx.fillRect(0, 0, width, height);

      // 2. Subtle Multi-Tone Oceanic & Champagne Atmospheric Pools
      const glowA = ctx.createRadialGradient(width * 0.82, height * 0.14, 0, width * 0.82, height * 0.14, width * 0.55);
      if (isDark) {
        glowA.addColorStop(0, "rgba(20, 184, 166, 0.13)");
        glowA.addColorStop(0.5, "rgba(14, 116, 144, 0.06)");
        glowA.addColorStop(1, "rgba(7, 10, 16, 0)");
      } else {
        glowA.addColorStop(0, "rgba(14, 165, 233, 0.10)");
        glowA.addColorStop(1, "rgba(243, 246, 251, 0)");
      }
      ctx.fillStyle = glowA;
      ctx.fillRect(0, 0, width, height);

      const glowB = ctx.createRadialGradient(width * 0.24, height * 0.86, 0, width * 0.24, height * 0.86, width * 0.5);
      if (isDark) {
        glowB.addColorStop(0, momentum < 0 ? "rgba(244, 63, 94, 0.07)" : "rgba(56, 189, 248, 0.10)");
        glowB.addColorStop(0.55, "rgba(15, 23, 42, 0.04)");
        glowB.addColorStop(1, "rgba(7, 10, 16, 0)");
      } else {
        glowB.addColorStop(0, "rgba(16, 185, 129, 0.08)");
        glowB.addColorStop(1, "rgba(243, 246, 251, 0)");
      }
      ctx.fillStyle = glowB;
      ctx.fillRect(0, 0, width, height);

      const glowC = ctx.createRadialGradient(width * 0.58, height * 0.52, 0, width * 0.58, height * 0.52, width * 0.36);
      glowC.addColorStop(0, isDark ? "rgba(245, 158, 11, 0.035)" : "rgba(59, 130, 246, 0.045)");
      glowC.addColorStop(1, "rgba(0, 0, 0, 0)");
      ctx.fillStyle = glowC;
      ctx.fillRect(0, 0, width, height);

      // 3. Drifting Precision Dot Matrix Grid
      const gridStep = 48;
      ctx.fillStyle = isDark ? "rgba(148, 163, 184, 0.085)" : "rgba(15, 23, 42, 0.06)";
      for (let gx = (gridStep / 2); gx < width; gx += gridStep) {
        for (let gy = (gridStep / 2); gy < height; gy += gridStep) {
          ctx.fillRect(gx, gy, 1, 1);
        }
      }

      // 4. Harmonic Wave Ribbons (Signature Wave Motif in Glacier Cyan & Emerald Teal)
      const waveConfigs = [
        { amp: height * 0.065, freq: 0.0024, speed: 0.55, yBase: height * 0.36, colorA: "rgba(56, 189, 248, 0.16)", colorB: "rgba(20, 184, 166, 0.06)" },
        { amp: height * 0.05, freq: 0.0031, speed: -0.42, yBase: height * 0.64, colorA: "rgba(45, 212, 191, 0.13)", colorB: "rgba(59, 130, 246, 0.05)" },
      ];
      for (const wv of waveConfigs) {
        const grad = ctx.createLinearGradient(0, 0, width, 0);
        grad.addColorStop(0, "transparent");
        grad.addColorStop(0.25, wv.colorA);
        grad.addColorStop(0.75, wv.colorB);
        grad.addColorStop(1, "transparent");
        ctx.beginPath();
        for (let x = 0; x <= width; x += 24) {
          const y =
            wv.yBase +
            Math.sin(x * wv.freq + t * wv.speed) * wv.amp +
            Math.cos(x * wv.freq * 1.65 - t * wv.speed * 0.7) * (wv.amp * 0.38);
          if (x === 0) ctx.moveTo(x, y);
          else ctx.lineTo(x, y);
        }
        ctx.strokeStyle = grad;
        ctx.lineWidth = isDark ? 1.25 : 1.1;
        ctx.stroke();
      }

      // 5. Interactive Constellation Nodes & Filaments
      const ptr = pointerRef.current;
      const maxDist = 148;
      for (let i = 0; i < nodes.length; i++) {
        const a = nodes[i];
        if (shouldAnimate) {
          a.x += a.vx;
          a.y += a.vy;
          if (a.x < 0) a.x += width;
          if (a.x > width) a.x -= width;
          if (a.y < 0) a.y += height;
          if (a.y > height) a.y -= height;
        }

        const dxPtr = ptr.active ? ptr.x - a.x : 9999;
        const dyPtr = ptr.active ? ptr.y - a.y : 9999;
        const distPtr = Math.hypot(dxPtr, dyPtr);
        const nearPtr = distPtr < 190;

        if (nearPtr) {
          const alpha = (1 - distPtr / 190) * (isDark ? 0.24 : 0.18);
          ctx.beginPath();
          ctx.moveTo(a.x, a.y);
          ctx.lineTo(ptr.x, ptr.y);
          ctx.strokeStyle = isDark ? `rgba(56, 189, 248, ${alpha.toFixed(3)})` : `rgba(14, 165, 233, ${alpha.toFixed(3)})`;
          ctx.lineWidth = 0.8;
          ctx.stroke();
        }

        for (let j = i + 1; j < nodes.length; j++) {
          const b = nodes[j];
          const d = Math.hypot(a.x - b.x, a.y - b.y);
          if (d < maxDist) {
            const alpha = (1 - d / maxDist) * (isDark ? 0.14 : 0.1);
            ctx.beginPath();
            ctx.moveTo(a.x, a.y);
            ctx.lineTo(b.x, b.y);
            ctx.strokeStyle = isDark ? `rgba(148, 163, 184, ${alpha.toFixed(3)})` : `rgba(51, 65, 85, ${alpha.toFixed(3)})`;
            ctx.lineWidth = 0.65;
            ctx.stroke();
          }
        }

        ctx.beginPath();
        ctx.arc(a.x, a.y, nearPtr ? a.r * 1.45 : a.r, 0, Math.PI * 2);
        ctx.fillStyle =
          a.hue === "gold"
            ? isDark ? "rgba(251, 191, 36, 0.42)" : "rgba(217, 119, 6, 0.32)"
            : a.hue === "cyan"
            ? isDark ? "rgba(56, 189, 248, 0.45)" : "rgba(2, 132, 199, 0.35)"
            : isDark ? "rgba(45, 212, 191, 0.42)" : "rgba(13, 148, 136, 0.32)";
        ctx.fill();
      }

      ctx.restore();
    };

    resize();
    window.addEventListener("resize", resize, { passive: true });
    window.addEventListener("pointermove", onPointerMove, { passive: true });
    window.addEventListener("pointerleave", onPointerLeave, { passive: true });

    let lastTs = performance.now();
    const tick = (now: number) => {
      const dt = Math.min(0.05, Math.max(0, (now - lastTs) / 1000));
      lastTs = now;
      if (!document.hidden && shouldAnimate) {
        timeRef += dt;
        drawFrame(timeRef);
      }
      if (shouldAnimate) {
        rafId = window.requestAnimationFrame(tick);
      }
    };

    const onVisibility = () => {
      lastTs = performance.now();
      if (!document.hidden) drawFrame(timeRef);
    };
    document.addEventListener("visibilitychange", onVisibility);

    drawFrame(timeRef);
    if (shouldAnimate) {
      rafId = window.requestAnimationFrame(tick);
    }

    return () => {
      window.cancelAnimationFrame(rafId);
      window.removeEventListener("resize", resize);
      window.removeEventListener("pointermove", onPointerMove);
      window.removeEventListener("pointerleave", onPointerLeave);
      document.removeEventListener("visibilitychange", onVisibility);
    };
  }, [theme, paused, momentum]);

  return (
    <div className="wave-ambient-layer" aria-hidden="true">
      <canvas ref={canvasRef} className="wave-ambient-canvas" />
      <div className="wave-ambient-scrim" />
    </div>
  );
}
