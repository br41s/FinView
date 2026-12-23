"use client";

import { useEffect, useState } from "react";

import { api, type ZcWatchlistItem } from "@/lib/api";
import { bestEffort } from "@/lib/bestEffort";

type OptionsWatchlist = { id: number; ticker: string }[];
const byTicker = (wl: OptionsWatchlist) => new Map(wl.map((w) => [w.ticker, w.id]));

/** Which tickers the options monitor also follows, and the toggle for it. */
export function useOptionsLens() {
  // ticker → options watchlist id
  const [optionsMap, setOptionsMap] = useState<Map<string, number>>(new Map());
  const [busy, setBusy] = useState<Set<string>>(new Set());

  useEffect(() => {
    (api.options.watchlist() as Promise<OptionsWatchlist>)
      .then((wl) => setOptionsMap(byTicker(wl)))
      .catch(bestEffort("options lens map for the row toggles"));
  }, []);

  async function toggle(item: ZcWatchlistItem) {
    if (busy.has(item.ticker)) return;
    setBusy((prev) => new Set(prev).add(item.ticker));
    try {
      const id = optionsMap.get(item.ticker);
      if (id != null) {
        await api.options.removeFromWatchlist(id);
      } else {
        await api.options.addToWatchlist(item.ticker, item.name ?? "");
      }
      setOptionsMap(byTicker((await api.options.watchlist()) as OptionsWatchlist));
    } catch (e) {
      console.error("options lens toggle:", e);
    } finally {
      setBusy((prev) => {
        const next = new Set(prev);
        next.delete(item.ticker);
        return next;
      });
    }
  }

  return { optionsMap, busy, toggle };
}
