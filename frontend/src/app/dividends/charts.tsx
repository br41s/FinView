"use client";

import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Legend,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";

import { type ForecastMonth, type YearIncome, monthLabel } from "@/lib/dividends";
import { prefersReducedMotion } from "@/lib/motion";

import { eur } from "./ui";

const SOLID = "var(--chart-1)";
/** The same money, not certain yet: same hue, lighter. */
const ESTIMATED = "color-mix(in srgb, var(--chart-1) 45%, var(--card))";
const TICK = { fill: "var(--muted-foreground)", fontSize: 11 };
const CURSOR = { fill: "color-mix(in srgb, var(--muted-foreground) 10%, transparent)" };
const MARGIN = { top: 8, right: 4, bottom: 0, left: 0 };

const compact = (v: number) =>
  Math.abs(v) >= 1000
    ? `${(v / 1000).toLocaleString("es-ES", { maximumFractionDigits: 1 })}k`
    : v.toLocaleString("es-ES", { maximumFractionDigits: 0 });

function Box({ title, lines, note }: { title: string; lines: [string, number][]; note?: string }) {
  return (
    <div className="max-w-64 rounded-lg border border-border bg-popover px-3 py-2 text-xs shadow-md">
      <div className="mb-1 font-medium text-foreground">{title}</div>
      {lines.map(([label, value]) => (
        <div key={label} className="flex justify-between gap-4 text-muted-foreground">
          <span>{label}</span>
          <span className="fv-sensitive tabular-nums text-foreground">{eur(value)}</span>
        </div>
      ))}
      {note && <div className="mt-1 text-muted-foreground">{note}</div>}
    </div>
  );
}

/** What recharts hands a custom tooltip; `T` is the row of data under the pointer. */
type TipProps<T> = { active?: boolean; payload?: readonly { payload?: T }[] };

function Frame({ height = 260, children }: { height?: number; children: React.ReactElement }) {
  return (
    <div className="fv-sensitive">
      <ResponsiveContainer width="100%" height={height}>
        {children}
      </ResponsiveContainer>
    </div>
  );
}

function ForecastTip({ active, payload }: TipProps<ForecastMonth>) {
  const m = active ? payload?.[0]?.payload : undefined;
  if (!m) return null;
  const lines: [string, number][] = [];
  if (m.published > 0) lines.push(["Fecha publicada", m.published]);
  if (m.estimated > 0) lines.push(["Estimado", m.estimated]);
  if (lines.length !== 1) lines.push(["Total", m.published + m.estimated]);
  const rest = m.names.length - 4;
  return (
    <Box
      title={monthLabel(m.month)}
      lines={lines}
      note={m.names.slice(0, 4).join(", ") + (rest > 0 ? ` y ${rest} más` : "")}
    />
  );
}

export function ForecastChart({ months }: Readonly<{ months: ForecastMonth[] }>) {
  const animate = !prefersReducedMotion();
  return (
    <Frame>
      <BarChart data={months} margin={MARGIN} barCategoryGap="25%">
        <CartesianGrid vertical={false} stroke="var(--border)" />
        <XAxis dataKey="month" tickFormatter={monthLabel} tick={TICK} tickLine={false} axisLine={false} />
        <YAxis tick={TICK} tickFormatter={compact} tickLine={false} axisLine={false} width={40} />
        <Tooltip content={<ForecastTip />} cursor={CURSOR} />
        <Legend wrapperStyle={{ fontSize: 12 }} />
        <Bar dataKey="published" name="Fecha publicada" stackId="m" fill={SOLID} isAnimationActive={animate} animationDuration={400} />
        <Bar dataKey="estimated" name="Estimado" stackId="m" fill={ESTIMATED} radius={[4, 4, 0, 0]} isAnimationActive={animate} animationDuration={400} />
      </BarChart>
    </Frame>
  );
}

