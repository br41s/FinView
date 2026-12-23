import type { ReactNode } from "react";

import { cn } from "@/lib/utils";

export type SortDir = "asc" | "desc";

/**
 * Table header that sorts by its column and shows the active sort arrow. The
 * control is a real button, so it works from the keyboard, and `aria-sort`
 * tells screen readers the order. Module-level on purpose: DividendsTable and
 * DividendYieldTable used to define it inside the component body, so React saw
 * a new component type on every render and remounted every header cell
 * (react-hooks/static-components).
 */
export function SortHeader<K extends string>({
  k,
  sortKey,
  sortDir,
  onSort,
  children,
  align = "right",
  className,
}: Readonly<{
  k: K;
  /** null when the rows are in their original order. */
  sortKey: K | null;
  sortDir: SortDir;
  onSort: (key: K) => void;
  children: ReactNode;
  align?: "left" | "right";
  className?: string;
}>) {
  const active = sortKey === k;
  return (
    <th
      className={cn("py-2", align === "left" ? "text-left" : "text-right", className)}
      aria-sort={active ? (sortDir === "asc" ? "ascending" : "descending") : undefined}
    >
      <button
        type="button"
        onClick={() => onSort(k)}
        className={cn(
          "rounded-sm transition-colors hover:text-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring",
          active && "text-foreground",
        )}
      >
        {children} <span aria-hidden="true">{active ? (sortDir === "asc" ? "↑" : "↓") : ""}</span>
      </button>
    </th>
  );
}
