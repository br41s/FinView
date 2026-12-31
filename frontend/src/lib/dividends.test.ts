import { describe, expect, it } from "vitest";

import {
  type DividendsOverview,
  type DividendsTimeline,
  type UpcomingDividend,
  backtestGrowth,
  byMonth,
  byYear,
  calendarEvents,
  capitalBy,
  capitalMatrix,
  dividendMatrix,
  forecastMonths,
  incomeGrowth,
  monthWeeks,
  monthsAcrossYears,
  parseInput,
  periodStart,
  simulate,
  timelinePoints,
  toIcs,
} from "./dividends";

function upcoming(pay_date: string, gross_eur: number, extra: Partial<UpcomingDividend> = {}): UpcomingDividend {
  return {
    isin: "ES1", name: "Ebro, S.A.", ticker: "EBRO.MC", ex_date: pay_date, pay_date,
    status: "estimated", pay_basis: "estimated", amount_per_share: 1, currency: "EUR",
    gross_eur, net_eur: gross_eur * 0.81, ...extra,
  };
}

function overview(extra: Partial<DividendsOverview> = {}): DividendsOverview {
  return {
    today: "2026-06-15",
    prices_as_of: null,
    summary: {
      annual_gross_eur: 0, annual_net_eur: 0, yield_pct: null, yield_on_cost_pct: null,
      holdings: 1, covered: 1, valued: 1, costed: 1,
    },
    holdings: [],
    upcoming: [],
    received: [],
    last_received: null,
    securities: [],
    missing: [],
    pending: 0,
    ...extra,
  };
}

const received = (year: number, month: number | null, gross_eur: number, key = "ES1") => ({
  key, name: key, year, month, gross_eur, net_eur: gross_eur * 0.8,
});

describe("forecast by month", () => {
  it("runs across the year end", () => {
    const months = forecastMonths("2026-12-31");
    expect(months[0]).toBe("2026-12");
    expect(months[1]).toBe("2027-01");
    expect(months[12]).toBe("2027-12");
  });

  it("separates published dates from estimates and loses no payment", () => {
    const data = overview({
      upcoming: [
        upcoming("2026-07-01", 10, { status: "declared" }),
        upcoming("2026-07-20", 5),
        upcoming("2027-06-14", 7),
      ],
    });
    const months = byMonth(data, "gross");
    expect(months).toHaveLength(13);
    expect(months[1]).toMatchObject({ published: 10, estimated: 5, names: ["Ebro, S.A."] });
    expect(months.reduce((s, m) => s + m.published + m.estimated, 0)).toBe(22);
  });

  it("drops the last month when nothing is paid in it", () => {
    expect(byMonth(overview(), "gross")).toHaveLength(12);
  });
});

describe("income by year", () => {
  const data = overview({
    received: [received(2023, 5, 100), received(2024, null, 110), received(2025, 6, 121), received(2026, 5, 20)],
    last_received: "2026-05-10",
  });

  it("marks the year the ledger has not finished and leaves it out of the growth", () => {
    const years = byYear(data, "gross");
    expect(years.map((y) => y.partial)).toEqual([false, false, false, true]);
    expect(incomeGrowth(years, 1)).toBeCloseTo(10);
    expect(incomeGrowth(years, 2)).toBeCloseTo(10);
    expect(incomeGrowth(years, 3)).toBeNull();
  });

  it("takes a ledger that reaches December as a whole year", () => {
    expect(byYear({ ...data, last_received: "2026-12-31" }, "gross").at(-1)?.partial).toBe(false);
  });
});

