import type { ElementType } from "react";

import { LoadingDots } from "@/components/loading-dots";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { formatEur } from "@/lib/format";
import type { Casilla } from "@/lib/types";

const LOADING_TEXT = "Cargando datos fiscales";

/** The default view on its way: stat cards, one wide chart, two side by side. */
export function DashboardSkeleton() {
  return (
    <div className="space-y-6" role="status">
      <span className="sr-only">{LOADING_TEXT}</span>
      <div className="grid grid-cols-2 gap-4 md:grid-cols-3">
        <Skeleton className="h-[88px] rounded-xl" />
        <Skeleton className="h-[88px] rounded-xl" />
        <Skeleton className="h-[88px] rounded-xl" />
      </div>
      <Skeleton className="h-[372px] rounded-xl" />
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <Skeleton className="h-[372px] rounded-xl" />
        <Skeleton className="h-[372px] rounded-xl" />
      </div>
    </div>
  );
}

/** A table view on its way. */
export function TableSkeleton() {
  return (
    <div className="space-y-3" role="status">
      <span className="sr-only">{LOADING_TEXT}</span>
      <Skeleton className="h-5 w-full" />
      {[0, 1, 2, 3, 4, 5].map((i) => (
        <Skeleton key={i} className="h-8 w-full" />
      ))}
    </div>
  );
}

/** A centred panel on its way: Watchlist, Importar. */
export function PanelSkeleton() {
  return (
    <div className="mx-auto max-w-3xl" role="status">
      <span className="sr-only">{LOADING_TEXT}</span>
      <Skeleton className="h-64 rounded-xl" />
    </div>
  );
}

/** The whole page before it hydrates: the header and tab strip have a place too. */
export function PageSkeleton() {
  return (
    <div className="space-y-6 p-3 sm:p-6">
      <Skeleton className="h-14 w-full max-w-sm" />
      <Skeleton className="h-8 w-full max-w-3xl rounded-lg" />
      <DashboardSkeleton />
    </div>
  );
}

/** Says a year is loading over the previous year's figures, without moving them. */
export function LoadingPill() {
  return (
    <div className="pointer-events-none sticky top-3 z-10 flex h-0 justify-center">
      <div
        // Delayed: a load that lands at once never shows it.
        style={{ animationDelay: "150ms" }}
        className="fv-fade h-fit rounded-full border border-border bg-background px-3 py-1.5 shadow-md"
      >
        <LoadingDots text={LOADING_TEXT} />
      </div>
    </div>
  );
}

export function EmptyState({
  icon: Icon,
  title,
  description,
}: Readonly<{ icon: ElementType; title: string; description: string }>) {
  return (
    <div className="flex flex-col items-center justify-center py-20 text-center">
      <div className="rounded-full bg-muted p-4 mb-4">
        <Icon className="h-8 w-8 text-muted-foreground" />
      </div>
      <h3 className="text-lg font-medium mb-1">{title}</h3>
      <p className="text-sm text-muted-foreground max-w-md">{description}</p>
    </div>
  );
}

/** The active country filter, with its remove button. */
export function CountryBadge({
  country,
  onClear,
}: Readonly<{ country: string; onClear: () => void }>) {
  return (
    <Badge variant="secondary" className="gap-1">
      {country}
      <button
        onClick={onClear}
        className="ml-0.5 opacity-60 transition-opacity hover:opacity-100"
        aria-label="Quitar filtro"
      >
        ×
      </button>
    </Badge>
  );
}

const IRPF_BOXES = [
  { n: 27, label: "Intereses", cls: "text-blue-500" },
  { n: 29, label: "Dividendos", cls: "text-green-500" },
  { n: 332, label: "Ganancias capital", cls: "text-emerald-500" },
  { n: 337, label: "Pérdidas capital", cls: "text-red-500" },
] as const;

/** Compact IRPF summary shown above the Casillas and Ganancias views. */
export function IrpfSummary({ casillas }: Readonly<{ casillas: Casilla[] }>) {
  if (casillas.length === 0) return null;
  return (
    <div className="grid grid-cols-2 gap-3 sm:grid-cols-4 mb-2">
      {IRPF_BOXES.map(({ n, label, cls }) => {
        const box = casillas.find((c) => c.casilla === n);
        return (
          <Card key={n}>
            <CardHeader className="pb-1 pt-3 px-4">
              <CardTitle className="text-xs text-muted-foreground">
                Casilla {n} · {label}
              </CardTitle>
            </CardHeader>
            <CardContent className="px-4 pb-3">
              <p className={`text-base font-bold tabular-nums ${cls}`}>
                {box ? formatEur(box.amount_eur) : "—"}
              </p>
            </CardContent>
          </Card>
        );
      })}
    </div>
  );
}
