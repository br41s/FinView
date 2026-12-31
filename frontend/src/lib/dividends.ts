/** The Dividendos page: response shapes and the rules that need no component. */
import type { ExposureBucket } from "@/lib/exposure";

export type Mode = "gross" | "net";

export interface UpcomingDividend {
  isin: string;
  name: string;
  ticker: string | null;
  ex_date: string;
  pay_date: string;
  /** declared: ex-dividend already, still unpaid. announced: ex-date published, amount
   *  still last year's. estimated: last year's payment one year later. */
  status: "declared" | "announced" | "estimated";
  /** ex_date: the payment delay is unknown, so the ex-date stands in for it. */
  pay_basis: "published" | "estimated" | "ex_date";
  amount_per_share: number;
  currency: string;
  gross_eur: number;
  net_eur: number | null;
}

export interface DividendChange {
  ex_date: string;
  amount: number;
  previous: number;
  currency: string;
  pct: number;
}

export interface DividendHolding {
  isin: string;
  name: string;
  ticker: string | null;
  country: string | null;
  quantity: number;
  value_eur: number | null;
  cost_eur: number | null;
  annual_gross_eur: number;
  annual_net_eur: number | null;
  yield_pct: number | null;
  yield_on_cost_pct: number | null;
  payments_per_year: number;
  currency: string | null;
  growth: Record<"1" | "3" | "5" | "10", number | null>;
  years_without_cut: number;
  earnings_date: string | null;
  changes: DividendChange[];
}

export interface ReceivedDividend {
  key: string;
  name: string;
  year: number;
  /** null when the broker's report only gives the year. */
  month: number | null;
  gross_eur: number;
  net_eur: number;
}

export interface DividendsOverview {
  today: string;
  prices_as_of: string | null;
  summary: {
    annual_gross_eur: number;
    annual_net_eur: number | null;
    yield_pct: number | null;
    yield_on_cost_pct: number | null;
    holdings: number;
    covered: number;
    valued: number;
    costed: number;
  };
  holdings: DividendHolding[];
  upcoming: UpcomingDividend[];
  received: ReceivedDividend[];
  last_received: string | null;
  securities: Security[];
  missing: { isin: string; name: string; reason: "unread" | "no_ticker" | "no_rate" }[];
  pending: number;
}

export interface DividendsBreakdown {
  sector: ExposureBucket[];
  geography: ExposureBucket[];
}

export interface PerformanceRow {
  isin: string;
  name: string;
  ticker: string | null;
  open: boolean;
  value_eur: number | null;
  /** Worth at the start of the period; 0 since the first purchase. */
  start_eur: number | null;
  bought_eur: number | null;
  sold_eur: number | null;
  realized_eur: number | null;
  dividends_eur: number;
  price_result_eur: number | null;
  total_eur: number | null;
  total_pct: number | null;
  irr_pct: number | null;
  irr_approximate: boolean;
  reason: "no_price" | "no_cost" | TimelineGap | null;
}

export interface CapitalMonth {
  month: string;
  bought_eur: number;
  sold_eur: number;
}

export interface PerformanceTotal {
  total_eur: number | null;
  total_pct: number | null;
}

export type Holding = "open" | "closed" | "all";

export interface DividendsPerformance {
  prices_as_of: string | null;
  since: string | null;
  rows: PerformanceRow[];
  totals: Record<Holding, PerformanceTotal>;
}

export interface Operation {
  day: string;
  /** false: the broker's report only gives the year. */
  dated: boolean;
  kind: "buy" | "sell" | "received" | "dividend";
  isin: string;
  name: string;
  quantity: number | null;
  /** Net of fees and withholding; null for shares received with no known cost. */
  amount_eur: number | null;
  gross_eur: number | null;
}

export interface DividendsOperations {
  capital: CapitalMonth[];
  rows: Operation[];
}

export type SecurityKind = "stock" | "etf" | "fund" | "crypto" | "unknown";

export interface Security {
  isin: string;
  name: string;
  /** Two letters, from the ISIN. */
  country: string;
  kind: SecurityKind;
  open: boolean;
}

/** What the page is narrowed to; empty means everything. */
export interface DividendsFilter {
  kind?: SecurityKind;
  country?: string;
  isin?: string;
}

