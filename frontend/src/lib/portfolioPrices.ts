/** What Cartera says about its prices, and when it takes the refreshed ones. */

/** Refreshed prices arrive after the stored ones, or not at all. */
export type PriceState = "loading" | "ready" | "failed";

interface Overview {
  positions: { current_price_eur: number | null }[];
  /** Day the prices are from (YYYY-MM-DD); null when nothing has a price. */
  prices_as_of: string | null;
}

function priced(o: Overview): number {
  return o.positions.filter((p) => p.current_price_eur != null).length;
}

/** The refresh has fewer prices than what is on screen: the server ran out of time
 *  before asking for all of them, and a second call carries on from there. */
export function isPartial(refreshed: Overview, shown: Overview | null): boolean {
  return shown !== null && priced(refreshed) < priced(shown);
}

/** Holdings and not one price: the quotes source did not answer, so what is on screen
 *  (the last known prices, with their day) is better than a page of dashes. */
export function gotNoPrices(refreshed: Overview): boolean {
  return refreshed.positions.length > 0 && refreshed.prices_as_of === null;
}

export function pricesNote(asOf: string | null, state: PriceState): string | null {
  if (asOf === null) {
    return state === "failed" ? "No se pudieron cargar los precios actuales." : null;
  }
  // Noon, so the day is the same in every time zone Europe uses.
  const day = new Date(`${asOf}T12:00:00`).toLocaleDateString("es-ES", {
    day: "numeric",
    month: "short",
  });
  if (state === "failed") {
    return `No se pudieron actualizar los precios. Se muestran los del ${day}.`;
  }
  return `Precios consultados el ${day}${state === "loading" ? " · actualizando…" : ""}`;
}
