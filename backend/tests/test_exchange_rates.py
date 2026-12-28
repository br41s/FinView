"""`get_rate`: the ECB rate for a day, or the nearest one within a week."""

from datetime import date
from decimal import Decimal

import pytest
from sqlalchemy import create_engine, event
from sqlalchemy.orm import sessionmaker

from backend.models import Base, ExchangeRate
from backend.services import exchange_rates


@pytest.fixture
def rates(monkeypatch):
    """Store {day: rate} in USD; returns the list of SELECTs made since."""
    engine = create_engine("sqlite:///:memory:")
    Base.metadata.create_all(engine)
    factory = sessionmaker(bind=engine)
    monkeypatch.setattr(exchange_rates, "SessionLocal", factory)
    selects: list[str] = []

    def store(by_day: dict[date, str]) -> list[str]:
        with factory() as db:
            db.add_all(
                ExchangeRate(rate_date=d, currency="USD", rate=Decimal(r))
                for d, r in by_day.items()
            )
            db.commit()
        event.listen(
            engine, "before_cursor_execute", lambda _c, _cu, stmt, *_: selects.append(stmt)
        )
        return selects

    return store


FRIDAY, SATURDAY, SUNDAY, MONDAY = (date(2026, 12, d) for d in (18, 19, 20, 21))


def test_the_day_itself_wins(rates):
    rates({FRIDAY: "1.10", MONDAY: "1.20"})
    assert exchange_rates.get_rate("USD", MONDAY) == Decimal("1.20")


def test_a_weekend_takes_the_nearest_fixing(rates):
    rates({FRIDAY: "1.10", MONDAY: "1.20"})
    assert exchange_rates.get_rate("USD", SATURDAY) == Decimal("1.10")
    assert exchange_rates.get_rate("USD", SUNDAY.isoformat()) == Decimal("1.20")


def test_at_the_same_distance_the_earlier_day_wins(rates):
    rates({FRIDAY: "1.10", SUNDAY: "1.30"})
    assert exchange_rates.get_rate("USD", SATURDAY) == Decimal("1.10")


def test_nothing_within_a_week_is_unknown(rates):
    rates({date(2026, 12, 1): "1.10"})
    assert exchange_rates.get_rate("USD", date(2026, 12, 9)) is None
    assert exchange_rates.get_rate("USD", date(2026, 12, 8)) == Decimal("1.10")
    assert exchange_rates.get_rate("GBP", date(2026, 12, 1)) is None


def test_one_query_however_far_the_fixing_is(rates):
    selects = rates({FRIDAY: "1.10"})
    exchange_rates.get_rate("USD", date(2026, 12, 25))
    assert len(selects) == 1
