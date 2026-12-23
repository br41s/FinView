"use client";

import { Fragment } from "react";

import { SortHeader } from "@/components/SortHeader";
import { Badge } from "@/components/ui/badge";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { fmt } from "@/lib/format";
import type { PositionSortKey } from "@/lib/positionsView";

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

const COLUMNS: { key: PositionSortKey; label: string; align?: "left" }[] = [
  { key: "name", label: "Activo", align: "left" },
  { key: "quantity", label: "Cantidad" },
  { key: "cost", label: "Coste medio" },
  { key: "price", label: "Precio actual" },
  { key: "value", label: "Valor" },
  { key: "pl", label: "P&L" },
  { key: "weight", label: "Peso" },
];

// Desktop rendering of the positions list (hidden below `sm`); the mobile
// stacked cards live in PositionsMobileList.tsx and take the same props.
export function PositionsTable({
  positions,
  priceState,
  sort,
  onSort,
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
}: PositionsListProps) {
  return (
    <Table className="hidden sm:table">
      <TableHeader>
        <TableRow>
          <TableHead className="w-8" />
          {COLUMNS.map((c) => (
            <SortHeader
              key={c.key}
              k={c.key}
              sortKey={sort?.key ?? null}
              sortDir={sort?.dir ?? "desc"}
              onSort={onSort}
              align={c.align}
              className="h-10 px-2 align-middle font-medium whitespace-nowrap"
            >
              {c.label}
            </SortHeader>
          ))}
          <TableHead className="w-10" />
        </TableRow>
      </TableHeader>
      <TableBody>
        {positions.map((p) => {
          const key = `${p.isin}-${p.broker}`;
          const isExpanded = expandedIsin === p.isin;
          const plClass = plClassOf(p);
          const plSign = p.unrealized_pl_eur != null && p.unrealized_pl_eur >= 0 ? "+" : "";
          return (
            <Fragment key={key}>
              <TableRow className="cursor-pointer hover:bg-muted/50" onClick={() => onExpand(p.isin)}>
                <TableCell className="w-8 pr-0">
                  <ExpandButton
                    name={p.name}
                    expanded={isExpanded}
                    onToggle={() => onExpand(p.isin)}
                  />
                </TableCell>
                <TableCell>
                  <div className="flex items-center gap-1.5">
                    <div className="flex flex-col">
                      <span className="font-medium">{p.ticker || p.isin}</span>
                      <span
                        className="text-xs text-muted-foreground truncate max-w-50"
                        title={p.name}
                      >
                        {p.name}
                      </span>
                    </div>
                    <GeoBadge
                      signal={geoByTicker.get(tickerOf(p).toUpperCase())}
                      ticker={tickerOf(p)}
                    />
                  </div>
                  <Badge variant="outline" className="text-[10px] mt-1">
                    {p.broker}
                  </Badge>
                </TableCell>
                <TableCell className="text-right tabular-nums">{fmt(p.quantity, 2)}</TableCell>
                <TableCell className="text-right tabular-nums fv-sensitive">
                  {p.avg_cost_eur != null ? `${fmt(p.avg_cost_eur, 2)} €` : "—"}
                </TableCell>
                <TableCell className="text-right tabular-nums">
                  <PricedValue state={priceState} value={p.current_price_eur}>
                    {fmt(p.current_price_eur, 2)} €
                  </PricedValue>
                </TableCell>
                <TableCell className="text-right tabular-nums font-medium fv-sensitive">
                  <PricedValue state={priceState} value={p.market_value_eur}>
                    {fmt(p.market_value_eur)} €
                  </PricedValue>
                </TableCell>
                <TableCell
                  className={`text-right tabular-nums ${p.unrealized_pl_eur != null ? plClass : ""}`}
                >
                  <PricedValue state={priceState} value={p.unrealized_pl_eur}>
                    <div className="fv-sensitive">
                      {plSign}
                      {fmt(p.unrealized_pl_eur)} €
                    </div>
                    <div className="text-xs">
                      {plSign}
                      {fmt(p.unrealized_pl_pct)}%
                    </div>
                  </PricedValue>
                </TableCell>
                <TableCell className="text-right tabular-nums text-muted-foreground">
                  <PricedValue state={priceState} value={p.weight_pct}>
                    {fmt(p.weight_pct, 1)}%
                  </PricedValue>
                </TableCell>
                <TableCell className="text-center">
                  <ZonasButton
                    p={p}
                    zcWatchlist={zcWatchlist}
                    zcAdding={zcAdding}
                    onAddToZonas={onAddToZonas}
                  />
                </TableCell>
              </TableRow>

              {isExpanded && (
                <TableRow>
                  <TableCell colSpan={9} className="bg-muted/30 p-4">
                    <PositionDetailPanel
                      p={p}
                      detail={details.get(p.isin)}
                      isLoadingThis={loadingDetail === p.isin}
                      plClass={plClass}
                      ohlcByIsin={ohlcByIsin}
                      chartScope={chartScope}
                      setChartScope={setChartScope}
                    />
                  </TableCell>
                </TableRow>
              )}
            </Fragment>
          );
        })}
      </TableBody>
    </Table>
  );
}
