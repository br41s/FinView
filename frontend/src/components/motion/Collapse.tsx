"use client";

import { useState, type ReactNode } from "react";

import { cn } from "@/lib/utils";

import { usePresence } from "./usePresence";

function Panel({
  open,
  className,
  children,
}: Readonly<{ open: boolean; className?: string; children: ReactNode }>) {
  // Once open it drops the animation, or moving the row (a sort) would replay it, and
  // stops clipping, so a popover inside can overflow.
  const [settled, setSettled] = useState(false);
  return (
    <div
      className="fv-collapse"
      data-open={open}
      data-settled={(open && settled) || undefined}
      inert={!open}
      onAnimationEnd={(e) => {
        if (e.target === e.currentTarget) setSettled(open);
      }}
    >
      <div className={cn("min-h-0 min-w-0", className)}>{children}</div>
    </div>
  );
}

/** Opens and closes its content by height. Closed, nothing is mounted. */
export function Collapse({
  open,
  className,
  children,
}: Readonly<{ open: boolean; className?: string; children: ReactNode }>) {
  const present = usePresence(open);
  if (!present) return null;
  return (
    <Panel open={open} className={className}>{children}</Panel>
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
        <Panel open={open} className={className}>{children}</Panel>
      </td>
    </tr>
  );
}
