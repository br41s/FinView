"use client";

import { useCallback, useEffect, useRef, useState } from "react";

import { api } from "@/lib/api";
import type {
  CapitalGain,
  CapitalGainsBreakdown,
  Casilla,
  CompanyDividendsYearly,
  CrossBrokerLot,
  DashboardStats,
  DividendSummary,
  DividendYield,
  DividendsByCountry,
  DividendsMonthly,
  FIFOAdjustment,
  OptionAssignment,
  PatrimonioComposition,
  TopDividendPayer,
  WithholdingsByCountry,
  YearlyMetrics,
} from "@/lib/types";

/** Fast SQL aggregations, loaded together: the first paint waits for these. */
export interface CoreData {
  stats: DashboardStats;
  dividends: DividendSummary[];
  divByCountry: DividendsByCountry[];
  divMonthly: DividendsMonthly[];
  topPayers: TopDividendPayer[];
  withholdings: WithholdingsByCountry[];
  // Only shown with a year selected; empty for "Todos los años".
  casillas: Casilla[];
  gains: CapitalGain[];
  gainsBreakdown: CapitalGainsBreakdown[];
  patrimonio: PatrimonioComposition[];
  // Only shown for "Todos los años"; empty with a year selected.
  companyDividends: CompanyDividendsYearly[];
}

/** Slow (dividend yield asks Yahoo) or single-view data. Streams in later. */
export interface SecondaryData {
  dividendYield: DividendYield[];
  yearlyComparison: YearlyMetrics[];
  crossBrokerLots: CrossBrokerLot[];
  fifoAdjustments: FIFOAdjustment[];
  optionAssignments: OptionAssignment[];
}

const NO_SECONDARY: SecondaryData = {
  dividendYield: [],
  yearlyComparison: [],
  crossBrokerLots: [],
  fifoAdjustments: [],
  optionAssignments: [],
};

/** Resolves to [] without a request when the view that needs it can't be open. */
function when<T>(needed: boolean, request: () => Promise<unknown>): Promise<T[]> {
  return needed ? (request() as Promise<T[]>) : Promise.resolve([]);
}

function loadCore(year: number | null): Promise<CoreData> {
  const y = year ?? undefined;
  const oneYear = year !== null;
  return Promise.all([
    api.dashboard(y),
    api.dividends(y),
    api.charts.dividendsByCountry(y) as Promise<DividendsByCountry[]>,
    api.charts.dividendsMonthly(y) as Promise<DividendsMonthly[]>,
    api.charts.topDividendPayers(y) as Promise<TopDividendPayer[]>,
    api.charts.withholdingsByCountry(y) as Promise<WithholdingsByCountry[]>,
    when<Casilla>(oneYear, () => api.casillas(y)),
    when<CapitalGain>(oneYear, () => api.capitalGains(y)),
    when<CapitalGainsBreakdown>(oneYear, () => api.charts.capitalGainsBreakdown(y)),
    when<PatrimonioComposition>(oneYear, () => api.charts.patrimonioComposition(y)),
    when<CompanyDividendsYearly>(!oneYear, () => api.charts.dividendsByCompanyYearly()),
  ]).then(
    ([
      stats,
      dividends,
      divByCountry,
      divMonthly,
      topPayers,
      withholdings,
      casillas,
      gains,
      gainsBreakdown,
      patrimonio,
      companyDividends,
    ]) => ({
      stats,
      dividends,
      divByCountry,
      divMonthly,
      topPayers,
      withholdings,
      casillas,
      gains,
      gainsBreakdown,
      patrimonio,
      companyDividends,
    }),
  );
}

