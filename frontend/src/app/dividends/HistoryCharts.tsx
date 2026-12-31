"use client";

import { useState } from "react";

import {
  type DividendsFilter,
  type DividendsTimeline,
  type Mode,
  type Period,
  backtestGrowth,
  dayLabel,
  periodStart,
  timelinePoints,
} from "@/lib/dividends";
import { plColor } from "@/lib/format";

import { IncomeChart, ReturnChart, ValueChart, YieldChart } from "./charts";
import { GAPS } from "./gaps";
import { Empty } from "./SummaryView";
import { SELECT, Section, eur, signedPct } from "./ui";

/** Who is not in the lines, and why. */
function Missing({ timeline: t }: { timeline: DividendsTimeline }) {
  if (t.missing.length === 0) return null;
  return (
    <details className="mt-3 text-xs text-muted-foreground">
      <summary className="cursor-pointer">
        Faltan {t.missing.length} de {t.missing.length + t.included} valores que has tenido
      </summary>
      <ul className="mt-1 space-y-0.5">
        {t.missing.map((m) => (
          <li key={m.isin}>
            {m.name}
            {!m.open && " (vendido)"}: {GAPS[m.reason]}
          </li>
        ))}
      </ul>
    </details>
  );
}

export function HistoryCharts({
  timeline: t,
  period,
  mode,
  filter,
}: Readonly<{ timeline: DividendsTimeline; period: Period; mode: Mode; filter: DividendsFilter }>) {
  const [benchmark, setBenchmark] = useState("");
  const [dividends, setDividends] = useState(true);
  const chosen = t.benchmarks.find((b) => b.key === benchmark) ?? null;
  const points = timelinePoints(t, period, dividends ? mode : "price", benchmark);
  const last = points.at(-1);
  const start = periodStart(t.today, period);
  const younger = start !== null && t.days.length > 0 && t.days[0] > start;
  const drawn = Boolean(chosen) && last?.other != null;
  const scope = Object.values(filter).some(Boolean) ? "los valores del filtro" : "tu cartera";

  return (
    <div className="grid gap-6 xl:grid-cols-2">
      <Section
        title={t.missing.length > 0 ? `Valor de ${t.included} valores en el tiempo` : "Valor en el tiempo"}
        description={`Lo que valía ${scope} cada semana y lo que te había costado, según tus operaciones y los cierres de Yahoo Finance.`}
      >
        {last ? (
          <>
            <p className="mb-3 text-sm">
              Hoy: <strong className="fv-sensitive">{eur(last.value)}</strong>
              {last.cost !== null && (
                <span className="text-muted-foreground">
                  , con un coste de <span className="fv-sensitive">{eur(last.cost)}</span>
                </span>
              )}
            </p>
            <ValueChart points={points} />
            {t.cost_eur.includes(null) && (
              <p className="mt-3 text-xs text-muted-foreground">
                La línea del coste se corta mientras no se conoce el de alguna posición.
              </p>
            )}
          </>
        ) : (
          <Empty>Todavía no hay historial de precios de tus valores.</Empty>
        )}
        <Missing timeline={t} />
      </Section>

      <Section
        title="Rentabilidad en el tiempo"
        description="Cuánto ha rendido cada euro invertido, sin que cuente cuándo metiste o sacaste dinero."
        actions={
          <select
            aria-label="Comparar con"
            value={benchmark}
            onChange={(e) => setBenchmark(e.target.value)}
            disabled={t.benchmarks.length === 0}
            className={SELECT}
          >
            <option value="">Comparar con…</option>
            {t.benchmarks.map((b) => (
              <option key={b.key} value={b.key}>{b.name}</option>
            ))}
          </select>
        }
      >
        {last ? (
          <>
            <p className="mb-3 text-sm">
              {younger || start === null ? `Desde el ${dayLabel(points[0].day)}` : "En el periodo"}:{" "}
              <strong className={plColor(last.own)}>{signedPct(last.own)}</strong>
              {drawn && chosen && (
                <span className="text-muted-foreground">
                  ; {chosen.name}: {signedPct(last.other)}
                </span>
              )}
            </p>
            <ReturnChart points={points} other={drawn && chosen ? chosen.name : null} />
            <label className="mt-3 flex items-center gap-2 text-sm">
              <input
                type="checkbox"
                checked={dividends}
                onChange={(e) => setDividends(e.target.checked)}
                className="size-4 accent-[var(--primary)]"
              />
              Contar tus dividendos {mode === "net" ? "netos" : "brutos"}
            </label>
            <p className="mt-2 text-xs text-muted-foreground">
              {chosen && !drawn && `El fondo que sigue al ${chosen.name} aún no cotizaba al empezar el periodo. `}
              {drawn && "El índice es un fondo que lo sigue, en euros y con sus dividendos. "}
              {t.undated && "Los dividendos de ING y DEGIRO cuentan a 31 de diciembre. "}
              Rentabilidades pasadas no garantizan las futuras.
            </p>
          </>
        ) : (
          <Empty>Todavía no hay historial de precios de tus valores.</Empty>
        )}
      </Section>
    </div>
  );
}

const SPANS = [1, 5, 9] as const;

/** Today's shares as if they had been held for ten years. */
export function Backtest({
  timeline: t,
  annual,
  period,
}: Readonly<{ timeline: DividendsTimeline; annual: number; period: Period }>) {
  const [adjusted, setAdjusted] = useState(false);
  const key = adjusted ? "eur_today_rate" : "eur";
  const start = periodStart(t.today, period);
  const yields = t.backtest_yield.filter((y) => start === null || y.day >= start);
  const income = [
    ...t.backtest_income.map((y) => ({ label: String(y.year), income: y[key], forecast: false })),
    { label: "12 m.", income: annual, forecast: true },
  ];
  const growth = SPANS.map((span) => ({ span, value: backtestGrowth(t.backtest_income, key, span) })).filter(
    (g) => g.value !== null,
  );
  if (t.backtest_holdings === 0) return null;
  return (
    <div className="grid gap-6 xl:grid-cols-2">
      <Section
        title="Rentabilidad por dividendo en el tiempo"
        description="Dividendos brutos de los doce meses anteriores entre el precio de entonces, como si siempre hubieras tenido tus acciones de hoy."
      >
        <YieldChart points={yields} />
      </Section>
      <Section
        title="Diez años de dividendos con tus acciones de hoy"
        description="Lo que habrían pagado cada año, en bruto, si siempre las hubieras tenido, y la previsión a 12 meses."
      >
        <IncomeChart data={income} />
        <label className="mt-3 flex items-center gap-2 text-sm">
          <input
            type="checkbox"
            checked={adjusted}
            onChange={(e) => setAdjusted(e.target.checked)}
            className="size-4 accent-[var(--primary)]"
          />
          Con el cambio de divisa de hoy
        </label>
        <p className="mt-2 text-xs text-muted-foreground">
          {growth.length > 0 &&
            `Aumento anual medio: ${growth
              .map((g) => `${signedPct(g.value)} en ${g.span} ${g.span === 1 ? "año" : "años"}`)
              .join(" · ")}. `}
          Una empresa que aún no cotizaba o no pagaba cuenta como cero ese año.
        </p>
      </Section>
    </div>
  );
}
