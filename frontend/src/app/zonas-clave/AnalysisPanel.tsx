"use client";

import { TrendingDown, TrendingUp } from "lucide-react";

import { ZonasClaveChart } from "@/components/charts/ZonasClaveChart";
import { AnimatedNumber } from "@/components/motion/AnimatedNumber";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import type { ZcAnalysis, ZcZone } from "@/lib/api";
import { fmt, fmtDateTime } from "@/lib/format";

import type { ChartData } from "./useChartData";
import { lastChange, SCOPES, type Scope } from "./zonas";

const wholePct = (value: number | null) => fmt(value, 0);

/** How far the trend leans, with the indicators behind it. */
export function TrendCard({ ticker, analysis }: Readonly<{ ticker: string; analysis: ZcAnalysis }>) {
  const rsi = analysis.rsi ?? 50;
  const rsiColor = rsi > 70 ? "text-red-600" : rsi < 30 ? "text-emerald-600" : "text-foreground";
  const macd = {
    bullish: { label: "Alcista", color: "text-emerald-600" },
    bearish: { label: "Bajista", color: "text-red-600" },
    neutral: { label: "Neutral", color: "text-muted-foreground" },
  }[analysis.macd_signal ?? "neutral"];

  return (
    <Card>
      <CardHeader className="pb-2">
        <CardTitle className="text-sm font-medium">
          Tendencia estimada — {ticker}
          <span className="ml-2 text-xs font-normal text-muted-foreground">
            {fmtDateTime(analysis.timestamp)}
          </span>
        </CardTitle>
      </CardHeader>
      <CardContent>
        <div className="flex items-center gap-6">
          <div className="flex items-center gap-2">
            <TrendingUp className="h-5 w-5 text-emerald-600" />
            <span className="text-2xl font-bold text-emerald-600">
              <AnimatedNumber value={analysis.trend_bias_bullish_pct} format={wholePct} />%
            </span>
            <span className="text-sm text-muted-foreground">alcista</span>
          </div>
          <div className="flex items-center gap-2">
            <TrendingDown className="h-5 w-5 text-red-600" />
            <span className="text-2xl font-bold text-red-600">
              <AnimatedNumber value={analysis.trend_bias_bearish_pct} format={wholePct} />%
            </span>
            <span className="text-sm text-muted-foreground">bajista</span>
          </div>
        </div>
        <div className="mt-3 h-2 w-full overflow-hidden rounded-full bg-muted">
          <div
            className="h-full rounded-full bg-emerald-500 transition-[width] duration-(--fv-dur-slow) ease-(--fv-ease) motion-reduce:transition-none"
            style={{ width: `${analysis.trend_bias_bullish_pct ?? 50}%` }}
          />
        </div>
        <div className="mt-3 flex flex-wrap gap-x-6 gap-y-1 text-sm text-muted-foreground">
          <span>
            RSI: <span className={`font-medium ${rsiColor}`}>{fmt(analysis.rsi, 1)}</span>
          </span>
          <span>
            MACD: <span className={`font-medium ${macd.color}`}>{macd.label}</span>
          </span>
          <span>
            Precio:{" "}
            <span className="font-medium text-foreground">{fmt(analysis.current_price, 2)}</span>
          </span>
        </div>
      </CardContent>
    </Card>
  );
}

