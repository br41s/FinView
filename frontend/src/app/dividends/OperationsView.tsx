"use client";

import { useCallback, useState } from "react";

import { ErrorState } from "@/components/ErrorState";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { api } from "@/lib/api";
import { saveCsv } from "@/lib/csv";
import {
  type CapitalMonth,
  type CapitalPeriod,
  type DividendsFilter,
  type Mode,
  type Operation,
  type Security,
  capitalBy,
  capitalMatrix,
  dayLabel,
} from "@/lib/dividends";
import { fmt } from "@/lib/format";

import { CapitalChart } from "./charts";
import { Empty } from "./SummaryView";
import { Choice, CsvButton, NAME, Section, TD, TH, eur } from "./ui";
import { useDividendsData } from "./useDividendsData";

const KIND = { buy: "Compra", sell: "Venta", received: "Acciones recibidas", dividend: "Dividendo" } as const;
type Shown = "all" | "buy" | "sell" | "dividend";
const PAGE = 50;

function Capital({ capital }: { capital: CapitalMonth[] }) {
  const [period, setPeriod] = useState<CapitalPeriod>("year");
  return (
    <Section
      title="Capital invertido"
      description="Compras y ventas de acciones y fondos en todos tus brókers, sin opciones."
      actions={
        <Choice
          label="Agrupar por"
          value={period}
          onChange={setPeriod}
          options={[
            { value: "year", label: "Año" },
            { value: "quarter", label: "Trimestre" },
            { value: "month", label: "Mes" },
          ]}
        />
      }
    >
      {capital.length > 0 ? (
        <CapitalChart data={capitalBy(capital, period)} />
      ) : (
        <Empty>No hay compras ni ventas importadas.</Empty>
      )}
    </Section>
  );
}

function InvestmentMatrix({ capital }: { capital: CapitalMonth[] }) {
  const [by, setBy] = useState<"quarter" | "month">("month");
  const { columns, rows, total } = capitalMatrix(capital, by);
  const cents = (n: number) => Math.round(n * 100) / 100;
  const save = () =>
    saveCsv("inversion-neta.csv", [
      ["Año", ...columns, "Total"],
      ...rows.map((r) => [r.year, ...r.cells.map(cents), cents(r.total)]),
    ]);
  if (rows.length === 0) return null;
  return (
    <Section
      title="Cuánto has invertido y cuándo"
      description="Compras menos ventas, en euros. En negativo, sacaste más de lo que metiste."
      actions={
        <div className="flex gap-2">
          <Choice
            label="Columnas"
            value={by}
            onChange={setBy}
            options={[{ value: "month", label: "Mes" }, { value: "quarter", label: "Trimestre" }]}
          />
          <CsvButton onClick={save} />
        </div>
      }
    >
      <div className="overflow-x-auto">
        <table className="w-full text-xs">
          <thead>
            <tr className="border-b">
              <th className={`${NAME} text-xs font-medium text-muted-foreground`}>Año</th>
              {columns.map((c) => <th key={c} className={TH}>{c}</th>)}
              <th className={TH}>Total</th>
              <th className={TH}>Media al mes</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.year} className="border-b">
                <th scope="row" className={`${NAME} font-normal`}>{r.year}</th>
                {r.cells.map((n, i) => (
                  <td key={columns[i]} className={TD}>
                    <span className="fv-sensitive">{n ? fmt(n) : ""}</span>
                  </td>
                ))}
                <td className={`${TD} font-medium`}><span className="fv-sensitive">{fmt(r.total)}</span></td>
                <td className={TD}><span className="fv-sensitive">{fmt(r.total / 12)}</span></td>
              </tr>
            ))}
          </tbody>
          <tfoot>
            <tr className="font-medium">
              <th scope="row" className={`${NAME} font-medium`}>Total</th>
              <td colSpan={columns.length} />
              <td className={TD}><span className="fv-sensitive">{fmt(total)}</span></td>
              <td className={TD}><span className="fv-sensitive">{fmt(total / 12 / rows.length)}</span></td>
            </tr>
          </tfoot>
        </table>
      </div>
    </Section>
  );
}

