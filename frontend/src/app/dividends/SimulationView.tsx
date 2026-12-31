"use client";

import { useId, useState } from "react";

import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { type DividendsOverview, type Mode, byYear, parseInput, simulate } from "@/lib/dividends";

import { SnowballChart } from "./charts";
import { Empty } from "./SummaryView";
import { Choice, Section, eur } from "./ui";

function Field({
  label,
  text,
  onText,
}: {
  label: string;
  text: string;
  onText: (text: string) => void;
}) {
  const id = useId();
  return (
    <div className="space-y-1.5">
      <Label htmlFor={id}>{label}</Label>
      <Input id={id} inputMode="decimal" value={text} onChange={(e) => onText(e.target.value)} />
    </div>
  );
}

const HORIZONS = [
  { value: "10", label: "10 años" },
  { value: "20", label: "20" },
  { value: "30", label: "30" },
  { value: "40", label: "40" },
] as const;

export function SimulationView({ data, mode }: Readonly<{ data: DividendsOverview; mode: Mode }>) {
  const { summary } = data;
  const [horizon, setHorizon] = useState<(typeof HORIZONS)[number]["value"]>("20");
  const [growth, setGrowth] = useState("0");
  const [contribution, setContribution] = useState("0");
  const [yieldText, setYieldText] = useState(
    summary.yield_pct === null ? "3" : String(summary.yield_pct).replace(".", ","),
  );
  const [reinvest, setReinvest] = useState(true);

  const start = (mode === "net" ? summary.annual_net_eur : summary.annual_gross_eur) ?? 0;
  const kept = mode === "net" && summary.annual_gross_eur > 0 ? start / summary.annual_gross_eur : 1;
  const result = simulate({
    start,
    years: Number(horizon),
    growthPct: parseInput(growth, -20, 20) ?? 0,
    monthlyContribution: parseInput(contribution, 0, 100_000) ?? 0,
    yieldPct: (parseInput(yieldText, 0, 20) ?? 0) * kept,
    reinvest,
  });

  // The first simulated year is the next twelve months; what was received before it leads in.
  const first = Number(data.today.slice(0, 4)) + (data.today.slice(5, 7) === "12" ? 1 : 0);
  const bars = [
    ...byYear(data, mode)
      .filter((y) => !y.partial && y.year < first)
      .map((y) => ({ year: y.year, income: y.total, simulated: false })),
    ...result.map((r, i) => ({ year: first + i, income: r.income, simulated: true })),
  ];
  const last = result[result.length - 1];

  return (
    <Section
      title="Bola de nieve"
      description="Una simulación con los supuestos que tú pongas, no una previsión: parte de tus próximos 12 meses y no cuenta caídas, recortes ni inflación."
      actions={<Choice label="Años a simular" value={horizon} onChange={setHorizon} options={HORIZONS} />}
    >
      <div className="grid gap-4 sm:grid-cols-3">
        <Field label="Subida anual del dividendo (%)" text={growth} onText={setGrowth} />
        <Field label="Aportación mensual (€)" text={contribution} onText={setContribution} />
        <Field label="Rentabilidad bruta de lo nuevo (%)" text={yieldText} onText={setYieldText} />
      </div>
      <label className="mt-3 flex w-fit cursor-pointer items-center gap-2 text-sm">
        <input
          type="checkbox"
          checked={reinvest}
          onChange={(e) => setReinvest(e.target.checked)}
          className="h-4 w-4 accent-(--chart-1)"
        />
        Reinvertir los dividendos
      </label>
      {start <= 0 && !parseInput(contribution, 0, 100_000) ? (
        <Empty>Sin dividendos previstos: pon una aportación para simular.</Empty>
      ) : (
        <>
          <p className="my-4 text-sm">
            En {first + result.length - 1}:{" "}
            <strong className="fv-sensitive tabular-nums">{eur(last.income)}</strong> al año (
            <span className="fv-sensitive tabular-nums">{eur(last.income / 12)}</span> al mes) y{" "}
            <span className="fv-sensitive tabular-nums">{eur(last.accumulated)}</span> cobrados en total.
          </p>
          <SnowballChart data={bars} />
          <p className="mt-2 text-xs text-muted-foreground">
            Color intenso: cobrado de verdad. Color claro: simulado.
          </p>
        </>
      )}
    </Section>
  );
}
