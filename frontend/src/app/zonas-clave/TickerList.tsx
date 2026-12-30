"use client";

import { useEffect, useMemo, useState, type ReactNode } from "react";
import { Activity, ChevronDown, Plus, RefreshCw, X } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { api, type ZcAnalysis, type ZcTickerSearchResult, type ZcWatchlistItem } from "@/lib/api";
import { bestEffort } from "@/lib/bestEffort";
import { cn } from "@/lib/utils";

import type { useOptionsLens } from "./useOptionsLens";
import { mergeMatches, tickerLabel, type PortfolioSuggestion } from "./zonas";

interface TickerListProps {
  watchlist: ZcWatchlistItem[];
  analyses: Record<string, ZcAnalysis>;
  selectedTicker: string | null;
  analyzing: Set<string>;
  suggestions: PortfolioSuggestion[];
  lens: ReturnType<typeof useOptionsLens>;
  onSelect: (ticker: string) => void;
  onAdd: (ticker: string, name?: string) => Promise<void>;
  onRefresh: (ticker: string) => void;
  onRemove: (item: ZcWatchlistItem) => void;
}

/** The followed tickers, the search box that adds one and the portfolio's suggestions. */
export function TickerList(props: Readonly<TickerListProps>) {
  const { watchlist, analyses, selectedTicker, suggestions, onSelect, onAdd } = props;
  // Phones only: the list folds away once a ticker is chosen.
  const [open, setOpen] = useState(false);
  const selected = watchlist.find((w) => w.ticker === selectedTicker);
  const followed = new Set(watchlist.map((w) => w.ticker.toUpperCase()));
  const notFollowed = suggestions.filter((s) => !followed.has(s.ticker));
  const groups = [
    { title: "Analizados", items: watchlist.filter((w) => analyses[w.ticker]) },
    { title: "Pendiente", items: watchlist.filter((w) => !analyses[w.ticker]) },
  ].filter((g) => g.items.length > 0);

  return (
    <div className="space-y-2">
      <button
        type="button"
        aria-expanded={open}
        className="lg:hidden w-full flex items-center justify-between rounded-xl border bg-card px-4 py-3 text-sm font-medium shadow-sm ring-1 ring-foreground/10 transition-colors active:bg-muted"
        onClick={() => setOpen((p) => !p)}
      >
        <span>{selected ? tickerLabel(selected) : "Seleccionar valor"}</span>
        <ChevronDown
          className={`h-4 w-4 transition-transform text-muted-foreground ${open ? "rotate-180" : ""}`}
        />
      </button>

      <Card className={`fv-enter h-fit overflow-visible ${open ? "" : "hidden"} lg:flex`}>
        <CardContent className="p-2 pt-3">
          <TickerSearch
            watchlist={watchlist}
            suggestions={suggestions}
            onAdd={(ticker, name) => {
              setOpen(false);
              return onAdd(ticker, name);
            }}
          />
          <div className="space-y-1">
            {groups.map((g, i) => (
              <div key={g.title} className={cn("space-y-1", i > 0 && "border-t pt-1")}>
                <p className="px-3 pb-1 pt-0.5 text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">
                  {g.title}
                </p>
                {g.items.map((item) => (
                  <TickerRow
                    key={item.id}
                    {...props}
                    item={item}
                    onSelect={(ticker) => {
                      onSelect(ticker);
                      setOpen(false);
                    }}
                  />
                ))}
              </div>
            ))}
          </div>

          {notFollowed.length > 0 && (
            <div className="mt-3 border-t border-border pt-3 px-1">
              <p className="px-2 text-[10px] uppercase tracking-wide text-muted-foreground mb-1.5">
                En tu cartera, sin analizar
              </p>
              <div className="flex flex-wrap gap-1 px-1">
                {notFollowed.map(({ ticker, name }) => (
                  <button
                    key={ticker}
                    type="button"
                    title={name}
                    onClick={() => void onAdd(ticker, name)}
                    className="inline-flex items-center rounded-full border border-border bg-background px-2 py-0.5 text-xs font-medium transition-colors hover:bg-primary hover:text-primary-foreground hover:border-primary"
                  >
                    + {ticker}
                  </button>
                ))}
              </div>
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}

function TickerSearch({
  watchlist,
  suggestions,
  onAdd,
}: Readonly<Pick<TickerListProps, "watchlist" | "suggestions" | "onAdd">>) {
  const [query, setQuery] = useState("");
  const [remote, setRemote] = useState<ZcTickerSearchResult[]>([]);

  // Debounced live search against Yahoo Finance (any ticker worldwide, not just
  // portfolio holdings) — mirrors the alt-investments CNMV search box pattern.
  // Below two characters there is no remote search: drop the previous matches
  // at once (adjusting state during render) so nothing stale lingers.
  if (query.trim().length < 2 && remote.length > 0) setRemote([]);
  useEffect(() => {
    const q = query.trim();
    if (q.length < 2) return;
    let cancelled = false;
    const handle = setTimeout(() => {
      api.zonasClav
        .search(q)
        .catch((e): ZcTickerSearchResult[] => {
          bestEffort("zonas-clave ticker search")(e);
          return [];
        })
        .then((found) => {
          if (!cancelled) setRemote(found);
        });
    }, 300);
    return () => {
      cancelled = true;
      clearTimeout(handle);
    };
  }, [query]);

  const matches = useMemo(
    () => mergeMatches(query, suggestions, remote, watchlist),
    [query, suggestions, remote, watchlist],
  );

  function submit(ticker: string, name?: string) {
    setQuery("");
    void onAdd(ticker, name);
  }

  return (
    <div className="relative mb-2 px-1">
      <form
        className="flex items-center gap-1"
        onSubmit={(e) => {
          e.preventDefault();
          submit(query);
        }}
      >
        <input
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Ticker, nombre o ISIN…"
          aria-label="Buscar un valor para añadirlo"
          className="h-8 w-full rounded-md border bg-background px-2 text-sm outline-none focus:ring-1 focus:ring-ring"
        />
        <Button
          type="submit"
          size="icon"
          className="h-8 w-8 shrink-0"
          title="Añadir"
          aria-label="Añadir"
        >
          <Plus className="h-4 w-4" />
        </Button>
      </form>
      {matches.length > 0 && (
        <div className="fv-fade absolute left-1 right-1 top-full z-10 mt-1 overflow-hidden rounded-md border bg-popover shadow-md">
          {matches.map((m) => (
            <button
              key={m.ticker}
              type="button"
              onClick={() => submit(m.ticker, m.name)}
              className="flex w-full flex-col items-start px-3 py-1.5 text-left transition-colors hover:bg-muted"
            >
              <span className="text-sm font-medium">{m.ticker}</span>
              <span className="w-full truncate text-xs text-muted-foreground">{m.name}</span>
              <span className="text-[10px] text-muted-foreground/70">{m.sublabel}</span>
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

function TickerRow({
  item,
  analyses,
  selectedTicker,
  analyzing,
  lens,
  onSelect,
  onRefresh,
  onRemove,
}: Readonly<TickerListProps & { item: ZcWatchlistItem }>) {
  const analysis = analyses[item.ticker];
  const isSelected = selectedTicker === item.ticker;
  const isPending = analyzing.has(item.ticker);
  const inOptions = lens.optionsMap.has(item.ticker);
  const muted = isSelected ? "text-primary-foreground/70" : "text-muted-foreground";
  const status =
    analysis?.trend_bias_bullish_pct != null
      ? `${analysis.trend_bias_bullish_pct.toFixed(0)}% alcista`
      : !analysis && !isPending
        ? "Analizando..."
        : null;

  return (
    <div
      className={cn(
        "group flex items-center justify-between rounded-md transition-colors",
        isSelected ? "bg-primary text-primary-foreground" : "hover:bg-muted",
      )}
    >
      <button
        type="button"
        aria-pressed={isSelected}
        title={item.name || undefined}
        onClick={() => onSelect(item.ticker)}
        className="min-w-0 flex-1 rounded-md px-3 py-2 text-left"
      >
        <p className="truncate text-sm font-medium">{tickerLabel(item)}</p>
        {status && <p className={`text-xs ${muted}`}>{status}</p>}
      </button>
      <div className="flex shrink-0 items-center gap-0.5 pr-2">
        {isPending && <RefreshCw className="h-3 w-3 animate-spin opacity-60" />}
        <RowAction
          label={inOptions ? "Quitar del monitor de opciones" : "Seguir en el monitor de opciones"}
          className={inOptions ? (isSelected ? "" : "text-primary") : muted}
          alwaysVisible={inOptions}
          disabled={lens.busy.has(item.ticker)}
          onClick={() => void lens.toggle(item)}
        >
          <Activity className="h-3 w-3" />
        </RowAction>
        <RowAction
          label="Actualizar"
          className={muted}
          disabled={isPending}
          onClick={() => onRefresh(item.ticker)}
        >
          <RefreshCw className="h-3 w-3" />
        </RowAction>
        <RowAction label="Eliminar" className={muted} onClick={() => onRemove(item)}>
          <X className="h-3 w-3" />
        </RowAction>
      </div>
    </div>
  );
}

/** Hidden until the row is hovered or focused; a touch screen has no hover, so there it stays. */
function RowAction({
  label,
  className,
  alwaysVisible = false,
  disabled,
  onClick,
  children,
}: Readonly<{
  label: string;
  className: string;
  alwaysVisible?: boolean;
  disabled?: boolean;
  onClick: () => void;
  children: ReactNode;
}>) {
  return (
    <button
      type="button"
      title={label}
      aria-label={label}
      disabled={disabled}
      onClick={onClick}
      className={cn(
        "rounded p-1 transition-opacity hover:text-current disabled:opacity-50 pointer-coarse:p-2",
        !alwaysVisible &&
          "opacity-0 group-hover:opacity-100 group-focus-within:opacity-100 pointer-coarse:opacity-100",
        className,
      )}
    >
      {children}
    </button>
  );
}
