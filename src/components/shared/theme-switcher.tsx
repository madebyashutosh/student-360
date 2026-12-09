"use client";

import { Check, Laptop, Moon, Sun } from "lucide-react";
import { useTheme } from "next-themes";
import gsap from "gsap";
import { useEffect, useRef, useSyncExternalStore } from "react";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { useThemeTransition } from "@/components/shared/theme-transition";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";

const OPTIONS = [
  { value: "light", label: "Light", icon: Sun },
  { value: "dark", label: "Dark", icon: Moon },
  { value: "system", label: "System", icon: Laptop },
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

/** Header dropdown for choosing Light, Dark or System appearance. */
export function ThemeSwitcher() {
  const { theme } = useTheme();
  const setTheme = useThemeTransition();
  const mounted = useMounted();
  const current = mounted ? (theme ?? "system") : "system";
  const Icon = OPTIONS.find((o) => o.value === current)?.icon ?? Laptop;
  const trigger = useRef<HTMLButtonElement>(null);
  const iconBox = useRef<HTMLSpanElement>(null);
  const seen = useRef(current);

  // Turn the icon over when the mode changes (not on first render).
  useEffect(() => {
    if (seen.current === current) return;
    seen.current = current;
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
  }, [current]);

  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button
          ref={trigger}
          variant="ghost"
          size="icon"
          aria-label="Change theme"
        >
          <span ref={iconBox} className="flex">
            <Icon />
          </span>
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end">
        {OPTIONS.map(({ value, label, icon: ItemIcon }) => (
          <DropdownMenuItem
            key={value}
            onSelect={() => setTheme(value, trigger.current)}
          >
            <ItemIcon /> {label}
            {current === value && <Check className="ml-auto" />}
          </DropdownMenuItem>
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

/** Inline segmented control with the same three modes (used on /design-system). */
export function ThemeToggleGroup() {
  const { theme } = useTheme();
  const setTheme = useThemeTransition();
  const mounted = useMounted();
  return (
    <ToggleGroup
      type="single"
      variant="outline"
      size="sm"
      value={mounted ? (theme ?? "system") : "system"}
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