/** Price candles with the support and resistance lines drawn over them. */
export function ChartCard({
  analysis,
  chart,
  scope,
  onScopeChange,
  onRetry,
}: Readonly<{
  analysis: ZcAnalysis;
  chart: ChartData;
  scope: Scope;
  onScopeChange: (scope: Scope) => void;
  onRetry: () => void;
}>) {
  // From the full daily history, so it is the latest session whatever the scope.
  const change = lastChange(analysis.price_history);
  const ChangeIcon = change && change.pct < 0 ? TrendingDown : TrendingUp;
  const sign = change && change.pct >= 0 ? "+" : "";

  return (
    <Card>
      <CardHeader className="pb-2">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <CardTitle className="flex flex-wrap items-center gap-x-3 text-sm font-medium">
            Gráfico de precio y zonas clave
            {change && (
              <span
                className={`flex items-center gap-1 text-xs font-normal ${
                  change.pct >= 0 ? "text-emerald-600" : "text-red-600"
                }`}
              >
                <ChangeIcon className="h-3.5 w-3.5" />
                {sign}
                {fmt(change.delta)} ({sign}
                {fmt(change.pct)}%)
              </span>
            )}
          </CardTitle>
          <div className="flex items-center gap-0.5">
            {SCOPES.map((s) => (
              <button
                key={s}
                type="button"
                aria-pressed={scope === s}
                onClick={() => onScopeChange(s)}
                className={`rounded px-2 py-0.5 text-xs font-medium transition-colors ${
                  scope === s
                    ? "bg-primary text-primary-foreground"
                    : "text-muted-foreground hover:text-foreground hover:bg-muted"
                }`}
              >
                {s}
              </button>
            ))}
          </div>
        </div>
      </CardHeader>
      <CardContent>
        {chart.state === "loading" && <Skeleton className="h-[360px] w-full" />}
        {chart.state === "ready" && (
          <div className="fv-fade">
            <ZonasClaveChart data={chart.bars} zones={analysis.zones} />
          </div>
        )}
        {chart.state === "empty" && (
          <div className="fv-fade flex h-[360px] flex-col items-center justify-center gap-3 text-sm text-muted-foreground">
            No hay precios disponibles para este periodo.
            <Button variant="outline" size="sm" onClick={onRetry}>
              Reintentar
            </Button>
          </div>
        )}
      </CardContent>
    </Card>
  );
}

function ZoneBadge({ zone }: Readonly<{ zone: ZcZone }>) {
  const support = zone.zone_type === "support";
  return (
    <Badge variant={support ? "default" : "destructive"} className="text-[10px]">
      {support ? "Soporte" : "Resistencia"}
    </Badge>
  );
}

function StrengthBar({ zone, className }: Readonly<{ zone: ZcZone; className: string }>) {
  return (
    <>
      <div className={`h-1.5 overflow-hidden rounded-full bg-muted ${className}`}>
        <div
          className={`h-full rounded-full transition-[width] duration-(--fv-dur-slow) ease-(--fv-ease) motion-reduce:transition-none ${zone.zone_type === "support" ? "bg-emerald-500" : "bg-red-500"}`}
          style={{ width: `${zone.strength * 100}%` }}
        />
      </div>
      <span className="w-8 text-xs text-muted-foreground">{(zone.strength * 100).toFixed(0)}%</span>
    </>
  );
}

/** Every level found, as a table or, on a phone, as rows. */
export function ZonesCard({ zones }: Readonly<{ zones: ZcZone[] }>) {
  if (zones.length === 0) return null;
  return (
    <Card>
      <CardHeader className="pb-2">
        <CardTitle className="text-sm font-medium">Zonas detectadas ({zones.length})</CardTitle>
      </CardHeader>
      <CardContent className="p-0">
        <div className="divide-y sm:hidden">
          {zones.map((z, i) => (
            <div key={i} className="flex items-center justify-between gap-2 p-3">
              <div className="flex items-center gap-2">
                <ZoneBadge zone={z} />
                <span className="font-medium tabular-nums">{fmt(z.level, 2)}</span>
              </div>
              <div className="flex items-center gap-3 text-xs text-muted-foreground">
                <div className="flex items-center gap-1">
                  <StrengthBar zone={z} className="w-10" />
                </div>
                <span>{z.touches} toques</span>
                <span>{fmt(z.volume_score, 2)}x</span>
              </div>
            </div>
          ))}
        </div>
        <Table className="hidden sm:table">
          <TableHeader>
            <TableRow>
              <TableHead>Tipo</TableHead>
              <TableHead className="text-right">Nivel</TableHead>
              <TableHead className="text-right">Fuerza</TableHead>
              <TableHead className="text-right">Toques</TableHead>
              <TableHead className="text-right">Vol. score</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {zones.map((z, i) => (
              <TableRow key={i}>
                <TableCell>
                  <ZoneBadge zone={z} />
                </TableCell>
                <TableCell className="text-right tabular-nums font-medium">
                  {fmt(z.level, 2)}
                </TableCell>
                <TableCell className="text-right tabular-nums">
                  <div className="flex items-center justify-end gap-2">
                    <StrengthBar zone={z} className="w-16" />
                  </div>
                </TableCell>
                <TableCell className="text-right tabular-nums">{z.touches}</TableCell>
                <TableCell className="text-right tabular-nums text-muted-foreground">
                  {fmt(z.volume_score, 2)}x
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </CardContent>
    </Card>
  );
}
