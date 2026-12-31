"use client";

import { useEffect, useState } from "react";

import { ErrorState } from "@/components/ErrorState";
import { Skeleton } from "@/components/ui/skeleton";
import { api } from "@/lib/api";
import { type CapitalPeriod, type DividendsPerformance, capitalBy, dayLabel } from "@/lib/dividends";
import { fmt, plColor } from "@/lib/format";

import { CapitalChart } from "./charts";
import { Empty } from "./SummaryView";
import { Choice, NAME, Section, TD, TH, signedPct } from "./ui";

const REASON = {
  no_price: "sin precio",
  no_cost: "coste desconocido",
  incomplete_ledger: "faltan operaciones",
} as const;

const signed = (n: number | null) => (n === null ? "—" : `${n > 0 ? "+" : ""}${fmt(n)}`);

export function ReturnView() {
  const [data, setData] = useState<DividendsPerformance | null>(null);
  const [error, setError] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const [period, setPeriod] = useState<CapitalPeriod>("year");

  useEffect(() => {
    let cancelled = false;
    api.dividendsPage
      .performance()
      .then((answer) => !cancelled && setData(answer))
      .catch((e) => {
        console.error("Failed to load the total return:", e);
        if (!cancelled) setError(true);
      });
    return () => {
      cancelled = true;
    };
  }, [attempt]);

  if (error)
    return (
      <ErrorState
        message="No se pudo cargar la rentabilidad."
        onRetry={() => {
          setError(false);
          setAttempt((n) => n + 1);
        }}
      />
    );
  if (!data) return <Skeleton className="h-96 rounded-xl" />;

  return (
    <div className="space-y-6">
      <Section
        title="Rentabilidad total por valor"
        description={
          <>
            Lo que valen hoy tus posiciones abiertas, más ventas y dividendos cobrados, menos lo que
            pagaste. Todo en euros, tras comisiones y retenciones
            {data.prices_as_of && `; precios del ${dayLabel(data.prices_as_of)}`}.
          </>
        }
      >
        {data.rows.length === 0 ? (
          <Empty>Sin posiciones abiertas.</Empty>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-xs sm:text-sm">
              <thead>
                <tr className="border-b">
                  <th className={`${NAME} text-xs font-medium text-muted-foreground`}>Valor</th>
                  {["Comprado", "Vendido", "Vale hoy", "Por precio", "Dividendos", "Total", "Total %", "TIR anual"].map((h) => (
                    <th key={h} className={TH}>{h}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {data.rows.map((r) => (
                  <tr key={r.isin} className="border-b">
                    <th scope="row" className={`${NAME} font-normal`} title={r.name}>
                      {r.name}
                      {r.reason && <div className="text-xs text-muted-foreground">{REASON[r.reason]}</div>}
                    </th>
                    {[r.bought_eur, r.sold_eur, r.value_eur].map((v, i) => (
                      <td key={i} className={TD}><span className="fv-sensitive">{fmt(v)}</span></td>
                    ))}
                    <td className={`${TD} ${plColor(r.price_result_eur ?? 0)}`}><span className="fv-sensitive">{signed(r.price_result_eur)}</span></td>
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
                  <td colSpan={5} />
                  <td className={`${TD} ${plColor(data.total_eur ?? 0)}`}><span className="fv-sensitive">{signed(data.total_eur)}</span></td>
                  <td className={`${TD} ${plColor(data.total_pct ?? 0)}`}>{signedPct(data.total_pct)}</td>
                  <td />
                </tr>
              </tfoot>
            </table>
          </div>
        )}
        <p className="mt-3 text-xs text-muted-foreground">
          {data.rows.length > 0 && data.total_eur === null &&
            "No hay total mientras a alguna posición le falte el precio, el coste o alguna operación. "}
          La TIR es el interés anual equivalente según la fecha de cada compra, venta y dividendo; solo
          sale a partir de un año. «≈»: el bróker no da la fecha de algún dividendo, solo el año.
        </p>
      </Section>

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
        {data.capital.length > 0 ? (
          <CapitalChart data={capitalBy(data.capital, period)} />
        ) : (
          <Empty>No hay compras ni ventas importadas.</Empty>
        )}
      </Section>
    </div>
  );
}
