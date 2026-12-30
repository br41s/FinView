import {
  ArrowUpRight,
  ArrowDownRight,
  TrendingUp,
  Wallet,
  PieChart,
  BarChart3,
} from "lucide-react";

import { AnimatedNumber } from "@/components/motion/AnimatedNumber";
import { fmt } from "@/lib/format";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { LoadingDots } from "@/components/loading-dots";

import type { PriceState, Summary } from "./types";

interface PortfolioSummaryCardsProps {
  summary: Summary;
  priceState: PriceState;
}

// Totals are fail-closed upstream: a null `unrealized_pl` / `total_market_value`
// means the backend refused to publish a partial figure, and the cards render
// "—" plus the reason instead of a subtotal.
export function PortfolioSummaryCards({ summary, priceState }: PortfolioSummaryCardsProps) {
  // A total built on the last known prices shows at once; one that is missing may still
  // arrive with the refresh, and only then do the cards say "—" and why.
  const settled = priceState !== "loading";
  const plKnown = summary.unrealized_pl != null;
  const valueKnown = summary.total_market_value != null;
  const plPositive = (summary.unrealized_pl ?? 0) >= 0;
  const plColor = !plKnown
    ? "text-muted-foreground"
    : plPositive
      ? "text-emerald-600"
      : "text-red-600";
  const PlIcon = plPositive ? ArrowUpRight : ArrowDownRight;
  // The sign is read from the figure on screen. A gain that becomes a loss (or back) gets
  // a new key and shows at once: it never counts through zero in the other side's colour.
  const plKey = plPositive ? "gain" : "loss";
  const signed = (v: number | null, unit: string) =>
    `${v !== null && v >= 0 ? "+" : ""}${fmt(v)}${unit}`;

  return (
    <div className="fv-stagger grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
      <Card>
        <CardHeader className="flex flex-row items-center justify-between pb-2">
          <CardTitle className="text-sm font-medium">
            Valor de mercado
          </CardTitle>
          <Wallet className="h-4 w-4 text-muted-foreground" />
        </CardHeader>
        <CardContent>
          {settled || valueKnown ? (
            <div className="fv-fade">
              <div className="text-2xl font-bold fv-sensitive">
                {summary.total_market_value != null ? (
                  <AnimatedNumber
                    value={summary.total_market_value}
                    flash
                    format={(v) => `${fmt(v)} €`}
                  />
                ) : (
                  "—"
                )}
              </div>
              <p className="text-xs text-muted-foreground">
                {summary.valuation_complete ? (
                  <>Invertido: <span className="fv-sensitive">{summary.total_invested != null ? `${fmt(summary.total_invested)} €` : "—"}</span></>
                ) : (
                  "Valoración incompleta"
                )}
              </p>
            </div>
          ) : (
            <LoadingDots text="" />
          )}
        </CardContent>
      </Card>

      <Card>
        <CardHeader className="flex flex-row items-center justify-between pb-2">
          <CardTitle className="text-sm font-medium">
            Rentabilidad
          </CardTitle>
          {settled || plKnown ? (
            <PlIcon className={`h-4 w-4 ${plColor}`} />
          ) : (
            <TrendingUp className="h-4 w-4 text-muted-foreground" />
          )}
        </CardHeader>
        <CardContent>
          {settled || plKnown ? (
            <div className="fv-fade">
              <div className={`text-2xl font-bold fv-sensitive ${plColor}`}>
                {plKnown ? (
                  <AnimatedNumber
                    key={plKey}
                    value={summary.unrealized_pl}
                    flash
                    format={(v) => signed(v, " €")}
                  />
                ) : (
                  "—"
                )}
              </div>
              <p className={`text-xs ${plColor}`}>
                {plKnown ? (
                  <AnimatedNumber
                    key={plKey}
                    value={summary.unrealized_pl_pct}
                    format={(v) => signed(v, "%")}
                  />
                ) : !summary.cost_basis_complete ? (
                  "Coste incompleto"
                ) : (
                  "Valoración incompleta"
                )}
              </p>
            </div>
          ) : (
            <LoadingDots text="" />
          )}
        </CardContent>
      </Card>

      <Card>
        <CardHeader className="flex flex-row items-center justify-between pb-2">
          <CardTitle className="text-sm font-medium">Posiciones</CardTitle>
          <PieChart className="h-4 w-4 text-muted-foreground" />
        </CardHeader>
        <CardContent>
          <div className="text-2xl font-bold">
            {summary.total_positions}
          </div>
          <p className="text-xs text-muted-foreground">
            {summary.unique_assets} activos · {summary.brokers} brokers
          </p>
        </CardContent>
      </Card>

      <Card>
        <CardHeader className="flex flex-row items-center justify-between pb-2">
          <CardTitle className="text-sm font-medium">
            Total invertido
          </CardTitle>
          <BarChart3 className="h-4 w-4 text-muted-foreground" />
        </CardHeader>
        <CardContent>
          <div className="text-2xl font-bold fv-sensitive">
            {summary.total_invested != null ? `${fmt(summary.total_invested)} €` : "—"}
          </div>
          <p className="text-xs text-muted-foreground">
            {summary.cost_basis_complete ? "Coste base total" : "Coste incompleto"}
          </p>
        </CardContent>
      </Card>
    </div>
  );
}
