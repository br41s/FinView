"use client";

import { useState } from "react";
import type { YearlyMetrics } from "@/lib/types";
import { formatEur, plColor } from "@/lib/format";
import {
  Table,
  TableBody,
  TableCell,
  TableFooter,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { SortHeader } from "@/components/SortHeader";
import { useFlipRows } from "@/components/motion/useFlipRows";
import {
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ResponsiveContainer,
  Legend,
} from "recharts";

type SortKey = keyof YearlyMetrics;

/** The year; a button when choosing it goes somewhere. */
function YearButton({
  year,
  onSelect,
  className = "",
}: Readonly<{ year: number; onSelect?: (year: number) => void; className?: string }>) {
  if (!onSelect) return <span className={className}>{year}</span>;
  return (
    <button
      type="button"
      onClick={() => onSelect(year)}
      aria-label={`Ver el año ${year}`}
      className={`rounded-sm text-primary hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring ${className}`}
    >
      {year}
    </button>
  );
}

export function YearlyComparisonView({
  data,
  onYearSelect,
}: Readonly<{ data: YearlyMetrics[]; onYearSelect?: (year: number) => void }>) {
  const [sortKey, setSortKey] = useState<SortKey>("fiscal_year");
  const [sortAsc, setSortAsc] = useState(true);
  const bodyRef = useFlipRows<HTMLTableSectionElement>(`${sortKey}:${sortAsc}`);

  const handleSort = (key: SortKey) => {
    if (sortKey === key) {
      setSortAsc(!sortAsc);
    } else {
      setSortKey(key);
      setSortAsc(key === "fiscal_year");
    }
  };

  const sorted = [...data].sort((a, b) => {
    const av =
      typeof a[sortKey] === "string"
        ? Number.parseFloat(a[sortKey] as string)
        : (a[sortKey] as number);
    const bv =
      typeof b[sortKey] === "string"
        ? Number.parseFloat(b[sortKey] as string)
        : (b[sortKey] as number);
    return sortAsc ? av - bv : bv - av;
  });

  // Chart data
  const chartData = data.map((y) => ({
    year: String(y.fiscal_year),
    Dividendos: Number.parseFloat(y.dividends_gross),
    Ganancias: Number.parseFloat(y.gains),
    Pérdidas: Math.abs(Number.parseFloat(y.losses)),
    Retenciones: Math.abs(Number.parseFloat(y.withholdings)),
  }));

  // Totals
  const totals = data.reduce(
    (acc, y) => ({
      dividends: acc.dividends + Number.parseFloat(y.dividends_gross),
      gains: acc.gains + Number.parseFloat(y.gains),
      losses: acc.losses + Number.parseFloat(y.losses),
      net: acc.net + Number.parseFloat(y.net_capital),
      withholdings: acc.withholdings + Number.parseFloat(y.withholdings),
    }),
    { dividends: 0, gains: 0, losses: 0, net: 0, withholdings: 0 },
  );

  return (
    <div className="space-y-6">
      {/* Chart */}
      <Card>
        <CardHeader>
          <CardTitle>Evolución anual</CardTitle>
          <CardDescription>
            Comparativa de dividendos, ganancias y pérdidas por año fiscal
          </CardDescription>
        </CardHeader>
        <CardContent>
          <ResponsiveContainer width="100%" height={300}>
            <BarChart data={chartData}>
              <CartesianGrid
                strokeDasharray="3 3"
                stroke="var(--border)"
              />
              <XAxis
                dataKey="year"
                stroke="hsl(var(--muted-foreground))"
                fontSize={12}
              />
              <YAxis
                stroke="hsl(var(--muted-foreground))"
                fontSize={12}
                tickFormatter={(v: number) =>
                  v >= 1000 ? `${(v / 1000).toFixed(0)}k` : String(v)
                }
              />
              <Tooltip
                contentStyle={{
                  backgroundColor: "hsl(var(--card))",
                  border: "1px solid var(--border)",
                  borderRadius: "8px",
                  color: "hsl(var(--foreground))",
                }}
                formatter={(value) => formatEur(Number(value))}
              />
              <Legend />
              <Bar dataKey="Dividendos" fill="#22c55e" radius={[4, 4, 0, 0]} />
              <Bar dataKey="Ganancias" fill="#3b82f6" radius={[4, 4, 0, 0]} />
              <Bar dataKey="Pérdidas" fill="#ef4444" radius={[4, 4, 0, 0]} />
              <Bar dataKey="Retenciones" fill="#f59e0b" radius={[4, 4, 0, 0]} />
            </BarChart>
          </ResponsiveContainer>
        </CardContent>
      </Card>

      {/* Table */}
      <Card>
        <CardHeader>
          <CardTitle>Detalle por año fiscal</CardTitle>
          <CardDescription>
            Métricas agregadas de {data.length} años fiscales (
            {data.length > 0 ? data[0].fiscal_year : "—"} –{" "}
            {data.at(-1)?.fiscal_year ?? "—"})
          </CardDescription>
        </CardHeader>
        <CardContent>
          {/* Mobile */}
          <div className="divide-y sm:hidden">
            {sorted.map((y) => (
              <div key={y.fiscal_year} className="flex flex-col gap-2 p-3">
                <div className="flex items-center justify-between">
                  <YearButton year={y.fiscal_year} onSelect={onYearSelect} className="font-semibold" />
                  <div className="flex items-center gap-1.5">
                    <Badge variant="secondary">{y.brokers} brokers</Badge>
                    <Badge variant="outline">{y.positions} pos.</Badge>
                  </div>
                </div>
                <div className="grid grid-cols-2 gap-2 text-sm">
                  <div>
                    <p className="text-xs text-muted-foreground">Dividendos brutos</p>
                    <p className="font-mono text-(--fv-success)">{formatEur(y.dividends_gross)}</p>
                  </div>
                  <div>
                    <p className="text-xs text-muted-foreground">Ganancias</p>
                    <p className={`font-mono ${plColor(y.gains)}`}>{formatEur(y.gains)}</p>
                  </div>
                  <div>
                    <p className="text-xs text-muted-foreground">Pérdidas</p>
                    <p className={`font-mono ${plColor(y.losses)}`}>{formatEur(y.losses)}</p>
                  </div>
                  <div>
                    <p className="text-xs text-muted-foreground">Neto capital</p>
                    <p className={`font-mono ${plColor(y.net_capital)}`}>{formatEur(y.net_capital)}</p>
                  </div>
                  <div>
                    <p className="text-xs text-muted-foreground">Retenciones</p>
                    <p className="font-mono text-(--fv-ochre)">{formatEur(y.withholdings)}</p>
                  </div>
                </div>
              </div>
            ))}
            <div className="flex flex-col gap-2 bg-muted/30 p-3 font-semibold">
              <span>Total</span>
              <div className="grid grid-cols-2 gap-2 text-sm">
                <div>
                  <p className="text-xs font-normal text-muted-foreground">Dividendos brutos</p>
                  <p className="font-mono text-(--fv-success)">{formatEur(totals.dividends)}</p>
                </div>
                <div>
                  <p className="text-xs font-normal text-muted-foreground">Ganancias</p>
                  <p className={`font-mono ${plColor(totals.gains)}`}>{formatEur(totals.gains)}</p>
                </div>
                <div>
                  <p className="text-xs font-normal text-muted-foreground">Pérdidas</p>
                  <p className={`font-mono ${plColor(totals.losses)}`}>{formatEur(totals.losses)}</p>
                </div>
                <div>
                  <p className="text-xs font-normal text-muted-foreground">Neto capital</p>
                  <p className={`font-mono ${plColor(totals.net)}`}>{formatEur(totals.net)}</p>
                </div>
                <div>
                  <p className="text-xs font-normal text-muted-foreground">Retenciones</p>
                  <p className="font-mono text-(--fv-ochre)">{formatEur(totals.withholdings)}</p>
                </div>
              </div>
            </div>
          </div>
          {/* Desktop */}
            <Table className="hidden sm:table">
              <TableHeader>
                <TableRow>
                  {(
                    [
                      ["fiscal_year", "Año"],
                      ["dividends_gross", "Dividendos brutos"],
                      ["gains", "Ganancias"],
                      ["losses", "Pérdidas"],
                      ["net_capital", "Neto capital"],
                      ["withholdings", "Retenciones"],
                      ["brokers", "Brokers"],
                      ["positions", "Posiciones"],
                    ] as [SortKey, string][]
                  ).map(([key, label]) => (
                    <SortHeader
                      key={key}
                      k={key}
                      sortKey={sortKey}
                      sortDir={sortAsc ? "asc" : "desc"}
                      onSort={handleSort}
                      align={key === "fiscal_year" ? "left" : "right"}
                      className="h-10 px-2 py-0 align-middle font-medium whitespace-nowrap"
                    >
                      {label}
                    </SortHeader>
                  ))}
                </TableRow>
              </TableHeader>
              <TableBody ref={bodyRef}>
                {sorted.map((y) => (
                  <TableRow key={y.fiscal_year} data-flip-key={String(y.fiscal_year)}>
                    <TableCell className="font-medium">
                      <YearButton year={y.fiscal_year} onSelect={onYearSelect} />
                    </TableCell>
                    <TableCell className="text-right font-mono text-(--fv-success)">
                      {formatEur(y.dividends_gross)}
                    </TableCell>
                    <TableCell
                      className={`text-right font-mono ${plColor(y.gains)}`}
                    >
                      {formatEur(y.gains)}
                    </TableCell>
                    <TableCell
                      className={`text-right font-mono ${plColor(y.losses)}`}
                    >
                      {formatEur(y.losses)}
                    </TableCell>
                    <TableCell
                      className={`text-right font-mono ${plColor(y.net_capital)}`}
                    >
                      {formatEur(y.net_capital)}
                    </TableCell>
                    <TableCell className="text-right font-mono text-(--fv-ochre)">
                      {formatEur(y.withholdings)}
                    </TableCell>
                    <TableCell className="text-right">
                      <Badge variant="secondary">{y.brokers}</Badge>
                    </TableCell>
                    <TableCell className="text-right">
                      <Badge variant="outline">{y.positions}</Badge>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
              <TableFooter>
                <TableRow className="font-semibold">
                  <TableCell>Total</TableCell>
                  <TableCell className="text-right font-mono text-(--fv-success)">
                    {formatEur(totals.dividends)}
                  </TableCell>
                  <TableCell
                    className={`text-right font-mono ${plColor(totals.gains)}`}
                  >
                    {formatEur(totals.gains)}
                  </TableCell>
                  <TableCell
                    className={`text-right font-mono ${plColor(totals.losses)}`}
                  >
                    {formatEur(totals.losses)}
                  </TableCell>
                  <TableCell
                    className={`text-right font-mono ${plColor(totals.net)}`}
                  >
                    {formatEur(totals.net)}
                  </TableCell>
                  <TableCell className="text-right font-mono text-(--fv-ochre)">
                    {formatEur(totals.withholdings)}
                  </TableCell>
                  <TableCell />
                  <TableCell />
                </TableRow>
              </TableFooter>
            </Table>
        </CardContent>
      </Card>
    </div>
  );
}