export interface DividendsTimeline {
  today: string;
  prices_as_of: string | null;
  /** Fridays, and today. The arrays below go with it one to one. */
  days: string[];
  value_eur: number[];
  /** null while the cost of something held that day is unknown. */
  cost_eur: (number | null)[];
  /** Time-weighted return, 1 at the start: without dividends, and with them. */
  index: Record<"price" | "gross" | "net", number[]>;
  undated: boolean;
  benchmarks: { key: string; name: string; values: (number | null)[] }[];
  included: number;
  missing: { isin: string; name: string; open: boolean; reason: TimelineGap }[];
  /** Today's shares, as if they had been held all along. */
  backtest_holdings: number;
  backtest_yield: { day: string; pct: number }[];
  backtest_income: { year: number; eur: number; eur_today_rate: number }[];
  pending: number;
}

export type TimelineGap =
  | "incomplete_ledger"
  | "no_ticker"
  | "unread"
  | "other_shares"
  | "no_history";

export const MONTHS = ["ene", "feb", "mar", "abr", "may", "jun", "jul", "ago", "sep", "oct", "nov", "dic"];

export function amountOf(row: { gross_eur: number; net_eur: number | null }, mode: Mode): number {
  return mode === "net" ? (row.net_eur ?? 0) : row.gross_eur;
}

/** "2026-08-05" → "5 ago 2026", without going through a time zone. */
export function dayLabel(iso: string): string {
  const [y, m, d] = iso.split("-").map(Number);
  return `${d} ${MONTHS[m - 1]} ${y}`;
}

/** "2026-08" → "ago 26" */
export function monthLabel(month: string): string {
  const [y, m] = month.split("-").map(Number);
  return `${MONTHS[m - 1]} ${String(y).slice(2)}`;
}

export function frequencyName(payments: number): string {
  if (payments === 0) return "Sin previsión";
  if (payments === 1) return "Anual";
  if (payments === 2) return "Semestral";
  if (payments === 4) return "Trimestral";
  if (payments === 12) return "Mensual";
  return `${payments} al año`;
}

/** The calendar months of the forecast, from today's to the same one a year later. */
export function forecastMonths(today: string): string[] {
  const [y, m] = today.split("-").map(Number);
  return Array.from({ length: 13 }, (_, i) => {
    const n = m - 1 + i;
    return `${y + Math.floor(n / 12)}-${String((n % 12) + 1).padStart(2, "0")}`;
  });
}

export interface ForecastMonth {
  month: string;
  /** With a published date. */
  published: number;
  estimated: number;
  names: string[];
}

export function byMonth(overview: DividendsOverview, mode: Mode): ForecastMonth[] {
  const months = new Map<string, ForecastMonth>(
    forecastMonths(overview.today).map((month) => [
      month,
      { month, published: 0, estimated: 0, names: [] },
    ]),
  );
  for (const u of [...overview.upcoming].sort((a, b) => b.gross_eur - a.gross_eur)) {
    const slot = months.get(u.pay_date.slice(0, 7));
    if (!slot) continue;
    slot[u.status === "estimated" ? "estimated" : "published"] += amountOf(u, mode);
    if (!slot.names.includes(u.name)) slot.names.push(u.name);
  }
  const out = [...months.values()];
  // The window is a year, so its last month is a stub of the first: only shown if paid in.
  const last = out[out.length - 1];
  return last.published + last.estimated > 0 ? out : out.slice(0, -1);
}

export interface YearIncome {
  year: number;
  total: number;
  /** The ledger stops before December, so the year is not finished. */
  partial: boolean;
}

export function byYear(overview: DividendsOverview, mode: Mode): YearIncome[] {
  const totals = new Map<number, number>();
  for (const r of overview.received) {
    totals.set(r.year, (totals.get(r.year) ?? 0) + amountOf(r, mode));
  }
  const [lastYear, lastMonth] = (overview.last_received ?? "0-12").split("-").map(Number);
  return [...totals]
    .sort(([a], [b]) => a - b)
    .map(([year, total]) => ({ year, total, partial: year === lastYear && lastMonth < 12 }));
}

/** Compound growth in % between the last finished year and *span* years before it. */
export function incomeGrowth(years: YearIncome[], span: number): number | null {
  const last = years.filter((y) => !y.partial).at(-1);
  const first = last && years.find((y) => y.year === last.year - span);
  if (!first || first.total <= 0 || last.total <= 0) return null;
  return ((last.total / first.total) ** (1 / span) - 1) * 100;
}

// ── Matrix ───────────────────────────────────────────────────────────

export interface Matrix {
  columns: { key: string; label: string }[];
  rows: { key: string; name: string; cells: Record<string, number>; total: number }[];
  totals: Record<string, number>;
  total: number;
}

