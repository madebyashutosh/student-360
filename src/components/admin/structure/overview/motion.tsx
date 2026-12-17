"use client";

import gsap from "gsap";
import { ScrollTrigger } from "gsap/ScrollTrigger";
import { useLayoutEffect, useRef } from "react";

if (typeof window !== "undefined") gsap.registerPlugin(ScrollTrigger);

/** Animations attach only through this query, so reduced motion leaves the bars at their final width. */
const MOTION_OK = "(prefers-reduced-motion: no-preference)";

/**
 * Grows every `[data-bar]` inside from zero to its real width, once, the first time the block scrolls into
 * view. Bars are sized by the server, so the final state is always in the markup. This is the only animation
 * on the Overview.
 */
export function GrowOnView({ children, className }: { children: React.ReactNode; className?: string }) {
  const ref = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const root = ref.current;
    if (!root) return;
    const mm = gsap.matchMedia();
    mm.add(MOTION_OK, () => {
      const bars = root.querySelectorAll("[data-bar]");
      if (!bars.length) return;
      gsap.from(bars, {
        scaleX: 0,
        transformOrigin: "left center",
        duration: 0.8,
        ease: "power2.out",
        clearProps: "transform",
        scrollTrigger: { trigger: root, start: "top 90%", once: true },
      });
    }, root);
    return () => mm.revert();
  }, []);
  return <div ref={ref} className={className}>{children}</div>;
}
