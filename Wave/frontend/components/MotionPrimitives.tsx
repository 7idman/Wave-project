import { useEffect, useRef, type RefObject } from "react";
import gsap from "gsap";

export function prefersReducedMotion(): boolean {
  if (typeof window === "undefined" || typeof window.matchMedia !== "function") return false;
  return window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

/**
 * Stagger-animates workspace panels strictly on page switches (`triggerKey`)
 * using safe transform + micro-fade (`0.96 -> 1`) so content never hides.
 */
export function useWorkspaceMotion(
  containerRef: RefObject<HTMLElement | null>,
  triggerKey: string,
  enabled = true
) {
  const enabledRef = useRef(enabled);
  enabledRef.current = enabled;

  useEffect(() => {
    const root = containerRef.current;
    if (!root || !enabledRef.current || prefersReducedMotion()) return;

    const ctx = gsap.context(() => {
      const targets = root.querySelectorAll(
        ".kpi-strip, .surface-panel, .surface-panel-flush, .service-intro-band, .holding-plate"
      );
      if (!targets.length) return;
      gsap.fromTo(
        targets,
        { opacity: 0.96, y: 8 },
        {
          opacity: 1,
          y: 0,
          duration: 0.3,
          stagger: 0.03,
          ease: "power2.out",
          clearProps: "transform,opacity",
          overwrite: "auto",
        }
      );
    }, root);

    return () => ctx.revert();
  }, [containerRef, triggerKey]);
}

/**
 * Subtle initial hero entrance animation on mount only.
 */
export function useLandingMotion(containerRef: RefObject<HTMLElement | null>, enabled = true) {
  const enabledRef = useRef(enabled);
  enabledRef.current = enabled;

  useEffect(() => {
    const root = containerRef.current;
    if (!root || !enabledRef.current || prefersReducedMotion()) return;

    const ctx = gsap.context(() => {
      const heroItems = root.querySelectorAll(".hero-display-title, .hero-aside-copy, .hero-preview-panel");
      if (heroItems.length) {
        gsap.fromTo(
          heroItems,
          { opacity: 0.96, y: 10 },
          {
            opacity: 1,
            y: 0,
            duration: 0.38,
            stagger: 0.045,
            ease: "power2.out",
            clearProps: "transform,opacity",
            overwrite: "auto",
          }
        );
      }
    }, root);

    return () => ctx.revert();
  }, [containerRef]);
}
