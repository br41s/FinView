"use client";

import { useMemo, useState } from "react";
import { Search } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { pricesNote } from "@/lib/portfolioPrices";
import {
  nextSort,
  visiblePositions,
  type PositionSort,
  type PositionSortKey,
} from "@/lib/positionsView";

import { PositionsMobileList } from "./PositionsMobileList";
import { PositionsTable } from "./PositionsTable";
import type { PositionsListProps } from "./types";

/** The phone has no column headers to press, so it sorts from this list. */
const MOBILE_SORTS: { key: PositionSortKey; label: string }[] = [
  { key: "value", label: "Mayor valor" },
  { key: "pl", label: "Mayor ganancia" },
  { key: "weight", label: "Mayor peso" },
  { key: "name", label: "Nombre (A-Z)" },
];

/** The positions with their search box and sort, as a table or as cards. */
export function PositionsCard({
  className,
  positions,
  pricesAsOf,
  onRetryPrices,
  ...rest
}: Readonly<
  Omit<PositionsListProps, "sort" | "onSort"> & {
    className?: string;
    pricesAsOf: string | null;
    onRetryPrices: () => void;
  }
>) {
  const [query, setQuery] = useState("");
  const [sort, setSort] = useState<PositionSort | null>(null);
  const visible = useMemo(() => visiblePositions(positions, query, sort), [positions, query, sort]);
  const filtered = visible.length !== positions.length;
  const note = pricesNote(pricesAsOf, rest.priceState);

  return (
    <Card className={className}>
      <CardHeader>
        <CardTitle>
          Posiciones ({filtered ? `${visible.length} de ${positions.length}` : positions.length})
        </CardTitle>
        <CardDescription>Pulsa en una posición para ver detalle y transacciones</CardDescription>
        <div className="mt-2 flex flex-wrap items-center gap-2">
          <div className="relative min-w-0 flex-1 sm:max-w-xs">
            <Search className="pointer-events-none absolute left-2.5 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
            <Input
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Buscar valor, ISIN o bróker"
              aria-label="Buscar en tus posiciones"
              className="pl-8"
            />
          </div>
          <select
            aria-label="Ordenar posiciones"
            value={MOBILE_SORTS.some((s) => s.key === sort?.key) ? sort?.key : ""}
            onChange={(e) =>
              setSort(e.target.value ? nextSort(null, e.target.value as PositionSortKey) : null)
            }
            className="h-8 rounded-lg border border-input bg-background px-2 text-sm sm:hidden"
          >
            <option value="">Ordenar</option>
            {MOBILE_SORTS.map((s) => (
              <option key={s.key} value={s.key}>
                {s.label}
              </option>
            ))}
          </select>
        </div>
        {note && (
          <div
            role="status"
            className="mt-2 flex flex-wrap items-center gap-2 text-sm text-muted-foreground"
          >
            {note}
            {rest.priceState === "failed" && (
              <Button variant="outline" size="sm" onClick={onRetryPrices}>
                Reintentar
              </Button>
            )}
          </div>
        )}
      </CardHeader>
      <CardContent className="p-0">
        {visible.length === 0 ? (
          <p className="px-4 py-8 text-center text-sm text-muted-foreground">
            Ninguna posición coincide con «{query.trim()}».
          </p>
        ) : (
          <>
            <PositionsTable
              positions={visible}
              sort={sort}
              onSort={(key) => setSort((s) => nextSort(s, key))}
              {...rest}
            />
            <PositionsMobileList positions={visible} sort={sort} {...rest} />
          </>
        )}
      </CardContent>
    </Card>
  );
}
