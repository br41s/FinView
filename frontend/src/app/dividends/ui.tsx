import type { ReactNode } from "react";
import { Download } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { fmt } from "@/lib/format";

export const eur = (n: number | null | undefined) => (n == null ? "—" : `${fmt(n)} €`);
export const pct = (n: number | null | undefined, decimals = 1) =>
  n == null ? "—" : `${fmt(n, decimals)} %`;
export const signedPct = (n: number | null | undefined, decimals = 1) =>
  // toFixed first: -0.001 is "0,0 %", neither "-0,0 %" nor "+0,0 %".
  n == null ? "—" : `${Number(n.toFixed(decimals)) > 0 ? "+" : ""}${pct(Number(n.toFixed(decimals)) || 0, decimals)}`;

export function Section({
  title,
  description,
  actions,
  children,
}: Readonly<{ title: string; description?: ReactNode; actions?: ReactNode; children: ReactNode }>) {
  return (
    <Card>
      <CardHeader>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <CardTitle>{title}</CardTitle>
          {actions}
        </div>
        {description && <CardDescription>{description}</CardDescription>}
      </CardHeader>
      <CardContent>{children}</CardContent>
    </Card>
  );
}

/** A few exclusive choices in one row. */
export function Choice<T extends string>({
  label,
  value,
  options,
  onChange,
}: Readonly<{
  label: string;
  value: T;
  options: readonly { value: T; label: string; disabled?: boolean; title?: string }[];
  onChange: (value: T) => void;
}>) {
  return (
    <div role="group" aria-label={label} className="flex rounded-lg bg-muted p-0.5">
      {options.map((o) => (
        <Button
          key={o.value}
          size="xs"
          variant={o.value === value ? "outline" : "ghost"}
          aria-pressed={o.value === value}
          disabled={o.disabled}
          title={o.title}
          onClick={() => onChange(o.value)}
        >
          {o.label}
        </Button>
      ))}
    </div>
  );
}

/** Name, share and amount per line, drawn as bars. Plain HTML: it is also its own table. */
export function BarList({
  rows,
}: Readonly<{ rows: { key: string; label: string; value: number; muted?: boolean }[] }>) {
  const total = rows.reduce((sum, r) => sum + r.value, 0);
  const max = Math.max(...rows.map((r) => r.value), 0);
  return (
    <ul className="space-y-2.5">
      {rows.map((r) => (
        <li key={r.key} className="text-sm">
          <div className="flex items-baseline justify-between gap-3">
            <span className="min-w-0 truncate" title={r.label}>
              {r.label}
            </span>
            <span className="shrink-0 tabular-nums text-muted-foreground">
              <span className="fv-sensitive">{eur(r.value)}</span> ·{" "}
              {pct(total > 0 ? (r.value / total) * 100 : 0)}
            </span>
          </div>
          <div className="mt-1 h-2 rounded-full bg-muted">
            <div
              className="h-full rounded-full"
              style={{
                width: `${max > 0 ? (r.value / max) * 100 : 0}%`,
                backgroundColor: r.muted
                  ? "color-mix(in srgb, var(--muted-foreground) 45%, transparent)"
                  : "var(--chart-1)",
              }}
            />
          </div>
        </li>
      ))}
    </ul>
  );
}

export const TH = "px-2 py-2 text-right text-xs font-medium whitespace-nowrap text-muted-foreground";
export const TD = "px-2 py-2 text-right tabular-nums whitespace-nowrap";
/** The name column stays in sight while a wide table scrolls sideways. */
export const NAME = "sticky left-0 z-10 max-w-36 truncate bg-card px-2 py-2 text-left sm:max-w-56";

export const SELECT = "h-8 max-w-full rounded-md border border-input bg-background px-2 text-sm";

export function CsvButton({ onClick }: Readonly<{ onClick: () => void }>) {
  return (
    <Button size="sm" variant="outline" onClick={onClick}>
      <Download aria-hidden />
      CSV
    </Button>
  );
}
