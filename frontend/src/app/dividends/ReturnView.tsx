"use client";

import { useCallback, useState } from "react";

import { useAnnualReports } from "@/app/portfolio/useExposure";
import { ErrorState } from "@/components/ErrorState";
import { LoadingDots } from "@/components/loading-dots";
import { Skeleton } from "@/components/ui/skeleton";
import { api } from "@/lib/api";
import { saveCsv } from "@/lib/csv";
import {
  type DividendsFilter,
  type DividendsPerformance,
  type Holding,
  type Mode,
  PERIODS,
  type Period,
  dayLabel,
  periodStart,
} from "@/lib/dividends";
import { fmt, plColor } from "@/lib/format";

import { GAPS } from "./gaps";
import { Backtest, HistoryCharts } from "./HistoryCharts";
import { Empty } from "./SummaryView";
import { Choice, CsvButton, NAME, Section, TD, TH, signedPct } from "./ui";
import { useDividendsData } from "./useDividendsData";

const signed = (n: number | null) => (n === null ? "—" : `${n > 0 ? "+" : ""}${fmt(n)}`);

function Results({ data, loading }: { data: DividendsPerformance; loading: boolean }) {
  const [holding, setHolding] = useState<Holding>("open");
  const rows = data.rows.filter((r) => holding === "all" || r.open === (holding === "open"));
  const total = data.totals[holding];
  const heads = [
    ...(data.since ? ["Al empezar"] : []),
    "Comprado", "Vendido", "Vale hoy", "Por precio", "Realizado", "Dividendos", "Total", "Total %", "TIR anual",
  ];
  const save = () =>
    saveCsv(`rentabilidad${data.since ? `-desde-${data.since}` : ""}.csv`, [
      ["Valor", "ISIN", ...heads],
      ...rows.map((r) => [
        r.name, r.isin, ...(data.since ? [r.start_eur] : []), r.bought_eur, r.sold_eur, r.value_eur,
        r.price_result_eur, r.realized_eur, r.dividends_eur, r.total_eur, r.total_pct, r.irr_pct,
      ]),
    ]);

  return (
    <Section
      title="Rentabilidad total por valor"
      description={
        <>
          Lo que valen hoy, más ventas y dividendos cobrados, menos lo que pagaste
          {data.since && ` y lo que ya valían el ${dayLabel(data.since)}`}. Todo en euros, tras comisiones y
          retenciones{data.prices_as_of && `; precios del ${dayLabel(data.prices_as_of)}`}.
        </>
      }
      actions={
        <div className="flex flex-wrap gap-2">
          <Choice
            label="Posiciones"
            value={holding}
            onChange={setHolding}
            options={[
              { value: "open", label: "Abiertas" },
              { value: "closed", label: "Vendidas" },
              { value: "all", label: "Todas" },
            ]}
          />
          {rows.length > 0 && <CsvButton onClick={save} />}
        </div>
      }
    >
      {rows.length === 0 ? (
        <Empty>{holding === "closed" ? "Ninguna posición vendida del todo." : "Sin posiciones abiertas."}</Empty>
      ) : (
        <div className={`overflow-x-auto transition-opacity ${loading ? "opacity-50" : ""}`} aria-busy={loading}>
          <table className="w-full text-xs sm:text-sm">
            <thead>
              <tr className="border-b">
                <th className={`${NAME} text-xs font-medium text-muted-foreground`}>Valor</th>
                {heads.map((h) => (
                  <th key={h} className={TH}>{h}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => (
                <tr key={r.isin} className="border-b">
                  <th scope="row" className={`${NAME} font-normal`} title={r.name}>
                    {r.name}
                    {r.reason && (
                      <div className="truncate text-xs text-muted-foreground" title={GAPS[r.reason]}>
                        {GAPS[r.reason]}
                      </div>
                    )}
                  </th>
                  {[...(data.since ? [r.start_eur] : []), r.bought_eur, r.sold_eur, r.value_eur].map((v, i) => (
                    <td key={i} className={TD}><span className="fv-sensitive">{fmt(v)}</span></td>
                  ))}
                  <td className={`${TD} ${plColor(r.price_result_eur ?? 0)}`}><span className="fv-sensitive">{signed(r.price_result_eur)}</span></td>
                  <td className={`${TD} ${plColor(r.realized_eur ?? 0)}`}><span className="fv-sensitive">{signed(r.realized_eur)}</span></td>
                  <td className={TD}><span className="fv-sensitive">{fmt(r.dividends_eur)}</span></td>
                  <td className={`${TD} font-medium ${plColor(r.total_eur ?? 0)}`}><span className="fv-sensitive">{signed(r.total_eur)}</span></td>
                  <td className={`${TD} ${plColor(r.total_pct ?? 0)}`}>{signedPct(r.total_pct)}</td>
                  <td className={`${TD} ${plColor(r.irr_pct ?? 0)}`}>
                    {r.irr_pct !== null && r.irr_approximate && "≈ "}
                    {signedPct(r.irr_pct)}
                  </td>
                </tr>
              ))}
            </tbody>
            <tfoot>
              <tr className="font-medium">
                <th scope="row" className={`${NAME} font-medium`}>Total</th>
                <td colSpan={heads.length - 3} />
                <td className={`${TD} ${plColor(total.total_eur ?? 0)}`}><span className="fv-sensitive">{signed(total.total_eur)}</span></td>
                <td className={`${TD} ${plColor(total.total_pct ?? 0)}`}>{signedPct(total.total_pct)}</td>
                <td />
              </tr>
            </tfoot>
          </table>
        </div>
      )}
      <p className="mt-3 text-xs text-muted-foreground">
        {rows.length > 0 && total.total_eur === null &&
          "No hay total mientras a algún valor le falte el precio, el coste o alguna operación. "}
        {data.since && "Lo que valían al empezar es el último cierre semanal hasta ese día. "}
        «Por precio» incluye lo realizado, que es la ganancia de lo vendido sobre lo primero que compraste en
        cada bróker: no es la cifra de tu declaración. La TIR es el interés anual equivalente según la fecha de
        cada movimiento; solo sale a partir de un año. «≈»: el bróker no da la fecha de algún dividendo.
      </p>
    </Section>
  );
}

export function ReturnView({
  today,
  annual,
  mode,
  filter,
}: Readonly<{ today: string; annual: number; mode: Mode; filter: DividendsFilter }>) {
  const [period, setPeriod] = useState<Period>("max");
  const loadTimeline = useCallback(() => api.dividendsPage.timeline(filter), [filter]);
  const { view: timeline, error, reading, retry } = useAnnualReports(
    true,
    loadTimeline,
    api.dividendsPage.refreshPast,
    "No se pudo cargar el historial de la cartera",
  );
  const since = periodStart(today, period);
  const loadResults = useCallback(
    // Again when more prices have been read: a period needs its first day's.
    () => (void timeline, api.dividendsPage.performance(filter, since)),
    [filter, since, timeline],
  );
  const results = useDividendsData(loadResults);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center gap-3">
        <Choice label="Periodo" value={period} onChange={setPeriod} options={PERIODS} />
        {reading && timeline && timeline.pending > 0 && (
          <span className="text-xs text-muted-foreground">
            <LoadingDots text={`Leyendo precios de años anteriores: faltan ${timeline.pending} valores`} />
          </span>
        )}
      </div>
      {timeline ? (
        <HistoryCharts timeline={timeline} period={period} mode={mode} filter={filter} />
      ) : error ? (
        <ErrorState message={error} onRetry={retry} />
      ) : (
        <Skeleton className="h-96 rounded-xl" />
      )}
      {results.data ? (
        <Results data={results.data} loading={results.loading} />
      ) : results.failed ? (
        <ErrorState message="No se pudo cargar la rentabilidad." onRetry={results.retry} />
      ) : (
        <Skeleton className="h-96 rounded-xl" />
      )}
      {timeline && <Backtest timeline={timeline} annual={annual} period={period} />}
    </div>
  );
}
