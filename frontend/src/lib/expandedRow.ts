/**
 * Which row shows the detail when the page only knows the open *ticker*. Several alerts
 * can share one: opening every match mounted the same options chain once per alert.
 * The clicked row wins; opened from elsewhere, the first match.
 */
export function expandedRowId<T extends { id: number; ticker: string }>(
  rows: readonly T[],
  expandedTicker: string | null,
  clickedId: number | null,
): number | null {
  if (expandedTicker === null) return null;
  const matches = rows.filter((r) => r.ticker.toUpperCase() === expandedTicker.toUpperCase());
  return (matches.find((r) => r.id === clickedId) ?? matches[0])?.id ?? null;
}
