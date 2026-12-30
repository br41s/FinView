"use client";

import type { ReactNode } from "react";

import { cn } from "@/lib/utils";

import { usePresence } from "./usePresence";

/** Opens and closes its content by height. Closed, nothing is mounted. */
export function Collapse({
  open,
  className,
  children,
}: Readonly<{ open: boolean; className?: string; children: ReactNode }>) {
  const present = usePresence(open);
  if (!present) return null;
  return (
    <div className="fv-collapse" data-open={open} inert={!open}>
      <div className={cn("min-h-0 min-w-0", className)}>{children}</div>
    </div>
  );
}

/** The same for the detail row of a table: the cell has no padding of its own. */
export function CollapseRow({
  open,
  colSpan,
  className,
  children,
}: Readonly<{ open: boolean; colSpan: number; className?: string; children: ReactNode }>) {
  const present = usePresence(open);
  if (!present) return null;
  return (
    <tr className="border-b">
      <td colSpan={colSpan} className="p-0">
        <div className="fv-collapse" data-open={open} inert={!open}>
          <div className={cn("min-h-0 min-w-0", className)}>{children}</div>
        </div>
      </td>
    </tr>
  );
}
