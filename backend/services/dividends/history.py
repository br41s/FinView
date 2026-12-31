"""Dividend history, weekly closes and next dates per ticker, from Yahoo Finance, cached in the database.

Same contract as the annual-report readers: `refresh` runs inside a request on a budget,
the page calls it again while it makes progress, and a failure is never stored.
"""

import logging
import math
import re
from collections.abc import Iterable
from dataclasses import dataclass, field
from datetime import date, datetime, timedelta, timezone
from decimal import Decimal, InvalidOperation
from time import monotonic

from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from backend.models import DividendHistory, PriceHistory
from backend.services import ticker_map, yahoo_budget
from backend.services.yahoo_budget import Budget

logger = logging.getLogger(__name__)

RECHECK_DAYS = 3  # the next ex-date and pay date are published days or weeks ahead
SOLD_RECHECK_DAYS = 90  # of a share no longer held only the past matters
YEARS = 11  # a 10-year growth rate needs both ends as whole years

REQUEST_SECONDS = 40.0
CRON_SECONDS = 60.0

# A delisted ticker fails on every visit. In memory and short, like `prices._unpriced`:
# "asked a moment ago", never a stored "pays no dividend".
_FAILED_SECONDS = 600.0
_failed_until: dict[str, float] = {}

_MINOR_UNITS = {"GBp": "GBP", "GBX": "GBP", "ZAc": "ZAR", "ILA": "ILS"}
_WITH_CURRENCY = re.compile(r"^([\d.eE+-]+)\s+([A-Za-z]{3})$")


@dataclass(frozen=True)
class Payment:
    ex_date: date
    amount: Decimal  # per share, in `currency`
    currency: str


@dataclass(frozen=True)
class Answer:
    payments: list[Payment]
    ex_date: date | None = None
    pay_date: date | None = None
    earnings_date: date | None = None
    closes: list[tuple[date, float]] = field(default_factory=list)  # weekly, oldest first


def _weekly(series, ticker: str) -> list[tuple[date, float]]:
    """The last close of each week. London quotes in pence."""
    divisor = 100 if ticker.upper().endswith(".L") else 1
    weeks: dict[tuple[int, int], tuple[date, float]] = {}
    for ts, close in series.items():
        value = float(close)
        if math.isfinite(value) and value > 0:
            day = ts.date()
            weeks[day.isocalendar()[:2]] = (day, round(value / divisor, 6))
    return sorted(weeks.values())


def _amount(raw, ticker: str) -> tuple[Decimal, str] | None:
    """(amount, currency) of one Yahoo dividend. London pays in pence like it quotes; a
    dividend in another currency than the listing arrives as text, "0.52 USD"."""
    currency = "GBp" if ticker.upper().endswith(".L") else ticker_map.currency_for_ticker(ticker)
    if isinstance(raw, str):
        match = _WITH_CURRENCY.match(raw.strip())
        if match:
            raw, currency = match.groups()
    try:
        value = Decimal(str(raw))
    except InvalidOperation:
        return None
    if not value.is_finite() or value <= 0:
        return None
    if currency in _MINOR_UNITS:
        return value / 100, _MINOR_UNITS[currency]
    return value, currency.upper()


def _date_or_none(value) -> date | None:
    return value if isinstance(value, date) else None


def fetch(ticker: str, today: date) -> Answer | None:
    """Ask Yahoo. None on failure, which is not the same as "pays no dividend"."""
    try:
        frame = yahoo_budget.ticker_history(
            ticker, start=f"{today.year - YEARS}-01-01", auto_adjust=False, actions=True
        )
        if frame is None or frame.empty or "Dividends" not in frame.columns:
            return None  # a listed share always has prices: no rows is no answer
        payments = []
        for ts, raw in frame["Dividends"].items():
            if raw == 0 or (isinstance(raw, float) and math.isnan(raw)):
                continue
            parsed = _amount(raw, ticker)
            if parsed:
                payments.append(Payment(ts.date(), *parsed))
        closes = _weekly(frame["Close"], ticker)
    except Exception as exc:
        logger.warning("[dividends] %s: %s", ticker, exc.__class__.__name__)
        return None
    return Answer(
        sorted(payments, key=lambda p: p.ex_date), *_calendar(ticker, today), closes
    )


