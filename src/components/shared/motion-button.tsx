"use client";

import gsap from "gsap";
import { type ComponentProps, useEffect, useRef } from "react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

type MotionOptions = {
  disabled?: boolean;
  /** Occasional faint light sweep while the button is idle. */
  ambient?: boolean;
  /** Changes from empty to non-empty when the server rejected the action; triggers a brief nudge. */
  error?: unknown;
};

/**
 * One GSAP enhancement for an existing button: hover lift, light sweep (a CSS variable on the
 * `before:` pseudo-element), tactile press and an optional idle sweep. Only transforms and
 * custom properties are animated, so surrounding layout never shifts. Reduced motion attaches
 * nothing. Hover effects are mouse-only; touch and keyboard get the press response.
 */
function useButtonMotion(
  ref: React.RefObject<HTMLElement | null>,
  { disabled, ambient, error }: MotionOptions,
) {
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const mm = gsap.matchMedia();
    mm.add("(prefers-reduced-motion: no-preference)", () => {
      let hovered = false;
      let pressed = false;
      const rest = () => (hovered && !disabled ? 1.02 : 1);
      const sweepTo = (vars: gsap.TweenVars) =>
        gsap.to(el, { overwrite: "auto", ...vars });

      const settle = () =>
        gsap.to(el, {
          scale: rest(),
          y: hovered ? -1 : 0,
          duration: 0.55,
          ease: "elastic.out(1, 0.55)",
          overwrite: "auto",
        });
      const sweep = (peak: number, duration: number) =>
        gsap
          .timeline()
          .set(el, { "--sweep": "-150%", "--sweep-o": peak })
          .to(el, { "--sweep": "450%", duration, ease: "power2.inOut" })
          .to(el, { "--sweep-o": 0, duration: 0.2 }, `>-0.2`);

      let ambientTl: gsap.core.Timeline | undefined;
      if (ambient && !disabled) {
        ambientTl = gsap
          .timeline({ repeat: -1, repeatDelay: 9, delay: 5 })
          .add(sweep(0.5, 1.4));
      }

      const onEnter = (e: PointerEvent) => {
        if (e.pointerType !== "mouse" || disabled) return;
        hovered = true;
        ambientTl?.pause();
        if (!pressed)
          sweepTo({ scale: 1.02, y: -1, duration: 0.3, ease: "power2.out" });
        sweep(1, 0.75);
      };
      const onLeave = () => {
        hovered = false;
        pressed = false;
        ambientTl?.play();
        settle();
      };
      const press = () => {
        if (disabled) return;
        pressed = true;
        sweepTo({ scale: 0.97, y: 0, duration: 0.1, ease: "power2.out" });
      };
      const release = () => {
        if (!pressed) return;
        pressed = false;
        settle();
      };
      const onKeyDown = (e: KeyboardEvent) => {
        if (e.key === " " || e.key === "Enter") press();
      };

      el.addEventListener("pointerenter", onEnter);
      el.addEventListener("pointerleave", onLeave);
      el.addEventListener("pointerdown", press);
      el.addEventListener("pointerup", release);
      el.addEventListener("pointercancel", onLeave);
      el.addEventListener("keydown", onKeyDown);
      el.addEventListener("keyup", release);
      el.addEventListener("blur", release);

      return () => {
        el.removeEventListener("pointerenter", onEnter);
        el.removeEventListener("pointerleave", onLeave);
        el.removeEventListener("pointerdown", press);
        el.removeEventListener("pointerup", release);
        el.removeEventListener("pointercancel", onLeave);
        el.removeEventListener("keydown", onKeyDown);
        el.removeEventListener("keyup", release);
        el.removeEventListener("blur", release);
        ambientTl?.kill();
        gsap.killTweensOf(el);
        gsap.set(el, {
          clearProps: "transform,scale,translate,--sweep,--sweep-o",
        });
      };
    });
    return () => mm.revert();
  }, [ref, disabled, ambient]);

  const hasError = Boolean(error);
  const first = useRef(true);
  useEffect(() => {
    const el = ref.current;
    if (first.current) {
      first.current = false;
      return;
    }
    if (
      !hasError ||
      !el ||
      window.matchMedia("(prefers-reduced-motion: reduce)").matches
    )
      return;
    const tween = gsap.fromTo(
      el,
      { x: 0 },
      {
        keyframes: [{ x: -4 }, { x: 4 }, { x: -2 }, { x: 0 }],
        duration: 0.4,
        ease: "power2.out",
        immediateRender: false,
      },
    );
    return () => {
      tween.kill();
      gsap.set(el, { clearProps: "x" });
    };
  }, [hasError, ref]);
}

/** `Button` with the shared GSAP press/hover motion. Use for primary authentication actions. */
export function MotionButton({
  className,
  ambient,
  error,
  ref,
  ...props
}: ComponentProps<typeof Button> & Pick<MotionOptions, "ambient" | "error">) {
  const inner = useRef<HTMLButtonElement | null>(null);
  useButtonMotion(inner, { disabled: props.disabled, ambient, error });
  return (
    <Button
      {...props}
      ref={(node: HTMLButtonElement | null) => {
        inner.current = node;
        if (typeof ref === "function") ref(node);
        else if (ref) ref.current = node;
      }}
      className={cn(
        // GSAP owns transform; keep CSS transitions to colour/shadow so the two never fight.
        "relative overflow-hidden transition-[background-color,box-shadow,border-color,color,opacity] hover:shadow-md",
        "before:pointer-events-none before:absolute before:inset-y-0 before:left-0 before:w-1/3 before:-skew-x-12 before:bg-gradient-to-r before:from-transparent before:via-primary-foreground/25 before:to-transparent before:opacity-[var(--sweep-o,0)] before:translate-x-[var(--sweep,-150%)]",
        className,
      )}
    />
  );
}
