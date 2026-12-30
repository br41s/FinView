"use client";

import { useEffect, useState } from "react";
import { Play, RefreshCw, Square, Target } from "lucide-react";

import { AiDisclaimer, PastPerformanceNote } from "@/components/AiDisclaimer";
import { ErrorState } from "@/components/ErrorState";
import { PageHeader } from "@/components/PageHeader";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { usePrivacyToggle } from "@/hooks/use-privacy-toggle";
import type { ZcCalibration } from "@/lib/api";

import { ChartCard, TrendCard, ZonesCard } from "./AnalysisPanel";
import { TickerList } from "./TickerList";
import { useChartData } from "./useChartData";
import { useOptionsLens } from "./useOptionsLens";
import { useZonasClave } from "./useZonasClave";
import { yearsStored, type Scope } from "./zonas";

export default function ZonasClavePage() {
  const { privacy, togglePrivacy } = usePrivacyToggle();
  const zonas = useZonasClave();
  const lens = useOptionsLens();
  const [scope, setScope] = useState<Scope>("1Y");

  const { watchlist, analyses, selectedTicker, analyzing, calibration } = zonas;
  const { markAnalyzing, runAnalysis } = zonas;
  const analysis = selectedTicker ? (analyses[selectedTicker] ?? null) : null;
  const isAnalyzing = selectedTicker !== null && analyzing.has(selectedTicker);
  const { chart, retry: retryChart } = useChartData(
    selectedTicker,
    analysis,
    scope,
    zonas.storeAnalysis,
  );

  // When 5Y/MAX is selected and stored data covers < 4 years, auto-refresh to
  // pull the full 20y history the analyzer now fetches. The (ticker, scope)
  // pair being fetched is recorded during render — React's "adjust state on
  // change" pattern — so the ticker is marked busy (spinner, no double fire)
  // before the effect below starts the request; the effect itself sets no
  // state. A pair fires once: after a failed refresh the data is still short,
  // and the record is what stops it from firing again until scope or ticker
  // changes. It is cleared as soon as the full history is in (or another
  // scope/ticker no longer needs it) so a later visit re-evaluates.
  const years = yearsStored(analysis);
  const autoRefreshTicker =
    (scope === "5Y" || scope === "MAX") && years !== null && years < 4 ? selectedTicker : null;
  const [autoRefresh, setAutoRefresh] = useState<{ ticker: string; scope: Scope } | null>(null);
  if (autoRefreshTicker !== null) {
    if (
      !analyzing.has(autoRefreshTicker) &&
      (autoRefresh?.ticker !== autoRefreshTicker || autoRefresh.scope !== scope)
    ) {
      setAutoRefresh({ ticker: autoRefreshTicker, scope });
      markAnalyzing(autoRefreshTicker);
    }
  } else if (autoRefresh !== null) {
    setAutoRefresh(null);
  }
  useEffect(() => {
    if (autoRefresh) void runAnalysis(autoRefresh.ticker);
  }, [autoRefresh, runAnalysis]);

  const schedulerTitle = zonas.externalScheduler
    ? "Gestionado por Cloud Scheduler"
    : zonas.schedulerRunning
      ? "Parar actualización automática"
      : "Activar actualización automática (24h)";

  return (
    <div className="space-y-6 p-6">
      <PageHeader
        icon={Target}
        title="Zonas Clave"
        current="/zonas-clave"
        privacy={privacy}
        onTogglePrivacy={togglePrivacy}
        subtitle={
          <>
            <p>Soportes, resistencias y tendencia algorítmica</p>
            {calibration && <CalibrationLine calibration={calibration} />}
          </>
        }
        actions={
          <>
            <Button
              variant="default"
              size="icon"
              onClick={() => void zonas.refreshAll()}
              disabled={watchlist.length === 0 || analyzing.size > 0}
              title="Actualizar todos"
              aria-label="Actualizar todos"
            >
              <RefreshCw className={`h-4 w-4 ${analyzing.size > 0 ? "animate-spin" : ""}`} />
            </Button>
            <Button
              variant={zonas.schedulerRunning ? "destructive" : "default"}
              size="icon"
              onClick={() => void zonas.toggleScheduler()}
              disabled={zonas.externalScheduler}
              title={schedulerTitle}
              aria-label={schedulerTitle}
            >
              {zonas.externalScheduler ? (
                <span className="text-[10px]">Cloud</span>
              ) : zonas.schedulerRunning ? (
                <Square className="h-4 w-4" />
              ) : (
                <Play className="h-4 w-4" />
              )}
            </Button>
          </>
        }
      />

      {zonas.loading ? (
        <div
          className="grid grid-cols-1 gap-6 lg:grid-cols-[240px_1fr]"
          aria-busy="true"
          aria-label="Cargando análisis"
        >
          <Skeleton className="h-12 rounded-xl lg:h-72" />
          <div className="space-y-4">
            <Skeleton className="h-36 rounded-xl" />
            <Skeleton className="h-[440px] rounded-xl" />
          </div>
        </div>
      ) : zonas.error ? (
        <ErrorState message={zonas.error} onRetry={zonas.retry} />
      ) : (
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-[240px_1fr]">
          <TickerList
            watchlist={watchlist}
            analyses={analyses}
            selectedTicker={selectedTicker}
            analyzing={analyzing}
            suggestions={zonas.suggestions}
            lens={lens}
            onSelect={zonas.select}
            onAdd={zonas.add}
            onRefresh={(ticker) => void zonas.refresh(ticker)}
            onRemove={(item) => void zonas.remove(item)}
          />

          {/* Keyed by what is shown, so another ticker (or its analysis landing) arrives
              as a view; a refresh of the open one keeps its cards where they are. */}
          <div
            key={`${selectedTicker}:${analysis ? "ready" : "pending"}`}
            className="fv-enter min-w-0 space-y-4"
          >
            {selectedTicker === null ? (
              <Card>
                <CardContent className="py-16 text-center text-muted-foreground">
                  <Target className="mx-auto mb-4 h-10 w-10 opacity-30" />
                  <p className="text-sm">
                    Busca un valor en la lista y añádelo para ver sus soportes y resistencias.
                  </p>
                </CardContent>
              </Card>
            ) : !analysis ? (
              <Card>
                <CardContent className="flex min-h-[400px] items-center justify-center">
                  <div className="text-center text-muted-foreground">
                    <RefreshCw className="mx-auto mb-3 h-8 w-8 animate-spin opacity-40" />
                    <p className="text-sm">Analizando {selectedTicker}...</p>
                    <p className="text-xs mt-1 opacity-60">
                      Descargando el histórico de precios y calculando zonas
                    </p>
                  </div>
                </CardContent>
              </Card>
            ) : (
              <div
                className={`space-y-4 transition-opacity duration-300 motion-reduce:transition-none ${
                  isAnalyzing ? "opacity-60" : ""
                }`}
                aria-busy={isAnalyzing}
              >
                <TrendCard ticker={selectedTicker} analysis={analysis} />
                <ChartCard
                  analysis={analysis}
                  chart={chart}
                  scope={scope}
                  onScopeChange={setScope}
                  onRetry={retryChart}
                />
                <ZonesCard zones={analysis.zones} />
              </div>
            )}
          </div>
        </div>
      )}

      <footer className="space-y-1 border-t border-border pt-4">
        <AiDisclaimer />
        {calibration && <PastPerformanceNote />}
      </footer>
    </div>
  );
}

function CalibrationLine({ calibration }: Readonly<{ calibration: ZcCalibration }>) {
  const threshold = calibration.effective_threshold;
  const reached = calibration.cumulative_from[String(threshold)];
  return (
    <p
      className="text-xs text-muted-foreground/80"
      title="Umbral de alerta de ruptura: por defecto 70; se calibra solo con ≥30 resultados medidos a 7 días y ≥55 % de acierto"
    >
      {`Umbral de alerta ${threshold}% (${calibration.calibrated ? "calibrado" : "por defecto"}) · ${calibration.evaluated} de ${calibration.scored} candidatos con resultado`}
      {reached && reached.measured > 0 && reached.accuracy_pct != null
        ? ` · ≥${threshold}: ${Math.round(reached.accuracy_pct)} % acierto (n=${reached.measured})`
        : ""}
    </p>
  );
}
