"use client";

import { useEffect, useRef, useState } from "react";

/** Keys already animated in this browser session, so moving between tabs does not replay the count. */
const played = new Set<string>();

/**
 * Counts up to a value the first time it scrolls into view. The final value is always in the markup, so reduced-motion
 * users, repeat visits and anyone without script see the real number straight away.
 */
export function CountUp({ value, decimals = 0, id }: { value: number; decimals?: number; id: string }) {
  const ref = useRef<HTMLSpanElement>(null);
  const [shown, setShown] = useState(value);

  useEffect(() => {
    const el = ref.current;
    if (!el || played.has(id) || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const io = new IntersectionObserver(([entry]) => {
      if (!entry.isIntersecting) return;
      io.disconnect();
      played.add(id);
      const start = performance.now();
      const tick = (now: number) => {
        const t = Math.min((now - start) / 700, 1);
        setShown(value * (1 - Math.pow(1 - t, 3)));
        if (t < 1) requestAnimationFrame(tick);
      };
      setShown(0);
      requestAnimationFrame(tick);
    });
    io.observe(el);
    return () => io.disconnect();
  }, [id, value]);

  return <span ref={ref}>{shown.toFixed(decimals)}</span>;
}
