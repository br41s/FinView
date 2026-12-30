"use client";

import { useCallback, useSyncExternalStore } from "react";

/** Tailwind's `sm`: where the phone lists give way to the tables. */
export const SM_UP = "(min-width: 40rem)";

/**
 * Whether a media query matches. For mounting something heavy in only one of two
 * layouts that CSS shows and hides: `hidden` still mounts, and still fetches.
 * False on the server and while hydrating.
 */
export function useMediaQuery(query: string): boolean {
  const subscribe = useCallback(
    (onChange: () => void) => {
      const media = window.matchMedia(query);
      media.addEventListener("change", onChange);
      return () => media.removeEventListener("change", onChange);
    },
    [query],
  );
  return useSyncExternalStore(
    subscribe,
    () => window.matchMedia(query).matches,
    () => false,
  );
}
