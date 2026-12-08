import { useEffect, type RefObject } from "react";
import gsap from "gsap";

export function prefersReducedMotion(): boolean {
  if (typeof window === "undefined" || typeof window.matchMedia !== "function") return false;
  return window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

/**
 * Stagger-animates workspace panels and KPI tiles on route transitions using
 * compositor-only properties (`opacity` + `translateY`) and clears inline props
 * once complete so hover/focus states work without layout lock-in.
 */
export function useWorkspaceMotion(
  containerRef: RefObject<HTMLElement | null>,
  triggerKey: string,
  enabled = true
) {
  useEffect(() => {
    const root = containerRef.current;
    if (!root || !enabled || prefersReducedMotion()) return;

    const ctx = gsap.context(() => {
      const targets = root.querySelectorAll(
        ".kpi-strip, .surface-panel, .surface-panel-flush, .service-intro-band, .holding-plate"
      );
      if (!targets.length) return;
      gsap.fromTo(
        targets,
        { opacity: 0, y: 14 },
        {
          opacity: 1,
          y: 0,
          duration: 0.42,
          stagger: 0.045,
          ease: "power3.out",
          clearProps: "transform,opacity",
          overwrite: "auto",
        }
      );
    }, root);

    return () => ctx.revert();
  }, [containerRef, triggerKey, enabled]);
}

/**
 * Entrance choreography for Landing hero & capabilities panels.
 */
export function useLandingMotion(containerRef: RefObject<HTMLElement | null>, enabled = true) {
  useEffect(() => {
    const root = containerRef.current;
    if (!root || !enabled || prefersReducedMotion()) return;

    const ctx = gsap.context(() => {
      const heroItems = root.querySelectorAll(".hero-display-title, .hero-aside-copy, .hero-preview-panel");
      if (heroItems.length) {
        gsap.fromTo(
          heroItems,
          { opacity: 0, y: 16 },
          {
            opacity: 1,
            y: 0,
            duration: 0.56,
            stagger: 0.075,
            ease: "power3.out",
            clearProps: "transform,opacity",
            overwrite: "auto",
          }
        );
      }
      const metrics = root.querySelectorAll(".landing-metric-cell");
      if (metrics.length) {
        gsap.fromTo(
          metrics,
          { opacity: 0, y: 10 },
          {
            opacity: 1,
            y: 0,
            duration: 0.4,
            stagger: 0.04,
            delay: 0.14,
            ease: "power2.out",
            clearProps: "transform,opacity",
            overwrite: "auto",
          }
        );
      }
    }, root);

    return () => ctx.revert();
  }, [containerRef, enabled]);
}
