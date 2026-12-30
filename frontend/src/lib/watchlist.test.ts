import { describe, expect, it } from "vitest";

import {
  changeClass,
  laggingDate,
  parseTickers,
  quotesStatus,
  sortWatchRows,
  sparkPoints,
  technicalHref,
} from "./watchlist";

describe("parseTickers", () => {
  it("splits on commas, semicolons, whitespace and newlines", () => {
    expect(parseTickers("aapl, msft\nSAN.MC  aapl")).toEqual([
      "AAPL",
      "MSFT",
      "SAN.MC",
    ]);
    expect(parseTickers("aapl;msft\tgoog,amzn")).toEqual([
      "AAPL",
      "MSFT",
      "GOOG",
      "AMZN",
    ]);
  });

  it("trims, uppercases and drops empties", () => {
    expect(parseTickers("  aapl , ,  msft  ")).toEqual(["AAPL", "MSFT"]);
  });

  it("dedupes keeping the first occurrence", () => {
    expect(parseTickers("MSFT, aapl, msft, AAPL")).toEqual(["MSFT", "AAPL"]);
  });

  it("returns an empty list for empty input", () => {
    expect(parseTickers("")).toEqual([]);
    expect(parseTickers("   \n\t ")).toEqual([]);
  });
});

describe("sparkPoints", () => {
  it("returns two points evenly spaced across width", () => {
    expect(sparkPoints([1, 2], 96, 32, 2)).toBe("2.0,30.0 94.0,2.0");
  });

  it("puts the max at the top (small y) and min at the bottom", () => {
    const pts = sparkPoints([3, 1, 4], 100, 30, 0).split(" ");
    expect(pts).toHaveLength(3);
    const ys = pts.map((p) => Number(p.split(",")[1]));
    expect(ys[0]).toBeCloseTo((4 - 3) / 3 * 30, 1);
    expect(ys[1]).toBeCloseTo(30, 1);
    expect(ys[2]).toBeCloseTo(0, 1);
  });

  it("renders a flat series as a horizontal line at height/2", () => {
    expect(sparkPoints([5, 5, 5], 10, 20, 2)).toBe(
      "2.0,10.0 5.0,10.0 8.0,10.0",
    );
  });

  it("returns an empty string for fewer than 2 values", () => {
    expect(sparkPoints([], 96, 32)).toBe("");
    expect(sparkPoints([1], 96, 32)).toBe("");
  });
});

describe("changeClass", () => {
  it("uses plColor for numbers", () => {
    expect(changeClass(1.2)).toBe("text-(--fv-success)");
    expect(changeClass(-0.45)).toBe("text-(--fv-danger)");
    expect(changeClass(0)).toBe("text-muted-foreground");
  });

  it("returns muted for null", () => {
    expect(changeClass(null)).toBe("text-muted-foreground");
  });
});

describe("sortWatchRows", () => {
  const rows = [
    { ticker: "SAN.MC", name: "Banco Santander" },
    { ticker: "AAPL", name: "Apple Inc." },
    { ticker: "T", name: "" },
    { ticker: "ITX.MC", name: "Inditex" },
  ];
  const change: Record<string, number | null> = {
    "SAN.MC": -2.2, AAPL: 1.5, T: null, "ITX.MC": 0.4,
  };
  const changeOf = (r: { ticker: string }) => change[r.ticker];
  const tickers = (rs: { ticker: string }[]) => rs.map((r) => r.ticker);

  it("keeps the added order and the same array for 'added'", () => {
    expect(sortWatchRows(rows, changeOf, "added")).toBe(rows);
  });

  it("sorts by name, falling back to the ticker, accent-aware", () => {
    expect(tickers(sortWatchRows(rows, changeOf, "name"))).toEqual([
      "AAPL", "SAN.MC", "ITX.MC", "T",
    ]);
  });

  it("puts the biggest rise first for 'gainers', nulls last", () => {
    expect(tickers(sortWatchRows(rows, changeOf, "gainers"))).toEqual([
      "AAPL", "ITX.MC", "SAN.MC", "T",
    ]);
  });

  it("puts the biggest fall first for 'losers', nulls still last", () => {
    expect(tickers(sortWatchRows(rows, changeOf, "losers"))).toEqual([
      "SAN.MC", "ITX.MC", "AAPL", "T",
    ]);
  });

  it("does not mutate its input", () => {
    const copy = [...rows];
    sortWatchRows(rows, changeOf, "losers");
    expect(rows).toEqual(copy);
  });
});

describe("quotesStatus", () => {
  const now = new Date(2026, 11, 28, 16, 30);
  const at = (d: Date) => ({ as_of: d.toISOString() });

  it("dates the newest price and says when newer ones are coming", () => {
    const rows = [at(new Date(2026, 11, 28, 9, 5)), at(new Date(2026, 11, 28, 16, 15))];
    expect(quotesStatus(rows, false, now)).toBe("Precios consultados a las 16:15");
    expect(quotesStatus(rows, true, now)).toBe(
      "Precios consultados a las 16:15 · actualizando…",
    );
  });

  it("adds the day when the prices are not from today", () => {
    expect(quotesStatus([at(new Date(2026, 11, 22, 16, 15))], true, now)).toBe(
      "Precios consultados el 22 dic a las 16:15 · actualizando…",
    );
  });

  it("says it is loading only while it is", () => {
    expect(quotesStatus([{ as_of: null }], true, now)).toBe("Cargando precios…");
    expect(quotesStatus([], false, now)).toBe("");
  });
});

describe("laggingDate", () => {
  const fresh = { as_of: new Date(2026, 11, 28, 16, 15).toISOString() };
  const old = { as_of: new Date(2026, 11, 22, 16, 15).toISOString() };

  it("dates only the price that stopped updating", () => {
    expect(laggingDate(old, [fresh, old])).toBe("22 dic");
    expect(laggingDate(fresh, [fresh, old])).toBeNull();
  });

  it("is null when the whole list is equally old or there is no price", () => {
    expect(laggingDate(old, [old, old])).toBeNull();
    expect(laggingDate({ as_of: null }, [fresh])).toBeNull();
    expect(laggingDate(undefined, [fresh])).toBeNull();
  });
});

describe("technicalHref", () => {
  it("survives the characters Yahoo puts in a symbol", () => {
    for (const ticker of ["SAN.MC", "^GSPC", "EURUSD=X", "BT-A.L"]) {
      const { pathname, searchParams } = new URL(technicalHref(ticker), "http://x");
      expect(pathname).toBe("/zonas-clave");
      expect(searchParams.get("ticker")).toBe(ticker);
      expect(searchParams.get("add")).toBe("1");
    }
  });
});
