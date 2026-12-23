import type { ReactNode } from "react";

// Plain classes, not components/ui/button: the error boundary is part of every
// page's first load, and that import would add 6 KB to all of them.
const ACTION = "inline-flex h-8 items-center rounded-lg px-3 text-sm font-medium transition-colors";
export const PRIMARY_ACTION = `${ACTION} bg-primary text-primary-foreground hover:bg-primary/80`;
export const SECONDARY_ACTION = `${ACTION} border border-border bg-background hover:bg-muted`;

/** A whole-page notice (not found, unexpected error) with what to do next. */
export function StatusPage({
  title,
  message,
  children,
}: Readonly<{ title: string; message: string; children: ReactNode }>) {
  return (
    <main className="flex min-h-screen flex-col items-center justify-center gap-3 p-6 text-center">
      <h1 className="text-2xl font-bold tracking-tight">{title}</h1>
      <p className="max-w-md text-sm text-muted-foreground">{message}</p>
      <div className="mt-3 flex flex-wrap justify-center gap-2">{children}</div>
    </main>
  );
}
