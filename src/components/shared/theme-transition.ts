"use client";

import gsap from "gsap";
import { useTheme } from "next-themes";
import { useCallback } from "react";
import { flushSync } from "react-dom";

/** Bumped per transition so a skipped (superseded) one never clears a newer one's state. */
let latest = 0;
let reveal: gsap.core.Tween | undefined;

/**
 * Wraps next-themes' `setTheme` with a circular reveal from `origin` (default: the focused
 * element). The theme state is still owned by next-themes; this only decides how the change is
 * presented. The View Transitions API swaps the DOM atomically (no intermediate theme) and GSAP
 * drives the clip radius through a CSS variable. Unsupported browsers and reduced-motion users get
 * the plain instant change.
 */
export function useThemeTransition() {
  const { setTheme } = useTheme();

  return useCallback(
    (next: string, origin?: Element | null) => {
      const root = document.documentElement;
      const nextDark =
        next === "dark" ||
        (next === "system" &&
          window.matchMedia("(prefers-color-scheme: dark)").matches);
      const apply = () => flushSync(() => setTheme(next));
      const instant =
        nextDark === root.classList.contains("dark") ||
        typeof document.startViewTransition !== "function" ||
        window.matchMedia("(prefers-reduced-motion: reduce)").matches;
      if (instant) {
        apply();
        return;
      }

      const rect = (origin ?? document.activeElement)?.getBoundingClientRect();
      const x =
        rect && rect.width ? rect.left + rect.width / 2 : window.innerWidth / 2;
      const y =
        rect && rect.height
          ? rect.top + rect.height / 2
          : window.innerHeight / 2;
      const radius = Math.hypot(
        Math.max(x, window.innerWidth - x),
        Math.max(y, window.innerHeight - y),
      );

      const id = ++latest;
      reveal?.kill();
      root.style.setProperty("--theme-x", `${x}px`);
      root.style.setProperty("--theme-y", `${y}px`);
      root.style.setProperty("--theme-r", "0px");

      const transition = document.startViewTransition(apply);
      transition.ready
        .then(() => {
          if (id !== latest) return;
          reveal = gsap.fromTo(
            root,
            { "--theme-r": "0px" },
            {
              "--theme-r": `${radius}px`,
              duration: 0.75,
              ease: "power2.inOut",
            },
          );
        })
        .catch(() => {});
      transition.finished.finally(() => {
        if (id !== latest) return;
        reveal?.kill();
        for (const name of ["--theme-x", "--theme-y", "--theme-r"])
          root.style.removeProperty(name);
      });
    },
    [setTheme],
  );
}
