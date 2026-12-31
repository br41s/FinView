---
paths:
  - "backend/services/dividends/**"
  - "backend/api/dividends.py"
  - "frontend/src/app/dividends/**"
  - "frontend/src/lib/dividends.ts"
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
- Growth uses finished calendar years in the dividend's own currency; two currencies in the
  history means no growth figure.
- The simulation is arithmetic on the user's own assumptions. Keep the wording that says so.
- The client method is `api.dividendsPage`; `api.dividends` is the dashboard's.
- Not built: community benchmark, screener, ETF look-through, value over time against an index,
  email or push alerts. They need other users, a licensed database, stored price history or a
  mail service.
