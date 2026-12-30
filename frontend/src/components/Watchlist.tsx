"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { Plus, X } from "lucide-react";
import { api } from "@/lib/api";
import type { WatchItem, WatchQuote, WatchRange } from "@/lib/api";
import { bestEffort } from "@/lib/bestEffort";
import { formatCurrency } from "@/lib/format";
import {
  changeClass,
  laggingDate,
  parseTickers,
  quotesStatus,
  sortWatchRows,
  sparkPoints,
  technicalHref,
  WATCH_SORTS,
  type WatchSort,
} from "@/lib/watchlist";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { ErrorState } from "@/components/ErrorState";
import { AnimatedNumber } from "@/components/motion/AnimatedNumber";
import { useFlipRows } from "@/components/motion/useFlipRows";

const RANGES: { value: WatchRange; label: string }[] = [
  { value: "1D", label: "1D" },
  { value: "1W", label: "1S" },
  { value: "1M", label: "1M" },
  { value: "1Y", label: "1A" },
];

const NO_QUOTES: WatchQuote[] = [];

const SORT_KEY = "finview.watchlist.sort";

function savedSort(): WatchSort {
  try {
    const v = window.localStorage.getItem(SORT_KEY);
    return WATCH_SORTS.some((s) => s.value === v) ? (v as WatchSort) : "added";
  } catch {
    return "added"; // storage blocked (private mode): fall back to the default
  }
}

function errMessage(e: unknown): string {
  return e instanceof Error && e.message ? e.message : "Error inesperado";
}

function formatChange(v: number): string {
  const abs = Math.abs(v).toFixed(2).replace(".", ",");
  if (v > 0) return `+${abs} %`;
  if (v < 0) return `\u2212${abs} %`;
  return `${abs} %`;
}

