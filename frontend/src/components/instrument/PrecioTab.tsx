"use client";

import { useEffect, useState } from "react";

import { api, type OhlcBar } from "@/lib/api";
import { LazyPriceChart } from "@/components/charts/LazyPriceChart";
import { ChartScopes, NoPrices } from "@/components/charts/ChartScopes";
import { SCOPE_PARAMS, type ChartScope } from "@/lib/chartMarkers";
import { Skeleton } from "@/components/ui/skeleton";

// The loaded bars are stored together with the request they answer, so a
// symbol/scope change reads as "loading" (null) without a synchronous reset in
// the effect — the derived value flips to null the moment the key changes.
const requestKey = (symbol: string, scope: ChartScope) => `${symbol}:${scope}`;

export function PrecioTab({ symbol }: { symbol: string }) {
  const [loaded, setLoaded] = useState<{ key: string; bars: OhlcBar[] } | null>(null);
  const [scope, setScope] = useState<ChartScope>("1A");
  const bars = loaded?.key === requestKey(symbol, scope) ? loaded.bars : null;

  useEffect(() => {
    let cancelled = false;
    const key = requestKey(symbol, scope);
    const { period, interval } = SCOPE_PARAMS[scope];
    api.charts
      .priceHistory(symbol, period, interval)
      .then((b) => {
        if (!cancelled) setLoaded({ key, bars: b });
      })
      .catch(() => {
        if (!cancelled) setLoaded({ key, bars: [] });
      });
    return () => {
      cancelled = true;
    };
  }, [symbol, scope]);

  // Another range of the same symbol: the selector stays where it is and only the chart
  // waits, instead of the whole tab going back to a blank block.
  const switching = bars === null && !!loaded?.key.startsWith(`${symbol}:`);
  if (bars === null && !switching) return <Skeleton className="h-[360px] w-full" />;

  return (
    <div className="space-y-2">
      <div className="flex justify-end">
        <ChartScopes value={scope} onChange={setScope} />
      </div>
      {bars === null ? (
        <Skeleton className="h-[360px] w-full" />
      ) : bars.length === 0 ? (
        <NoPrices height={360} />
      ) : (
        <LazyPriceChart data={bars} height={360} />
      )}
    </div>
  );
}
