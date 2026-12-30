"use client";

import { Suspense, useEffect, useState } from "react";
import dynamic from "next/dynamic";
import { useSearchParams } from "next/navigation";
import {
  BarChart3,
  Calculator,
  CalendarRange,
  Coins,
  FileText,
  LineChart,
  Star,
  TrendingUp,
  Upload as UploadIcon,
  type LucideIcon,
} from "lucide-react";

import { ErrorState } from "@/components/ErrorState";
import { IconTab } from "@/components/IconTab";
import { PageHeader } from "@/components/PageHeader";
import { TermsBanner } from "@/components/TermsBanner";
import { Badge } from "@/components/ui/badge";
import { Tabs, TabsList } from "@/components/ui/tabs";
import { usePrivacyToggle } from "@/hooks/use-privacy-toggle";
import { bestEffort } from "@/lib/bestEffort";
import { cn } from "@/lib/utils";

import {
  CountryBadge,
  DashboardSkeleton,
  EmptyState,
  IrpfSummary,
  LoadingPill,
  PageSkeleton,
  PanelSkeleton,
  TableSkeleton,
} from "./parts";
import { useDashboardData } from "./useDashboardData";

// Each view is its own download. The charts one (recharts) is the default, so
// it is requested on mount, alongside the data, rather than after it.
const importChartsView = () => import("./ChartsView");
const ChartsView = dynamic(() => importChartsView().then((m) => m.ChartsView), {
  loading: DashboardSkeleton,
});
const ImportView = dynamic(() => import("./ImportView").then((m) => m.ImportView), {
  loading: PanelSkeleton,
});
const Watchlist = dynamic(() => import("@/components/Watchlist").then((m) => m.Watchlist), {
  loading: PanelSkeleton,
});
const DividendYieldTable = dynamic(
  () => import("@/components/DividendYieldTable").then((m) => m.DividendYieldTable),
  { loading: TableSkeleton },
);
const DividendsTable = dynamic(
  () => import("@/components/DividendsTable").then((m) => m.DividendsTable),
  { loading: TableSkeleton },
);
const CasillasTable = dynamic(
  () => import("@/components/CasillasTable").then((m) => m.CasillasTable),
  { loading: TableSkeleton },
);
const CapitalGainsTable = dynamic(
  () => import("@/components/CapitalGainsTable").then((m) => m.CapitalGainsTable),
  { loading: TableSkeleton },
);
const DeclaracionView = dynamic(
  () => import("@/components/DeclaracionView").then((m) => m.DeclaracionView),
  { loading: DashboardSkeleton },
);
const YearlyComparisonView = dynamic(
  () => import("@/components/YearlyComparisonView").then((m) => m.YearlyComparisonView),
  { loading: DashboardSkeleton },
);

type View =
  | "graficas"
  | "watchlist"
  | "rendimiento"
  | "dividendos"
  | "casillas"
  | "ganancias"
  | "declaracion"
  | "comparativa"
  | "importar";

/** `fiscal` views need a year; they are hidden for "Todos los años". */
const VIEWS: { value: View; label: string; icon: LucideIcon; fiscal?: true }[] = [
  { value: "graficas", label: "Dashboard", icon: BarChart3 },
  { value: "watchlist", label: "Watchlist", icon: Star },
  { value: "rendimiento", label: "Rendimiento", icon: TrendingUp },
  { value: "dividendos", label: "Dividendos", icon: Coins },
  { value: "casillas", label: "Casillas", icon: FileText, fiscal: true },
  { value: "ganancias", label: "Ganancias", icon: LineChart, fiscal: true },
  { value: "declaracion", label: "Mi declaración", icon: Calculator, fiscal: true },
  { value: "comparativa", label: "Comparativa", icon: CalendarRange },
  { value: "importar", label: "Importar", icon: UploadIcon },
];
const FISCAL_VIEWS = new Set(VIEWS.filter((v) => v.fiscal).map((v) => v.value));

