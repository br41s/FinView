import type { ElementType } from "react";

import { LoadingDots } from "@/components/loading-dots";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { formatEur } from "@/lib/format";
import type { Casilla } from "@/lib/types";

export function DashboardSkeleton() {
  return (
    <div className="flex min-h-[60vh] items-center justify-center">
      <LoadingDots text="Cargando datos fiscales" />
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
        className="ml-0.5 opacity-60 hover:opacity-100"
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
