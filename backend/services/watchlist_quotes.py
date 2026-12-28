"""Quotes and sparklines for the dashboard watchlist (best-effort, Yahoo).

The last answer per ticker and range lives in `watch_quotes`. The page reads it with
`stored_quotes` (no network) and asks `build_quotes` to refresh it in a second request:
production work has to finish inside a request, so there is no background refresh.
"""

from __future__ import annotations

import logging
import math
import threading
from datetime import datetime, timedelta, timezone

from sqlalchemy.dialects.postgresql import insert as pg_insert
from sqlalchemy.dialects.sqlite import insert as sqlite_insert
from sqlalchemy.exc import SQLAlchemyError
from sqlalchemy.orm import Session

from backend.models import WatchQuote
from backend.services import ticker_map
from backend.services.prices import _fetch_yahoo_prices

logger = logging.getLogger(__name__)

_QUOTES_TTL = timedelta(minutes=5)

# Only the daily bars each range reads: 6 closes back for 1W, 22 for 1M.
_DAILY_PERIOD = {"1D": "1mo", "1W": "1mo", "1M": "3mo", "1Y": "1y"}
_INTRADAY = {"1D": ("1d", "5m"), "1W": ("5d", "1h")}

# yfinance sends one request per ticker, and on one CPU it sends them one by one. They
# are nearly all waiting, so a single Cloud Run CPU can hold several.
_THREADS = 8

# One refresh at a time. The page polls every minute and a refresh can take longer than
# that behind a portfolio valuation: whoever waited finds the rows fresh and asks nothing.
_REFRESH_LOCK = threading.Lock()


def _now() -> datetime:
    return datetime.now(timezone.utc).replace(tzinfo=None)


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


def _fetch_rows(tickers: list[str], range_: str) -> dict[str, dict]:
    """Quotes from Yahoo. A ticker it has nothing for is absent."""
    # No Budget on purpose: with one, _fetch_yahoo_prices downloads in chunks of 3
    # one after another, so a 30-ticker watchlist becomes 10-20 serial requests and
    # the budget drops half of them. Without one it is a single batched download per
    # call (at most two calls), the same trade-off the portfolio valuation makes.
    previous: dict[str, float] = {}
    daily: dict[str, list] = {}
    threads = min(_THREADS, len(tickers))
    prices = _fetch_yahoo_prices(
        tickers,
        period=_DAILY_PERIOD[range_],
        interval="1d",
        previous=previous,
        sessions=daily,
        threads=threads,
    )

    intra: dict[str, list] = {}
    if range_ in _INTRADAY:
        period, interval = _INTRADAY[range_]
        _fetch_yahoo_prices(
            tickers, period=period, interval=interval, sessions=intra, threads=threads
        )

    rows: dict[str, dict] = {}
    for ticker in tickers:
        price = prices.get(ticker)
        if price is None:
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

        rows[ticker] = {
            "price": price_value,
            "change_pct": change,
            "spark": [round(value, 4) for value in spark_values],
        }
    return rows


def _load(db: Session, tickers: list[str], range_: str) -> dict[str, dict]:
    rows = (
        db.query(
            WatchQuote.ticker,
            WatchQuote.price,
            WatchQuote.change_pct,
            WatchQuote.spark,
            WatchQuote.fetched_at,
            WatchQuote.checked_at,
        )
        .filter(WatchQuote.range_key == range_, WatchQuote.ticker.in_(tickers))
        .all()
    )
    return {r.ticker: dict(r._mapping) for r in rows}


def _stale(tickers: list[str], stored: dict[str, dict]) -> list[str]:
    oldest = _now() - _QUOTES_TTL
    return [t for t in tickers if t not in stored or stored[t]["checked_at"] <= oldest]


def _store(db: Session, rows: list[dict], columns: tuple[str, ...]) -> None:
    if not rows:
        return
    insert = pg_insert if db.get_bind().dialect.name == "postgresql" else sqlite_insert
    # A fixed order, so two refreshes upserting the same rows cannot deadlock.
    stmt = insert(WatchQuote).values(sorted(rows, key=lambda r: r["ticker"]))
    db.execute(stmt.on_conflict_do_update(
        index_elements=["ticker", "range_key"],
        set_={c: stmt.excluded[c] for c in columns},
    ))


def _refresh(
    db: Session, tickers: list[str], range_: str, stored: dict[str, dict]
) -> dict[str, dict]:
    """*stored* with whatever Yahoo answers for *tickers*, saved for the next visit."""
    try:
        fetched = _fetch_rows(tickers, range_)
    except Exception:
        logger.exception("watchlist quotes failed (range=%s)", range_)
        return stored
    if not fetched:
        return stored  # Yahoo is down: remember nothing, ask again on the next poll

    now = _now()
    hits = [
        {"ticker": t, "range_key": range_, **row, "fetched_at": now, "checked_at": now}
        for t, row in fetched.items()
    ]
    misses = [
        {"ticker": t, "range_key": range_, "price": None, "change_pct": None, "spark": [],
         "fetched_at": None, "checked_at": now}
        for t in tickers if t not in fetched
    ]
    try:
        _store(db, hits, ("price", "change_pct", "spark", "fetched_at", "checked_at"))
        _store(db, misses, ("checked_at",))
        db.commit()
    except SQLAlchemyError:
        db.rollback()
        logger.exception("watch_quotes: could not store %d quotes", len(hits))
    return {**stored, **{row["ticker"]: row for row in hits}}


def _rows_out(items: list[tuple[str, str]], quotes: dict[str, dict]) -> list[dict]:
    out: list[dict] = []
    for ticker, name in items:
        quote = quotes.get(ticker, {})
        fetched_at = quote.get("fetched_at")
        out.append({
            "ticker": ticker,
            "name": name or ticker,
            "currency": ticker_map.currency_for_ticker(ticker),
            "price": quote.get("price"),
            "change_pct": quote.get("change_pct"),
            "spark": quote.get("spark") or [],
            "as_of": fetched_at.replace(tzinfo=timezone.utc) if fetched_at else None,
        })
    return out


def stored_quotes(db: Session, items: list[tuple[str, str]], range_: str) -> list[dict]:
    """The last known quotes, however old. Never calls Yahoo."""
    if not items:
        return []
    return _rows_out(items, _load(db, [ticker for ticker, _ in items], range_))


def build_quotes(db: Session, items: list[tuple[str, str]], range_: str) -> list[dict]:
    """Quotes at most `_QUOTES_TTL` old, asking Yahoo only for the tickers that need it."""
    if not items:
        return []
    tickers = list(dict.fromkeys(ticker for ticker, _ in items))
    quotes = _load(db, tickers, range_)
    if _stale(tickers, quotes):
        db.rollback()  # read-only so far: give the connection back while Yahoo answers
        with _REFRESH_LOCK:
            quotes = _load(db, tickers, range_)
            stale = _stale(tickers, quotes)
            db.rollback()
            if stale:
                quotes = _refresh(db, stale, range_, quotes)
    return _rows_out(items, quotes)
