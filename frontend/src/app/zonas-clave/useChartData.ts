"use client";

import { useEffect, useState } from "react";

import { api, type OhlcBar, type ZcAnalysis } from "@/lib/api";
import { bestEffort } from "@/lib/bestEffort";
import { SCOPE_PARAMS } from "@/lib/chartMarkers";

import { filterByScope, isIntraday, type Scope } from "./zonas";

export type ChartData =
  | { state: "loading" }
  | { state: "ready"; bars: (OhlcBar | ZcAnalysis["price_history"][number])[] }
  | { state: "empty" };

/**
 * The bars for the open ticker and scope.
 *
 * 1D/1W/1M get real intraday candles from Yahoo; the longer scopes slice the
 * daily history of the stored analysis. The listing leaves that history out, so
 * it is fetched here for the open ticker and handed to `onLoaded`.
 */
export function useChartData(
  ticker: string | null,
  analysis: ZcAnalysis | null,
  scope: Scope,
  onLoaded: (ticker: string, analysis: ZcAnalysis) => void,
): { chart: ChartData; retry: () => void } {
  const [attempt, setAttempt] = useState(0);

  // Each result is stamped with the request it answers, so one that belongs to
  // another ticker, scope or attempt is never drawn.
  const [intraday, setIntraday] = useState<{ key: string; bars: OhlcBar[] } | null>(null);
  const intradayKey = `${ticker}:${scope}:${attempt}`;
  useEffect(() => {
    if (!ticker || !isIntraday(scope)) return;
    let cancelled = false;
    const { period, interval } = SCOPE_PARAMS[scope];
    api.charts
      .priceHistory(ticker, period, interval)
      .catch((e): OhlcBar[] => {
        bestEffort("zonas-clave intraday bars")(e);
        return [];
      })
      .then((bars) => {
        if (!cancelled) setIntraday({ key: intradayKey, bars });
      });
    return () => {
      cancelled = true;
    };
  }, [ticker, scope, intradayKey]);

  const missingId = analysis && analysis.price_history.length === 0 ? analysis.id : null;
  const [checked, setChecked] = useState<string | null>(null);
  const historyKey = `${missingId}:${attempt}`;
  useEffect(() => {
    if (!ticker || missingId === null) return;
    let cancelled = false;
    api.zonasClav
      .analysis(ticker)
      .then((full) => {
        if (!cancelled) onLoaded(ticker, full);
      })
      .catch(bestEffort("zonas-clave price history"))
      .finally(() => {
        if (!cancelled) setChecked(historyKey);
      });
    return () => {
      cancelled = true;
    };
  }, [ticker, missingId, historyKey, onLoaded]);

  const retry = () => setAttempt((n) => n + 1);
  const settled = (bars: Extract<ChartData, { state: "ready" }>["bars"]): ChartData =>
    bars.length > 0 ? { state: "ready", bars } : { state: "empty" };

  if (isIntraday(scope)) {
    return {
      chart: intraday?.key === intradayKey ? settled(intraday.bars) : { state: "loading" },
      retry,
    };
  }
  if (missingId !== null && checked !== historyKey) return { chart: { state: "loading" }, retry };
  return { chart: settled(filterByScope(analysis?.price_history ?? [], scope)), retry };
}
