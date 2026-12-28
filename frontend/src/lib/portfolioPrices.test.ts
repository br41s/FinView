import { describe, expect, it } from "vitest";

import { gotNoPrices, isPartial, pricesNote } from "./portfolioPrices";

const overview = (prices: (number | null)[], prices_as_of: string | null = "2026-12-28") => ({
  positions: prices.map((current_price_eur) => ({ current_price_eur })),
  prices_as_of,
});

describe("pricesNote", () => {
  it("always says which day the prices are from", () => {
    expect(pricesNote("2026-12-22", "loading")).toBe(
      "Precios consultados el 22 dic · actualizando…",
    );
    expect(pricesNote("2026-12-28", "ready")).toBe("Precios consultados el 28 dic");
    expect(pricesNote("2026-12-22", "failed")).toBe(
      "No se pudieron actualizar los precios. Se muestran los del 22 dic.",
    );
  });

  it("with no price at all, only a failure is worth a line", () => {
    expect(pricesNote(null, "loading")).toBeNull();
    expect(pricesNote(null, "ready")).toBeNull();
    expect(pricesNote(null, "failed")).toBe("No se pudieron cargar los precios actuales.");
  });
});

describe("taking the refreshed prices", () => {
  it("asks once more when it brings fewer prices than the screen has", () => {
    expect(isPartial(overview([1, null]), overview([1, 2]))).toBe(true);
    expect(isPartial(overview([1, null]), overview([1, null]))).toBe(false);
    expect(isPartial(overview([1, null]), null)).toBe(false);
  });

  it("a portfolio with no price is a failure, an empty portfolio is not", () => {
    expect(gotNoPrices(overview([null, null], null))).toBe(true);
    expect(gotNoPrices(overview([], null))).toBe(false);
    expect(gotNoPrices(overview([1, null]))).toBe(false);
  });
});
