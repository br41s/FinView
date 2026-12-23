import { describe, expect, it } from "vitest";

import type { ZcAnalysis, ZcPricePoint, ZcWatchlistItem } from "@/lib/api";

import {
  filterByScope,
  lastChange,
  mergeAnalyses,
  mergeMatches,
  tickerLabel,
  yearsStored,
} from "./zonas";

const bar = (date: string, close = 10): ZcPricePoint => ({ date, close, volume: 1 });
const item = (id: number, ticker: string, name = ticker): ZcWatchlistItem => ({
  id,
  ticker,
  name,
  added_at: "2026-01-01T00:00:00",
});
const analysis = (id: number, itemId: number, history: ZcPricePoint[] = []): ZcAnalysis => ({
  id,
  watchlist_item_id: itemId,
  timestamp: "2026-06-01T12:00:00",
  zones: [],
  trend_bias_bullish_pct: null,
  trend_bias_bearish_pct: null,
  rsi: null,
  macd_signal: null,
  macd_histogram: null,
  current_price: null,
  price_history: history,
});

describe("filterByScope", () => {
  const history = ["2015-01-05", "2022-01-05", "2025-08-01", "2026-05-29"].map((d) => bar(d));

  it("counts back from the last bar, not from today", () => {
    expect(filterByScope(history, "1Y").map((b) => b.date)).toEqual(["2025-08-01", "2026-05-29"]);
    expect(filterByScope(history, "5Y")).toHaveLength(3);
    expect(filterByScope(history, "MAX")).toHaveLength(4);
  });

  it("falls back to the last bars when the window holds fewer than two", () => {
    expect(filterByScope([bar("2010-01-01"), bar("2026-01-01")], "1Y")).toHaveLength(2);
  });
});

describe("lastChange", () => {
  it("compares the last two closes, and needs two", () => {
    expect(lastChange([bar("a", 100), bar("b", 110)])).toEqual({ delta: 10, pct: 10 });
    expect(lastChange([bar("a")])).toBeNull();
  });
});

describe("yearsStored", () => {
  it("is unknown until the history is loaded", () => {
    expect(yearsStored(null)).toBeNull();
    expect(yearsStored(analysis(1, 1))).toBeNull();
    expect(yearsStored(analysis(1, 1, [bar("2024-06-01")]))).toBeCloseTo(2, 1);
  });
});

describe("mergeAnalyses", () => {
  const watchlist = [item(1, "KO"), item(2, "TEF.MC")];

  it("keeps the loaded history while the analysis is the same one", () => {
    const loaded = analysis(7, 1, [bar("2026-01-01")]);
    expect(mergeAnalyses({ KO: loaded }, [analysis(7, 1)], watchlist).KO).toBe(loaded);
  });

  it("takes a newer analysis and drops tickers no longer listed", () => {
    const merged = mergeAnalyses(
      { KO: analysis(7, 1, [bar("2026-01-01")]), OLD: analysis(3, 9) },
      [analysis(8, 1), analysis(9, 2), analysis(10, 99)],
      watchlist,
    );
    expect(Object.keys(merged)).toEqual(["KO", "TEF.MC"]);
    expect(merged.KO.id).toBe(8);
  });
});

describe("mergeMatches", () => {
  const holdings = [{ ticker: "KO", name: "Coca-Cola", isin: "US1912161007" }];
  const remote = [
    { ticker: "ko", name: "Coca-Cola Co", exchange: "NYQ" },
    { ticker: "CCEP", name: "Coca-Cola Europacific", exchange: "NMS" },
  ];

  it("lists holdings first and each ticker once", () => {
    expect(mergeMatches("coca", holdings, remote, []).map((m) => [m.ticker, m.sublabel])).toEqual([
      ["KO", "US1912161007"],
      ["CCEP", "NMS"],
    ]);
  });

  it("leaves out what is already followed, and everything without a query", () => {
    expect(mergeMatches("coca", holdings, remote, [item(1, "KO")])).toHaveLength(1);
    expect(mergeMatches("  ", holdings, remote, [])).toEqual([]);
  });
});

describe("tickerLabel", () => {
  it("shows a short name when only the ISIN is known", () => {
    expect(tickerLabel(item(1, "KO"))).toBe("KO");
    expect(tickerLabel(item(1, "ES0178430E18", "Telefónica S.A. Ord"))).toBe("Telefónica S.A");
  });
});
