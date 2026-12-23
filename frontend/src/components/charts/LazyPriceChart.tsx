"use client";

import { lazy, Suspense, type ComponentProps } from "react";

import { Skeleton } from "@/components/ui/skeleton";
import type { PriceChart as PriceChartType } from "./PriceChart";

const PriceChart = lazy(() => import("./PriceChart").then((m) => ({ default: m.PriceChart })));

/**
 * PriceChart, downloaded the first time one is shown. lightweight-charts only
 * draws inside expanded rows and drawers, so the pages that can open one must
 * not ship it up front. The placeholder keeps the chart's height, so nothing
 * jumps when it arrives.
 */
export function LazyPriceChart(props: ComponentProps<typeof PriceChartType>) {
  return (
    <Suspense
      fallback={<Skeleton className="w-full" style={{ height: props.height ?? 360 }} />}
    >
      <PriceChart {...props} />
    </Suspense>
  );
}
