import { useCallback, useEffect, useRef, type CSSProperties, type ReactNode } from "react";

interface Tilt3DSurfaceProps {
  children: ReactNode;
  className?: string;
  style?: CSSProperties;
  intensity?: number;
  glare?: boolean;
}

/**
 * GPU-composited 3D perspective cursor tilt container.
 * Uses CSS custom properties pushed via requestAnimationFrame (no React state updates per move)
 * and automatically disables motion when prefers-reduced-motion: reduce or touch pointers are active.
 */
export function Tilt3DSurface({
  children,
  className = "",
  style,
  intensity = 5.5,
  glare = true,
}: Tilt3DSurfaceProps) {
  const ref = useRef<HTMLDivElement>(null);
  const rafRef = useRef<number | null>(null);
  const targetRef = useRef({ rx: 0, ry: 0, mx: 50, my: 50, active: false });
  const currentRef = useRef({ rx: 0, ry: 0, mx: 50, my: 50 });

  const canAnimateTilt = useCallback(() => {
    if (typeof window === "undefined" || typeof window.matchMedia !== "function") return false;
    const motionOk = window.matchMedia("(prefers-reduced-motion: no-preference)").matches;
    const finePointer = window.matchMedia("(hover: hover) and (pointer: fine)").matches;
    return motionOk && finePointer;
  }, []);

  const step = useCallback(() => {
    const el = ref.current;
    if (!el) {
      rafRef.current = null;
      return;
    }
    const c = currentRef.current;
    const t = targetRef.current;
    const ease = t.active ? 0.16 : 0.12;

    c.rx += (t.rx - c.rx) * ease;
    c.ry += (t.ry - c.ry) * ease;
    c.mx += (t.mx - c.mx) * ease;
    c.my += (t.my - c.my) * ease;

    el.style.setProperty("--tilt-rx", `${c.rx.toFixed(2)}deg`);
    el.style.setProperty("--tilt-ry", `${c.ry.toFixed(2)}deg`);
    el.style.setProperty("--tilt-mx", `${c.mx.toFixed(1)}%`);
    el.style.setProperty("--tilt-my", `${c.my.toFixed(1)}%`);

    const settled =
      !t.active && Math.abs(c.rx) < 0.03 && Math.abs(c.ry) < 0.03;

    if (settled) {
      el.style.setProperty("--tilt-rx", "0deg");
      el.style.setProperty("--tilt-ry", "0deg");
      rafRef.current = null;
      return;
    }

    rafRef.current = window.requestAnimationFrame(step);
  }, []);

  const schedule = useCallback(() => {
    if (rafRef.current === null && typeof window !== "undefined") {
      rafRef.current = window.requestAnimationFrame(step);
    }
  }, [step]);

  useEffect(() => {
    return () => {
      if (rafRef.current !== null && typeof window !== "undefined") {
        window.cancelAnimationFrame(rafRef.current);
      }
    };
  }, []);

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!canAnimateTilt() || !ref.current) return;
    const rect = ref.current.getBoundingClientRect();
    if (!rect.width || !rect.height) return;
    const px = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
    const py = Math.max(0, Math.min(1, (e.clientY - rect.top) / rect.height));
    targetRef.current = {
      rx: (0.5 - py) * intensity,
      ry: (px - 0.5) * intensity,
      mx: px * 100,
      my: py * 100,
      active: true,
    };
    ref.current.dataset.tiltActive = "true";
    schedule();
  };

  const handlePointerLeave = () => {
    if (!ref.current) return;
    targetRef.current = { rx: 0, ry: 0, mx: 50, my: 50, active: false };
    delete ref.current.dataset.tiltActive;
    if (canAnimateTilt()) schedule();
  };

  return (
    <div
      ref={ref}
      className={`wave-tilt-3d ${glare ? "wave-tilt-glare" : ""} ${className}`.trim()}
      style={style}
      onPointerMove={handlePointerMove}
      onPointerLeave={handlePointerLeave}
    >
      {children}
    </div>
  );
}
