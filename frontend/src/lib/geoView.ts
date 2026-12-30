import type { GeoSignal } from "./geo";

/**
 * The signal the map should be flown to, or null for the default view. The map moves only
 * when this changes: a poll that brings the same signals must leave the user's view alone.
 */
export function flyTargetId(
  selectedId: string | null,
  signals: readonly Pick<GeoSignal, "id">[],
): string | null {
  return selectedId !== null && signals.some((s) => s.id === selectedId) ? selectedId : null;
}
