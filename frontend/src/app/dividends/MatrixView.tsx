"use client";

import { useState } from "react";

import { type DividendsOverview, type Mode, byYear, dividendMatrix } from "@/lib/dividends";
import { saveCsv } from "@/lib/csv";
import { fmt } from "@/lib/format";

import { Empty } from "./SummaryView";
import { CsvButton, NAME, SELECT, Section, TD, TH } from "./ui";

export function MatrixView({ data, mode }: Readonly<{ data: DividendsOverview; mode: Mode }>) {
  const [chosen, setChosen] = useState("next");
  const period = chosen === "next" || chosen === "years" ? chosen : Number(chosen);
  const years = byYear(data, mode);
  const matrix = dividendMatrix(data, period, mode);
  const max = Math.max(0, ...matrix.rows.flatMap((r) => Object.values(r.cells)));
  const undated = matrix.columns.some((c) => c.key === "undated");
  const running = period === "years" && years.some((y) => y.partial);

  const cents = (n: number | undefined) => (n ? Math.round(n * 100) / 100 : null);
  const save = () =>
    saveCsv(`dividendos-${chosen === "next" ? "proximos-12-meses" : chosen === "years" ? "por-anos" : chosen}.csv`, [
      ["Valor", ...matrix.columns.map((c) => c.label), "Total"],
      ...matrix.rows.map((r) => [r.name, ...matrix.columns.map((c) => cents(r.cells[c.key])), cents(r.total)]),
      ["Total", ...matrix.columns.map((c) => cents(matrix.totals[c.key])), cents(matrix.total)],
    ]);

  return (
    <Section
      title="Quién paga y cuándo"
      description={
        period === "next"
          ? "Previsión por mes de pago, en euros."
          : "Lo cobrado según tus archivos importados, en euros."
      }
      actions={
        <div className="flex gap-2">
        <select
          aria-label="Periodo de la matriz"
          value={chosen}
          onChange={(e) => setChosen(e.target.value)}
          className={SELECT}
        >
          <option value="next">Próximos 12 meses</option>
          <option value="years">Todos los años</option>
          {[...years].reverse().map((y) => (
            <option key={y.year} value={y.year}>
              {y.year}
            </option>
          ))}
        </select>
        {matrix.rows.length > 0 && <CsvButton onClick={save} />}
        </div>
      }
    >
      {matrix.rows.length === 0 ? (
        <Empty>No hay dividendos en este periodo.</Empty>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full text-xs">
            <thead>
              <tr className="border-b">
                <th className={`${NAME} text-xs font-medium text-muted-foreground`}>Valor</th>
                {matrix.columns.map((c) => (
                  <th key={c.key} className={TH}>{c.label}</th>
                ))}
                <th className={TH}>Total</th>
              </tr>
            </thead>
            <tbody>
              {matrix.rows.map((r) => (
                <tr key={r.key} className="border-b">
                  <th scope="row" className={`${NAME} font-normal`} title={r.name}>{r.name}</th>
                  {matrix.columns.map((c) => {
                    const value = r.cells[c.key];
                    return (
                      <td
                        key={c.key}
                        className={TD}
                        style={
                          value
                            ? {
                                backgroundColor: `color-mix(in srgb, var(--chart-1) ${Math.round(8 + (value / max) * 32)}%, transparent)`,
                              }
                            : undefined
                        }
                      >
                        {value ? <span className="fv-sensitive">{fmt(value)}</span> : ""}
                      </td>
                    );
                  })}
                  <td className={`${TD} font-medium`}><span className="fv-sensitive">{fmt(r.total)}</span></td>
                </tr>
              ))}
            </tbody>
            <tfoot>
              <tr className="font-medium">
                <th scope="row" className={`${NAME} font-medium`}>Total</th>
                {matrix.columns.map((c) => (
                  <td key={c.key} className={TD}>
                    <span className="fv-sensitive">{matrix.totals[c.key] ? fmt(matrix.totals[c.key]) : ""}</span>
                  </td>
                ))}
                <td className={TD}><span className="fv-sensitive">{fmt(matrix.total)}</span></td>
              </tr>
            </tfoot>
          </table>
        </div>
      )}
      {(undated || running) && (
        <p className="mt-3 text-xs text-muted-foreground">
          {undated && "«Sin mes»: el informe del bróker (ING, DEGIRO) solo da el total del año. "}
          {running && "* Año sin terminar en tus datos."}
        </p>
      )}
    </Section>
  );
}
