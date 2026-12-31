"use client";

import { useEffect, useState } from "react";

import { BarList, Choice, SELECT, Section } from "@/app/dividends/ui";
import { ErrorState } from "@/components/ErrorState";
import { Skeleton } from "@/components/ui/skeleton";
import { type AllocationBy, type AllocationMeasure, type AllocationRow, allocate } from "@/lib/allocation";
import { api } from "@/lib/api";

/** How the portfolio is spread, by what is worth or by what it cost. */
export function AllocationCard({ ready }: Readonly<{ ready: boolean }>) {
  const [rows, setRows] = useState<AllocationRow[] | null>(null);
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const [by, setBy] = useState<AllocationBy>("isin");
  const [measure, setMeasure] = useState<AllocationMeasure>("value_eur");

  // Once today's prices are stored, so it agrees with the table above.
  useEffect(() => {
    if (!ready) return;
    let cancelled = false;
    api.portfolio
      .allocation()
      .then((answer) => !cancelled && setRows(answer))
      .catch((e) => {
        console.error("Failed to load the allocation:", e);
        if (!cancelled) setFailed(true);
      });
    return () => {
      cancelled = true;
    };
  }, [ready, attempt]);

  if (failed)
    return (
      <ErrorState
        message="No se pudo cargar el reparto."
        onRetry={() => {
          setFailed(false);
          setAttempt((n) => n + 1);
        }}
      />
    );
  if (!rows) return <Skeleton className="h-80 rounded-xl" />;
  const { groups, missing } = allocate(rows, by, measure);

  return (
    <Section
      title="Reparto de la cartera"
      description={
        by === "country"
          ? "Por el país donde se emitió cada valor. El de sus ingresos está en la exposición por región."
          : by === "currency"
            ? "Por la divisa en que cotiza cada valor."
            : "Porcentaje sobre el total que se muestra."
      }
      actions={
        <div className="flex flex-wrap gap-2">
          <Choice
            label="Medir por"
            value={measure}
            onChange={setMeasure}
            options={[{ value: "value_eur", label: "Valor actual" }, { value: "cost_eur", label: "Coste" }]}
          />
          <select
            aria-label="Repartir por"
            className={SELECT}
            value={by}
            onChange={(e) => setBy(e.target.value as AllocationBy)}
          >
            <option value="isin">Por valor</option>
            <option value="kind">Por tipo</option>
            <option value="country">Por país</option>
            <option value="currency">Por divisa</option>
            <option value="broker">Por bróker</option>
          </select>
        </div>
      }
    >
      <BarList rows={groups} />
      {missing.length > 0 && (
        <p className="mt-3 text-xs text-muted-foreground">
          Fuera del reparto por no tener {measure === "value_eur" ? "precio" : "coste conocido"}:{" "}
          {missing.join(", ")}.
        </p>
      )}
    </Section>
  );
}
