"use client";

import { useCallback, useEffect, useRef, useState } from "react";

import { api } from "@/lib/api";
import { gotNoPrices, isPartial } from "@/lib/portfolioPrices";

import type { Overview, Position, PriceState, Summary } from "./types";

/**
 * The page's primary load, lifted out of PortfolioContent.
 *
 * Two phases: positions and totals with the last known prices, which never wait for the
 * quotes source (must succeed, or the page shows ErrorState), then the same with today's
 * prices (best-effort: a failure keeps what is on screen, with its day, sets
 * `priceState` "failed", and `retryPrices` runs only that phase again).
 * `retry` re-runs both phases from scratch.
 */
export interface PortfolioData {
  positions: Position[];
  summary: Summary | null;
  /** Day the prices on screen are from (YYYY-MM-DD). */
  pricesAsOf: string | null;
  loading: boolean;
  error: string | null;
  priceState: PriceState;
  retry: () => void;
  retryPrices: () => void;
}

export function usePortfolioData(): PortfolioData {
  const [shown, setShown] = useState<Overview | null>(null);
  const shownRef = useRef<Overview | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [retryKey, setRetryKey] = useState(0);
  const [priceState, setPriceState] = useState<PriceState>("loading");

  const show = useCallback((overview: Overview) => {
    shownRef.current = overview;
    setShown(overview);
  }, []);

  const refreshPrices = useCallback(async () => {
    try {
      let fresh = await api.portfolio.overview();
      if (isPartial(fresh, shownRef.current)) fresh = await api.portfolio.overview();
      if (gotNoPrices(fresh)) {
        setPriceState("failed");
        return;
      }
      show(fresh);
      setPriceState("ready");
    } catch (e) {
      console.error("Failed to refresh prices:", e);
      setPriceState("failed");
    }
  }, [show]);

  useEffect(() => {
    async function load() {
      try {
        show(await api.portfolio.overview({ stored: true }));
        setLoading(false);
      } catch (e) {
        console.error("Failed to load portfolio:", e);
        setError("No se pudieron cargar los datos de la cartera. Comprueba tu conexión e inténtalo de nuevo.");
        setLoading(false);
        return;
      }
      await refreshPrices();
    }
    load();
  }, [retryKey, show, refreshPrices]);

  return {
    positions: shown?.positions ?? NO_POSITIONS,
    summary: shown?.summary ?? null,
    pricesAsOf: shown?.prices_as_of ?? null,
    loading,
    error,
    priceState,
    retry: () => {
      setError(null);
      setLoading(true);
      setPriceState("loading");
      setRetryKey((k) => k + 1);
    },
    retryPrices: () => {
      setPriceState("loading");
      void refreshPrices();
    },
  };
}

const NO_POSITIONS: Position[] = [];
