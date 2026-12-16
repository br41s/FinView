import { describe, expect, it } from "vitest";

import { changeClass, parseTickers, sparkPoints } from "./watchlist";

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
    expect(changeClass(1.2)).toBe("text-green-400");
    expect(changeClass(-0.45)).toBe("text-red-400");
    expect(changeClass(0)).toBe("text-neutral-400");
  });

  it("returns muted for null", () => {
    expect(changeClass(null)).toBe("text-muted-foreground");
  });
});
