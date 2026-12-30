import type { ReactNode } from "react";

import { PageTransition } from "@/components/motion/PageTransition";

// A template remounts when the first path segment changes, which is what lets
// the page leaving and the page arriving animate as two separate things.
export default function Template({ children }: Readonly<{ children: ReactNode }>) {
  return <PageTransition>{children}</PageTransition>;
}
