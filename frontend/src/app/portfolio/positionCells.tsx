"use client";

import Link from "next/link";
import { AlertTriangle, ChevronRight, Loader2, Target } from "lucide-react";
import { useState, type ReactNode } from "react";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { AnimatedNumber } from "@/components/motion/AnimatedNumber";
import { fmt } from "@/lib/format";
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
  // Only a figure that replaces the dots fades in; one that was there from the start does not.
  const [waited] = useState(value === null);
  if (value !== null) {
    return waited ? <span className="fv-fade inline-block">{children}</span> : children;
  }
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

const signOf = (v: number | null) => (v !== null && v >= 0 ? "+" : "");

/**
 * A position's gain, counting to its new figure when prices refresh. The sign is read
 * from the number on screen, and a gain that turns into a loss (or back) is shown at
 * once, so a figure never moves through zero wearing the other side's colour.
 */
export function PlAmount({ value, flash = true }: Readonly<{ value: number; flash?: boolean }>) {
  return (
    <AnimatedNumber
      key={value >= 0 ? "gain" : "loss"}
      value={value}
      flash={flash}
      format={(v) => `${signOf(v)}${fmt(v)} €`}
    />
  );
}

export function PlPercent({ value }: Readonly<{ value: number | null }>) {
  return (
    <AnimatedNumber
      key={value !== null && value >= 0 ? "gain" : "loss"}
      value={value}
      format={(v) => `${signOf(v)}${fmt(v)}%`}
    />
  );
}

/** The arrow that opens a row. The whole row reacts to a click; this is the keyboard way in. */
export function ExpandButton({
  name,
  expanded,
  onToggle,
}: Readonly<{ name: string; expanded: boolean; onToggle: () => void }>) {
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
      <ChevronRight
        className={`h-4 w-4 transition-transform duration-200 motion-reduce:transition-none ${expanded ? "rotate-90" : ""}`}
      />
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
