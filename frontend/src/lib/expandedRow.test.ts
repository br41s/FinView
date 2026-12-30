import { describe, expect, it } from "vitest";

import { expandedRowId } from "./expandedRow";

const rows = [
  { id: 1, ticker: "AAPL" },
  { id: 2, ticker: "ko" },
  { id: 3, ticker: "AAPL" },
];

describe("expandedRowId", () => {
  it("opens nothing without a ticker or without a match", () => {
    expect(expandedRowId(rows, null, 1)).toBeNull();
    expect(expandedRowId(rows, "MSFT", 1)).toBeNull();
  });

  it("opens only the clicked row among several of the same ticker", () => {
    expect(expandedRowId(rows, "AAPL", 3)).toBe(3);
  });

  it("falls back to the first match when the click was on another ticker or elsewhere", () => {
    expect(expandedRowId(rows, "AAPL", 2)).toBe(1);
    expect(expandedRowId(rows, "AAPL", null)).toBe(1);
  });

  it("ignores case", () => {
    expect(expandedRowId(rows, "KO", null)).toBe(2);
  });
});
