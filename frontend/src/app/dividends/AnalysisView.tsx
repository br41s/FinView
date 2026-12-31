"use client";

import { useCallback, useEffect, useState } from "react";

import { Button } from "@/components/ui/button";
import { SortHeader, type SortDir } from "@/components/SortHeader";
import { Skeleton } from "@/components/ui/skeleton";
import { countryName } from "@/lib/allocation";
import { api } from "@/lib/api";
import {
  type DividendHolding,
  type DividendsBreakdown,
  type DividendsFilter,
  type DividendsOverview,
  type Mode,
  amountOf,
  byYear,
  dayLabel,
  frequencyName,
} from "@/lib/dividends";
import { type ExposureBucket, isUnknownBucket } from "@/lib/exposure";
import { fmt, plColor } from "@/lib/format";

import { Empty } from "./SummaryView";
import { BarList, Choice, NAME, SELECT, Section, TD, eur, pct, signedPct } from "./ui";

type Dimension = "company" | "country" | "sector" | "geography" | "currency";
const TOP = 12;

const income = (h: DividendHolding, mode: Mode) =>
  (mode === "net" ? h.annual_net_eur : h.annual_gross_eur) ?? 0;

const fromBuckets = (buckets: ExposureBucket[]) =>
  buckets.map((b) => ({ key: b.key, label: b.label, value: b.value_eur, muted: isUnknownBucket(b.key) }));

/** What was collected in *year* per company, or per country where the ISIN is known. */
function collected(data: DividendsOverview, mode: Mode, year: number, by: "company" | "country") {
  const sums = new Map<string, { label: string; value: number }>();
  for (const r of data.received) {
    if (r.year !== year) continue;
    const code = /^[A-Z]{2}[A-Z0-9]{9}\d$/.test(r.key) ? r.key.slice(0, 2) : null;
    const [key, label] =
      by === "company" ? [r.key, r.name] : code ? [code, countryName(code)] : ["—", "Sin ISIN en el informe"];
    const sum = sums.get(key) ?? { label, value: 0 };
    sum.value += amountOf(r, mode);
    sums.set(key, sum);
  }
  return [...sums].map(([key, sum]) => ({ key, ...sum })).sort((a, b) => b.value - a.value);
}

function folded(rows: { key: string; label: string; value: number }[]) {
  const rest = rows.slice(TOP);
  return rest.length === 0
    ? rows
    : [
        ...rows.slice(0, TOP),
        { key: "rest", label: `Otras ${rest.length}`, value: rest.reduce((s, r) => s + r.value, 0), muted: true },
      ];
}

function Breakdown({ data, mode, filter }: { data: DividendsOverview; mode: Mode; filter: DividendsFilter }) {
  const [chosenYear, setYear] = useState("next");
  const years = byYear(data, mode).map((y) => y.year).reverse();
  // A filter can leave the chosen year with nothing in it.
  const year = years.includes(Number(chosenYear)) ? Number(chosenYear) : null;
  const [chosenBy, setBy] = useState<Dimension>("company");
  const [split, setSplit] = useState<DividendsBreakdown | null>(null);
  const [failed, setFailed] = useState(false);

  const load = useCallback(async () => {
    try {
      setSplit(await api.dividendsPage.breakdown(filter));
      setFailed(false);
    } catch (e) {
      console.error("Failed to load the dividend breakdown:", e);
      setFailed(true);
    }
  }, [filter]);
  // Again when more histories have been read: `data` is new only then.
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- set after the request
    void load();
  }, [load, data]);

  const paying = data.holdings
    .filter((h) => income(h, mode) > 0)
    .sort((a, b) => income(b, mode) - income(a, mode));
  // Sector, region and currency are only known for what is still held.
  const by: Dimension = year !== null && chosenBy !== "country" ? "company" : chosenBy;
  const reported = by === "sector" || by === "geography";

  function rows() {
    if (year !== null) return folded(collected(data, mode, year, by === "country" ? "country" : "company"));
    if (by === "sector" || by === "geography") return split ? fromBuckets(split[by]) : [];
    if (by === "currency" || by === "country") {
      const sums = new Map<string, number>();
      for (const h of paying) {
        const key = by === "currency" ? (h.currency ?? "—") : h.isin.slice(0, 2);
        sums.set(key, (sums.get(key) ?? 0) + income(h, mode));
      }
      return [...sums]
        .sort((a, b) => b[1] - a[1])
        .map(([key, value]) => ({ key, label: by === "country" ? countryName(key) : key, value }));
    }
    return folded(paying.map((h) => ({ key: h.isin, label: h.name, value: income(h, mode) })));
  }

  return (
    <Section
      title="De dónde vienen tus dividendos"
      description={
        reported
          ? "Previsión bruta a 12 meses, repartida con los ingresos que cada empresa declara en su informe anual (o, si no los desglosa, por su sector y país)."
          : year !== null
            ? `Lo cobrado en ${year} según tus archivos importados.`
            : "Previsión a 12 meses."
      }
      actions={
        <div className="flex flex-wrap gap-2">
        <select
          aria-label="Periodo del reparto"
          className={SELECT}
          value={year ?? "next"}
          onChange={(e) => setYear(e.target.value)}
        >
          <option value="next">Próximos 12 meses</option>
          {years.map((y) => <option key={y} value={y}>{y}</option>)}
        </select>
        <Choice
          label="Repartir por"
          value={by}
          onChange={setBy}
          options={[
            { value: "company", label: "Empresa" },
            { value: "country", label: "País" },
            ...(year === null
              ? ([
                  { value: "sector", label: "Sector" },
                  { value: "geography", label: "Región" },
                  { value: "currency", label: "Divisa" },
                ] as const)
              : []),
          ]}
        />
        </div>
      }
    >
      {year === null && paying.length === 0 ? (
        <Empty>No hay pagos previstos que repartir.</Empty>
      ) : reported && !split ? (
        failed ? (
          <div className="py-6 text-center text-sm text-muted-foreground">
            No se ha podido cargar el reparto.{" "}
            <Button variant="outline" size="sm" onClick={() => void load()}>Reintentar</Button>
          </div>
        ) : (
          <Skeleton className="h-48" />
        )
      ) : (
        <BarList rows={rows()} />
      )}
    </Section>
  );
}

