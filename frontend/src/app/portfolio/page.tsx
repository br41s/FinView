"use client";

import { useEffect, useState, Suspense } from "react";
import dynamic from "next/dynamic";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Briefcase, TrendingUp } from "lucide-react";

import { toast } from "sonner";
import { api } from "@/lib/api";
import { bestEffort } from "@/lib/bestEffort";
import type { GeoSignal } from "@/lib/geo";
import { AiDisclaimer } from "@/components/AiDisclaimer";
import { ErrorState } from "@/components/ErrorState";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { buttonVariants } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { PageHeader } from "@/components/PageHeader";
import { cn } from "@/lib/utils";
import { usePrivacyToggle } from "@/hooks/use-privacy-toggle";

import { PortfolioSummaryCards } from "./PortfolioSummaryCards";
import { PositionsCard } from "./PositionsCard";
import type { Position } from "./types";
import { usePortfolioData } from "./usePortfolioData";
import { usePositionDetails } from "./usePositionDetails";

// recharts only draws below the positions: its own download, after them.
// `loading` is not optional: without it the download suspends the page's own boundary, and
// the whole page, header included, vanished for a moment on the first visit.
const CardLoading = () => <Skeleton className="h-80 rounded-xl" />;
const ExposureCharts = dynamic(() => import("./ExposureCharts").then((m) => m.ExposureCharts), {
  loading: CardLoading,
});
const AllocationCard = dynamic(() => import("./AllocationCard").then((m) => m.AllocationCard), {
  loading: CardLoading,
});
const AiExposureCard = dynamic(() => import("./AiExposureCard").then((m) => m.AiExposureCard), {
  loading: CardLoading,
});

