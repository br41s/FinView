"use client";

import { useCallback, useEffect, useState } from "react";
import { toast } from "sonner";

import {
  api,
  type ZcAnalysis,
  type ZcCalibration,
  type ZcWatchlistItem,
} from "@/lib/api";
import { bestEffort } from "@/lib/bestEffort";

import { mergeAnalyses, type PortfolioSuggestion } from "./zonas";

function toastError(fallback: string) {
  return (e: unknown) => {
    console.error(fallback, e);
    toast.error(e instanceof Error ? e.message : fallback);
  };
}

const without = <T,>(set: Set<T>, value: T) => {
  const next = new Set(set);
  next.delete(value);
  return next;
};

/**
 * The page's server data: the followed tickers, their analyses, what is being
 * recalculated, the scheduler and the portfolio's suggestions, with every
 * mutation. Which ticker is open lives here too, because the first load, adding
 * and removing all move it.
 */
export function useZonasClave() {
  const [watchlist, setWatchlist] = useState<ZcWatchlistItem[]>([]);
  const [analyses, setAnalyses] = useState<Record<string, ZcAnalysis>>({});
  const [selectedTicker, setSelectedTicker] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [retryKey, setRetryKey] = useState(0);
  const [analyzing, setAnalyzing] = useState<Set<string>>(new Set());
  const [schedulerRunning, setSchedulerRunning] = useState(false);
  const [externalScheduler, setExternalScheduler] = useState(false);
  const [calibration, setCalibration] = useState<ZcCalibration | null>(null);
  const [suggestions, setSuggestions] = useState<PortfolioSuggestion[]>([]);

  // U1: load portfolio tickers for quick-add suggestions (non-blocking)
  useEffect(() => {
    api.portfolio
      .positions(true)
      .then((pos) => {
        const held = pos as { ticker: string | null; isin: string; name: string }[];
        setSuggestions(
          held.flatMap((p) =>
            p.ticker ? [{ ticker: p.ticker.toUpperCase(), name: p.name, isin: p.isin }] : [],
          ),
        );
      })
      .catch(bestEffort("portfolio tickers for autocomplete"));
  }, []);

  // The alert gate's calibration: enrichment, the page works without it.
  useEffect(() => {
    api.zonasClav
      .calibration()
      .then(setCalibration)
      .catch(bestEffort("zonas calibration"));
  }, []);

  // Initial load
  useEffect(() => {
    Promise.all([
      api.zonasClav.watchlist(),
      api.zonasClav.allAnalyses(),
      api.zonasClav.schedulerStatus(),
    ])
      .then(([wl, listing, status]) => {
        setWatchlist(wl);
        setAnalyses((prev) => mergeAnalyses(prev, listing, wl));
        setSchedulerRunning(status.running);
        setExternalScheduler(status.external_scheduler);
        // N5: auto-select from URL param (?ticker=X), fallback to first item
        const params = new URLSearchParams(window.location.search);
        const urlTicker = params.get("ticker")?.toUpperCase();
        const match = urlTicker ? wl.find((w) => w.ticker.toUpperCase() === urlTicker) : null;
        const fallback = wl[0]?.ticker ?? null;
        // A dashboard watchlist row sends `add=1`: follow the ticker if it is not
        // yet. Dropped from the URL first, so a reload does not add it again after
        // the user removes it.
        const follow = urlTicker && params.get("add") === "1" ? urlTicker : null;
        if (follow) {
          params.delete("add");
          window.history.replaceState(null, "", `${window.location.pathname}?${params}`);
        }
        if (!follow || match) {
          setSelectedTicker((prev) => prev ?? match?.ticker ?? fallback);
          return;
        }
        // Open it before the request ends: the backend answers once it has
        // analysed the ticker, and until then the page says "Analizando".
        setSelectedTicker(follow);
        api.zonasClav
          .addTicker(follow)
          .then((item) =>
            setWatchlist((prev) => (prev.some((w) => w.id === item.id) ? prev : [...prev, item])),
          )
          .catch((e) => {
            toastError(`No se pudo añadir ${follow}`)(e);
            setSelectedTicker((prev) => (prev === follow ? fallback : prev));
          });
      })
      .catch((e) => {
        console.error("Failed to load Zonas Clave:", e);
        setError("No se pudieron cargar las zonas clave.");
      })
      .finally(() => setLoading(false));
  }, [retryKey]);

  // Auto-poll every 3s when selected ticker has no analysis (e.g. just added)
  // The poll matches on the selected item's id rather than reading `watchlist`, so a
  // watchlist edit elsewhere does not restart the interval. (user, ticker) is unique
  // and every setter that changes this id sets `selectedTicker` in the same batch.
  const hasAnalysis = selectedTicker != null && !!analyses[selectedTicker];
  const selectedItemId = watchlist.find((w) => w.ticker === selectedTicker)?.id;
  useEffect(() => {
    if (!selectedTicker || hasAnalysis) return;
    const interval = setInterval(async () => {
      try {
        const listing = await api.zonasClav.allAnalyses();
        const a = listing.find((x) => x.watchlist_item_id === selectedItemId);
        if (a) setAnalyses((prev) => ({ ...prev, [selectedTicker]: a }));
      } catch (e) {
        // The backend may not have the result yet; the next tick retries.
        bestEffort("zonas-clave analysis poll")(e);
      }
    }, 3000);
    return () => clearInterval(interval);
  }, [selectedTicker, selectedItemId, hasAnalysis]);

  const storeAnalysis = useCallback(
    (ticker: string, analysis: ZcAnalysis) =>
      setAnalyses((prev) => ({ ...prev, [ticker]: analysis })),
    [],
  );

  const markAnalyzing = useCallback(
    (ticker: string) => setAnalyzing((prev) => new Set(prev).add(ticker)),
    [],
  );

  // The request and its bookkeeping. The caller marks the ticker busy first:
  // handlers do it inline, the 5Y/MAX auto-refresh does it during render.
  const runAnalysis = useCallback(
    (ticker: string) =>
      api.zonasClav
        .triggerAnalysis(ticker)
        .then((result) => storeAnalysis(ticker, result))
        .catch(toastError(`No se pudo analizar ${ticker}`))
        .finally(() => setAnalyzing((prev) => without(prev, ticker))),
    [storeAnalysis],
  );

  function refresh(ticker: string) {
    markAnalyzing(ticker);
    return runAnalysis(ticker);
  }

  async function refreshAll() {
    const tickers = watchlist.map((w) => w.ticker);
    setAnalyzing(new Set(tickers));
    try {
      const result = await api.zonasClav.triggerAll();
      const attempts = result.status === "started" ? 10 : 1;
      for (let i = 0; i < attempts; i++) {
        if (result.status === "started") {
          await new Promise((resolve) => setTimeout(resolve, 2000));
        }
        const listing = await api.zonasClav.allAnalyses();
        setAnalyses((prev) => mergeAnalyses(prev, listing, watchlist));
        const analyzed = mergeAnalyses({}, listing, watchlist);
        if (tickers.every((t) => analyzed[t])) break;
      }
    } catch (e) {
      toastError("No se pudieron actualizar los análisis")(e);
    } finally {
      setAnalyzing(new Set());
    }
  }

  async function remove(item: ZcWatchlistItem) {
    try {
      await api.zonasClav.removeTicker(item.id);
    } catch (e) {
      toastError(`No se pudo eliminar ${item.ticker}`)(e);
      return;
    }
    const remaining = watchlist.filter((w) => w.id !== item.id);
    setWatchlist((prev) => prev.filter((w) => w.id !== item.id));
    setAnalyses((prev) => {
      const next = { ...prev };
      delete next[item.ticker];
      return next;
    });
    if (selectedTicker === item.ticker) setSelectedTicker(remaining[0]?.ticker ?? null);
  }

  /** Follow a ticker, or just open it when it is already on the list. */
  async function add(rawTicker: string, name = "") {
    const ticker = rawTicker.trim().toUpperCase();
    if (!ticker) return;
    const existing = watchlist.find((w) => w.ticker.toUpperCase() === ticker);
    if (existing) {
      setSelectedTicker(existing.ticker);
      return;
    }
    try {
      const item = await api.zonasClav.addTicker(ticker, name);
      setWatchlist((prev) => [...prev, item]);
      setSelectedTicker(item.ticker);
    } catch (e) {
      toastError(`No se pudo añadir ${ticker}`)(e);
    }
  }

  async function toggleScheduler() {
    try {
      if (schedulerRunning) await api.zonasClav.stopScheduler();
      else await api.zonasClav.startScheduler();
      setSchedulerRunning(!schedulerRunning);
    } catch (e) {
      toastError("No se pudo cambiar la actualización automática")(e);
    }
  }

  return {
    watchlist,
    analyses,
    selectedTicker,
    select: setSelectedTicker,
    loading,
    error,
    retry: () => {
      setError(null);
      setLoading(true);
      setRetryKey((k) => k + 1);
    },
    analyzing,
    schedulerRunning,
    externalScheduler,
    calibration,
    suggestions,
    storeAnalysis,
    markAnalyzing,
    runAnalysis,
    refresh,
    refreshAll,
    remove,
    add,
    toggleScheduler,
  };
}
