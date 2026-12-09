"use client";

import gsap from "gsap";
import { Moon, Sun } from "lucide-react";
import { useTheme } from "next-themes";
import { useEffect, useRef, useSyncExternalStore } from "react";
import { useThemeTransition } from "@/components/shared/theme-transition";
import { Button } from "@/components/ui/button";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";

const OPTIONS = [
  { value: "light", label: "Light", icon: Sun },
  { value: "dark", label: "Dark", icon: Moon },
] as const;

const subscribe = () => () => {};
// next-themes only knows the theme on the client; avoid hydration mismatches.
export function useMounted() {
  return useSyncExternalStore(
    subscribe,
    () => true,
    () => false,
  );
}

/**
 * The appearance actually in effect. Without a saved choice next-themes follows the OS; the user
 * only ever picks Light or Dark, and picking one persists it.
 */
function useAppearance(): "light" | "dark" | undefined {
  const { resolvedTheme } = useTheme();
  const mounted = useMounted();
  if (!mounted) return undefined;
  return resolvedTheme === "dark" ? "dark" : "light";
}

/** Two-state Light/Dark toggle (header and auth screens). */
export function ThemeSwitcher() {
  const appearance = useAppearance();
  const setTheme = useThemeTransition();
  const trigger = useRef<HTMLButtonElement>(null);
  const iconBox = useRef<HTMLSpanElement>(null);
  const seen = useRef(appearance);

  // Turn the icon over when the mode changes (not on first render).
  useEffect(() => {
    if (seen.current === appearance) return;
    seen.current = appearance;
    const el = iconBox.current;
    if (!el || window.matchMedia("(prefers-reduced-motion: reduce)").matches)
      return;
    const tween = gsap.fromTo(
      el,
      { rotation: -90, scale: 0.5, opacity: 0 },
      { rotation: 0, scale: 1, opacity: 1, duration: 0.5, ease: "power3.out" },
    );
    return () => {
      tween.kill();
      gsap.set(el, { clearProps: "transform,opacity" });
    };
  }, [appearance]);

  const Icon = appearance === "dark" ? Moon : Sun;
  const next = appearance === "dark" ? "light" : "dark";

  return (
    <Button
      ref={trigger}
      variant="ghost"
      size="icon"
      aria-label={appearance ? `Switch to ${next} theme` : "Toggle theme"}
      disabled={!appearance}
      onClick={() => setTheme(next, trigger.current)}
    >
      <span ref={iconBox} className="flex">
        {appearance && <Icon />}
      </span>
    </Button>
  );
}

/** Inline segmented control with the same two modes (used on /design-system). */
export function ThemeToggleGroup() {
  const appearance = useAppearance();
  const setTheme = useThemeTransition();
  return (
    <ToggleGroup
      type="single"
      variant="outline"
      size="sm"
      value={appearance ?? ""}
      onValueChange={(v) => v && setTheme(v)}
      aria-label="Theme"
    >
      {OPTIONS.map(({ value, label, icon: Icon }) => (
        <ToggleGroupItem
          key={value}
          value={value}
          aria-label={`${label} theme`}
        >
          <Icon /> {label}
        </ToggleGroupItem>
      ))}
    </ToggleGroup>
  );
}