function matrix(
  columns: Matrix["columns"],
  entries: { key: string; name: string; column: string; amount: number }[],
): Matrix {
  const rows = new Map<string, Matrix["rows"][number]>();
  const totals: Record<string, number> = {};
  let total = 0;
  for (const e of entries) {
    const row = rows.get(e.key) ?? { key: e.key, name: e.name, cells: {}, total: 0 };
    rows.set(e.key, row);
    row.cells[e.column] = (row.cells[e.column] ?? 0) + e.amount;
    row.total += e.amount;
    totals[e.column] = (totals[e.column] ?? 0) + e.amount;
    total += e.amount;
  }
  return {
    columns,
    rows: [...rows.values()].sort((a, b) => b.total - a.total),
    totals,
    total,
  };
}

const UNDATED = "undated";

/** "next": the forecast by month. "years": income by year. A year: that year by month,
 *  with a column of its own for payments whose month the broker does not give. */
export function dividendMatrix(
  overview: DividendsOverview,
  period: "next" | "years" | number,
  mode: Mode,
): Matrix {
  if (period === "next") {
    return matrix(
      byMonth(overview, mode).map((m) => ({ key: m.month, label: monthLabel(m.month) })),
      overview.upcoming.map((u) => ({
        key: u.isin,
        name: u.name,
        column: u.pay_date.slice(0, 7),
        amount: amountOf(u, mode),
      })),
    );
  }
  if (period === "years") {
    return matrix(
      byYear(overview, mode).map((y) => ({
        key: String(y.year),
        label: y.partial ? `${y.year}*` : String(y.year),
      })),
      overview.received.map((r) => ({
        key: r.key,
        name: r.name,
        column: String(r.year),
        amount: amountOf(r, mode),
      })),
    );
  }
  const rows = overview.received.filter((r) => r.year === period);
  const columns = MONTHS.map((label, i) => ({ key: String(i + 1), label }));
  if (rows.some((r) => r.month === null)) columns.push({ key: UNDATED, label: "sin mes" });
  return matrix(
    columns,
    rows.map((r) => ({
      key: r.key,
      name: r.name,
      column: r.month === null ? UNDATED : String(r.month),
      amount: amountOf(r, mode),
    })),
  );
}

// ── Calendar ─────────────────────────────────────────────────────────

export interface CalendarEvent {
  day: string;
  kind: "pay" | "ex" | "earnings";
  name: string;
  ticker: string | null;
  isin: string;
  /** The payment behind a "pay" or "ex" event. */
  dividend: UpcomingDividend | null;
}

export function calendarEvents(overview: DividendsOverview): CalendarEvent[] {
  const events: CalendarEvent[] = [];
  for (const u of overview.upcoming) {
    const base = { name: u.name, ticker: u.ticker, isin: u.isin, dividend: u };
    events.push({ ...base, day: u.pay_date, kind: "pay" });
    if (u.ex_date >= overview.today) events.push({ ...base, day: u.ex_date, kind: "ex" });
  }
  for (const h of overview.holdings) {
    if (h.earnings_date) {
      events.push({
        day: h.earnings_date, kind: "earnings", name: h.name, ticker: h.ticker, isin: h.isin,
        dividend: null,
      });
    }
  }
  const order = { pay: 0, ex: 1, earnings: 2 };
  return events.sort(
    (a, b) => a.day.localeCompare(b.day) || order[a.kind] - order[b.kind] || a.name.localeCompare(b.name),
  );
}

/** The weeks of "2026-08", Monday first; null outside the month. */
export function monthWeeks(month: string): (string | null)[][] {
  const [y, m] = month.split("-").map(Number);
  const lead = (new Date(Date.UTC(y, m - 1, 1)).getUTCDay() + 6) % 7;
  const days = new Date(Date.UTC(y, m, 0)).getUTCDate();
  const cells: (string | null)[] = Array.from({ length: lead }, () => null);
  for (let d = 1; d <= days; d++) cells.push(`${month}-${String(d).padStart(2, "0")}`);
  while (cells.length % 7) cells.push(null);
  return Array.from({ length: cells.length / 7 }, (_, i) => cells.slice(i * 7, i * 7 + 7));
}

const escapeIcs = (text: string) =>
  text.replace(/\\/g, "\\\\").replace(/\r?\n/g, "\\n").replace(/([,;])/g, "\\$1");

