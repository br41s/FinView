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

/** Colour class for a percentage change; null stays muted. */
export function changeClass(v: number | null): string {
  if (v === null) return "text-muted-foreground";
  return plColor(v);
}