/** One failure degrades only its own view; `onPart` gets each piece as it lands. */
function loadSecondary(
  year: number | null,
  onPart: (part: Partial<SecondaryData>) => void,
): Promise<unknown> {
  const part = <T,>(label: string, request: Promise<T>, toPart: (v: T) => Partial<SecondaryData>) =>
    request.then((v) => onPart(toPart(v))).catch((e) => console.error(`${label}:`, e));

  const parts = [
    part(
      "dividend-yield",
      api.charts.dividendYield(year ?? undefined) as Promise<DividendYield[]>,
      (dividendYield) => ({ dividendYield }),
    ),
    part("yearly-comparison", api.yearlyComparison(), (d) => ({ yearlyComparison: d.years })),
  ];
  if (year !== null) {
    parts.push(
      part("cross-broker-lots", api.crossBrokerLots(year), (crossBrokerLots) => ({
        crossBrokerLots,
      })),
      part("fifo-adjustments", api.fifoAdjustments(year), (fifoAdjustments) => ({
        fifoAdjustments,
      })),
      part("option-assignments", api.optionAssignments(year), (optionAssignments) => ({
        optionAssignments,
      })),
    );
  }
  return Promise.all(parts);
}

/** The dashboard's year selection and everything it loads for that year. */
export function useDashboardData() {
  const [year, setYear] = useState<number | null>(null);
  // Stamped with the year it was loaded for: while another year loads, the page
  // keeps this on screen and must label it with its own year, not the selected one.
  const [core, setCore] = useState<{ year: number | null; data: CoreData } | null>(null);
  const [secondary, setSecondary] = useState<{ year: number | null; data: SecondaryData }>({
    year: null,
    data: NO_SECONDARY,
  });
  const [loading, setLoading] = useState(true);
  const [secondaryLoading, setSecondaryLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // Guards against stale responses: a rapid year switch can leave an older
  // (slow) request in flight; only the latest load is allowed to set state.
  const loadSeq = useRef(0);

  // Fetches only. The sync resets that precede a load live in `beginLoad` and
  // are called by the handlers that start one; the mount/year-change effect
  // below needs none of them because the handlers already applied them.
  const load = useCallback((target: number | null) => {
    const seq = ++loadSeq.current;
    const isCurrent = () => seq === loadSeq.current;

    // Another year's figures go out when this one's come in; the comparison covers
    // every year, so it stays.
    const merge = (part: Partial<SecondaryData>) =>
      setSecondary(({ year: shown, data }) => ({
        year: target,
        data: {
          ...(shown === target
            ? data
            : { ...NO_SECONDARY, yearlyComparison: data.yearlyComparison }),
          ...part,
        },
      }));

    const coreSettled = loadCore(target)
      .then((data) => {
        if (!isCurrent()) return;
        setCore({ year: target, data });
        merge({});
      })
      .catch((e) => {
        console.error("Error loading data:", e);
        if (isCurrent())
          setError(
            "No se pudieron cargar los datos del dashboard. Comprueba tu conexión e inténtalo de nuevo.",
          );
      })
      .finally(() => {
        if (isCurrent()) setLoading(false);
      });

    // Requested at once, shown after the core: until then the page still shows the
    // previous year, and the two must not mix.
    void loadSecondary(target, (part) => {
      void coreSettled.then(() => {
        if (isCurrent()) merge(part);
      });
    })
      .then(() => coreSettled)
      .then(() => {
        if (isCurrent()) setSecondaryLoading(false);
      });
  }, []);

  function beginLoad() {
    setLoading(true);
    setSecondaryLoading(true);
    setError(null);
  }

  function selectYear(target: number | null) {
    if (target === year) return;
    beginLoad();
    setYear(target);
  }

  function reload() {
    beginLoad();
    load(year);
  }

  useEffect(() => {
    load(year);
  }, [load, year]);

  // Fire-and-forget, after the page's own requests: today's prices, so Cartera and
  // Opciones find them. Once per visit: they do not change with the year.
  useEffect(() => {
    void api.portfolio.warmPrices();
  }, []);

  return {
    year,
    selectYear,
    reload,
    core: core?.data ?? null,
    coreYear: core?.year ?? null,
    secondary: secondary.data,
    loading,
    secondaryLoading,
    error,
  };
}