function Changes({ holdings }: { holdings: DividendHolding[] }) {
  const changes = holdings
    .flatMap((h) => h.changes.map((c) => ({ ...c, name: h.name, isin: h.isin })))
    .sort((a, b) => b.ex_date.localeCompare(a.ex_date))
    .slice(0, 15);
  return (
    <Section
      title="Subidas y recortes"
      description="Cada pago por acción del último año frente al mismo del año anterior."
    >
      {changes.length === 0 ? (
        <Empty>Sin cambios en el último año.</Empty>
      ) : (
        <ul className="divide-y">
          {changes.map((c) => (
            <li key={`${c.isin}-${c.ex_date}`} className="flex items-baseline justify-between gap-3 py-2 text-sm">
              <div className="min-w-0">
                <div className="truncate">{c.name}</div>
                <div className="text-xs text-muted-foreground">
                  {dayLabel(c.ex_date)} · de {fmt(c.previous, 3)} a {fmt(c.amount, 3)} {c.currency}
                </div>
              </div>
              <span className={`shrink-0 tabular-nums ${plColor(c.pct)}`}>{signedPct(c.pct)}</span>
            </li>
          ))}
        </ul>
      )}
    </Section>
  );
}

type Column = "annual" | "yield" | "yoc" | "1" | "3" | "5" | "10" | "streak";

const COLUMNS: { key: Column; label: string }[] = [
  { key: "annual", label: "12 meses" },
  { key: "yield", label: "Rent." },
  { key: "yoc", label: "Sobre coste" },
  { key: "1", label: "1 año" },
  { key: "3", label: "3 años" },
  { key: "5", label: "5 años" },
  { key: "10", label: "10 años" },
  { key: "streak", label: "Sin recorte" },
];

function valueOf(h: DividendHolding, key: Column, mode: Mode): number | null {
  if (key === "annual") return income(h, mode);
  if (key === "yield") return h.yield_pct;
  if (key === "yoc") return h.yield_on_cost_pct;
  if (key === "streak") return h.years_without_cut;
  return h.growth[key];
}

function Growth({ holdings, mode }: { holdings: DividendHolding[]; mode: Mode }) {
  const [sort, setSort] = useState<{ key: Column; dir: SortDir }>({ key: "annual", dir: "desc" });
  const rows = holdings
    .filter((h) => h.annual_gross_eur > 0)
    .sort((a, b) => {
      const [x, y] = [valueOf(a, sort.key, mode), valueOf(b, sort.key, mode)];
      if (x === null || y === null) return x === y ? 0 : x === null ? 1 : -1;
      return sort.dir === "asc" ? x - y : y - x;
    });
  const onSort = (key: Column) =>
    setSort((s) => ({ key, dir: s.key === key && s.dir === "desc" ? "asc" : "desc" }));

  return (
    <Section
      title="Crecimiento del dividendo"
      description="Aumento anual medio del dividendo por acción en su divisa, por años naturales completos, y años seguidos sin recortarlo (10 como máximo)."
    >
      {rows.length === 0 ? (
        <Empty>Aún no hay historial de dividendos.</Empty>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full text-xs sm:text-sm">
            <thead className="text-xs text-muted-foreground">
              <tr className="border-b">
                <th className={`${NAME} font-medium`}>Valor</th>
                <th className="px-2 text-left font-medium">Pagos</th>
                {COLUMNS.map((c) => (
                  <SortHeader key={c.key} k={c.key} sortKey={sort.key} sortDir={sort.dir} onSort={onSort} className="px-2 font-medium whitespace-nowrap">
                    {c.label}
                  </SortHeader>
                ))}
              </tr>
            </thead>
            <tbody>
              {rows.map((h) => (
                <tr key={h.isin} className="border-b last:border-0">
                  <th scope="row" className={`${NAME} font-normal`} title={h.name}>{h.name}</th>
                  <td className="px-2 whitespace-nowrap text-muted-foreground">{frequencyName(h.payments_per_year)}</td>
                  <td className={TD}><span className="fv-sensitive">{eur(income(h, mode))}</span></td>
                  <td className={TD}>{pct(h.yield_pct)}</td>
                  <td className={TD}>{pct(h.yield_on_cost_pct)}</td>
                  {(["1", "3", "5", "10"] as const).map((span) => (
                    <td key={span} className={`${TD} ${h.growth[span] === null ? "text-muted-foreground" : plColor(h.growth[span])}`}>
                      {signedPct(h.growth[span])}
                    </td>
                  ))}
                  <td className={TD}>{h.years_without_cut}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </Section>
  );
}

export function AnalysisView({
  data,
  mode,
  filter,
}: Readonly<{ data: DividendsOverview; mode: Mode; filter: DividendsFilter }>) {
  return (
    <div className="space-y-6">
      <div className="grid items-start gap-6 lg:grid-cols-2">
        <Breakdown data={data} mode={mode} filter={filter} />
        <Changes holdings={data.holdings} />
      </div>
      <Growth holdings={data.holdings} mode={mode} />
    </div>
  );
}