function YearTip({ active, payload }: TipProps<YearIncome>) {
  const y = active ? payload?.[0]?.payload : undefined;
  if (!y) return null;
  return (
    <Box
      title={String(y.year)}
      lines={[["Cobrado", y.total]]}
      note={y.partial ? "Año sin terminar en tus datos" : undefined}
    />
  );
}

export function YearsChart({ years }: Readonly<{ years: YearIncome[] }>) {
  return (
    <Frame>
      <BarChart data={years} margin={MARGIN} barCategoryGap="30%">
        <CartesianGrid vertical={false} stroke="var(--border)" />
        <XAxis dataKey="year" tick={TICK} tickLine={false} axisLine={false} />
        <YAxis tick={TICK} tickFormatter={compact} tickLine={false} axisLine={false} width={40} />
        <Tooltip content={<YearTip />} cursor={CURSOR} />
        <Bar dataKey="total" maxBarSize={56} radius={[4, 4, 0, 0]} isAnimationActive={!prefersReducedMotion()} animationDuration={400}>
          {years.map((y) => (
            <Cell key={y.year} fill={y.partial ? ESTIMATED : SOLID} />
          ))}
        </Bar>
      </BarChart>
    </Frame>
  );
}

interface CapitalBar {
  label: string;
  bought: number;
  sold: number;
  net: number;
}

function CapitalTip({ active, payload }: TipProps<CapitalBar>) {
  const c = active ? payload?.[0]?.payload : undefined;
  if (!c) return null;
  return <Box title={c.label} lines={[["Compras", c.bought], ["Ventas", c.sold], ["Neto invertido", c.net]]} />;
}

/** Purchases above the line, sales below it. */
export function CapitalChart({ data }: Readonly<{ data: CapitalBar[] }>) {
  const animate = !prefersReducedMotion();
  return (
    <Frame>
      <BarChart data={data} margin={MARGIN} stackOffset="sign" barCategoryGap="25%">
        <CartesianGrid vertical={false} stroke="var(--border)" />
        <XAxis dataKey="label" tick={TICK} tickLine={false} axisLine={false} minTickGap={8} />
        <YAxis tick={TICK} tickFormatter={compact} tickLine={false} axisLine={false} width={44} />
        <Tooltip content={<CapitalTip />} cursor={CURSOR} />
        <Legend wrapperStyle={{ fontSize: 12 }} />
        <ReferenceLine y={0} stroke="var(--muted-foreground)" />
        <Bar dataKey="bought" name="Compras" stackId="c" fill={SOLID} maxBarSize={56} isAnimationActive={animate} animationDuration={400} />
        <Bar dataKey={(c: CapitalBar) => -c.sold} name="Ventas" stackId="c" fill="var(--chart-2)" maxBarSize={56} isAnimationActive={animate} animationDuration={400} />
      </BarChart>
    </Frame>
  );
}

export interface SnowballBar {
  year: number;
  income: number;
  simulated: boolean;
}

function SnowballTip({ active, payload }: TipProps<SnowballBar>) {
  const y = active ? payload?.[0]?.payload : undefined;
  if (!y) return null;
  return <Box title={String(y.year)} lines={[[y.simulated ? "Simulado" : "Cobrado", y.income]]} />;
}

export function SnowballChart({ data }: Readonly<{ data: SnowballBar[] }>) {
  return (
    <Frame height={320}>
      <BarChart data={data} margin={MARGIN} barCategoryGap="20%">
        <CartesianGrid vertical={false} stroke="var(--border)" />
        <XAxis dataKey="year" tick={TICK} tickLine={false} axisLine={false} minTickGap={12} />
        <YAxis tick={TICK} tickFormatter={compact} tickLine={false} axisLine={false} width={44} />
        <Tooltip content={<SnowballTip />} cursor={CURSOR} />
        <Bar dataKey="income" radius={[4, 4, 0, 0]} maxBarSize={48} isAnimationActive={!prefersReducedMotion()} animationDuration={300}>
          {data.map((y) => (
            <Cell key={y.year} fill={y.simulated ? ESTIMATED : SOLID} />
          ))}
        </Bar>
      </BarChart>
    </Frame>
  );
}
