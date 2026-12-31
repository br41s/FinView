"""Price, ticker, split and rate caches."""

from datetime import date, datetime, timezone
from decimal import Decimal

from sqlalchemy import (
    JSON,
    Date,
    DateTime,
    Float,
    Index,
    Numeric,
    String,
    Text,
    UniqueConstraint,
)
from sqlalchemy.orm import Mapped, mapped_column

from .base import Base

class PriceCache(Base):
    """Cache for Yahoo Finance daily prices."""

    __tablename__ = "price_cache"

    id: Mapped[int] = mapped_column(primary_key=True)
    isin: Mapped[str] = mapped_column(String(12), nullable=False, index=True)
    yahoo_ticker: Mapped[str | None] = mapped_column(String(20))
    price: Mapped[Decimal] = mapped_column(Numeric(18, 6), nullable=False)
    currency: Mapped[str] = mapped_column(String(3), default="EUR")
    original_currency: Mapped[str | None] = mapped_column(String(3))
    original_price: Mapped[Decimal | None] = mapped_column(Numeric(18, 6))
    fx_rate: Mapped[Decimal | None] = mapped_column(Numeric(18, 6))
    # The close of the session before the one `original_price` comes from, in the same
    # currency (pence already divided). NULL = unknown: rows written before it existed,
    # or a ticker with a single bar in the window.
    previous_close: Mapped[Decimal | None] = mapped_column(Numeric(18, 6))
    fetched_date: Mapped[date] = mapped_column(Date, nullable=False)

    __table_args__ = (
        UniqueConstraint("isin", "fetched_date"),
    )


class SessionClose(Base):
    """One trading session's close per Yahoo ticker, from the portfolio's daily download.

    The valuation's 5-day batch already carries the last ~5 sessions of every held
    ticker; this keeps them instead of only the last one, so Living World can show a
    move for every session, not only for the days somebody opened the portfolio.

    `previous_close` is the bar before it *in the same download* (never the stored row
    before, which may be weeks older if nobody opened the app), so each row is a real
    one-session move or NULL. Both in the listing currency, pence already divided.
    Global: a ticker's close describes no user.
    """

    __tablename__ = "session_closes"

    id: Mapped[int] = mapped_column(primary_key=True)
    yahoo_ticker: Mapped[str] = mapped_column(String(20), nullable=False, index=True)
    session_date: Mapped[date] = mapped_column(Date, nullable=False)
    close: Mapped[Decimal] = mapped_column(Numeric(18, 6), nullable=False)
    previous_close: Mapped[Decimal | None] = mapped_column(Numeric(18, 6))

    __table_args__ = (
        UniqueConstraint("yahoo_ticker", "session_date"),
    )


class WatchQuote(Base):
    """The last watchlist quote Yahoo gave for one ticker and range.

    The watchlist paints from here at once and refreshes in a second request; in-memory
    rows died with every cold start, so opening it always meant waiting for Yahoo.

    `fetched_at` dates the price; `checked_at` dates the last time Yahoo was asked. A
    ticker Yahoo has nothing for only moves `checked_at`: its last known price survives
    with its own date, and it is not asked for again on every poll. Both naive UTC.
    Global: a ticker's quote describes no user.
    """

    __tablename__ = "watch_quotes"

    id: Mapped[int] = mapped_column(primary_key=True)
    ticker: Mapped[str] = mapped_column(String(20), nullable=False)
    range_key: Mapped[str] = mapped_column(String(2), nullable=False)
    price: Mapped[float | None] = mapped_column(Float)
    change_pct: Mapped[float | None] = mapped_column(Float)
    spark: Mapped[list] = mapped_column(JSON, default=list)
    fetched_at: Mapped[datetime | None] = mapped_column(DateTime)
    checked_at: Mapped[datetime] = mapped_column(DateTime, nullable=False)

    __table_args__ = (
        UniqueConstraint("ticker", "range_key"),
    )


class TickerMap(Base):
    """ISIN → Yahoo Finance ticker, learned at runtime.

    `prices._ISIN_TICKER_MAP` is a hand-curated list of ISINs that Yahoo cannot
    resolve on its own. Everything outside it used to be a dead end: the data
    supervisor would look a ticker up via yfinance, write the answer into a
    DataIssue description, and throw it away. Nothing read it back, so prices
    stayed "—" forever, the same lookup ran again on every import, and split
    detection — which iterates the curated map — never saw the security at all.

    Rows here are what the app has learned. The curated map still wins on
    conflict: it encodes corporate actions (AENA pre/post split ISINs sharing
    one ticker) that a symbol lookup cannot know. `source` records where a row
    came from, and a 'manual' row is a correction a user made through the
    issue resolver.

    Not user-scoped: an ISIN maps to one security for everybody.
    """

    __tablename__ = "ticker_map"

    id: Mapped[int] = mapped_column(primary_key=True)
    isin: Mapped[str] = mapped_column(String(12), nullable=False, unique=True, index=True)
    yahoo_ticker: Mapped[str] = mapped_column(String(20), nullable=False)
    source: Mapped[str] = mapped_column(String(20), nullable=False, default="yfinance")
    name: Mapped[str | None] = mapped_column(String(200))
    created_at: Mapped[datetime] = mapped_column(DateTime, default=lambda: datetime.now(timezone.utc))
    updated_at: Mapped[datetime] = mapped_column(
        DateTime,
        default=lambda: datetime.now(timezone.utc),
        onupdate=lambda: datetime.now(timezone.utc),
    )


