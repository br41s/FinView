"use client";

import { Info } from "lucide-react";

import { CapitalGainsChart } from "@/components/charts/CapitalGainsChart";
import { CompanyDividendsChart } from "@/components/charts/CompanyDividendsChart";
import { DividendsByCountryChart } from "@/components/charts/DividendsByCountryChart";
import { DividendsMonthlyChart } from "@/components/charts/DividendsMonthlyChart";
import { GrossDividendsByCountryChart } from "@/components/charts/GrossDividendsByCountryChart";
import { PatrimonioChart } from "@/components/charts/PatrimonioChart";
import { TopPayersChart } from "@/components/charts/TopPayersChart";
import { WithholdingsChart } from "@/components/charts/WithholdingsChart";
import { StatsCards } from "@/components/StatsCards";
import { Button } from "@/components/ui/button";

import { CountryBadge } from "./parts";
import type { CoreData } from "./useDashboardData";

/**
 * The default dashboard view: stat cards and every chart. Loaded with
 * next/dynamic by page.tsx so recharts is its own download and the header and
 * tabs do not wait for it.
 */
export function ChartsView({
  data,
  year,
  country,
  onCountryChange,
  onShowDividends,
}: Readonly<{
  data: CoreData;
  year: number | null;
  country: string | null;
  onCountryChange: (country: string | null) => void;
  onShowDividends: () => void;
}>) {
  const showFiscal = year !== null;
  const pairGrid = `grid grid-cols-1 ${showFiscal ? "lg:grid-cols-2" : ""} gap-6`;

  return (
    <div className="space-y-6">
      {showFiscal && (
        <div className="flex items-center gap-1.5 text-sm text-muted-foreground">
          <Info className="h-3.5 w-3.5 shrink-0" />
          Datos del año fiscal {year}
        </div>
      )}
      <StatsCards stats={data.stats} withholdings={data.withholdings} showFiscal={showFiscal} />
      <div className={pairGrid}>
        <div className="space-y-2">
          <DividendsByCountryChart
            data={data.divByCountry}
            activeCountry={country}
            onCountryClick={onCountryChange}
          />
          {country && (
            <div className="fv-fade flex items-center gap-2 px-1 text-sm">
              <span className="text-muted-foreground">Filtro activo:</span>
              <CountryBadge country={country} onClear={() => onCountryChange(null)} />
              <Button
                variant="ghost"
                size="sm"
                className="h-6 px-2 text-xs"
                onClick={onShowDividends}
              >
                Ver dividendos →
              </Button>
            </div>
          )}
        </div>
        {showFiscal && <PatrimonioChart data={data.patrimonio} />}
      </div>
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <DividendsMonthlyChart data={data.divMonthly} />
        <GrossDividendsByCountryChart data={data.divByCountry} />
      </div>
      <div className={pairGrid}>
        {showFiscal && <WithholdingsChart data={data.withholdings} />}
        <TopPayersChart data={data.topPayers} />
      </div>
      {showFiscal && <CapitalGainsChart data={data.gainsBreakdown} />}
      {!showFiscal && <CompanyDividendsChart data={data.companyDividends} />}
    </div>
  );
}
