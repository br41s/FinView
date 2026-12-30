import { ChevronRight } from "lucide-react";

/** The arrow that opens a row. The whole row reacts to a click; this is the keyboard way in. */
export function ExpandButton({
  name,
  expanded,
  onToggle,
}: Readonly<{ name: string; expanded: boolean; onToggle: () => void }>) {
  return (
    <button
      type="button"
      aria-expanded={expanded}
      aria-label={`${expanded ? "Ocultar" : "Ver"} detalle de ${name}`}
      onClick={(e) => {
        e.stopPropagation();
        onToggle();
      }}
      className="shrink-0 rounded-sm text-muted-foreground focus-visible:outline-2 focus-visible:outline-ring"
    >
      <ChevronRight
        className={`h-4 w-4 transition-transform duration-200 motion-reduce:transition-none ${expanded ? "rotate-90" : ""}`}
      />
    </button>
  );
}
