import type { SortDir } from "@/components/SortHeader";

/** What the positions list needs from a row to search and sort it. */
export interface SortablePosition {
  isin: string;
  ticker: string | null;
  name: string;
  broker: string;
  quantity: number;
  avg_cost_eur: number | null;
  current_price_eur: number | null;
  market_value_eur: number | null;
  unrealized_pl_eur: number | null;
  weight_pct: number | null;
}

export type PositionSortKey = "name" | "quantity" | "cost" | "price" | "value" | "pl" | "weight";

export interface PositionSort {
  key: PositionSortKey;
  dir: SortDir;
}

const NUMBER_OF: Record<
  Exclude<PositionSortKey, "name">,
  (p: SortablePosition) => number | null
> = {
  quantity: (p) => p.quantity,
  cost: (p) => p.avg_cost_eur,
  price: (p) => p.current_price_eur,
  value: (p) => p.market_value_eur,
  pl: (p) => p.unrealized_pl_eur,
  weight: (p) => p.weight_pct,
};

/** Lower case, without accents: "telefonica" finds "Telefónica". */
function plain(text: string): string {
  return text
    .normalize("NFD")
    .replace(/\p{Diacritic}/gu, "")
    .toLowerCase();
}

function matches(p: SortablePosition, words: string[]): boolean {
  const text = plain([p.ticker, p.name, p.isin, p.broker].filter(Boolean).join(" "));
  return words.every((w) => text.includes(w));
}

/** Clicking a column: numbers start from the largest, names from A; again flips it. */
export function nextSort(current: PositionSort | null, key: PositionSortKey): PositionSort {
  if (current?.key === key) return { key, dir: current.dir === "asc" ? "desc" : "asc" };
  return { key, dir: key === "name" ? "asc" : "desc" };
}

/**
 * The rows to show. Without a sort they keep the server's order. An unknown
 * number is not a zero, so those rows go last in both directions.
 */
export function visiblePositions<T extends SortablePosition>(
  positions: T[],
  query: string,
  sort: PositionSort | null,
): T[] {
  const words = plain(query).split(/\s+/).filter(Boolean);
  const found = words.length === 0 ? positions : positions.filter((p) => matches(p, words));
  if (sort === null) return found;

  const sign = sort.dir === "asc" ? 1 : -1;
  if (sort.key === "name") {
    const label = (p: T) => p.ticker || p.name;
    return [...found].sort((a, b) => sign * label(a).localeCompare(label(b), "es"));
  }
  const numberOf = NUMBER_OF[sort.key];
  return [...found].sort((a, b) => {
    const x = numberOf(a);
    const y = numberOf(b);
    if (x === null || y === null) return (x === null ? 1 : 0) - (y === null ? 1 : 0);
    return sign * (x - y);
  });
}
