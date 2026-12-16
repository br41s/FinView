"""Quotes and sparklines for the dashboard watchlist (best-effort, Yahoo)."""

from __future__ import annotations

import logging
import math
import threading
import time

from backend.services import ticker_map
from backend.services.prices import _fetch_yahoo_prices

logger = logging.getLogger(__name__)

_QUOTES_CACHE: dict[tuple[str, tuple[str, ...]], tuple[dict[str, dict], float]] = {}
_QUOTES_TTL = 300.0  # seconds
_QUOTES_MAX_KEYS = 100  # worst case ~100 x 200 tickers x 120 points; expired keys swept on write
_CACHE_LOCK = threading.Lock()


def _empty_row(ticker: str) -> dict:
    return {
        "ticker": ticker,
        "currency": ticker_map.currency_for_ticker(ticker),
        "price": None,
        "change_pct": None,
        "spark": [],
    }


def _change_pct(price: float, ref: float | None) -> float | None:
    if ref is None or ref == 0:
        return None
    return round((price - ref) / ref * 100.0, 2)


def _downsample(values: list[float], limit: int = 120) -> list[float]:
    n = len(values)
    if n <= limit:
        return values
    step = math.ceil(n / limit)
    indices = list(range(0, n, step))
    if indices[-1] != n - 1:
        indices[-1] = n - 1
    return [values[i] for i in indices]


def _build_rows(tickers: list[str], range_: str) -> dict[str, dict]:
    # No Budget on purpose: with one, _fetch_yahoo_prices downloads in chunks of 3
    # one after another, so a 30-ticker watchlist becomes 10-20 serial requests and
    # the budget drops half of them. Without one it is a single batched download per
    # call (at most two calls), the same trade-off the portfolio valuation makes.
    previous: dict[str, float] = {}
    daily: dict[str, list] = {}
    prices = _fetch_yahoo_prices(
        tickers,
        period="1y",
        interval="1d",
        previous=previous,
        sessions=daily,
    )

    intra: dict[str, list] = {}
    if range_ == "1D":
        _fetch_yahoo_prices(
            tickers,
            period="1d",
            interval="5m",
            sessions=intra,
        )
    elif range_ == "1W":
        _fetch_yahoo_prices(
            tickers,
            period="5d",
            interval="1h",
            sessions=intra,
        )

    rows: dict[str, dict] = {}
    for ticker in tickers:
        row = _empty_row(ticker)
        price = prices.get(ticker) if ticker in prices else None
        if price is None:
            rows[ticker] = row
            continue

        daily_closes = [float(close) for _, close in daily.get(ticker, [])]
        intra_closes = [float(close) for _, close in intra.get(ticker, [])]

        if range_ == "1D":
            ref = previous.get(ticker)
        elif range_ == "1W":
            ref = daily_closes[-6] if len(daily_closes) >= 6 else None
        elif range_ == "1M":
            ref = daily_closes[-22] if len(daily_closes) >= 22 else None
        else:
            ref = daily_closes[0] if daily_closes else None
        change = _change_pct(float(price), ref)

        if range_ in ("1D", "1W"):
            if intra_closes:
                spark_values = intra_closes
            elif range_ == "1D":
                spark_values = daily_closes[-5:]
            else:
                spark_values = daily_closes[-22:]
        elif range_ == "1M":
            spark_values = daily_closes[-22:]
        else:
            spark_values = _downsample(daily_closes)

        price_value = float(price)
        if ticker.endswith(".L"):
            price_value = price_value / 100.0
            spark_values = [value / 100.0 for value in spark_values]

        row.update(
            price=price_value,
            change_pct=change,
            spark=[round(value, 4) for value in spark_values],
        )
        rows[ticker] = row
    return rows


def build_quotes(items: list[tuple[str, str]], range_: str) -> list[dict]:
    if not items:
        return []

    tickers = list(dict.fromkeys(ticker for ticker, _ in items))
    cache_key = (range_, tuple(sorted(tickers)))
    with _CACHE_LOCK:
        cached = _QUOTES_CACHE.get(cache_key)

    if cached is not None and time.time() - cached[1] < _QUOTES_TTL:
        rows_by_ticker = cached[0]
    else:
        try:
            rows_by_ticker = _build_rows(tickers, range_)
            if any(row.get("price") is not None for row in rows_by_ticker.values()):
                now = time.time()
                with _CACHE_LOCK:
                    for key in [k for k, v in _QUOTES_CACHE.items() if now - v[1] >= _QUOTES_TTL]:
                        del _QUOTES_CACHE[key]
                    while len(_QUOTES_CACHE) >= _QUOTES_MAX_KEYS:
                        del _QUOTES_CACHE[min(_QUOTES_CACHE, key=lambda k: _QUOTES_CACHE[k][1])]
                    _QUOTES_CACHE[cache_key] = (rows_by_ticker, now)
        except Exception:
            logger.exception("watchlist quotes failed (range=%s)", range_)
            rows_by_ticker = {ticker: _empty_row(ticker) for ticker in tickers}

    out: list[dict] = []
    for ticker, name in items:
        row = dict(rows_by_ticker.get(ticker) or _empty_row(ticker))
        row["name"] = name or ticker
        out.append(row)
    return out
