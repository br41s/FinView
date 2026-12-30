import { useEffect, useState } from "react";

/** Matches --fv-dur-collapse in globals.css. */
export const COLLAPSE_MS = 240;

/**
 * Keeps something mounted while it animates out. A timer, not `animationend`: that
 * event never fires for an element hidden by a breakpoint, and it would stay forever.
 */
export function usePresence(open: boolean, ms = COLLAPSE_MS): boolean {
  const [present, setPresent] = useState(open);
  if (open && !present) setPresent(true);
  useEffect(() => {
    if (open || !present) return;
    const timer = setTimeout(() => setPresent(false), ms);
    return () => clearTimeout(timer);
  }, [open, present, ms]);
  return open || present;
}
