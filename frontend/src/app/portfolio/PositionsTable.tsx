"use client";

import { Fragment } from "react";

import { ExpandButton } from "@/components/ExpandButton";
import { AnimatedNumber } from "@/components/motion/AnimatedNumber";
import { CollapseRow } from "@/components/motion/Collapse";
import { useFlipRows } from "@/components/motion/useFlipRows";
import { usePresence } from "@/components/motion/usePresence";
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
  GeoBadge,
  plClassOf,
  PlAmount,
  PlPercent,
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
  const bodyRef = useFlipRows<HTMLTableSectionElement>(sort ? `${sort.key}:${sort.dir}` : "");
  // A detail changes height without this list rendering, so the places remembered for
  // the slide go stale: while one is open (or closing) the rows carry no key and a sort
  // reorders at once. Its leaving renders the list again, with fresh places.
  const slides = !usePresence(expandedIsin !== null);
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
      <TableBody ref={bodyRef}>
        {positions.map((p) => {
          const key = `${p.isin}-${p.broker}`;
          const isExpanded = expandedIsin === p.isin;
          const plClass = plClassOf(p);
          return (
            <Fragment key={key}>
              <TableRow
                data-flip-key={slides ? key : undefined}
                className="cursor-pointer hover:bg-muted/50"
                onClick={() => onExpand(p.isin)}
              >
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
                    <AnimatedNumber
                      value={p.current_price_eur}
                      flash
                      format={(v) => `${fmt(v, 2)} €`}
                    />
                  </PricedValue>
                </TableCell>
                <TableCell className="text-right tabular-nums font-medium fv-sensitive">
                  <PricedValue state={priceState} value={p.market_value_eur}>
                    <AnimatedNumber
                      value={p.market_value_eur}
                      flash
                      format={(v) => `${fmt(v)} €`}
                    />
                  </PricedValue>
                </TableCell>
                <TableCell
                  className={`text-right tabular-nums ${p.unrealized_pl_eur != null ? plClass : ""}`}
                >
                  <PricedValue state={priceState} value={p.unrealized_pl_eur}>
                    <span className="block fv-sensitive">
                      <PlAmount value={p.unrealized_pl_eur ?? 0} />
                    </span>
                    <span className="block text-xs">
                      <PlPercent value={p.unrealized_pl_pct} />
                    </span>
                  </PricedValue>
                </TableCell>
                <TableCell className="text-right tabular-nums text-muted-foreground">
                  <PricedValue state={priceState} value={p.weight_pct}>
                    <AnimatedNumber value={p.weight_pct} format={(v) => `${fmt(v, 1)}%`} />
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

              <CollapseRow open={isExpanded} colSpan={9} className="bg-muted/30 p-4">
                <PositionDetailPanel
                  p={p}
                  detail={details.get(p.isin)}
                  // Closing before it loaded is not a failure.
                  isLoadingThis={loadingDetail === p.isin || !isExpanded}
                  plClass={plClass}
                  ohlcByIsin={ohlcByIsin}
                  chartScope={chartScope}
                  setChartScope={setChartScope}
                />
              </CollapseRow>
            </Fragment>
          );
        })}
      </TableBody>
    </Table>
  );
}