const amountOf = (o: Operation, mode: Mode) =>
  o.kind === "dividend" && mode === "gross" ? o.gross_eur : o.amount_eur;

function List({ rows, mode }: { rows: Operation[]; mode: Mode }) {
  const [shown, setShown] = useState<Shown>("all");
  const [count, setCount] = useState(PAGE);
  const matching = rows.filter((o) => shown === "all" || o.kind === shown);
  const visible = matching.slice(0, count);
  const years = [...new Set(visible.map((o) => o.day.slice(0, 4)))];
  const save = () =>
    saveCsv("operaciones.csv", [
      ["Fecha", "Operación", "Valor", "ISIN", "Cantidad", mode === "gross" ? "Importe (dividendos en bruto)" : "Importe"],
      ...matching.map((o) => [
        o.dated ? o.day : o.day.slice(0, 4), KIND[o.kind], o.name, o.isin, o.quantity, amountOf(o, mode),
      ]),
    ]);
  return (
    <Section
      title="Operaciones"
      description="Compras, ventas y dividendos de tus archivos importados, del más reciente al más antiguo."
      actions={
        <div className="flex flex-wrap gap-2">
          <Choice
            label="Mostrar"
            value={shown}
            onChange={(v) => {
              setShown(v);
              setCount(PAGE);
            }}
            options={[
              { value: "all", label: "Todo" },
              { value: "buy", label: "Compras" },
              { value: "sell", label: "Ventas" },
              { value: "dividend", label: "Dividendos" },
            ]}
          />
          {matching.length > 0 && <CsvButton onClick={save} />}
        </div>
      }
    >
      {matching.length === 0 ? (
        <Empty>Nada que mostrar.</Empty>
      ) : (
        <div className="space-y-4">
          {years.map((year) => (
            <div key={year}>
              <h3 className="text-sm font-medium">{year}</h3>
              <ul className="divide-y">
                {visible.filter((o) => o.day.startsWith(year)).map((o, i) => (
                  <li key={`${o.day}-${o.isin}-${o.kind}-${i}`} className="flex items-baseline justify-between gap-3 py-2 text-sm">
                    <div className="min-w-0">
                      <div className="truncate" title={o.name}>{o.name}</div>
                      <div className="text-xs text-muted-foreground">
                        {KIND[o.kind]} · {o.dated ? dayLabel(o.day) : "sin fecha"}
                        {o.quantity !== null && (
                          <span className="fv-sensitive">
                            {" "}· {o.quantity.toLocaleString("es-ES", { maximumFractionDigits: 4 })}
                            {o.amount_eur !== null && o.quantity > 0 && ` × ${eur(o.amount_eur / o.quantity)}`}
                          </span>
                        )}
                      </div>
                    </div>
                    <span className="fv-sensitive shrink-0 tabular-nums">{eur(amountOf(o, mode))}</span>
                  </li>
                ))}
              </ul>
            </div>
          ))}
          {matching.length > count && (
            <Button variant="outline" size="sm" onClick={() => setCount((n) => n + PAGE)}>
              Ver más ({matching.length - count})
            </Button>
          )}
        </div>
      )}
    </Section>
  );
}

export function OperationsView({
  mode,
  filter,
  securities,
}: Readonly<{ mode: Mode; filter: DividendsFilter; securities: Security[] }>) {
  const load = useCallback(() => api.dividendsPage.operations(filter), [filter]);
  const { data, failed, retry } = useDividendsData(load);
  if (!data)
    return failed ? (
      <ErrorState message="No se pudieron cargar las operaciones." onRetry={retry} />
    ) : (
      <Skeleton className="h-96 rounded-xl" />
    );
  // One name per security: each broker's file spells it its own way.
  const names = new Map(securities.map((s) => [s.isin, s.name]));
  const rows = data.rows.map((o) => ({ ...o, name: names.get(o.isin) ?? o.name }));
  return (
    <div className="space-y-6">
      <Capital capital={data.capital} />
      <InvestmentMatrix capital={data.capital} />
      <List rows={rows} mode={mode} />
    </div>
  );
}