describe("matrix", () => {
  const data = overview({
    received: [received(2025, 3, 10), received(2025, null, 5, "ES2"), received(2024, 3, 7)],
    last_received: "2025-12-31",
  });

  it("gives payments without a month a column of their own", () => {
    const m = dividendMatrix(data, 2025, "gross");
    expect(m.columns.at(-1)?.label).toBe("sin mes");
    expect(m.rows.map((r) => [r.key, r.total])).toEqual([["ES1", 10], ["ES2", 5]]);
    expect(m.total).toBe(15);
    expect(dividendMatrix(data, 2024, "gross").columns).toHaveLength(12);
  });

  it("adds up the same by year and in net", () => {
    const m = dividendMatrix(data, "years", "net");
    expect(m.totals).toEqual({ "2025": 12, "2024": 7 * 0.8 });
  });
});

describe("calendar", () => {
  it("starts weeks on Monday and holds every day", () => {
    const weeks = monthWeeks("2026-06"); // 1 June 2026 is a Monday
    expect(weeks[0][0]).toBe("2026-06-01");
    expect(monthWeeks("2026-08")[0].filter((d) => d === null)).toHaveLength(5);
    expect(monthWeeks("2028-02").flat().filter(Boolean)).toHaveLength(29);
  });

  it("does not show an ex-date already gone", () => {
    const events = calendarEvents(
      overview({ upcoming: [upcoming("2026-07-01", 10, { ex_date: "2026-06-10" })] }),
    );
    expect(events.map((e) => e.kind)).toEqual(["pay"]);
  });

  it("writes an iCalendar file with escaped text and exclusive end days", () => {
    const events = calendarEvents(overview({ upcoming: [upcoming("2026-07-31", 10)] }));
    const ics = toIcs(events, "2026-06-15T10:00:00.123Z");
    expect(ics).toContain("SUMMARY:Dividendo: Ebro\\, S.A. (estimado)\r\n");
    expect(ics).toContain("DTSTART;VALUE=DATE:20260731\r\nDTEND;VALUE=DATE:20260801");
    expect(ics).toContain("DTSTAMP:20260615T100000Z");
    const long = toIcs([{ ...events[0], name: "ñ".repeat(80) }], "2026-06-15T10:00:00Z");
    const bytes = long.split("\r\n").map((l) => new TextEncoder().encode(l).length);
    expect(Math.max(...bytes)).toBeLessThanOrEqual(75);
    expect(long.replace(/\r\n /g, "")).toContain("ñ".repeat(80));
  });
});

describe("capital", () => {
  const capital = [
    { month: "2024-11", bought_eur: 100, sold_eur: 0 },
    { month: "2025-02", bought_eur: 50, sold_eur: 80 },
  ];

  it("keeps the empty periods in between", () => {
    expect(capitalBy(capital, "month").map((c) => c.label)).toEqual(["nov 24", "dic 24", "ene 25", "feb 25"]);
    expect(capitalBy(capital, "quarter").map((c) => c.label)).toEqual(["T4 24", "T1 25"]);
    expect(capitalBy(capital, "year")).toEqual([
      { label: "2024", bought: 100, sold: 0, net: 100 },
      { label: "2025", bought: 50, sold: 80, net: -30 },
    ]);
    expect(capitalBy([], "year")).toEqual([]);
  });
});

describe("simulation", () => {
  const base = { start: 100, years: 3, growthPct: 0, monthlyContribution: 0, yieldPct: 5, reinvest: false };

  it("stays flat with no growth, no reinvesting and no new money", () => {
    expect(simulate(base).map((y) => y.income)).toEqual([100, 100, 100]);
    expect(simulate(base)[2].accumulated).toBe(300);
  });

  it("compounds reinvested dividends, growth and contributions", () => {
    expect(simulate({ ...base, reinvest: true })[1].income).toBeCloseTo(105);
    expect(simulate({ ...base, growthPct: 10 })[2].income).toBeCloseTo(121);
    expect(simulate({ ...base, monthlyContribution: 100 })[1].income).toBeCloseTo(160);
  });

  it("reads a typed number with a comma and keeps it in range", () => {
    expect(parseInput("3,5", 0, 20)).toBe(3.5);
    expect(parseInput("99", 0, 20)).toBe(20);
    expect(parseInput("", 0, 20)).toBeNull();
    expect(parseInput("abc", 0, 20)).toBeNull();
  });
});

