"""Stored closes and ECB rates, looked up by day. Never calls anyone."""

from bisect import bisect_right
from collections.abc import Iterable
from datetime import date, timedelta

from sqlalchemy.orm import Session

from backend.models import ExchangeRate

# A close older than this says nothing about the day: the share was suspended or delisted.
STALE = timedelta(days=14)


class Series:
    """The last value on or before a day, unless it is stale."""

    def __init__(self, points: list[tuple[date, float]]) -> None:
        self._days = [day for day, _ in points]
        self._values = [value for _, value in points]

    def at(self, day: date) -> float | None:
        i = bisect_right(self._days, day) - 1
        if i < 0 or day - self._days[i] > STALE:
            return None
        return self._values[i]


class Rates:
    """Units of a currency per euro, all the days read at once."""

    def __init__(self, db: Session, currencies: Iterable[str], since: date) -> None:
        points: dict[str, list[tuple[date, float]]] = {c: [] for c in currencies if c != "EUR"}
        rows = (
            db.query(ExchangeRate.currency, ExchangeRate.rate_date, ExchangeRate.rate)
            .filter(ExchangeRate.currency.in_(points), ExchangeRate.rate_date >= since - STALE)
            .order_by(ExchangeRate.rate_date)
        )
        for currency, day, rate in rows:
            points[currency].append((day, float(rate)))
        self._series = {currency: Series(p) for currency, p in points.items()}

    def to_eur(self, amount: float | None, currency: str, day: date) -> float | None:
        if amount is None or currency == "EUR":
            return amount
        series = self._series.get(currency)
        rate = series.at(day) if series else None
        return amount / rate if rate else None
