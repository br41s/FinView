"use client";

import { useState } from "react";
import dynamic from "next/dynamic";
import Link from "next/link";
import {
  CalendarDays,
  CalendarRange,
  Coins,
  Grid3x3,
  LineChart,
  PieChart,
  TrendingUp,
  type LucideIcon,
} from "lucide-react";

import { useAnnualReports } from "@/app/portfolio/useExposure";
import { AiDisclaimer } from "@/components/AiDisclaimer";
import { ErrorState } from "@/components/ErrorState";
import { IconTab } from "@/components/IconTab";
import { LoadingDots } from "@/components/loading-dots";
import { PageHeader } from "@/components/PageHeader";
import { buttonVariants } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { Tabs, TabsList } from "@/components/ui/tabs";
import { usePrivacyToggle } from "@/hooks/use-privacy-toggle";
import { api } from "@/lib/api";
import { type DividendsOverview, type Mode, dayLabel } from "@/lib/dividends";

import { Choice } from "./ui";

const ViewLoading = () => <Skeleton className="h-96 rounded-xl" />;
const SummaryView = dynamic(() => import("./SummaryView").then((m) => m.SummaryView), { loading: ViewLoading });
const CalendarView = dynamic(() => import("./CalendarView").then((m) => m.CalendarView), { loading: ViewLoading });
const MatrixView = dynamic(() => import("./MatrixView").then((m) => m.MatrixView), { loading: ViewLoading });
const AnalysisView = dynamic(() => import("./AnalysisView").then((m) => m.AnalysisView), { loading: ViewLoading });
const ReturnView = dynamic(() => import("./ReturnView").then((m) => m.ReturnView), { loading: ViewLoading });
const SimulationView = dynamic(() => import("./SimulationView").then((m) => m.SimulationView), { loading: ViewLoading });

type View = "resumen" | "calendario" | "matriz" | "analisis" | "rentabilidad" | "simulacion";

const VIEWS: { value: View; label: string; icon: LucideIcon }[] = [
  { value: "resumen", label: "Resumen", icon: Coins },
  { value: "calendario", label: "Calendario", icon: CalendarRange },
  { value: "matriz", label: "Matriz", icon: Grid3x3 },
  { value: "analisis", label: "Análisis", icon: PieChart },
  { value: "rentabilidad", label: "Rentabilidad", icon: TrendingUp },
  { value: "simulacion", label: "Simulación", icon: LineChart },
];

const MISSING = {
  unread: "sin respuesta de Yahoo Finance",
  no_ticker: "sin cotización conocida",
  no_rate: "sin cambio a euros",
} as const;

/** What the forecast leaves out, and why. Never silent: the total is of the rest. */
function Coverage({ data, reading }: { data: DividendsOverview; reading: boolean }) {
  // While histories are still arriving, "no answer" is not true yet.
  const missing = data.missing.filter((m) => !(reading && m.reason === "unread"));
  return (
    <div className="space-y-1 text-xs text-muted-foreground">
      {reading && data.pending > 0 && (
        <LoadingDots text={`Leyendo dividendos: ${data.summary.covered} de ${data.summary.holdings} posiciones`} />
      )}
      {missing.length > 0 && (
        <details>
          <summary className="cursor-pointer">
            {missing.length === 1
              ? "1 posición fuera de la previsión"
              : `${missing.length} posiciones fuera de la previsión`}
          </summary>
          <ul className="mt-1 space-y-0.5">
            {missing.map((m) => (
              <li key={m.isin}>
                {m.name}: {MISSING[m.reason]}
              </li>
            ))}
          </ul>
        </details>
      )}
    </div>
  );
}

export default function DividendsPage() {
  const { privacy, togglePrivacy } = usePrivacyToggle();
  const [view, setView] = useState<View>("resumen");
  const [chosenMode, setMode] = useState<Mode>("gross");
  const { view: data, error, reading, retry } = useAnnualReports(
    true,
    api.dividendsPage.overview,
    api.dividendsPage.refresh,
    "No se pudieron cargar los dividendos",
  );
  const netKnown = data?.summary.annual_net_eur != null;
  const mode = netKnown ? chosenMode : "gross";
  const empty = data !== null && data.summary.holdings === 0 && data.received.length === 0;

  function content() {
    if (!data) return error ? <ErrorState message={error} onRetry={retry} /> : <PageLoading />;
    if (empty)
      return (
        <Card className="fv-enter">
          <CardContent className="flex flex-col items-center py-12 text-center">
            <CalendarDays className="mb-4 h-12 w-12 text-muted-foreground" />
            <CardTitle className="mb-2">Sin dividendos todavía</CardTitle>
            <CardDescription>Importa los informes de tu bróker para ver aquí tus cobros.</CardDescription>
            <Link href="/dashboard?view=importar" className={buttonVariants({ size: "sm", className: "mt-4" })}>
              Importar datos
            </Link>
          </CardContent>
        </Card>
      );
    return (
      <>
        <Coverage data={data} reading={reading} />
        <div key={view} className="fv-enter">
          {view === "resumen" && <SummaryView data={data} mode={mode} />}
          {view === "calendario" && <CalendarView data={data} mode={mode} />}
          {view === "matriz" && <MatrixView data={data} mode={mode} />}
          {view === "analisis" && <AnalysisView data={data} mode={mode} />}
          {view === "rentabilidad" && <ReturnView />}
          {view === "simulacion" && <SimulationView data={data} mode={mode} />}
        </div>
        <footer className="space-y-1 text-xs text-muted-foreground/80">
          <p>
            Historial y fechas de Yahoo Finance
            {data.prices_as_of && `; rentabilidades con precios del ${dayLabel(data.prices_as_of)}`}. El
            neto aplica lo que tus brókers te han retenido en los últimos años, no tu declaración.
          </p>
          <AiDisclaimer />
        </footer>
      </>
    );
  }

  return (
    <div className="space-y-6 p-3 sm:p-6" data-privacy={privacy ? "true" : "false"}>
      <PageHeader
        icon={CalendarDays}
        title="Dividendos"
        subtitle="Lo que has cobrado y lo que está por venir"
        current="/dividends"
        privacy={privacy}
        onTogglePrivacy={togglePrivacy}
        actions={
          <Choice
            label="Importes"
            value={mode}
            onChange={setMode}
            options={[
              { value: "gross", label: "Bruto" },
              {
                value: "net",
                label: "Neto",
                disabled: !netKnown,
                title: netKnown ? undefined : "Hace falta algún dividendo importado para conocer tus retenciones",
              },
            ]}
          />
        }
      />
      {!empty && (
        <Tabs value={view} onValueChange={(v) => setView(v as View)}>
          <div className="w-full overflow-x-auto">
            <TabsList className="w-full sm:w-auto">
              {VIEWS.map((v) => (
                <IconTab key={v.value} value={v.value} label={v.label} icon={v.icon} />
              ))}
            </TabsList>
          </div>
        </Tabs>
      )}
      <main className="space-y-6">{content()}</main>
    </div>
  );
}

function PageLoading() {
  return (
    <div role="status" aria-label="Cargando dividendos" className="space-y-6">
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {[0, 1, 2, 3].map((i) => (
          <Skeleton key={i} className="h-28 rounded-xl" />
        ))}
      </div>
      <Skeleton className="h-80 rounded-xl" />
    </div>
  );
}
