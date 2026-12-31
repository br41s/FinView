"use client";

import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Legend,
  Line,
  LineChart,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";

import {
  type ForecastMonth,
  type MonthAcrossYears,
  type TimelinePoint,
  type YearIncome,
  dayLabel,
  monthLabel,
} from "@/lib/dividends";
import { prefersReducedMotion } from "@/lib/motion";

import { eur, pct, signedPct } from "./ui";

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

function Box({
  title,
  lines,
  note,
  format = eur,
}: {
  title: string;
  lines: [string, number][];
  note?: string;
  format?: (n: number) => string;
}) {
  return (
    <div className="max-w-64 rounded-lg border border-border bg-popover px-3 py-2 text-xs shadow-md">
      <div className="mb-1 font-medium text-foreground">{title}</div>
      {lines.map(([label, value]) => (
        <div key={label} className="flex justify-between gap-4 text-muted-foreground">
          <span>{label}</span>
          <span className="fv-sensitive tabular-nums text-foreground">{format(value)}</span>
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
  // Twelve months of payments: a thirteenth bar is the end of the same year.
  const average = months.reduce((sum, m) => sum + m.published + m.estimated, 0) / 12;
  return (
    <Frame>
      <BarChart data={months} margin={MARGIN} barCategoryGap="25%">
        <CartesianGrid vertical={false} stroke="var(--border)" />
        <XAxis dataKey="month" tickFormatter={monthLabel} tick={TICK} tickLine={false} axisLine={false} />
        <YAxis tick={TICK} tickFormatter={compact} tickLine={false} axisLine={false} width={40} />
        <Tooltip content={<ForecastTip />} cursor={CURSOR} />
        <Legend wrapperStyle={{ fontSize: 12 }} />
        <ReferenceLine y={average} stroke="var(--muted-foreground)" strokeDasharray="4 4" />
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

/** Years in order, so one hue from light to dark; the forecast is another thing, another hue. */
const YEAR_SHADES = [25, 45, 70, 100].map((n) => `color-mix(in srgb, var(--chart-1) ${n}%, var(--card))`);

function MonthsTip({ active, payload, years }: TipProps<MonthAcrossYears> & { years: number[] }) {
  const m = active ? payload?.[0]?.payload : undefined;
  if (!m) return null;
  const lines = [...years.map((y) => [String(y), m.values[y] ?? 0] as [string, number])];
  if (m.values.next) lines.push(["Previsión", m.values.next]);
  return <Box title={m.label} lines={lines} />;
}

/** The same month side by side, year against year. */
export function MonthsAcrossYearsChart({ years, months }: Readonly<{ years: number[]; months: MonthAcrossYears[] }>) {
  const animate = !prefersReducedMotion();
  const shades = YEAR_SHADES.slice(-years.length);
  return (
    <Frame height={300}>
      <BarChart data={months} margin={MARGIN} barCategoryGap="15%" barGap={1}>
        <CartesianGrid vertical={false} stroke="var(--border)" />
        <XAxis dataKey="label" tick={TICK} tickLine={false} axisLine={false} />
        <YAxis tick={TICK} tickFormatter={compact} tickLine={false} axisLine={false} width={40} />
        <Tooltip content={<MonthsTip years={years} />} cursor={CURSOR} />
        <Legend wrapperStyle={{ fontSize: 12 }} itemSorter={null} />
        {years.map((y, i) => (
          <Bar key={y} dataKey={(m: MonthAcrossYears) => m.values[y] ?? 0} name={String(y)} fill={shades[i]} radius={[2, 2, 0, 0]} isAnimationActive={animate} animationDuration={400} />
        ))}
        <Bar dataKey={(m: MonthAcrossYears) => m.values.next ?? 0} name="Previsión" fill="var(--chart-2)" radius={[2, 2, 0, 0]} isAnimationActive={animate} animationDuration={400} />
      </BarChart>
    </Frame>
  );
}

const DAY_AXIS = {
  tick: TICK,
  tickLine: false,
  axisLine: false,
  minTickGap: 40,
  tickFormatter: (day: string) => monthLabel(day.slice(0, 7)),
} as const;

function ValueTip({ active, payload }: TipProps<TimelinePoint>) {
  const p = active ? payload?.[0]?.payload : undefined;
  if (!p) return null;
  const lines: [string, number][] = [["Valor", p.value]];
  if (p.cost !== null) lines.push(["Coste", p.cost], ["Diferencia", p.value - p.cost]);
  return <Box title={dayLabel(p.day)} lines={lines} />;
}

export function ValueChart({ points }: Readonly<{ points: TimelinePoint[] }>) {
  return (
    <Frame height={300}>
      <LineChart data={points} margin={MARGIN}>
        <CartesianGrid vertical={false} stroke="var(--border)" />
        <XAxis dataKey="day" {...DAY_AXIS} />
        <YAxis tick={TICK} tickFormatter={compact} tickLine={false} axisLine={false} width={44} />
        <Tooltip content={<ValueTip />} />
        <Legend wrapperStyle={{ fontSize: 12 }} />
        <Line dataKey="value" name="Valor" stroke={SOLID} strokeWidth={2} dot={false} isAnimationActive={false} />
        <Line dataKey="cost" name="Coste" type="stepAfter" stroke="var(--muted-foreground)" strokeDasharray="4 4" dot={false} isAnimationActive={false} />
      </LineChart>
    </Frame>
  );
}

function ReturnTip({ active, payload, other }: TipProps<TimelinePoint> & { other: string | null }) {
  const p = active ? payload?.[0]?.payload : undefined;
  if (!p) return null;
  const lines: [string, number][] = [["Tu cartera", p.own]];
  if (other && p.other !== null) lines.push([other, p.other]);
  return <Box title={dayLabel(p.day)} lines={lines} format={signedPct} />;
}

export function ReturnChart({ points, other }: Readonly<{ points: TimelinePoint[]; other: string | null }>) {
  return (
    <ResponsiveContainer width="100%" height={300}>
      <LineChart data={points} margin={MARGIN}>
        <CartesianGrid vertical={false} stroke="var(--border)" />
        <XAxis dataKey="day" {...DAY_AXIS} />
        <YAxis tick={TICK} tickFormatter={(v: number) => pct(v, 0)} tickLine={false} axisLine={false} width={48} />
        <Tooltip content={<ReturnTip other={other} />} />
        <Legend wrapperStyle={{ fontSize: 12 }} />
        <ReferenceLine y={0} stroke="var(--muted-foreground)" />
        <Line dataKey="own" name="Tu cartera" stroke={SOLID} strokeWidth={2} dot={false} isAnimationActive={false} />
        {other && <Line dataKey="other" name={other} stroke="var(--chart-2)" strokeWidth={2} dot={false} isAnimationActive={false} />}
      </LineChart>
    </ResponsiveContainer>
  );
}

function YieldTip({ active, payload }: TipProps<{ day: string; pct: number }>) {
  const p = active ? payload?.[0]?.payload : undefined;
  return p ? <Box title={dayLabel(p.day)} lines={[["Rentabilidad", p.pct]]} format={(n) => pct(n, 2)} /> : null;
}

export function YieldChart({ points }: Readonly<{ points: { day: string; pct: number }[] }>) {
  return (
    <ResponsiveContainer width="100%" height={260}>
      <LineChart data={points} margin={MARGIN}>
        <CartesianGrid vertical={false} stroke="var(--border)" />
        <XAxis dataKey="day" {...DAY_AXIS} />
        <YAxis tick={TICK} tickFormatter={(v: number) => pct(v, 2)} tickLine={false} axisLine={false} width={60} domain={["auto", "auto"]} />
        <Tooltip content={<YieldTip />} />
        <Line dataKey="pct" stroke={SOLID} strokeWidth={2} dot={false} isAnimationActive={false} />
      </LineChart>
    </ResponsiveContainer>
  );
}

export interface IncomeBar {
  label: string;
  income: number;
  forecast: boolean;
}

function IncomeTip({ active, payload }: TipProps<IncomeBar>) {
  const y = active ? payload?.[0]?.payload : undefined;
  return y ? <Box title={y.label} lines={[[y.forecast ? "Previsión" : "Habrían pagado", y.income]]} /> : null;
}

export function IncomeChart({ data }: Readonly<{ data: IncomeBar[] }>) {
  return (
    <Frame>
      <BarChart data={data} margin={MARGIN} barCategoryGap="25%">
        <CartesianGrid vertical={false} stroke="var(--border)" />
        <XAxis dataKey="label" tick={TICK} tickLine={false} axisLine={false} />
        <YAxis tick={TICK} tickFormatter={compact} tickLine={false} axisLine={false} width={44} />
        <Tooltip content={<IncomeTip />} cursor={CURSOR} />
        <Bar dataKey="income" maxBarSize={48} radius={[4, 4, 0, 0]} isAnimationActive={!prefersReducedMotion()} animationDuration={400}>
          {data.map((y) => (
            <Cell key={y.label} fill={y.forecast ? ESTIMATED : SOLID} />
          ))}
        </Bar>
      </BarChart>
    </Frame>
  );
}
