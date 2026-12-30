"use client";

import { useState, useRef, useEffect } from "react";
import type { DashboardStats, WithholdingsByCountry } from "@/lib/types";
import { fmt, formatEur, plColor } from "@/lib/format";
import { Card, CardContent } from "@/components/ui/card";
import { AnimatedNumber } from "@/components/motion/AnimatedNumber";
import { usePresence } from "@/components/motion/usePresence";

const POPOVER_MS = 120;
const eur = (v: number | null) => (v === null ? "—" : formatEur(v));
const count = (v: number | null) => fmt(v, 0);

const FISCAL_NOTES: Record<string, string> = {
  "Estados Unidos de América": "CDI 15%. Deducible al 100% en casilla 588.",
  Alemania:
    "Ret. ~26%. Deducible hasta 15% (CDI). Exceso reclamable en origen.",
  Francia: "Ret. 25%. Deducible hasta 15% (CDI). Exceso reclamable en origen.",
  Suiza: "Ret. 35%. Deducible hasta 15% (CDI). Exceso reclamable (form. 6300).",
  "Reino Unido": "Sin retención en origen.",
  Brasil: "Sin retención en origen.",
  Portugal: "Ret. 28%. Deducible hasta 15% (CDI). Exceso reclamable.",
  "Países Bajos": "Ret. 15%. Deducible al 100% en casilla 588.",
  Italia: "Ret. 26%. Deducible hasta 15% (CDI). Exceso reclamable.",
  Irlanda: "Sin retención sobre dividendos para no residentes.",
};

function StatCard({
  label,
  value,
  format = eur,
  className,
  sensitive = true,
}: {
  readonly label: string;
  readonly value: number;
  readonly format?: (value: number | null) => string;
  readonly className?: string;
  readonly sensitive?: boolean;
}) {
  return (
    <Card>
      <CardContent className="p-5">
        <p className="text-xs text-muted-foreground uppercase tracking-wide mb-1">
          {label}
        </p>
        <p
          className={`text-xl font-semibold ${sensitive ? "fv-sensitive" : ""} ${className ?? ""}`}
        >
          {/* Another year: the figure counts across instead of jumping. */}
          <AnimatedNumber value={value} format={format} />
        </p>
      </CardContent>
    </Card>
  );
}

function ForeignWithholdingsCard({
  withholdings,
}: {
  readonly withholdings: readonly WithholdingsByCountry[];
}) {
  const [open, setOpen] = useState(false);
  const present = usePresence(open, POPOVER_MS);
  const ref = useRef<HTMLDivElement>(null);

  const foreign = withholdings.filter((w) => w.country !== "España");
  const total = foreign.reduce(
    (sum, w) => sum + Number.parseFloat(w.withholding),
    0,
  );

  useEffect(() => {
    if (!open) return;
    function handleClick(e: MouseEvent) {
      if (ref.current && !ref.current.contains(e.target as Node))
        setOpen(false);
    }
    function handleKey(e: KeyboardEvent) {
      if (e.key === "Escape") setOpen(false);
    }
    document.addEventListener("mousedown", handleClick);
    document.addEventListener("keydown", handleKey);
    return () => {
      document.removeEventListener("mousedown", handleClick);
      document.removeEventListener("keydown", handleKey);
    };
  }, [open]);

  return (
    // The detail hangs below the card: it must not be clipped by it.
    <Card ref={ref} className="relative overflow-visible">
      <CardContent className="p-5">
        <p className="text-xs text-muted-foreground uppercase tracking-wide mb-1">
          Retenciones en origen
        </p>
        <p className="text-xl font-semibold text-(--fv-ochre) fv-sensitive">
          <AnimatedNumber value={total} format={eur} />
        </p>
        {foreign.length > 0 && (
          <>
            <button
              onClick={() => setOpen(!open)}
              aria-expanded={open}
              className="text-xs text-primary mt-1.5 transition-colors hover:text-primary/80 flex items-center gap-1"
            >
              {open ? "Ocultar" : "Ver detalle"}
              <span
                className={`transition-transform ${open ? "rotate-180" : ""}`}
              >
                ▾
              </span>
            </button>
            {present && (
              <div
                inert={!open}
                className={`absolute top-full right-0 lg:right-auto lg:left-0 mt-1 w-80 max-w-[calc(100vw-1.5rem)] bg-popover border border-border rounded-lg p-3 z-50 shadow-xl max-h-64 overflow-y-auto transition-opacity duration-(--fv-dur-fast) motion-reduce:transition-none ${
                  open ? "fv-fade" : "opacity-0"
                }`}
              >
                {foreign.map((w) => {
                  const note =
                    FISCAL_NOTES[w.country] ??
                    `Retención ${w.effective_rate}%. Consultar CDI.`;
                  return (
                    <div
                      key={w.country}
                      className="py-2 border-b border-border last:border-0"
                    >
                      <div className="flex justify-between text-sm">
                        <span className="font-medium">{w.country}</span>
                        <span className="text-(--fv-ochre)">
                          {formatEur(w.withholding)}
                        </span>
                      </div>
                      <p className="text-xs text-muted-foreground mt-0.5">
                        Tasa efectiva: {w.effective_rate}%
                      </p>
                      <p className="text-xs text-muted-foreground/80 mt-0.5">
                        {note}
                      </p>
                    </div>
                  );
                })}
              </div>
            )}
          </>
        )}
      </CardContent>
    </Card>
  );
}

export function StatsCards({
  stats,
  withholdings,
  showFiscal,
}: {
  readonly stats: DashboardStats;
  readonly withholdings: readonly WithholdingsByCountry[];
  readonly showFiscal: boolean;
}) {
  const spanishWhg = withholdings.find((w) => w.country === "España");
  const spanishTotal = spanishWhg
    ? Number.parseFloat(spanishWhg.withholding)
    : 0;

  if (!showFiscal) {
    return (
      <div className="grid grid-cols-2 md:grid-cols-3 gap-4">
        <StatCard
          label="Transacciones"
          value={stats.total_transactions}
          format={count}
          sensitive={false}
        />
        <StatCard
          label="Dividendos brutos"
          value={Number.parseFloat(stats.total_dividends_eur)}
        />
        <StatCard
          label="P&L neto"
          value={Number.parseFloat(stats.net_pl_eur)}
          className={plColor(stats.net_pl_eur)}
        />
      </div>
    );
  }

  return (
    <div className="grid grid-cols-2 md:grid-cols-4 lg:grid-cols-7 gap-4">
      <StatCard
        label="Transacciones"
        value={stats.total_transactions}
        format={count}
      />
      <StatCard
        label="Dividendos brutos"
        value={Number.parseFloat(stats.total_dividends_eur)}
      />
      <StatCard
        label="Retención ES (19%)"
        value={spanishTotal}
        className="text-(--fv-ochre)"
      />
      <ForeignWithholdingsCard withholdings={withholdings} />
      <StatCard
        label="Ganancias"
        value={Number.parseFloat(stats.total_gains_eur)}
        className="text-(--fv-success)"
      />
      <StatCard
        label="Pérdidas"
        value={Number.parseFloat(stats.total_losses_eur)}
        className="text-(--fv-danger)"
      />
      <StatCard
        label="P&L neto"
        value={Number.parseFloat(stats.net_pl_eur)}
        className={plColor(stats.net_pl_eur)}
      />
    </div>
  );
}
