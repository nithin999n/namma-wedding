"use client";

import { useSyncExternalStore } from "react";
import { ReactLenis } from "lenis/react";
import "lenis/dist/lenis.css";

const QUERY = "(prefers-reduced-motion: reduce)";

function subscribe(cb: () => void) {
  const mq = window.matchMedia(QUERY);
  mq.addEventListener("change", cb);
  return () => mq.removeEventListener("change", cb);
}

/** Lenis smooth scrolling for the public site; off when the OS asks for reduced motion. */
export function SmoothScroll() {
  const reduced = useSyncExternalStore(
    subscribe,
    () => window.matchMedia(QUERY).matches,
    () => true, // server: render nothing until we know
  );
  if (reduced) return null;
  return <ReactLenis root options={{ lerp: 0.12, anchors: { offset: -80 }, autoRaf: true }} />;
}
