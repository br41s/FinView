import type { ReactNode } from "react";
import type { LucideIcon } from "lucide-react";

import { TabsTrigger } from "@/components/ui/tabs";

/**
 * A page tab with an icon and a name. On a phone there is no room for every
 * name, so only the open tab shows its own; the rest keep it for screen readers.
 */
export function IconTab({
  value,
  label,
  icon: Icon,
  onClick,
  children,
}: Readonly<{
  value: string;
  label: string;
  icon: LucideIcon;
  onClick?: () => void;
  /** A counter badge after the name. */
  children?: ReactNode;
}>) {
  return (
    <TabsTrigger value={value} title={label} onClick={onClick} className="group/icon-tab">
      <Icon className="h-4 w-4" />
      <span className="sr-only group-data-active/icon-tab:not-sr-only sm:not-sr-only sm:whitespace-nowrap">{label}</span>
      {children}
    </TabsTrigger>
  );
}
