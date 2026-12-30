"use client";

import { CHART_SCOPES, type ChartScope } from "@/lib/chartMarkers";

/** The period buttons of a price chart. They stay when a period has no prices: they are the way out. */
export function ChartScopes({
  value,
  onChange,
}: Readonly<{ value: ChartScope; onChange: (scope: ChartScope) => void }>) {
  return (
    <div className="flex items-center gap-0.5" role="group" aria-label="Periodo del gráfico">
      {CHART_SCOPES.map((s) => (
        <button
          key={s}
          type="button"
          aria-pressed={value === s}
          onClick={() => onChange(s)}
          className={`rounded px-2 py-0.5 text-xs font-medium transition-colors ${
            value === s
              ? "bg-primary text-primary-foreground"
              : "text-muted-foreground hover:bg-muted hover:text-foreground"
          }`}
        >
          {s}
        </button>
      ))}
    </div>
  );
}

/** Takes the chart's place, at its height, when the period brings no prices. */
export function NoPrices({ height }: Readonly<{ height: number }>) {
  return (
    <div
      className="fv-fade flex items-center justify-center rounded-lg border border-dashed text-sm text-muted-foreground"
      style={{ height }}
    >
      No hay precios disponibles para este periodo.
    </div>
  );
}
