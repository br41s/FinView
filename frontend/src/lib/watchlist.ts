import { plColor } from "@/lib/format";

/**
 * Split pasted or typed text into tickers: commas, semicolons, whitespace and
 * newlines all separate; trimmed, uppercased, empties dropped, duplicates
 * removed keeping the first occurrence.
 */
export function parseTickers(text: string): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const part of text.split(/[,;\s]+/)) {
    const t = part.trim().toUpperCase();
    if (!t || seen.has(t)) continue;
    seen.add(t);
    out.push(t);
  }
  return out;
}

/**
 * SVG polyline `points` for a sparkline: x evenly spaced from pad to
 * width-pad, y scaled so min -> height-pad and max -> pad. A flat series is a
 * horizontal line at height/2; fewer than 2 values render nothing.
 */
export function sparkPoints(
  values: number[],
  width: number,
  height: number,
  pad = 2,
): string {
  if (values.length < 2) return "";
  const min = Math.min(...values);
  const max = Math.max(...values);
  const span = max - min;
  const innerW = width - pad * 2;
  const innerH = height - pad * 2;
  return values
    .map((v, i) => {
      const x = pad + (innerW * i) / (values.length - 1);
      const y = span === 0 ? height / 2 : pad + ((max - v) / span) * innerH;
      return `${x.toFixed(1)},${y.toFixed(1)}`;
    })
    .join(" ");
}

/**
 * Where a watchlist row leads: its chart in Técnico. `add=1` is what makes that
 * page follow the ticker when it does not yet; a plain `?ticker=` link only opens it.
 */
export function technicalHref(ticker: string): string {
  return `/zonas-clave?ticker=${encodeURIComponent(ticker)}&add=1`;
}

/** Colour class for a percentage change; null stays muted. */
export function changeClass(v: number | null): string {
  if (v === null) return "text-muted-foreground";
  return plColor(v);
}

export type WatchSort = "added" | "name" | "gainers" | "losers";

export const WATCH_SORTS: { value: WatchSort; label: string }[] = [
  { value: "added", label: "Añadidos" },
  { value: "name", label: "Nombre A–Z" },
  { value: "gainers", label: "Más suben" },
  { value: "losers", label: "Más bajan" },
];

/**
 * Order watchlist rows for display. `added` keeps the server's order (date
 * added). The change sorts follow the selected range and always put rows
 * without a change last, whichever direction is chosen. Stable: ties keep
 * the added order. Never mutates its input.
 */
export function sortWatchRows<T extends { ticker: string; name: string }>(
  rows: T[],
  changeOf: (row: T) => number | null,
  mode: WatchSort,
): T[] {
  if (mode === "added") return rows;
  const label = (r: T) => (r.name || r.ticker).toLocaleLowerCase("es");
  return [...rows].sort((a, b) => {
    if (mode === "name") return label(a).localeCompare(label(b), "es");
    const ca = changeOf(a);
    const cb = changeOf(b);
    if (ca === null || cb === null) return ca === cb ? 0 : ca === null ? 1 : -1;
    return mode === "gainers" ? cb - ca : ca - cb;
  });
}

type Dated = { as_of: string | null };

function newestTime(quotes: Dated[]): number | null {
  const times = quotes.flatMap((q) => (q.as_of ? [Date.parse(q.as_of)] : []));
  return times.length > 0 ? Math.max(...times) : null;
}

const dayMonth = (d: Date) => d.toLocaleDateString("es-ES", { day: "numeric", month: "short" });

/** How old the prices on screen are, and whether newer ones are on their way. */
export function quotesStatus(quotes: Dated[], refreshing: boolean, now = new Date()): string {
  const newest = newestTime(quotes);
  if (newest === null) return refreshing ? "Cargando precios…" : "";
  const at = new Date(newest);
  const time = at.toLocaleTimeString("es-ES", { hour: "2-digit", minute: "2-digit" });
  const when =
    at.toDateString() === now.toDateString() ? `a las ${time}` : `el ${dayMonth(at)} a las ${time}`;
  return `Precios consultados ${when}${refreshing ? " · actualizando…" : ""}`;
}

const LAGGING_MS = 60 * 60 * 1000;

/**
 * Date of a price Yahoo has stopped refreshing (a delisted ticker keeps its last one),
 * or null when it is as recent as the rest of the list.
 */
export function laggingDate(quote: Dated | undefined, quotes: Dated[]): string | null {
  const newest = newestTime(quotes);
  if (!quote?.as_of || newest === null) return null;
  const at = Date.parse(quote.as_of);
  return newest - at > LAGGING_MS ? dayMonth(new Date(at)) : null;
}