/** iCalendar lines are at most 75 bytes; a longer one goes on after a line break and a space. */
function foldIcs(line: string): string {
  const encoder = new TextEncoder();
  const parts: string[] = [];
  let part = "";
  for (const char of line) {
    if (encoder.encode(part + char).length > 74) {
      parts.push(part);
      part = "";
    }
    part += char;
  }
  return [...parts, part].join("\r\n ");
}

export function toIcs(events: CalendarEvent[], stamp: string): string {
  const title = { pay: "Dividendo", ex: "Ex-dividendo", earnings: "Resultados" };
  const next = (day: string) => {
    const [y, m, d] = day.split("-").map(Number);
    return new Date(Date.UTC(y, m - 1, d + 1)).toISOString().slice(0, 10);
  };
  const lines = ["BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//FinView//Dividendos//ES", "CALSCALE:GREGORIAN"];
  for (const e of events) {
    const estimated = e.dividend?.status === "estimated" ? " (estimado)" : "";
    lines.push(
      "BEGIN:VEVENT",
      // One id per payment, so importing the file again updates it while its date stands.
      `UID:${e.kind}-${e.isin}-${(e.dividend?.ex_date ?? e.day).replace(/-/g, "")}@finview`,
      `DTSTAMP:${stamp.replace(/[-:]/g, "").replace(/\.\d+/, "")}`,
      `DTSTART;VALUE=DATE:${e.day.replace(/-/g, "")}`,
      `DTEND;VALUE=DATE:${next(e.day).replace(/-/g, "")}`,
      `SUMMARY:${escapeIcs(`${title[e.kind]}: ${e.name}${estimated}`)}`,
      "TRANSP:TRANSPARENT",
      "END:VEVENT",
    );
  }
  lines.push("END:VCALENDAR");
  return lines.map(foldIcs).join("\r\n") + "\r\n";
}

// ── Year against year ────────────────────────────────────────────────

export interface MonthAcrossYears {
  label: string;
  /** Euros by year, and by "next" for the forecast. */
  values: Record<string, number>;
}

/** Each calendar month's income in the last *count* years, beside the forecast's. */
export function monthsAcrossYears(
  overview: DividendsOverview,
  mode: Mode,
  count: number,
): { years: number[]; months: MonthAcrossYears[]; undated: boolean } {
  const years = [...new Set(overview.received.map((r) => r.year))].sort((a, b) => a - b).slice(-count);
  const months: MonthAcrossYears[] = MONTHS.map((label) => ({ label, values: {} }));
  const add = (month: number, key: string, amount: number) => {
    const { values } = months[month - 1];
    values[key] = (values[key] ?? 0) + amount;
  };
  let undated = false;
  for (const r of overview.received) {
    if (!years.includes(r.year)) continue;
    if (r.month === null) undated = true;
    else add(r.month, String(r.year), amountOf(r, mode));
  }
  for (const u of overview.upcoming) add(Number(u.pay_date.slice(5, 7)), "next", amountOf(u, mode));
  return { years, months, undated };
}

// ── The portfolio through time ───────────────────────────────────────

export type Period = "ytd" | "1y" | "3y" | "5y" | "max";

export const PERIODS: { value: Period; label: string }[] = [
  { value: "ytd", label: "Este año" },
  { value: "1y", label: "1 año" },
  { value: "3y", label: "3 años" },
  { value: "5y", label: "5 años" },
  { value: "max", label: "Todo" },
];

