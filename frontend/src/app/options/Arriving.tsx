"use client";

import { useState, type ReactNode } from "react";

import { cn } from "@/lib/utils";

/**
 * A tab's content behind its skeleton. The tab panel already plays an entrance when it
 * opens, so the content plays its own only when it replaces the skeleton. Render it
 * inside the panel: its memory of having waited has to go when the panel does.
 */
export function Arriving({
  loading,
  skeleton,
  className,
  children,
}: Readonly<{ loading: boolean; skeleton: ReactNode; className?: string; children: ReactNode }>) {
  const [waited] = useState(loading);
  if (loading) return skeleton;
  return <div className={cn(className, waited && "fv-enter")}>{children}</div>;
}
