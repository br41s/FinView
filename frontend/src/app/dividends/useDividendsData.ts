"use client";

import { useEffect, useState } from "react";

interface Settled<T> {
  load: () => Promise<T>;
  attempt: number;
  data: T | null;
  failed: boolean;
}

/** One request, repeated when *load* changes. The previous answer stays while the next one
 *  is on its way (`loading`), so changing a filter does not blank the page. */
export function useDividendsData<T>(load: () => Promise<T>) {
  const [attempt, setAttempt] = useState(0);
  const [settled, setSettled] = useState<Settled<T> | null>(null);
  useEffect(() => {
    let cancelled = false;
    load()
      .then((data) => !cancelled && setSettled({ load, attempt, data, failed: false }))
      .catch((e) => {
        console.error("Failed to load the dividends page data:", e);
        if (!cancelled) setSettled({ load, attempt, data: null, failed: true });
      });
    return () => {
      cancelled = true;
    };
  }, [load, attempt]);
  return {
    data: settled?.data ?? null,
    failed: settled?.failed ?? false,
    loading: settled === null || settled.load !== load || settled.attempt !== attempt,
    retry: () => setAttempt((n) => n + 1),
  };
}