function PortfolioContent() {
  const router = useRouter();
  const { privacy, togglePrivacy } = usePrivacyToggle();
  const [zcWatchlist, setZcWatchlist] = useState<Set<string>>(new Set());
  const [zcAdding, setZcAdding] = useState<Set<string>>(new Set());
  const [geoByTicker, setGeoByTicker] = useState<Map<string, GeoSignal>>(new Map());

  useEffect(() => {
    api.zonasClav
      .watchlist()
      .then((items) => setZcWatchlist(new Set(items.map((i) => i.ticker))))
      .catch(bestEffort("zonas watchlist membership"));
  }, []);

  // Keep only the highest-importance active signal per ticker so the badge
  // reflects the most relevant geopolitical risk on that position.
  useEffect(() => {
    api.geo
      .signals("active")
      .then((signals) => {
        const byTicker = new Map<string, GeoSignal>();
        for (const s of signals) {
          for (const t of s.tickers) {
            const key = t.symbol.toUpperCase();
            const existing = byTicker.get(key);
            if (!existing || s.importance > existing.importance) {
              byTicker.set(key, s);
            }
          }
        }
        setGeoByTicker(byTicker);
      })
      .catch(bestEffort("geo signal badges"));
  }, []);

  // Called after the two badge effects on purpose: effects run in declaration
  // order, so this keeps the mount-time fetch order zonas → geo → portfolio
  // → OHLC exactly as it was when everything was inline.
  const { positions, summary, pricesAsOf, loading, error, priceState, retry, retryPrices } =
    usePortfolioData();
  const pricesSettled = priceState !== "loading";
  const {
    expandedIsin,
    details,
    loadingDetail,
    handleExpand,
    ohlcByIsin,
    chartScope,
    setChartScope,
  } = usePositionDetails();

  async function handleAddToZonas(p: Position) {
    const ticker = p.ticker ?? p.isin;
    setZcAdding((prev) => new Set([...prev, ticker]));
    try {
      await api.zonasClav.addTicker(ticker, p.name);
      setZcWatchlist((prev) => new Set([...prev, ticker.toUpperCase()]));
      toast.success(`${p.name} añadido a Zonas Clave`, {
        action: {
          label: "Ir a Zonas Clave",
          onClick: () => router.push("/zonas-clave"),
        },
      });
    } catch {
      toast.error(`No se pudo añadir ${ticker}`);
    } finally {
      setZcAdding((prev) => {
        const next = new Set(prev);
        next.delete(ticker);
        return next;
      });
    }
  }

  return (
    <div className="space-y-6 p-6" data-privacy={privacy ? "true" : "false"}>
      <PageHeader
        icon={Briefcase}
        title="Cartera"
        subtitle="Posiciones abiertas y su valor de mercado"
        current="/portfolio"
        privacy={privacy}
        onTogglePrivacy={togglePrivacy}
        actions={
          <Link href="/accounts" className={cn(buttonVariants({ variant: "outline", size: "sm" }))}>
            Cuentas
          </Link>
        }
      />

      {loading ? (
        <PortfolioSkeleton />
      ) : error ? (
        <ErrorState message={error} onRetry={retry} />
      ) : (
        <>
          {summary && (
            <PortfolioSummaryCards summary={summary} priceState={priceState} />
          )}

          {positions.length === 0 ? (
            <Card className="fv-enter">
              <CardContent className="flex flex-col items-center justify-center py-12">
                <TrendingUp className="h-12 w-12 text-muted-foreground mb-4" />
                <CardTitle className="mb-2">Sin posiciones abiertas</CardTitle>
                <CardDescription>
                  Importa los informes de tu bróker para ver aquí tus posiciones.
                </CardDescription>
                <Link
                  href="/dashboard?view=importar"
                  className={buttonVariants({ size: "sm", className: "mt-4" })}
                >
                  Importar datos
                </Link>
              </CardContent>
            </Card>
          ) : (
            <PositionsCard
              className="fv-enter [animation-delay:80ms]"
              positions={positions}
              priceState={priceState}
              pricesAsOf={pricesAsOf}
              onRetryPrices={retryPrices}
              expandedIsin={expandedIsin}
              details={details}
              loadingDetail={loadingDetail}
              onExpand={handleExpand}
              geoByTicker={geoByTicker}
              zcWatchlist={zcWatchlist}
              zcAdding={zcAdding}
              onAddToZonas={handleAddToZonas}
              ohlcByIsin={ohlcByIsin}
              chartScope={chartScope}
              setChartScope={setChartScope}
            />
          )}

          {positions.length > 0 && <AllocationCard ready={pricesSettled} />}
          {positions.length > 0 && <ExposureCharts ready={pricesSettled} />}
          {positions.length > 0 && <AiExposureCard ready={pricesSettled} />}
          {positions.length > 0 && (
            <footer>
              <AiDisclaimer />
            </footer>
          )}
        </>
      )}
    </div>
  );
}

/** The page's shape while the first request is out: four totals and the positions. */
function PortfolioSkeleton() {
  return (
    <div role="status" aria-label="Cargando cartera" className="space-y-6">
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {[0, 1, 2, 3].map((i) => (
          <Card key={i}>
            <CardHeader className="flex flex-row items-center justify-between pb-2">
              <Skeleton className="h-5 w-28" />
              <Skeleton className="h-4 w-4" />
            </CardHeader>
            <CardContent>
              <Skeleton className="h-8 w-36" />
              <Skeleton className="mt-1 h-4 w-24" />
            </CardContent>
          </Card>
        ))}
      </div>
      <Card>
        <CardHeader>
          <Skeleton className="h-5 w-40" />
          <Skeleton className="h-4 w-72 max-w-full" />
          <Skeleton className="mt-2 h-8 w-full sm:max-w-xs" />
        </CardHeader>
        <CardContent className="p-0">
          <div className="divide-y border-t">
            {[0, 1, 2, 3, 4].map((i) => (
              <div key={i} className="flex items-center justify-between gap-4 px-4 py-3">
                <div className="space-y-1.5">
                  <Skeleton className="h-4 w-20" />
                  <Skeleton className="h-3 w-36" />
                </div>
                <Skeleton className="h-4 w-24" />
              </div>
            ))}
          </div>
        </CardContent>
      </Card>
    </div>
  );
}

export default function PortfolioPage() {
  return (
    <Suspense
      fallback={
        <div className="p-6">
          <Skeleton className="h-8 w-48" />
        </div>
      }
    >
      <PortfolioContent />
    </Suspense>
  );
}
