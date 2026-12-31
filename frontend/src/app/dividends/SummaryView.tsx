"use client";

import { type ReactNode, useState } from "react";

import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import {
  type DividendsOverview,
  type Mode,
  type UpcomingDividend,
  amountOf,
  byMonth,
  byYear,
  dayLabel,
  incomeGrowth,
  monthsAcrossYears,
} from "@/lib/dividends";

import { ForecastChart, MonthsAcrossYearsChart, YearsChart } from "./charts";
import { Choice, Section, eur, pct, signedPct } from "./ui";

const STATUS = {
  declared: "Pago pendiente",
  announced: "Fecha publicada",
  estimated: "Estimado",
} as const;

function Stat({ title, value, note }: { title: string; value: ReactNode; note: ReactNode }) {
  return (
    <Card>
      <CardHeader className="pb-1">
        <CardTitle className="text-sm font-medium">{title}</CardTitle>
      </CardHeader>
      <CardContent>
        <div className="text-2xl font-bold">{value}</div>
        <p className="text-xs text-muted-foreground">{note}</p>
      </CardContent>
    </Card>
  );
}

export function PaymentRow({ dividend: d, mode }: { dividend: UpcomingDividend; mode: Mode }) {
  return (
    <li className="flex items-baseline justify-between gap-3 py-2 text-sm">
      <div className="min-w-0">
        <div className="truncate">{d.name}</div>
        <div className="text-xs text-muted-foreground">
          {dayLabel(d.pay_date)}
          {d.pay_basis === "ex_date" && " (día ex-dividendo)"} · {STATUS[d.status]}
        </div>
      </div>
      <span className="fv-sensitive shrink-0 tabular-nums">{eur(amountOf(d, mode))}</span>
    </li>
  );
}

export function SummaryView({ data, mode }: Readonly<{ data: DividendsOverview; mode: Mode }>) {
  const { summary } = data;
  const known = summary.covered > 0;
  const annual = (mode === "net" ? summary.annual_net_eur : summary.annual_gross_eur) ?? 0;
  const years = byYear(data, mode);
  const lastYear = years.filter((y) => !y.partial).at(-1);
  const running = years.find((y) => y.partial);
  const growth = ([1, 3, 5, 10] as const)
    .map((span) => ({ span, value: incomeGrowth(years, span) }))
    .filter((g) => g.value !== null);
  const next = data.upcoming.slice(0, 8);
  const [by, setBy] = useState<"year" | "month">("year");
  const across = monthsAcrossYears(data, mode, 4);

  return (
    <div className="space-y-6">
      <div className="fv-stagger grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Stat
          title="Próximos 12 meses"
          value={<span className="fv-sensitive">{known ? eur(annual) : "—"}</span>}
          note={`Previsión de ${summary.covered} de ${summary.holdings} posiciones`}
        />
        <Stat
          title="Media al mes"
          value={<span className="fv-sensitive">{known ? eur(annual / 12) : "—"}</span>}
          note={mode === "net" ? "Tras las retenciones habituales" : "Antes de retenciones"}
        />
        <Stat
          title="Rentabilidad por dividendo"
          value={pct(summary.yield_pct, 2)}
          note={`Bruta. Sobre tu coste: ${pct(summary.yield_on_cost_pct, 2)}`}
        />
        <Stat
          title={lastYear ? `Cobrado en ${lastYear.year}` : "Cobrado"}
          value={<span className="fv-sensitive">{lastYear ? eur(lastYear.total) : "—"}</span>}
          note={
            running ? (
              <>
                {running.year}, sin terminar: <span className="fv-sensitive">{eur(running.total)}</span>
              </>
            ) : (
              "Según tus archivos importados"
            )
          }
        />
      </div>

      <div className="grid gap-6 lg:grid-cols-3">
        <div className="lg:col-span-2">
          <Section
            title="Previsión mes a mes"
            description="Los pagos del último año, un año después y con el mismo importe: no supone subidas. La línea discontinua es la media al mes."
          >
            {data.upcoming.length > 0 ? (
              <ForecastChart months={byMonth(data, mode)} />
            ) : (
              <Empty>No hay pagos previstos en los próximos 12 meses.</Empty>
            )}
          </Section>
        </div>
        <Section title="Próximos pagos">
          {next.length > 0 ? (
            <ul className="divide-y">
              {next.map((d) => (
                <PaymentRow key={`${d.isin}-${d.ex_date}`} dividend={d} mode={mode} />
              ))}
            </ul>
          ) : (
            <Empty>Nada previsto.</Empty>
          )}
        </Section>
      </div>

      <Section
        title={by === "year" ? "Cobrado por año" : "Mes a mes, por años"}
        actions={
          <Choice
            label="Ver por"
            value={by}
            onChange={setBy}
            options={[{ value: "year", label: "Año" }, { value: "month", label: "Mes" }]}
          />
        }
        description={
          data.last_received
            ? `Dividendos de tus archivos importados; el último es del ${dayLabel(data.last_received)}.`
            : "Dividendos de tus archivos importados."
        }
      >
        {years.length > 0 && by === "month" ? (
          <>
            <MonthsAcrossYearsChart years={across.years} months={across.months} />
            {across.undated && (
              <p className="mt-3 text-xs text-muted-foreground">
                No incluye los dividendos de ING y DEGIRO: su informe solo da el total del año.
              </p>
            )}
          </>
        ) : years.length > 0 ? (
          <>
            <YearsChart years={years} />
            {growth.length > 0 && (
              <p className="mt-3 text-sm text-muted-foreground">
                Crecimiento anual medio:{" "}
                {growth
                  .map((g) => `${signedPct(g.value)} en ${g.span} ${g.span === 1 ? "año" : "años"}`)
                  .join(" · ")}
                . Incluye el efecto de tus compras y ventas.
              </p>
            )}
          </>
        ) : (
          <Empty>Aún no hay dividendos importados.</Empty>
        )}
      </Section>
    </div>
  );
}

export function Empty({ children }: Readonly<{ children: ReactNode }>) {
  return <p className="py-8 text-center text-sm text-muted-foreground">{children}</p>;
}
