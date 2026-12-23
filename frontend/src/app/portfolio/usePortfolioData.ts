"use client";

import { useCallback, useEffect, useState } from "react";

import { api } from "@/lib/api";

import type { Position, PriceState, Summary } from "./types";

/**
 * The page's primary load, lifted out of PortfolioContent.
 *
 * Two phases: positions + summary without live prices first (must succeed,
 * or the page shows ErrorState), then the same two endpoints with prices
 * (best-effort: a failure leaves the prices as "—" and `priceState` "failed",
 * and `retryPrices` runs only that phase again).
 * `retry` re-runs both phases from scratch.
 */
export interface PortfolioData {
  positions: Position[];
  summary: Summary | null;
  loading: boolean;
  error: string | null;
  priceState: PriceState;
  retry: () => void;
  retryPrices: () => void;
}

export function usePortfolioData(): PortfolioData {
  const [positions, setPositions] = useState<Position[]>([]);
  const [summary, setSummary] = useState<Summary | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [retryKey, setRetryKey] = useState(0);
  const [priceState, setPriceState] = useState<PriceState>("loading");

  const loadPrices = useCallback(async () => {
    try {
      const [posWithPrices, sumWithPrices] = await Promise.all([
        api.portfolio.positions() as Promise<Position[]>,
        api.portfolio.summary() as Promise<Summary>,
      ]);
      setPositions(posWithPrices);
      setSummary(sumWithPrices);
      setPriceState("ready");
    } catch (e) {
      console.error("Failed to load live prices:", e);
      setPriceState("failed");
    }
  }, []);

  useEffect(() => {
    async function load() {
      try {
        const [pos, sum] = await Promise.all([
          api.portfolio.positions(true) as Promise<Position[]>,
          api.portfolio.summary(true) as Promise<Summary>,
        ]);
        setPositions(pos);
        setSummary(sum);
        setLoading(false);
      } catch (e) {
        console.error("Failed to load portfolio:", e);
        setError("No se pudieron cargar los datos de la cartera. Comprueba tu conexión e inténtalo de nuevo.");
        setLoading(false);
        return;
      }
      await loadPrices();
    }
    load();
  }, [retryKey, loadPrices]);

  return {
    positions,
    summary,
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
      void loadPrices();
    },
  };
}
