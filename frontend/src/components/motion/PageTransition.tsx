/// <reference types="react/canary" />
import { ViewTransition, type ReactNode } from "react";

/**
 * Cross-fades one page into the next. Navigations already run inside a React
 * transition, so the browser's View Transitions API does the work and a browser
 * without it simply swaps pages. `ViewTransition` comes from the React build Next
 * bundles for the App Router; no experimental flag is involved.
 */
export function PageTransition({ children }: Readonly<{ children: ReactNode }>) {
  return (
    <ViewTransition default="none" enter="fv-page" exit="fv-page">
      {children}
    </ViewTransition>
  );
}

/**
 * An element both pages have (the section nav, its highlight): it stays put, or
 * slides to its new place, while the page around it changes. One per name on screen.
 */
export function SharedElement({
  name,
  children,
}: Readonly<{ name: string; children: ReactNode }>) {
  return (
    <ViewTransition name={name} default="none" share="fv-shared">
      {children}
    </ViewTransition>
  );
}
