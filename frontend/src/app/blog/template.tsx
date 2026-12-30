import type { ReactNode } from "react";

import { PageTransition } from "@/components/motion/PageTransition";

// The root template does not remount between the blog index and its articles.
export default function BlogTemplate({ children }: Readonly<{ children: ReactNode }>) {
  return <PageTransition>{children}</PageTransition>;
}