class SplitHistoryCache(Base):
    """Yahoo split history per ticker, so the supervisor stops re-asking.

    `_check_split_candidates` called yfinance once per distinct ticker in the
    portfolio, uncached, on the import path — a 50-position portfolio meant 50
    sequential network calls inside one HTTP request, on a Cloud Run revision
    with CPU throttling and a single instance.

    A company's split history changes a few times per decade, so it is cached
    for `split_history.TTL`. `splits` is a JSON list of [iso_date, ratio]; an
    empty list is a real answer (most tickers have never split) and is cached
    like any other. A failed fetch is not cached at all — otherwise one Yahoo
    outage would pin "no splits" for a month.

    Not user-scoped: a ticker's split history is the same for everybody.
    """

    __tablename__ = "split_history_cache"

    id: Mapped[int] = mapped_column(primary_key=True)
    ticker: Mapped[str] = mapped_column(String(20), nullable=False, unique=True, index=True)
    splits: Mapped[str] = mapped_column(Text, nullable=False, default="[]")
    fetched_at: Mapped[datetime] = mapped_column(
        DateTime, default=lambda: datetime.now(timezone.utc), nullable=False
    )


class DividendHistory(Base):
    """What Yahoo knows of one ticker's dividends: payments by ex-date and the next dates.

    `payments` is a JSON list of [ex_date, amount per share, currency], oldest first, already
    adjusted for splits and with pence divided; an empty list is a real answer (the company
    pays none). `ex_date` / `pay_date` are the pair Yahoo's calendar publishes, past or
    future, and `earnings_date` the next results. A failed request writes nothing.

    Not user-scoped: a ticker's dividends are the same for everybody.
    """

    __tablename__ = "dividend_history"

    id: Mapped[int] = mapped_column(primary_key=True)
    ticker: Mapped[str] = mapped_column(String(20), nullable=False, unique=True, index=True)
    payments: Mapped[list] = mapped_column(JSON, nullable=False, default=list)
    ex_date: Mapped[date | None] = mapped_column(Date)
    pay_date: Mapped[date | None] = mapped_column(Date)
    earnings_date: Mapped[date | None] = mapped_column(Date)
    fetched_at: Mapped[datetime] = mapped_column(DateTime, nullable=False)  # naive UTC


class PriceHistory(Base):
    """Weekly closes of one ticker, from the same Yahoo answer as its dividends.

    `closes` is a JSON list of [date, close], oldest first: the last session of each week,
    adjusted for splits but not for dividends, in the listing currency with pence divided.
    Apart from `DividendHistory` because most reads of that one do not need 570 prices.

    Not user-scoped: a ticker's price is the same for everybody.
    """

    __tablename__ = "price_history"

    id: Mapped[int] = mapped_column(primary_key=True)
    ticker: Mapped[str] = mapped_column(String(20), nullable=False, unique=True, index=True)
    closes: Mapped[list] = mapped_column(JSON, nullable=False, default=list)


class EurexProductCache(Base):
    """One Eurex OSTK product for one symbol and day, read from the RDF.

    `product` is the JSON of the product dict `_parse_eurex_rdf` builds
    (product_isin, ccy, underlying_isin, sym, prev_close, options), or NULL when
    that day's RDF had no product for the symbol — a real answer, cached so a
    symbol Eurex does not list stops triggering the download. A failed download
    is never cached. In the DB, not in memory, because `--min-instances=0` makes
    every cron cycle a cold start. Not user-scoped.
    """

    __tablename__ = "eurex_product_cache"

    id: Mapped[int] = mapped_column(primary_key=True)
    sym: Mapped[str] = mapped_column(String(20), nullable=False)
    rdf_date: Mapped[date] = mapped_column(Date, nullable=False)
    product: Mapped[str | None] = mapped_column(Text, nullable=True)
    fetched_at: Mapped[datetime] = mapped_column(
        DateTime, default=lambda: datetime.now(timezone.utc), nullable=False
    )
    __table_args__ = (UniqueConstraint("sym", "rdf_date"),)


# ── Exchange Rates (ECB) ─────────────────────────────────────────────


class ExchangeRate(Base):
    """ECB daily reference rates. rate = units of `currency` per 1 EUR.

    Populated incrementally from the ECB eurofxref feed by
    services.exchange_rates. Used as an official-rate fallback for IRPF
    conversions when a broker file omits the rate or for manual entries.
    """

    __tablename__ = "exchange_rates"

    id: Mapped[int] = mapped_column(primary_key=True)
    rate_date: Mapped[date] = mapped_column(Date, nullable=False)
    currency: Mapped[str] = mapped_column(String(3), nullable=False)
    rate: Mapped[Decimal] = mapped_column(Numeric(18, 6), nullable=False)
    source: Mapped[str] = mapped_column(String(20), default="ECB")

    __table_args__ = (
        UniqueConstraint("rate_date", "currency"),
        Index("ix_fx_ccy_date", "currency", "rate_date"),
    )


class FredRate(Base):
    """FRED (St. Louis Fed) risk-free rate series cache.

    rate = annualized risk-free rate as a decimal (0.053 = 5.3%). One row per
    (series_id, rate_date). Populated incrementally from the FRED API by
    services.fred_rates and used as the risk-free input for Black-Scholes
    Greeks, resolved per option currency. Empty/stale → Greeks fall back to
    per-currency constants (no-op when FINVIEW_FRED_API_KEY is unset).
    """

    __tablename__ = "fred_rates"

    id: Mapped[int] = mapped_column(primary_key=True)
    series_id: Mapped[str] = mapped_column(String(32), nullable=False)
    rate_date: Mapped[date] = mapped_column(Date, nullable=False)
    rate: Mapped[Decimal] = mapped_column(Numeric(10, 6), nullable=False)

    __table_args__ = (
        UniqueConstraint("series_id", "rate_date"),
        Index("ix_fred_series_date", "series_id", "rate_date"),
    )
