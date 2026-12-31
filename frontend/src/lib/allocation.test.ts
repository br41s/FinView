import { describe, expect, it } from "vitest";

import { type AllocationRow, allocate, countryName } from "./allocation";

const row = (isin: string, broker: string, value_eur: number | null, extra: Partial<AllocationRow> = {}): AllocationRow => ({
  isin, name: `Name ${isin}`, kind: "stock", country: isin.slice(0, 2), currency: "EUR", broker, value_eur, cost_eur: 10, ...extra,
});

describe("allocation", () => {
  const rows = [row("ES1", "TR", 100), row("ES1", "IBKR", 50), row("US1", "IBKR", 200, { currency: "USD", kind: "etf" }), row("FR1", "TR", null)];

  it("adds one share held at two brokers, and names what has no price", () => {
    const { groups, missing } = allocate(rows, "isin", "value_eur");
    expect(groups.map((g) => [g.label, g.value])).toEqual([["Name US1", 200], ["Name ES1", 150]]);
    expect(missing).toEqual(["Name FR1"]);
  });

  it("groups by everything else", () => {
    const by = (b: Parameters<typeof allocate>[1]) => allocate(rows, b, "value_eur").groups.map((g) => [g.label, g.value]);
    expect(by("broker")).toEqual([["IBKR", 250], ["TR", 100]]);
    expect(by("country")).toEqual([["Estados Unidos", 200], ["España", 150]]);
    expect(by("kind")).toEqual([["ETF", 200], ["Acciones", 150]]);
    expect(by("currency")).toEqual([["USD", 200], ["EUR", 150]]);
    expect(allocate(rows, "isin", "cost_eur").missing).toEqual([]);
  });

  it("folds the tail without losing any of it", () => {
    const many = Array.from({ length: 6 }, (_, i) => row(`ES${i}`, "TR", 10 - i));
    const { groups } = allocate(many, "isin", "value_eur", 3);
    expect(groups).toHaveLength(4);
    expect(groups[3]).toMatchObject({ label: "Otros 3", value: 18 });
  });

  it("leaves a code that is no country as it is", () => {
    expect(countryName("1")).toBe("1");
    expect(countryName("XS")).toBe("XS");
  });
});