def _calendar(ticker: str, today: date) -> tuple[date | None, date | None, date | None]:
    """(ex-date, pay date, next results). Losing it costs the dates, not the history."""
    try:
        import yfinance as yf

        calendar = yf.Ticker(ticker).calendar
        results = calendar.get("Earnings Date") or []
        upcoming = sorted(d for d in results if isinstance(d, date) and d >= today)
        return (
            _date_or_none(calendar.get("Ex-Dividend Date")),
            _date_or_none(calendar.get("Dividend Date")),
            upcoming[0] if upcoming else None,
        )
    except Exception as exc:
        logger.info("[dividends] %s: no calendar (%s)", ticker, exc.__class__.__name__)
        return None, None, None


def load(db: Session, tickers: Iterable[str]) -> dict[str, Answer]:
    """What is stored for *tickers*; one absent has not been read yet."""
    rows = db.query(DividendHistory).filter(DividendHistory.ticker.in_(set(tickers))).all()
    return {
        r.ticker: Answer(
            [Payment(date.fromisoformat(d), Decimal(a), c) for d, a, c in r.payments],
            r.ex_date,
            r.pay_date,
            r.earnings_date,
        )
        for r in rows
    }


def load_closes(db: Session, tickers: Iterable[str]) -> dict[str, list[tuple[date, float]]]:
    rows = db.query(PriceHistory).filter(PriceHistory.ticker.in_(set(tickers))).all()
    return {r.ticker: [(date.fromisoformat(d), c) for d, c in r.closes] for r in rows}


def _now() -> datetime:
    return datetime.now(timezone.utc).replace(tzinfo=None)


def due(db: Session, tickers: Iterable[str], sold: Iterable[str] = ()) -> list[str]:
    """Never read first, then the oldest; those that failed minutes ago are left alone.

    *sold* are shares no longer held: read once, and then only now and then."""
    sold = set(sold) - set(tickers)
    tickers = set(tickers) | sold
    fetched = {
        r.ticker: r.fetched_at
        for r in db.query(DividendHistory.ticker, DividendHistory.fetched_at).filter(
            DividendHistory.ticker.in_(set(tickers))
        )
    }
    cutoff = _now() - timedelta(days=RECHECK_DAYS)
    sold_cutoff = _now() - timedelta(days=SOLD_RECHECK_DAYS)
    return sorted(
        (
            t
            for t in set(tickers)
            if (t not in fetched or fetched[t] < (sold_cutoff if t in sold else cutoff))
            and monotonic() >= _failed_until.get(t, 0.0)
        ),
        key=lambda t: (t in sold, fetched.get(t, datetime.min), t),
    )


def refresh(
    db: Session, tickers: Iterable[str], seconds: float, sold: Iterable[str] = ()
) -> dict:
    """Read the due tickers until the budget is spent. {"checked": n, "pending": m}."""
    tickers, sold = set(tickers), set(sold)
    budget = Budget(seconds, "dividend history")
    checked = 0
    todo = due(db, tickers, sold)
    db.commit()  # each answer takes a second or more: do not hold a connection meanwhile
    for ticker in todo:
        if budget.spent():
            break
        answer = fetch(ticker, date.today())
        if answer is None:
            _failed_until[ticker] = monotonic() + _FAILED_SECONDS
            continue
        try:
            _store(db, ticker, answer)
        except IntegrityError:
            db.rollback()  # another request stored it first; its answer stands
        checked += 1
    return {"checked": checked, "pending": len(due(db, tickers, sold))}


def _store(db: Session, ticker: str, answer: Answer) -> None:
    row = db.query(DividendHistory).filter(DividendHistory.ticker == ticker).one_or_none()
    if row is None:
        row = DividendHistory(ticker=ticker)
        db.add(row)
    row.payments = [[p.ex_date.isoformat(), str(p.amount), p.currency] for p in answer.payments]
    row.ex_date = answer.ex_date
    row.pay_date = answer.pay_date
    row.earnings_date = answer.earnings_date
    row.fetched_at = _now()
    prices = db.query(PriceHistory).filter(PriceHistory.ticker == ticker).one_or_none()
    if prices is None:
        prices = PriceHistory(ticker=ticker)
        db.add(prices)
    prices.closes = [[day.isoformat(), close] for day, close in answer.closes]
    db.commit()
