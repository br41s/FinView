"use client";

import Link from "next/link";
import { AlertTriangle, ChevronDown, ChevronRight, Loader2, Target } from "lucide-react";
import type { ReactNode } from "react";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import type { GeoSignal } from "@/lib/geo";

import type { Position, PositionsListProps, PriceState } from "./types";

// The pieces the desktop table and the mobile list draw the same way.

/** Ticker used by Zonas Clave and the geo signals; some assets only have an ISIN. */
export const tickerOf = (p: Position) => p.ticker ?? p.isin;

export function plClassOf(p: Position): string {
  return p.unrealized_pl_eur != null && p.unrealized_pl_eur >= 0
    ? "text-emerald-600"
    : "text-red-600";
}

/** The value; without one, dots while the price is on its way and "—" once settled. */
export function PricedValue({
  state,
  value,
  children,
}: Readonly<{ state: PriceState; value: number | null; children: ReactNode }>) {
  if (value !== null) return children;
  if (state === "loading") {
    return (
      <span className="inline-flex gap-0.5 text-muted-foreground" aria-label="Cargando precio">
        <span className="animate-pulse">·</span>
        <span className="animate-pulse [animation-delay:150ms]">·</span>
        <span className="animate-pulse [animation-delay:300ms]">·</span>
      </span>
    );
  }
  return "—";
}

/** The arrow that opens a row. The whole row reacts to a click; this is the keyboard way in. */
export function ExpandButton({
  name,
  expanded,
  onToggle,
}: Readonly<{ name: string; expanded: boolean; onToggle: () => void }>) {
  const Icon = expanded ? ChevronDown : ChevronRight;
  return (
    <button
      type="button"
      aria-expanded={expanded}
      aria-label={`${expanded ? "Ocultar" : "Ver"} detalle de ${name}`}
      onClick={(e) => {
        e.stopPropagation();
        onToggle();
      }}
      className="shrink-0 rounded-sm text-muted-foreground focus-visible:outline-2 focus-visible:outline-ring"
    >
      <Icon className="h-4 w-4" />
    </button>
  );
}

export function GeoBadge({ signal, ticker }: Readonly<{ signal?: GeoSignal; ticker: string }>) {
  if (!signal) return null;
  const text = `Evento geo relacionado: ${signal.headline} (importancia ${signal.importance}). Dato informativo, no una recomendación.`;
  return (
    <Link
      href={`/geo-intel?ticker=${encodeURIComponent(ticker)}`}
      title={text}
      aria-label={text}
      onClick={(e) => e.stopPropagation()}
      className="shrink-0 rounded-full p-1 text-amber-600 hover:bg-amber-500/10"
    >
      <AlertTriangle className="h-3.5 w-3.5" />
    </Link>
  );
}

/** "Add to Zonas Clave", or a badge when the ticker is already there. */
export function ZonasButton({
  p,
  zcWatchlist,
  zcAdding,
  onAddToZonas,
}: Readonly<
  { p: Position } & Pick<PositionsListProps, "zcWatchlist" | "zcAdding" | "onAddToZonas">
>) {
  const ticker = tickerOf(p);
  if (zcWatchlist.has(ticker.toUpperCase())) {
    return (
      <Badge variant="secondary" className="px-1.5 text-[10px]" title="Ya está en Zonas Clave">
        <Target className="h-3 w-3" />
      </Badge>
    );
  }
  const adding = zcAdding.has(ticker);
  return (
    <Button
      variant="ghost"
      size="sm"
      className="h-7 w-7 p-0"
      title="Añadir a Zonas Clave"
      aria-label={`Añadir ${ticker} a Zonas Clave`}
      disabled={adding}
      onClick={(e) => {
        e.stopPropagation();
        void onAddToZonas(p);
      }}
    >
      {adding ? (
        <Loader2 className="h-4 w-4 animate-spin" />
      ) : (
        <Target className="h-4 w-4 text-muted-foreground" />
      )}
    </Button>
  );
}
