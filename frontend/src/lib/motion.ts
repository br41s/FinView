/** Pure rules behind the animated figures and lists. */

export interface Tween {
  from: number | null;
  to: number | null;
  /** 0 at the start, 1 when the real figure is on screen. */
  progress: number;
}

const easeOut = (t: number) => 1 - (1 - t) ** 3;

/** The number to show. At the end it is `to` itself, never a rounded neighbour. */
export function tweenValue({ from, to, progress }: Tween): number | null {
  if (progress >= 1 || from === null || to === null) return to;
  return from + (to - from) * easeOut(progress);
}

/**
 * Starts from whatever is on screen. An unknown figure (null) is never animated
 * from or to: totals are fail-closed, and counting up from zero would show one. Nor
 * is a gain that turns into a loss (or back): its colour is already the new one, and
 * the figures on the way would wear it with the old sign.
 */
export function retarget(current: Tween, to: number | null): Tween {
  const from = tweenValue(current);
  const animate = from !== null && to !== null && Number.isFinite(from) && Number.isFinite(to) &&
    from >= 0 === to >= 0;
  return { from, to, progress: animate ? 0 : 1 };
}

/** How far each row has to travel, by key, from its old place to its new one. */
export function rowShifts(
  before: ReadonlyMap<string, number>,
  after: ReadonlyMap<string, number>,
): Map<string, number> {
  const shifts = new Map<string, number>();
  for (const [key, top] of after) {
    const old = before.get(key);
    if (old !== undefined && Math.abs(old - top) >= 1) shifts.set(key, old - top);
  }
  return shifts;
}

export function prefersReducedMotion(): boolean {
  return globalThis.matchMedia?.("(prefers-reduced-motion: reduce)").matches ?? false;
}
