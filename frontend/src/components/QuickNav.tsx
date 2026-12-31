"use client";

import { useEffect, useRef } from "react";
import Link from "next/link";
import {
  Activity,
  BarChart3,
  Briefcase,
  CalendarDays,
  Castle,
  Globe,
  Landmark,
  Target,
  Upload,
  type LucideIcon,
} from "lucide-react";

import { SharedElement } from "@/components/motion/PageTransition";
import { cn } from "@/lib/utils";

const NAV_ITEMS = [
  { href: "/dashboard", label: "Dashboard", Icon: BarChart3 },
  { href: "/portfolio", label: "Cartera", Icon: Briefcase },
  { href: "/dividends", label: "Dividendos", Icon: CalendarDays },
  { href: "/options", label: "Derivados", Icon: Activity },
  { href: "/zonas-clave", label: "Técnico", Icon: Target },
  { href: "/geo-intel", label: "Ideas", Icon: Globe },
  { href: "/alt-investments", label: "Alternativos", Icon: Landmark },
  { href: "/living-world", label: "Mundo vivo", Icon: Castle },
] as const;

export type QuickNavPage = (typeof NAV_ITEMS)[number]["href"];

/**
 * Links to every section, with their names in sight: under the icon on a phone
 * (where a tooltip never opens and the strip scrolls sideways) and beside it on
 * a wide screen. In between there is only room for the icon and its tooltip.
 */
export function QuickNav({ current }: Readonly<{ current: QuickNavPage }>) {
  const navRef = useRef<HTMLElement>(null);

  // The strip starts at the left; bring the open section into it if it is past
  // the edge. Only the strip moves, so not scrollIntoView, which moves the page.
  useEffect(() => {
    const nav = navRef.current;
    const active = nav?.querySelector<HTMLElement>('[aria-current="page"]');
    if (!nav || !active) return;
    const overflow = active.getBoundingClientRect().right - nav.getBoundingClientRect().right;
    if (overflow > 0) nav.scrollLeft += overflow + 24;
  }, [current]);

  return (
    <SharedElement name="fv-nav">
      <nav
        ref={navRef}
        aria-label="Secciones"
        className="flex items-center gap-0.5 overflow-x-auto [scrollbar-width:none] sm:overflow-visible"
      >
        {NAV_ITEMS.map((item) => (
          <NavLink key={item.href} {...item} active={item.href === current} />
        ))}
        <NavLink href="/dashboard?view=importar" label="Importar" Icon={Upload} active={false} />
      </nav>
    </SharedElement>
  );
}

function NavLink({
  href,
  label,
  Icon,
  active,
}: Readonly<{ href: string; label: string; Icon: LucideIcon; active: boolean }>) {
  return (
    <Link
      href={href}
      aria-label={label}
      aria-current={active ? "page" : undefined}
      className={cn(
        "group/nav-link relative isolate inline-flex shrink-0 flex-col items-center justify-center gap-0.5 rounded-md px-2 py-1 text-[11px] transition-colors sm:h-8 sm:flex-row sm:gap-1.5 sm:text-xs",
        active
          ? "font-medium text-foreground"
          : "text-muted-foreground hover:bg-accent hover:text-foreground",
      )}
    >
      {active && (
        <SharedElement name="fv-nav-active">
          <span aria-hidden className="absolute inset-0 -z-10 rounded-md bg-accent" />
        </SharedElement>
      )}
      <Icon className="h-4 w-4 shrink-0" />
      <span className="whitespace-nowrap sm:hidden xl:inline">{label}</span>
      {/* Plain CSS on purpose: closing the UI kit's tooltip runs flushSync, and on a
          link that navigates that cancels the page transition. */}
      <span
        aria-hidden
        className="pointer-events-none absolute top-full left-1/2 z-50 mt-1 hidden -translate-x-1/2 rounded-md bg-foreground px-3 py-1.5 text-xs font-normal whitespace-nowrap text-background opacity-0 transition-opacity group-hover/nav-link:opacity-100 group-focus-visible/nav-link:opacity-100 sm:block xl:hidden"
      >
        {label}
      </span>
    </Link>
  );
}
