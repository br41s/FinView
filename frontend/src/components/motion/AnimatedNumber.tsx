"use client";

import { useEffect, useState } from "react";

import { prefersReducedMotion, retarget, tweenValue, type Tween } from "@/lib/motion";
import { cn } from "@/lib/utils";

const DURATION_MS = 600;
/** The length of fv-tick in globals.css. */
const TICK_MS = 1200;

/**
 * A figure that counts from its old value to its new one when it changes (a price
 * refresh, another year). The first value shows as it is, and so does a change from or
 * to null or across zero (lib/motion.ts). `flash` tints it green or red for a moment, for prices.
 */
export function AnimatedNumber({
  value,
  format,
  flash = false,
  className,
}: Readonly<{
  value: number | null;
  format: (value: number | null) => string;
  flash?: boolean;
  className?: string;
}>) {
  const [tween, setTween] = useState<Tween>({ from: value, to: value, progress: 1 });
  if (!Object.is(tween.to, value)) setTween(retarget(tween, value));

  const { from, to } = tween;
  const moving = tween.progress < 1;
  useEffect(() => {
    if (!moving) return;
    const finish = () => setTween((t) => ({ ...t, progress: 1 }));
    // Frames stop in a hidden tab; the real figure must arrive anyway.
    const timer = setTimeout(finish, prefersReducedMotion() ? 0 : DURATION_MS + 100);
    if (prefersReducedMotion()) return () => clearTimeout(timer);
    let frame = 0;
    let start: number | null = null;
    const step = (now: number) => {
      start ??= now;
      const progress = Math.min((now - start) / DURATION_MS, 1);
      setTween((t) => ({ ...t, progress }));
      if (progress < 1) frame = requestAnimationFrame(step);
    };
    frame = requestAnimationFrame(step);
    return () => {
      cancelAnimationFrame(frame);
      clearTimeout(timer);
    };
  }, [moving, from, to]);

  // Once the tint has played, forget where the figure came from: a sort moves the row in
  // the DOM, which restarts any animation still attached to it.
  const ticking = flash && !moving && from !== to;
  useEffect(() => {
    if (!ticking) return;
    const timer = setTimeout(
      () => setTween((t) => (t.progress < 1 ? t : { from: t.to, to: t.to, progress: 1 })),
      TICK_MS,
    );
    return () => clearTimeout(timer);
  }, [ticking, from, to]);

  const direction = from !== null && to !== null && from !== to ? (to > from ? "up" : "down") : null;
  return (
    <span
      // A new key restarts the tint when a second change lands during the first.
      key={flash && direction ? `${from}:${to}` : "still"}
      data-tick={flash ? (direction ?? undefined) : undefined}
      className={cn("tabular-nums", className)}
    >
      {format(moving ? tweenValue(tween) : value)}
    </span>
  );
}
