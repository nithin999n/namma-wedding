"use client";

import { useEffect, useState } from "react";

/** Countdown (in seconds) for "Resend code" buttons. */
export function useCooldown() {
  const [seconds, setSeconds] = useState(0);
  useEffect(() => {
    if (seconds <= 0) return;
    const t = setTimeout(() => setSeconds((s) => s - 1), 1000);
    return () => clearTimeout(t);
  }, [seconds]);
  return { seconds, start: (s: number) => setSeconds(Math.max(0, Math.ceil(s))) };
}
