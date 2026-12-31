"use client";

import { Button } from "@/components/ui/button";
import { KIND_NAME, countryName } from "@/lib/allocation";
import type { DividendsFilter, Security, SecurityKind } from "@/lib/dividends";

import { SELECT } from "./ui";

/** Narrows the whole page. Each list only offers what the other choices leave. */
export function Filters({
  securities,
  filter,
  onChange,
}: Readonly<{ securities: Security[]; filter: DividendsFilter; onChange: (f: DividendsFilter) => void }>) {
  const fits = (s: Security, except: keyof DividendsFilter) =>
    (except === "kind" || !filter.kind || s.kind === filter.kind) &&
    (except === "country" || !filter.country || s.country === filter.country) &&
    (except === "isin" || !filter.isin || s.isin === filter.isin);
  const kinds = [...new Set(securities.filter((s) => fits(s, "kind")).map((s) => s.kind))];
  const countries = [...new Set(securities.filter((s) => fits(s, "country")).map((s) => s.country))]
    .map((code) => ({ code, name: countryName(code) }))
    .sort((a, b) => a.name.localeCompare(b.name, "es"));
  const names = securities.filter((s) => fits(s, "isin"));
  const active = Boolean(filter.kind || filter.country || filter.isin);

  return (
    <div role="group" aria-label="Filtros" className="flex flex-wrap items-center gap-2">
      <select
        aria-label="Tipo"
        className={SELECT}
        value={filter.kind ?? ""}
        onChange={(e) => onChange({ ...filter, kind: (e.target.value || undefined) as SecurityKind | undefined })}
      >
        <option value="">Todos los tipos</option>
        {kinds.map((k) => <option key={k} value={k}>{KIND_NAME[k]}</option>)}
      </select>
      <select
        aria-label="País"
        className={SELECT}
        value={filter.country ?? ""}
        onChange={(e) => onChange({ ...filter, country: e.target.value || undefined })}
      >
        <option value="">Todos los países</option>
        {countries.map((c) => <option key={c.code} value={c.code}>{c.name}</option>)}
      </select>
      <select
        aria-label="Valor"
        className={`${SELECT} w-52`}
        value={filter.isin ?? ""}
        onChange={(e) => onChange({ ...filter, isin: e.target.value || undefined })}
      >
        <option value="">Todos los valores</option>
        {names.map((s) => (
          <option key={s.isin} value={s.isin}>{s.name}{s.open ? "" : " (vendido)"}</option>
        ))}
      </select>
      {active && (
        <Button size="sm" variant="ghost" onClick={() => onChange({})}>Quitar filtros</Button>
      )}
    </div>
  );
}
