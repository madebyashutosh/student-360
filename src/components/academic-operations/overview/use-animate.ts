"use client";

import { useSyncExternalStore } from "react";

const QUERY = "(prefers-reduced-motion: reduce)";
const subscribe = (notify: () => void) => {
  const media = window.matchMedia(QUERY);
  media.addEventListener("change", notify);
  return () => media.removeEventListener("change", notify);
};

/** False under `prefers-reduced-motion` (and during server rendering), so chart animation is opt-out safe. */
export const useAnimate = () => useSyncExternalStore(subscribe, () => !window.matchMedia(QUERY).matches, () => false);