export function Watchlist() {
  const [items, setItems] = useState<WatchItem[] | null>(null);
  const [listError, setListError] = useState<string | null>(null);
  // Stamped with their range: the change and the sparkline of another range must
  // never show under the selected button.
  const [loaded, setLoaded] = useState<{ range: WatchRange; rows: WatchQuote[] } | null>(null);
  const [refreshing, setRefreshing] = useState(true);
  const [range, setRange] = useState<WatchRange>("1D");
  const [sort, setSort] = useState<WatchSort>(savedSort);
  const [input, setInput] = useState("");
  const [matches, setMatches] = useState<
    { ticker: string; name: string; exchange: string }[]
  >([]);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const listSeq = useRef(0);
  const searchSeq = useRef(0);
  const rangeRef = useRef<WatchRange>(range);
  const quotesSeq = useRef(0);
  const inFlight = useRef(0);

  // Yahoo's answer can take many seconds. Only the latest request may write quotes.
  // Resolves to whether they arrived.
  const fetchQuotes = useCallback(async (r: WatchRange): Promise<boolean> => {
    const seq = ++quotesSeq.current;
    inFlight.current++;
    try {
      const rows = await api.watchlist.quotes(r);
      if (seq === quotesSeq.current) setLoaded({ range: r, rows });
      return true;
    } catch (e) {
      // Keep the previous quotes: a transient quote failure must not blank
      // the rows.
      bestEffort("watchlist quotes")(e);
      return false;
    } finally {
      inFlight.current--;
      if (seq === quotesSeq.current) setRefreshing(false);
    }
  }, []);

  // Paint the last known prices at once, and replace them when the new ones land.
  const showRange = useCallback(
    (r: WatchRange) => {
      let live = false;
      void fetchQuotes(r).then((arrived) => {
        live = arrived;
      });
      const seq = quotesSeq.current;
      api.watchlist
        .storedQuotes(r)
        .then((rows) => {
          if (!live && seq === quotesSeq.current) setLoaded({ range: r, rows });
        })
        .catch(bestEffort("watchlist stored quotes"));
    },
    [fetchQuotes],
  );

  const loadList = useCallback(async () => {
    const seq = ++listSeq.current;
    try {
      const list = await api.watchlist.list();
      if (seq !== listSeq.current) return;
      setItems(list);
      setListError(null);
      // Not awaited: the add box stays disabled until this returns.
      void fetchQuotes(rangeRef.current);
    } catch (e) {
      if (seq !== listSeq.current) return;
      setListError(errMessage(e));
    }
  }, [fetchQuotes]);

  useEffect(() => {
    async function loadInitial() {
      const seq = ++listSeq.current;
      try {
        const list = await api.watchlist.list();
        if (seq !== listSeq.current) return;
        setItems(list);
        setListError(null);
      } catch (e) {
        if (seq !== listSeq.current) return;
        setListError(errMessage(e));
      }
    }
    loadInitial();
    showRange(rangeRef.current);
    const tick = window.setInterval(() => {
      // A refresh can outlast the minute; a second one would only queue behind it.
      if (inFlight.current === 0) void fetchQuotes(rangeRef.current);
    }, 60_000);
    return () => window.clearInterval(tick);
  }, [fetchQuotes, showRange]);

  function changeRange(next: WatchRange) {
    if (next === range) return;
    rangeRef.current = next;
    setRange(next);
    setRefreshing(true);
    showRange(next);
  }

  // Below two characters there is no remote search: drop the previous matches
  // at once (adjusting state during render) so nothing stale lingers.
  if (input.trim().length < 2 && matches.length > 0) setMatches([]);
  useEffect(() => {
    const q = input.trim();
    const seq = ++searchSeq.current;
    if (q.length < 2) return;
    const handle = window.setTimeout(() => {
      api.zonasClav
        .search(q)
        .then((res) => {
          if (seq === searchSeq.current) setMatches(res);
        })
        .catch((e) => {
          bestEffort("watchlist ticker search")(e);
          if (seq === searchSeq.current) setMatches([]);
        });
    }, 300);
    return () => window.clearTimeout(handle);
  }, [input]);

  async function reloadAfterAdd() {
    setInput("");
    setMatches([]);
    await loadList();
  }

  async function addSingle(ticker: string, name = "") {
    const t = ticker.trim().toUpperCase();
    if (!t || pending) return;
    setPending(true);
    setError(null);
    setNotice(null);
    try {
      await api.watchlist.add(t, name);
      await reloadAfterAdd();
    } catch (e) {
      setError(errMessage(e));
    } finally {
      setPending(false);
    }
  }

  async function handleSubmit() {
    if (pending) return;
    const value = input.trim();
    if (!value) return;
    // Several tickers only when explicitly separated: a plain space is a
    // company-name search ("banco santander"), not two tickers.
    const tickers = /[,;\n]/.test(value) ? parseTickers(value) : [];
    if (tickers.length >= 2) {
      setPending(true);
      setError(null);
      setNotice(null);
      try {
        const res = await api.watchlist.addMany(tickers);
        setNotice(
          `Añadidos ${res.added.length}` +
            (res.skipped.length > 0
              ? `; no añadidos (ya estaban o no son válidos): ${res.skipped.join(", ")}`
              : ""),
        );
        await reloadAfterAdd();
      } catch (e) {
        setError(errMessage(e));
      } finally {
        setPending(false);
      }
      return;
    }
    // Enter on a search picks the first match ("apple" -> AAPL); with no
    // match the text is taken as a ticker as typed.
    const first = matches[0];
    if (first) await addSingle(first.ticker, first.name);
    else await addSingle(value);
  }

  async function removeItem(id: number) {
    if (!items) return;
    const prev = items;
    setItems(prev.filter((it) => it.id !== id));
    setError(null);
    try {
      await api.watchlist.remove(id);
    } catch (e) {
      setItems(prev);
      setError(errMessage(e));
    }
  }

  function changeSort(next: WatchSort) {
    setSort(next);
    try {
      window.localStorage.setItem(SORT_KEY, next);
    } catch (e) {
      bestEffort("watchlist sort persist")(e);
    }
  }

  function retryList() {
    setListError(null);
    setItems(null);
    void loadList();
  }

  const quotes = loaded?.range === range ? loaded.rows : NO_QUOTES;
  const status = items?.length ? quotesStatus(quotes, refreshing) : "";
  const quoteByTicker = new Map(
    quotes.map((q) => [q.ticker.toUpperCase(), q]),
  );
  const rows = sortWatchRows(
    items ?? [],
    (it) => quoteByTicker.get(it.ticker.toUpperCase())?.change_pct ?? null,
    sort,
  );
  // By the rows themselves: they slide on a sort, when a refresh reorders them
  // and when one is removed.
  const listRef = useFlipRows<HTMLUListElement>(rows.map((it) => it.id).join(","));

  return (
    <Card className="mx-auto max-w-3xl">
      <CardContent className="space-y-4">
        {/* Header */}
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-base font-medium">Watchlist</h2>
            <p role="status" className="min-h-4 text-xs text-muted-foreground">
              {status}
            </p>
          </div>
          <div className="flex items-center gap-2">
            <select
              value={sort}
              onChange={(e) => changeSort(e.target.value as WatchSort)}
              aria-label="Ordenar watchlist"
              className="h-8 rounded-md border bg-transparent px-2 text-sm text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              {WATCH_SORTS.map((o) => (
                <option key={o.value} value={o.value} className="bg-popover text-foreground">
                  {o.label}
                </option>
              ))}
            </select>
            <div className="flex items-center gap-1" role="group" aria-label="Rango">
              {RANGES.map((r) => (
                <Button
                  key={r.value}
                  variant={range === r.value ? "secondary" : "ghost"}
                  size="sm"
                  aria-pressed={range === r.value}
                  onClick={() => changeRange(r.value)}
                >
                  {r.label}
                </Button>
              ))}
            </div>
          </div>
        </div>

        {/* Add / search box */}
        <div className="space-y-1.5">
          <div className="flex items-start gap-2">
            <div className="relative flex-1">
              <Input
                value={input}
                onChange={(e) => setInput(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter") {
                    e.preventDefault();
                    void handleSubmit();
                  }
                }}
                placeholder="Busca un valor o pega tickers separados por comas"
                disabled={pending}
                aria-label="Añadir a la watchlist"
              />
              {!pending && input.trim().length >= 2 && matches.length > 0 && (
                <ul className="fv-fade absolute left-0 right-0 z-20 mt-1 max-h-72 overflow-auto rounded-md border bg-popover p-1 shadow-md">
                  {matches.slice(0, 8).map((r) => (
                    <li key={r.ticker}>
                      <button
                        type="button"
                        className="flex w-full items-center gap-2 rounded px-2 py-1.5 text-left text-sm transition-colors hover:bg-muted disabled:opacity-50"
                        disabled={pending}
                        onClick={() => void addSingle(r.ticker, r.name)}
                      >
                        <span className="font-semibold">{r.ticker}</span>
                        <span className="truncate text-muted-foreground">
                          {r.name}
                        </span>
                        <span className="ml-auto shrink-0 text-xs text-muted-foreground">
                          {r.exchange}
                        </span>
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </div>
            <Button
              size="sm"
              onClick={() => void handleSubmit()}
              disabled={pending || !input.trim()}
            >
              <Plus className="h-4 w-4" />
              Añadir
            </Button>
          </div>
          {error && (
            <p role="alert" className="fv-fade text-sm text-destructive">
              {error}
            </p>
          )}
          {notice && <p className="fv-fade text-sm text-muted-foreground">{notice}</p>}
        </div>

        {/* Rows */}
        {listError ? (
          <ErrorState message={listError} onRetry={retryList} />
        ) : items === null ? (
          <div className="divide-y">
            {[0, 1, 2].map((i) => (
              <div key={i} className="flex items-center gap-3 py-2.5">
                <Skeleton className="h-9 w-9 shrink-0 rounded-full" />
                <div className="flex-1 space-y-1.5">
                  <Skeleton className="h-3.5 w-32" />
                  <Skeleton className="h-3 w-16" />
                </div>
                <Skeleton className="hidden h-8 w-24 sm:block" />
                <Skeleton className="h-4 w-16" />
              </div>
            ))}
          </div>
        ) : items.length === 0 ? (
          <p className="fv-fade py-10 text-center text-sm text-muted-foreground">
            Tu watchlist está vacía. Añade un valor con el buscador de arriba.
          </p>
        ) : (
          <ul ref={listRef} className="fv-enter divide-y">
            {rows.map((item) => {
              const q = quoteByTicker.get(item.ticker.toUpperCase());
              const displayName = item.name || q?.name || item.ticker;
              const avatarBase = item.name.trim() || item.ticker;
              const initials = avatarBase.slice(0, 2).toUpperCase();
              const currency = q?.currency || "USD";
              const change = q?.change_pct ?? null;
              const priceDate = laggingDate(q, quotes);
              const sparkColor =
                change === null
                  ? "text-muted-foreground"
                  : change >= 0
                    ? "text-(--fv-success)"
                    : "text-(--fv-danger)";
              return (
                <li
                  key={item.id}
                  data-flip-key={item.id}
                  className="group flex items-center gap-1"
                >
                  <Link
                    href={technicalHref(item.ticker)}
                    prefetch={false}
                    title={`Ver ${item.ticker} en Técnico`}
                    className="flex min-w-0 flex-1 items-center gap-3 rounded-md px-1 py-2.5 transition-colors hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                  >
                    <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-muted text-xs font-medium text-muted-foreground">
                      {initials}
                    </div>
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-sm font-medium">{displayName}</p>
                      <p className="truncate text-xs text-muted-foreground">
                        {item.ticker}
                        {priceDate && ` · precio del ${priceDate}`}
                      </p>
                    </div>
                    <svg
                      className={`hidden shrink-0 transition-colors sm:block ${sparkColor}`}
                      width={96}
                      height={32}
                      viewBox="0 0 96 32"
                      aria-hidden="true"
                    >
                      <polyline
                        fill="none"
                        stroke="currentColor"
                        strokeWidth={1.5}
                        points={sparkPoints(q?.spark ?? [], 96, 32)}
                      />
                    </svg>
                    <div className="shrink-0 text-right tabular-nums">
                      <p className="text-sm">
                        <AnimatedNumber
                          value={q?.price ?? null}
                          format={(v) => (v === null ? "—" : formatCurrency(v, currency))}
                          flash
                        />
                      </p>
                      <p className={`text-xs ${changeClass(change)}`}>
                        <AnimatedNumber
                          value={change}
                          format={(v) => (v === null ? "—" : formatChange(v))}
                        />
                      </p>
                    </div>
                  </Link>
                  <Button
                    variant="ghost"
                    size="icon-sm"
                    className="opacity-100 transition-opacity focus-visible:opacity-100 sm:opacity-0 sm:group-hover:opacity-100"
                    aria-label={`Quitar ${item.ticker} de la watchlist`}
                    onClick={() => void removeItem(item.id)}
                  >
                    <X />
                  </Button>
                </li>
              );
            })}
          </ul>
        )}

        {/* Footer */}
        <p className="text-xs text-muted-foreground">
          Cotizaciones de Yahoo Finance con posible retraso. Solo datos, no es
          una recomendación.
        </p>
      </CardContent>
    </Card>
  );
}
