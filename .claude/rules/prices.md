---
paths:
  - "backend/services/prices.py"
  - "backend/services/ticker_map.py"
  - "backend/services/split_history.py"
  - "backend/services/yahoo_budget.py"
  - "backend/services/watchlist_quotes.py"
  - "backend/api/watchlist.py"
  - "backend/services/data_supervisor.py"
  - "backend/services/portfolio_service.py"
  - "backend/api/portfolio.py"
---

## Prices, tickers and Yahoo Finance

- ISIN→ticker resolution lives in `services/ticker_map.py`, not in `prices.py`. Precedence
  is **manual > CURATED > yfinance**: an automatic lookup must not overwrite curated
  knowledge about a corporate action (AENA's pre/post-split ISINs share one ticker on
  purpose), and a user correction must beat both or a wrongly curated ISIN could only be
  fixed by a deploy. What the data supervisor resolves is persisted, so coverage widens
  with use instead of requiring a code change. A valuation learns too: an ISIN nothing
  resolves is looked up during the day's first real price fetch (`prices._learn_tickers`,
  its own 15s budget), never on a view where everything with a ticker is already cached
  — that would put a Yahoo call on every page load for a bond. Until 2026-10-17 only an
  import looked tickers up, and a dozen of the owner's holdings imported before `ticker_map`
  existed stayed unpriced. Whatever learns goes through `ticker_map.lookup`, which refuses
  a listing the price layer would value in the wrong currency (`valued_as_quoted`: the
  currency comes from the suffix and every `.L` is divided by 100) — Yahoo's ISIN lookup
  returned 1211.HK for BYD, a USD line on LSE and a Stuttgart line for EUR ETFs.
- Split history is cached in `split_history_cache` for 30 days. A failed Yahoo fetch is
  **not** cached — it returns the stale entry and retries next run. Caching a failure
  would pin "never split" on a real security for a month and the supervisor would miss
  the split it exists to catch. An empty result *is* cached: most tickers never split.
- yfinance's `timeout=` argument **does not bind**, so do not reach for it as a guard.
  `YfData._make_request` fetches the cookie/crumb with a hardcoded 30s default before
  every request: `yf.download(..., timeout=3)` still takes 30s against an endpoint that
  accepts the connection and never answers (measured), and `yf.Ticker(...).info` takes no
  timeout at all. Nothing is unbounded — curl_cffi maps a scalar timeout onto
  `CURLOPT_TIMEOUT` and `YfConfig.network.retries` is 0 — the damage is aggregate: one
  stalled request costs ~30s and the supervisor makes one per unresolved ISIN, so ~90
  ISINs is a 45-minute import (PR #255 → #258). Bound the **loop**, not the call, via
  `services/yahoo_budget.py` — 60s per import, 120s per geo cycle. A spent budget must
  degrade to whatever that path already did when Yahoo was unreachable, never to a
  cached failure. `threads=True` does not help: one global cookie lock serializes the
  stalls, so 3 tickers cost 4×30s, not 30s. A test asserting "a timeout is configured"
  passes while production hangs — assert the loop stops instead.
- The dashboard watchlist never makes the page wait for Yahoo. `watch_quotes` keeps the last
  answer per ticker and range; `GET /watchlist/quotes/stored` returns it at once and the page
  asks `GET /watchlist/quotes` for the refresh in a second request (over 5 minutes old, and only
  the tickers that need it). Before 2026-12-28 the prices lived in memory for 5 minutes and
  every visit waited 13-45 s (Cloud Run logs). A ticker Yahoo has nothing for keeps its last
  price with its own date; an empty answer for all of them is never stored.
- `yf.download(threads=8)` is a placebo too: `multitasking` sizes its pool from the CPU count when
  yfinance is imported, and with one CPU it fetches ticker after ticker. An int passed to
  `yahoo_budget.download(threads=)` gets a real pool of that size. Test the peak concurrency,
  not the argument.
- **A portfolio valuation downloads once.** Cartera, the dashboard and Mundo vivo used to value it
  in parallel, each fetching the same ~78 tickers one after another within its own budget: 34-56 s,
  and 48-69 tickers still unpriced on 2026-12-28 (Cloud Run logs). Now `_FETCH_LOCK` lets one
  request download while the others wait and read what it cached, 8 at a time. The first batch is 3
  tickers and the next ones 24 only while Yahoo answers fast, so a stalled Yahoo costs one small batch.
- What Yahoo has no price for is remembered in memory (`_unpriced`): 10 minutes if it answered, 30 s
  if it did not. Never written to the database: a failure must not outlive the instance.
- `GET /portfolio/overview?stored=true` never calls Yahoo. It uses the last single day in
  `price_cache` (`get_last_prices`), never a mix of dates, and says which in `prices_as_of`.
