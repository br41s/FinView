import { describe, expect, it } from "vitest";

import { nextSort, visiblePositions, type SortablePosition } from "./positionsView";

const row = (over: Partial<SortablePosition>): SortablePosition => ({
  isin: "ZZ0000000001",
  ticker: "AAA",
  name: "Empresa",
  broker: "ING",
  quantity: 1,
  avg_cost_eur: 1,
  current_price_eur: 1,
  market_value_eur: 1,
  unrealized_pl_eur: 1,
  weight_pct: 1,
  ...over,
});

const tef = row({ ticker: "TEF.MC", name: "Telefónica", market_value_eur: 50, unrealized_pl_eur: -5 });
const ko = row({ ticker: "KO", name: "Coca-Cola", broker: "DEGIRO", market_value_eur: 200 });
const bond = row({ ticker: null, name: "Bono", isin: "ZZ0000000009", market_value_eur: null });
const all = [tef, bond, ko];

describe("visiblePositions", () => {
  it("keeps the server's order when nothing is asked", () => {
    expect(visiblePositions(all, "  ", null)).toEqual(all);
  });

  it("searches name, ticker, ISIN and broker, ignoring case and accents", () => {
    expect(visiblePositions(all, "telefonica", null)).toEqual([tef]);
    expect(visiblePositions(all, "ko", null)).toEqual([ko]);
    expect(visiblePositions(all, "zz0000000009", null)).toEqual([bond]);
    expect(visiblePositions(all, "coca degiro", null)).toEqual([ko]);
    expect(visiblePositions(all, "coca ing", null)).toEqual([]);
  });

  it("puts unknown values last in both directions", () => {
    expect(visiblePositions(all, "", { key: "value", dir: "desc" })).toEqual([ko, tef, bond]);
    expect(visiblePositions(all, "", { key: "value", dir: "asc" })).toEqual([tef, ko, bond]);
  });

  it("sorts by the label shown: the ticker, or the name without one", () => {
    expect(visiblePositions(all, "", { key: "name", dir: "asc" })).toEqual([bond, ko, tef]);
  });

  it("does not reorder the array it was given", () => {
    const input = [...all];
    visiblePositions(input, "", { key: "value", dir: "desc" });
    expect(input).toEqual(all);
  });
});

describe("nextSort", () => {
  it("starts numbers from the largest and names from A, then flips", () => {
    expect(nextSort(null, "value")).toEqual({ key: "value", dir: "desc" });
    expect(nextSort({ key: "value", dir: "desc" }, "value")).toEqual({ key: "value", dir: "asc" });
    expect(nextSort({ key: "value", dir: "desc" }, "name")).toEqual({ key: "name", dir: "asc" });
  });
});
