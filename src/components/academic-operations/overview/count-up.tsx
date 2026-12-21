"use client";

import { useEffect, useRef, useState } from "react";

const DURATION = 650;

/**
 * Counts from the previously shown value to `value` (from zero on first render). The final value is always in the
 * accessible name; the animated text is hidden from assistive technology. Under reduced motion it renders the value at once.
 */
export function CountUp({ value, suffix = "", className }: { value: number; suffix?: string; className?: string }) {
  const [shown, setShown] = useState(0);
  const from = useRef(0);

  useEffect(() => {
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      from.current = value;
      setShown(value);
      return;
    }
    const start = from.current;
    const t0 = performance.now();
    let frame = requestAnimationFrame(function tick(now) {
      const p = Math.min(1, (now - t0) / DURATION);
      const eased = 1 - Math.pow(1 - p, 3);
      const current = Math.round(start + (value - start) * eased);
      from.current = current;
      setShown(current);
      if (p < 1) frame = requestAnimationFrame(tick);
    });
    return () => cancelAnimationFrame(frame);
  }, [value]);

  return (
    <span className={className}>
      <span className="sr-only">{`${value.toLocaleString()}${suffix}`}</span>
      <span aria-hidden>{`${shown.toLocaleString()}${suffix}`}</span>
    </span>
  );
}