/** The day whose close a period starts from; null for all of it. */
export function periodStart(today: string, period: Period): string | null {
  if (period === "max") return null;
  const [y, m, d] = today.split("-").map(Number);
  if (period === "ytd") return `${y - 1}-12-31`;
  const year = y - Number(period[0]);
  const day = m === 2 && d === 29 ? 28 : d;
  return `${year}-${String(m).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
}

export interface TimelinePoint {
  day: string;
  value: number;
  cost: number | null;
  /** Return since the start of the period, in %. */
  own: number;
  other: number | null;
}

/** The points of a period, with the returns counted from its first one. A benchmark not
 *  listed yet on that first day is not drawn: it would start from another date. */
export function timelinePoints(
  t: DividendsTimeline,
  period: Period,
  index: keyof DividendsTimeline["index"],
  benchmark: string | null,
): TimelinePoint[] {
  const start = periodStart(t.today, period);
  // The last point on or before the start; the first one when the portfolio is younger.
  const from = start === null ? 0 : Math.max(0, t.days.findLastIndex((d) => d <= start));
  const own = t.index[index];
  const other = t.benchmarks.find((b) => b.key === benchmark)?.values;
  const base = other?.[from];
  return t.days.slice(from).map((day, i) => {
    const o = other?.[from + i];
    return {
      day,
      value: t.value_eur[from + i],
      cost: t.cost_eur[from + i],
      own: (own[from + i] / own[from] - 1) * 100,
      other: base && o ? (o / base - 1) * 100 : null,
    };
  });
}

/** Compound growth in % of the income today's shares paid, over the last *span* years. */
export function backtestGrowth(
  income: DividendsTimeline["backtest_income"],
  key: "eur" | "eur_today_rate",
  span: number,
): number | null {
  const last = income.at(-1);
  const first = income.at(-1 - span);
  if (!last || !first || first[key] <= 0 || last[key] <= 0) return null;
  return ((last[key] / first[key]) ** (1 / span) - 1) * 100;
}

// ── Capital ──────────────────────────────────────────────────────────

export type CapitalPeriod = "year" | "quarter" | "month";

/** Purchases and sales per period, with every period in between, even the empty ones. */
export function capitalBy(
  capital: CapitalMonth[],
  period: CapitalPeriod,
): { label: string; bought: number; sold: number; net: number }[] {
  if (capital.length === 0) return [];
  const index = (month: string) => {
    const [y, m] = month.split("-").map(Number);
    return period === "year" ? y : period === "quarter" ? y * 4 + Math.floor((m - 1) / 3) : y * 12 + m - 1;
  };
  const label = (i: number) => {
    if (period === "year") return String(i);
    if (period === "quarter") return `T${(i % 4) + 1} ${String(Math.floor(i / 4)).slice(2)}`;
    return `${MONTHS[i % 12]} ${String(Math.floor(i / 12)).slice(2)}`;
  };
  const from = Math.min(...capital.map((c) => index(c.month)));
  const to = Math.max(...capital.map((c) => index(c.month)));
  const out = Array.from({ length: to - from + 1 }, (_, i) => ({
    label: label(from + i), bought: 0, sold: 0, net: 0,
  }));
  for (const c of capital) {
    const slot = out[index(c.month) - from];
    slot.bought += c.bought_eur;
    slot.sold += c.sold_eur;
    slot.net += c.bought_eur - c.sold_eur;
  }
  return out;
}

/** Net money put in (purchases minus sales): a row per year, newest first. */
export function capitalMatrix(
  capital: CapitalMonth[],
  by: "quarter" | "month",
): { columns: string[]; rows: { year: number; cells: number[]; total: number }[]; total: number } {
  const columns = by === "month" ? MONTHS : ["T1", "T2", "T3", "T4"];
  const years = capital.map((c) => Number(c.month.slice(0, 4)));
  const newest = Math.max(...years);
  const rows = capital.length === 0 ? [] : Array.from({ length: newest - Math.min(...years) + 1 }, (_, i) => ({
    year: newest - i, cells: columns.map(() => 0), total: 0,
  }));
  let total = 0;
  for (const c of capital) {
    const [y, m] = c.month.split("-").map(Number);
    const row = rows[newest - y];
    const net = c.bought_eur - c.sold_eur;
    row.cells[by === "month" ? m - 1 : Math.floor((m - 1) / 3)] += net;
    row.total += net;
    total += net;
  }
  return { columns, rows, total };
}

// ── Simulation ───────────────────────────────────────────────────────

export interface SimulationInput {
  /** Dividends of the first year, in the same mode (gross or net) as the result. */
  start: number;
  years: number;
  growthPct: number;
  monthlyContribution: number;
  /** What new money yields, already in the result's mode. */
  yieldPct: number;
  reinvest: boolean;
}

/** Yearly dividends under the user's own assumptions. Money put in during a year, and the
 *  dividends reinvested in it, start paying the year after. Year 1 is the start. */
export function simulate(input: SimulationInput): { income: number; accumulated: number }[] {
  const out: { income: number; accumulated: number }[] = [];
  let income = input.start;
  let accumulated = 0;
  for (let i = 0; i < input.years; i++) {
    accumulated += income;
    out.push({ income, accumulated });
    const invested = input.monthlyContribution * 12 + (input.reinvest ? income : 0);
    income = income * (1 + input.growthPct / 100) + (invested * input.yieldPct) / 100;
  }
  return out;
}

/** A typed number, comma or point, kept inside its limits; null while it is not a number. */
export function parseInput(text: string, min: number, max: number): number | null {
  const n = Number(text.trim().replace(",", "."));
  return text.trim() === "" || !Number.isFinite(n) ? null : Math.min(max, Math.max(min, n));
}
