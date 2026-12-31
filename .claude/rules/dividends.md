---
paths:
  - "backend/services/dividends/**"
  - "backend/api/dividends.py"
  - "frontend/src/app/dividends/**"
  - "frontend/src/lib/dividends.ts"
  - "frontend/src/lib/allocation.ts"
  - "frontend/src/lib/csv.ts"
---

# Dividends page (`/dividends`)

- **Source.** Yahoo Finance history and next dates per ticker, in `dividend_history` (global:
  tickers only, no user data), rechecked every 3 days by the visit (`POST /dividends/refresh`,
  on a budget) and by the daily reference-data job. A failure is never stored: it is remembered
  10 minutes in memory. No rows at all is a failure, not "pays nothing".
- **Forecast** (`forecast.py`): last year's payments, one year on, at the same amount. A date
  Yahoo publishes replaces the estimate it belongs to. Payments are paired one to one with those
  of the year before (`counterparts`); without that a special dividend borrows an ordinary one's
  pair and is forecast again.
- **Never a silent gap.** A holding with no ticker, no answer or no exchange rate is listed as
  left out with its reason, and leaves both sides of the yield.
- **Net** uses what the user's brokers really withheld. With nothing to learn from there is no
  net figure; it is not a tax calculation.
- **Dates.** ING and DEGIRO give dividends per year, stored on 31 December: `ledger.py` marks
  them `dated=False`. They go in the matrix's "sin mes" column, and an IRR that uses one shows "≈".
- **Trades** (`ledger.py`): the broker's own realised-gain lots repeat a sale already in the
  transactions; count them only when that sale is not there.
- **Total return** is fail-closed: one position without price, cost or trades and there is no
  total. No annual rate (IRR) under a year.
- **Weekly closes** (`price_history`, global) come in the same Yahoo answer as the dividends:
  adjusted for splits, not for dividends. `?past=true` on the refresh also reads shares already
  sold (every 90 days) and the index funds in `timeline.BENCHMARKS`; open positions go first.
- **Value over time** (`timeline.py`): the ledger's shares at each Friday's close and that day's
  ECB rate. The return is time-weighted, so money put in is not a gain. A security is drawn whole
  or not at all, and `missing` names it with its reason; `other_shares` means the price paid does
  not match that day's close, which is how a split missing from the ledger shows. The screen's
  title says how many are drawn. An index not listed at the start of the period is not drawn.
- `backtest_*` is today's shares as if always held: say so wherever it is shown.
- **Realised** gain here is FIFO per account, for display. The tax figure is `fifo_engine`'s.
- **Results by period** add the worth at the last weekly close before it; no close, no result.
- **Filters** (`scope.py`): every GET takes `kind`, `country` (from the ISIN) and `isin`; the
  list of choices (`securities`) is never filtered.
- `GET /portfolio/allocation` feeds "Reparto" in Cartera from stored prices, one row per account;
  what has no price or cost is named, not counted as zero.
- CSV files go through `lib/csv.ts`, which keeps a name from running as a formula.
- Growth uses finished calendar years in the dividend's own currency; two currencies in the
  history means no growth figure.
- The simulation is arithmetic on the user's own assumptions. Keep the wording that says so.
- The client method is `api.dividendsPage`; `api.dividends` is the dashboard's.
- Not built: community benchmark, screener, ETF look-through, email or push alerts. They
  need other users, a licensed database or a mail service.
