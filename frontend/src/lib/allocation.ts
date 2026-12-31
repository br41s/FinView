/** How the portfolio is spread: one row per open position and account, grouped here. */
import type { SecurityKind } from "@/lib/dividends";

export interface AllocationRow {
  isin: string;
  name: string;
  kind: SecurityKind;
  country: string;
  currency: string | null;
  broker: string;
  value_eur: number | null;
  cost_eur: number | null;
}

export type AllocationBy = "isin" | "kind" | "country" | "currency" | "broker";
export type AllocationMeasure = "value_eur" | "cost_eur";

export const KIND_NAME: Record<SecurityKind, string> = {
  stock: "Acciones",
  etf: "ETF",
  fund: "Fondos",
  crypto: "Cripto",
  unknown: "Tipo desconocido",
};

let regions: Intl.DisplayNames | undefined;

/** "ES" → "España". Codes that are no country (XS, international bonds) stay as they are. */
export function countryName(code: string): string {
  regions ??= new Intl.DisplayNames("es", { type: "region", fallback: "code" });
  try {
    return regions.of(code) ?? code;
  } catch {
    return code;
  }
}

export function allocate(
  rows: AllocationRow[],
  by: AllocationBy,
  measure: AllocationMeasure,
  top = 15,
): { groups: { key: string; label: string; value: number; muted?: boolean }[]; missing: string[] } {
  const groups = new Map<string, { key: string; label: string; value: number }>();
  const missing = new Set<string>();
  for (const r of rows) {
    const amount = r[measure];
    if (amount === null) {
      missing.add(r.name);
      continue;
    }
    const key = r[by] ?? "—";
    const label =
      by === "isin" ? r.name : by === "kind" ? KIND_NAME[r.kind] : by === "country" ? countryName(key) : key;
    const group = groups.get(key) ?? { key, label, value: 0 };
    group.value += amount;
    groups.set(key, group);
  }
  const sorted = [...groups.values()].sort((a, b) => b.value - a.value);
  const rest = sorted.slice(top);
  return {
    groups:
      rest.length > 1
        ? [
            ...sorted.slice(0, top),
            { key: "rest", label: `Otros ${rest.length}`, value: rest.reduce((s, g) => s + g.value, 0), muted: true },
          ]
        : sorted,
    missing: [...missing],
  };
}
