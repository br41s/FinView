import type { ZcAnalysis, ZcPricePoint, ZcTickerSearchResult, ZcWatchlistItem } from "@/lib/api";

// The page's rules, free of React so they can be tested.

export type Scope = "1D" | "1W" | "1M" | "1Y" | "5Y" | "MAX";
export type IntradayScope = "1D" | "1W" | "1M";

export const SCOPES: Scope[] = ["1D", "1W", "1M", "1Y", "5Y", "MAX"];

/** These come from a fresh intraday request, not from the stored daily bars. */
export function isIntraday(scope: Scope): scope is IntradayScope {
  return scope === "1D" || scope === "1W" || scope === "1M";
}

export interface PortfolioSuggestion {
  ticker: string;
  name: string;
  isin: string;
}

export interface SearchMatch {
  ticker: string;
  name: string;
  /** ISIN for a holding, exchange for a Yahoo result. */
  sublabel: string;
}

const ISIN_RE = /^[A-Z]{2}[A-Z0-9]{10}$/;

export function tickerLabel(item: ZcWatchlistItem): string {
  if (ISIN_RE.test(item.ticker)) {
    // ISIN stored instead of a real ticker — derive a short display label from name
    return item.name.trim().split(/\s+/).slice(0, 2).join(" ").substring(0, 14);
  }
  return item.ticker;
}

export function filterByScope(
  history: ZcPricePoint[],
  scope: Exclude<Scope, IntradayScope>,
): ZcPricePoint[] {
  if (history.length === 0 || scope === "MAX") return history;

  // Use the last available bar as reference so weekends/holidays always return data
  const cutoff = new Date(history[history.length - 1].date + "T12:00:00");
  cutoff.setFullYear(cutoff.getFullYear() - (scope === "1Y" ? 1 : 5));
  const cutoffStr = cutoff.toISOString().slice(0, 10);
  const filtered = history.filter((p) => p.date >= cutoffStr);
  return filtered.length >= 2 ? filtered : history.slice(-5);
}

/** Last close against the one before, in points and percent. */
export function lastChange(history: ZcPricePoint[]): { delta: number; pct: number } | null {
  if (history.length < 2) return null;
  const last = history[history.length - 1].close;
  const prev = history[history.length - 2].close;
  return { delta: last - prev, pct: ((last - prev) / prev) * 100 };
}

/**
 * Years of daily bars an analysis holds, or null before its history is loaded.
 * Measured up to when the analysis ran, not to now: a stale analysis does not
 * gain history by ageing.
 */
export function yearsStored(analysis: ZcAnalysis | null): number | null {
  const firstBar = analysis?.price_history[0]?.date;
  if (!analysis || !firstBar) return null;
  return (
    (new Date(analysis.timestamp).getTime() - new Date(firstBar + "T12:00:00").getTime()) /
    (365.25 * 24 * 3600 * 1000)
  );
}

/**
 * The listing by ticker. It comes without price history, so an analysis already
 * in memory with its bars is kept while the listing still names the same one.
 */
export function mergeAnalyses(
  current: Record<string, ZcAnalysis>,
  listing: ZcAnalysis[],
  watchlist: ZcWatchlistItem[],
): Record<string, ZcAnalysis> {
  const tickerById = new Map(watchlist.map((w) => [w.id, w.ticker]));
  const merged: Record<string, ZcAnalysis> = {};
  for (const a of listing) {
    const ticker = tickerById.get(a.watchlist_item_id);
    if (ticker) merged[ticker] = current[ticker]?.id === a.id ? current[ticker] : a;
  }
  return merged;
}

/**
 * Portfolio holdings match at once, without a request; Yahoo results fill in
 * the rest. Deduplicated by ticker, holdings first, nothing already followed.
 */
export function mergeMatches(
  query: string,
  suggestions: PortfolioSuggestion[],
  remote: ZcTickerSearchResult[],
  watchlist: ZcWatchlistItem[],
): SearchMatch[] {
  const q = query.trim().toUpperCase();
  if (!q) return [];
  const seen = new Set(watchlist.map((w) => w.ticker.toUpperCase()));
  const matches: SearchMatch[] = [];
  const add = (ticker: string, name: string, sublabel: string) => {
    if (seen.has(ticker)) return;
    seen.add(ticker);
    matches.push({ ticker, name, sublabel });
  };
  for (const s of suggestions) {
    if ([s.ticker, s.name, s.isin].some((text) => text.toUpperCase().includes(q)))
      add(s.ticker, s.name, s.isin);
  }
  for (const r of remote) add(r.ticker.toUpperCase(), r.name, r.exchange);
  return matches.slice(0, 8);
}