describe("month against month", () => {
  it("keeps the last years, sets the forecast apart and says when a date is unknown", () => {
    const data = overview({
      received: [received(2023, 5, 1), received(2024, 5, 2), received(2025, 5, 3), received(2025, 5, 4), received(2025, null, 50)],
      upcoming: [upcoming("2027-05-02", 9)],
    });
    const { years, months, undated } = monthsAcrossYears(data, "gross", 2);
    expect(years).toEqual([2024, 2025]);
    expect(months[4].values).toEqual({ "2024": 2, "2025": 7, next: 9 });
    expect(undated).toBe(true);
  });
});

describe("the portfolio through time", () => {
  const line: DividendsTimeline = {
    today: "2026-06-15", prices_as_of: null,
    days: ["2024-12-27", "2025-06-13", "2025-12-26", "2026-06-15"],
    value_eur: [100, 110, 200, 220], cost_eur: [100, 100, null, 190],
    index: { price: [1, 1.1, 1.2, 1.32], gross: [1, 1.1, 1.25, 1.5], net: [1, 1.1, 1.24, 1.4] },
    undated: false,
    benchmarks: [{ key: "w", name: "World", values: [null, null, 50, 55] }],
    included: 1, missing: [], backtest_holdings: 1, backtest_yield: [], pending: 0,
    backtest_income: [{ year: 2023, eur: 0, eur_today_rate: 0 }, { year: 2024, eur: 100, eur_today_rate: 80 }, { year: 2025, eur: 121, eur_today_rate: 88 }],
  };

  it("starts each period on the close before it", () => {
    expect(periodStart("2026-06-15", "ytd")).toBe("2025-12-31");
    expect(periodStart("2028-02-29", "1y")).toBe("2027-02-28");
    expect(periodStart("2026-06-15", "max")).toBeNull();
  });

  it("counts both returns from the first point shown", () => {
    const ytd = timelinePoints(line, "ytd", "price", "w");
    expect(ytd.map((p) => p.day)).toEqual(["2025-12-26", "2026-06-15"]);
    expect(ytd[1].own).toBeCloseTo(10);
    expect(ytd[1].other).toBeCloseTo(10);
    expect(ytd[0].cost).toBeNull();
  });

  it("does not draw an index that was not listed when the period starts", () => {
    expect(timelinePoints(line, "5y", "gross", "w").every((p) => p.other === null)).toBe(true);
    expect(timelinePoints({ ...line, days: [] }, "max", "gross", null)).toEqual([]);
  });

  it("has no growth from a year that paid nothing", () => {
    expect(backtestGrowth(line.backtest_income, "eur", 1)).toBeCloseTo(21);
    expect(backtestGrowth(line.backtest_income, "eur_today_rate", 1)).toBeCloseTo(10);
    expect(backtestGrowth(line.backtest_income, "eur", 2)).toBeNull();
    expect(backtestGrowth(line.backtest_income, "eur", 5)).toBeNull();
  });
});

describe("investment matrix", () => {
  it("keeps the years with no operation and takes sales away", () => {
    const capital = [
      { month: "2023-02", bought_eur: 100, sold_eur: 0 },
      { month: "2025-03", bought_eur: 50, sold_eur: 80 },
    ];
    const { rows, total } = capitalMatrix(capital, "quarter");
    expect(rows.map((r) => [r.year, r.total])).toEqual([[2025, -30], [2024, 0], [2023, 100]]);
    expect(rows[0].cells).toEqual([-30, 0, 0, 0]);
    expect(capitalMatrix(capital, "month").rows[2].cells[1]).toBe(100);
    expect(total).toBe(70);
    expect(capitalMatrix([], "month").rows).toEqual([]);
  });
});
