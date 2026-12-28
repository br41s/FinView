"use client";

import { Badge } from "@/components/ui/badge";
import { fmt } from "@/lib/format";

import {
  ExpandButton,
  GeoBadge,
  plClassOf,
  PricedValue,
  tickerOf,
  ZonasButton,
} from "./positionCells";
import { PositionDetailPanel } from "./PositionDetailPanel";
import type { PositionsListProps } from "./types";

// Mobile rendering of the positions list (stacked cards instead of a
// horizontally-scrolling table, hidden from `sm` up); same props as
// PositionsTable.tsx. The sort control is in PositionsCard's toolbar.
export function PositionsMobileList({
  positions,
  priceState,
  expandedIsin,
  details,
  loadingDetail,
  onExpand,
  geoByTicker,
  zcWatchlist,
  zcAdding,
  onAddToZonas,
  ohlcByIsin,
  chartScope,
  setChartScope,
}: Omit<PositionsListProps, "sort" | "onSort">) {
  return (
    <div className="divide-y sm:hidden">
      {positions.map((p) => {
        const isExpanded = expandedIsin === p.isin;
        const plClass = plClassOf(p);
        const plSign = p.unrealized_pl_eur != null && p.unrealized_pl_eur >= 0 ? "+" : "";

        return (
          <div key={`${p.isin}-${p.broker}`} className="p-3">
            <div
              className="flex cursor-pointer items-start justify-between gap-2"
              onClick={() => onExpand(p.isin)}
            >
              <div className="flex min-w-0 items-start gap-1.5">
                <span className="mt-0.5 flex">
                  <ExpandButton
                    name={p.name}
                    expanded={isExpanded}
                    onToggle={() => onExpand(p.isin)}
                  />
                </span>
                <div className="min-w-0">
                  <div className="flex items-center gap-1.5">
                    <span className="font-medium">{p.ticker || p.isin}</span>
                    <GeoBadge
                      signal={geoByTicker.get(tickerOf(p).toUpperCase())}
                      ticker={tickerOf(p)}
                    />
                  </div>
                  <p className="max-w-[180px] truncate text-xs text-muted-foreground">{p.name}</p>
                  <Badge variant="outline" className="mt-1 text-[10px]">
                    {p.broker}
                  </Badge>
                </div>
              </div>
              <div className="shrink-0 text-right">
                <p className="font-medium tabular-nums fv-sensitive">
                  <PricedValue state={priceState} value={p.market_value_eur}>
                    {fmt(p.market_value_eur)} €
                  </PricedValue>
                </p>
                {(priceState !== "loading" || p.unrealized_pl_eur != null) && (
                  <p
                    className={`text-xs tabular-nums fv-sensitive ${p.unrealized_pl_eur != null ? plClass : "text-muted-foreground"}`}
                  >
                    {p.unrealized_pl_eur != null
                      ? `${plSign}${fmt(p.unrealized_pl_eur)} € (${plSign}${fmt(p.unrealized_pl_pct)}%)`
                      : "—"}
                  </p>
                )}
              </div>
            </div>

            <div className="mt-2 flex items-center justify-between text-xs text-muted-foreground">
              <span>
                {fmt(p.quantity, 2)} uds
                {p.avg_cost_eur != null && (
                  <span className="fv-sensitive"> · coste {fmt(p.avg_cost_eur, 2)} €</span>
                )}
              </span>
              <div className="flex items-center gap-2">
                <span>Peso {p.weight_pct != null ? `${fmt(p.weight_pct, 1)}%` : "—"}</span>
                <ZonasButton
                  p={p}
                  zcWatchlist={zcWatchlist}
                  zcAdding={zcAdding}
                  onAddToZonas={onAddToZonas}
                />
              </div>
            </div>

            {isExpanded && (
              <div className="mt-3 border-t pt-3">
                <PositionDetailPanel
                  p={p}
                  detail={details.get(p.isin)}
                  isLoadingThis={loadingDetail === p.isin}
                  plClass={plClass}
                  ohlcByIsin={ohlcByIsin}
                  chartScope={chartScope}
                  setChartScope={setChartScope}
                />
              </div>
            )}
          </div>
        );
      })}
    </div>
  );
}