export default function Home() {
  // useSearchParams (in DashboardContent) requires a Suspense boundary at build
  // time — same pattern as /billing and /pricing.
  return (
    <Suspense fallback={<PageSkeleton />}>
      <DashboardContent />
    </Suspense>
  );
}

function DashboardContent() {
  const searchParams = useSearchParams();
  const { privacy, togglePrivacy } = usePrivacyToggle();
  const {
    year,
    selectYear,
    reload,
    core,
    coreYear,
    secondary,
    loading,
    secondaryLoading,
    error,
  } = useDashboardData();
  const [view, setView] = useState<View>("graficas");
  // Country filter, stamped with the year it was set for: changing the year
  // drops it.
  const [countryFilter, setCountryFilter] = useState<{
    year: number | null;
    country: string | null;
  }>({ year: null, country: null });
  const country = countryFilter.year === year ? countryFilter.country : null;
  const setCountry = (next: string | null) => setCountryFilter({ year, country: next });

  useEffect(() => {
    importChartsView().catch(bestEffort("dashboard charts preload"));
  }, []);

  // N2: navigate to ?view=importar from QuickNav or external link.
  // Search param (not hash): useSearchParams re-renders on router.push even when
  // the page is already mounted; pushState never fires hashchange. The view
  // switch happens during render; the effect only strips the consumed param
  // (Next patches replaceState, so useSearchParams re-syncs and releases it).
  if (searchParams.get("view") === "importar" && view !== "importar") setView("importar");
  useEffect(() => {
    if (searchParams.get("view") === "importar") {
      const params = new URLSearchParams(window.location.search);
      params.delete("view");
      const qs = params.toString();
      window.history.replaceState(null, "", window.location.pathname + (qs ? `?${qs}` : ""));
    }
  }, [searchParams]);

  // Reset to a non-fiscal view when switching to "Todos los años" — adjusted
  // during render so the fiscal tab is never painted without a year.
  if (year === null && FISCAL_VIEWS.has(view)) setView("graficas");

  // `core` keeps the previous data while another year loads or after a failed
  // switch; only the matching, error-free data may be shown.
  const data = !error && core && core.stats.total_transactions > 0 ? core : null;
  const fiscalYears = core?.stats.fiscal_years ?? [];
  const ownsItsData = view === "importar" || view === "watchlist";
  // Another year is loading: the previous one stays on screen, dimmed and inert,
  // under its own year. Mi declaración loads for itself and shows its own skeleton.
  const stale = loading && data !== null && !ownsItsData && view !== "declaracion";
  // The entrance replays when what is shown changes kind, never on a refresh.
  const contentKey = ownsItsData
    ? view
    : loading && !data
      ? "loading"
      : error
        ? "error"
        : data
          ? view
          : "empty";

  function renderView() {
    if (view === "importar") return <ImportView onChanged={reload} />;
    if (view === "watchlist") return <Watchlist />;
    if (!data) return null;

    switch (view) {
      case "graficas":
        return (
          <ChartsView
            data={data}
            year={coreYear}
            country={country}
            onCountryChange={setCountry}
            onShowDividends={() => setView("dividendos")}
          />
        );
      case "rendimiento":
        if (secondary.dividendYield.length > 0)
          return <DividendYieldTable data={secondary.dividendYield} />;
        if (secondaryLoading) return <TableSkeleton />;
        return (
          <EmptyState
            icon={TrendingUp}
            title="Sin datos de rendimiento"
            description="Importa datos con dividendos para ver el rendimiento de tu cartera."
          />
        );
      case "dividendos":
        if (data.dividends.length === 0)
          return (
            <EmptyState
              icon={Coins}
              title="Sin dividendos"
              description="No se encontraron dividendos para el periodo seleccionado."
            />
          );
        return (
          <>
            {country && (
              <div className="flex items-center gap-2 mb-4 text-sm">
                <span className="text-muted-foreground">País:</span>
                <CountryBadge country={country} onClear={() => setCountry(null)} />
              </div>
            )}
            <DividendsTable
              dividends={
                country ? data.dividends.filter((d) => d.country === country) : data.dividends
              }
              dividendYield={secondary.dividendYield}
            />
          </>
        );
      case "casillas":
        if (data.casillas.length === 0)
          return (
            <EmptyState
              icon={FileText}
              title="Sin casillas fiscales"
              description="Selecciona un año fiscal con datos importados para ver las casillas."
            />
          );
        return (
          <>
            <IrpfSummary casillas={data.casillas} />
            <CasillasTable
              casillas={data.casillas}
              dividendsByCountry={data.divByCountry}
              fiscalYear={coreYear}
            />
          </>
        );
      case "ganancias":
        if (data.gains.length === 0)
          return (
            <EmptyState
              icon={LineChart}
              title="Sin ganancias de capital"
              description="No se encontraron operaciones de compra/venta para el periodo seleccionado."
            />
          );
        return (
          <>
            <IrpfSummary casillas={data.casillas} />
            <CapitalGainsTable
              gains={data.gains}
              crossBrokerLots={secondary.crossBrokerLots}
              fifoAdjustments={secondary.fifoAdjustments}
              optionAssignments={secondary.optionAssignments}
            />
          </>
        );
      case "declaracion":
        return year !== null && <DeclaracionView fiscalYear={year} />;
      case "comparativa":
        if (secondary.yearlyComparison.length > 0)
          return (
            <YearlyComparisonView
              data={secondary.yearlyComparison}
              onYearSelect={(y) => {
                selectYear(y);
                setView("graficas");
              }}
            />
          );
        if (secondaryLoading) return <DashboardSkeleton />;
        return (
          <EmptyState
            icon={CalendarRange}
            title="Sin datos para comparar"
            description="Importa datos de varios años fiscales para ver la comparativa anual."
          />
        );
    }
  }

  function renderContent() {
    if (ownsItsData) return renderView();
    if (loading && !data) return <DashboardSkeleton />;
    if (error) return <ErrorState message={error} onRetry={reload} />;
    if (!data)
      return (
        <EmptyState
          icon={UploadIcon}
          title="No hay datos importados"
          description="Sube un informe de Trade Republic, DEGIRO, IBKR, ING, BBVA o eToro para empezar."
        />
      );
    return renderView();
  }

  return (
    <div className="space-y-6 p-3 sm:p-6">
      <PageHeader
        icon={BarChart3}
        title="Dashboard"
        subtitle="Resumen fiscal y de dividendos de tu cartera"
        current="/dashboard"
        privacy={privacy}
        onTogglePrivacy={togglePrivacy}
        actions={
          fiscalYears.length > 0 && (
            <select
              aria-label="Seleccionar año fiscal"
              value={year ?? ""}
              onChange={(e) => selectYear(e.target.value ? Number(e.target.value) : null)}
              className="h-9 rounded-md border border-input bg-background px-3 text-sm text-foreground ring-offset-background focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              <option value="">Todos los años</option>
              {fiscalYears.map((y) => (
                <option key={y} value={y}>
                  {y}
                </option>
              ))}
            </select>
          )
        }
      />

      <Tabs value={view} onValueChange={(v) => setView(v as View)}>
        <div className="w-full overflow-x-auto">
          <TabsList className="w-full sm:w-auto">
            {VIEWS.filter((v) => !v.fiscal || year !== null).map((v) => (
              <IconTab key={v.value} value={v.value} label={v.label} icon={v.icon}>
                {v.value === "dividendos" && data && !loading && data.dividends.length > 0 && (
                  <Badge variant="secondary" className="ml-1 px-1.5 py-0.5 text-xs tabular-nums">
                    {data.dividends.length}
                  </Badge>
                )}
              </IconTab>
            ))}
          </TabsList>
        </div>
      </Tabs>

      <main data-privacy={privacy ? "true" : "false"}>
        <TermsBanner />
        {stale && <LoadingPill />}
        <div
          key={contentKey}
          inert={stale}
          aria-busy={stale}
          className={cn(
            "fv-enter transition-opacity duration-(--fv-dur) motion-reduce:transition-none",
            stale && "opacity-50",
          )}
        >
          {renderContent()}
        </div>
      </main>
    </div>
  );
}
