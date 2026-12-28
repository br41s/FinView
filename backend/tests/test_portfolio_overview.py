"""Opening Cartera: the last known prices at once, one Yahoo download for everybody.

Cloud Run, 2026-12-28: /positions, /summary and the dashboard's price warm-up each
downloaded the same 78 tickers, taking turns. They took 34, 56 and 52 s, and each spent
its budget with 48 to 69 tickers left, so the portfolio opened without a total.
"""

import threading
import time
from datetime import date, timedelta
from decimal import Decimal

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker

from backend.api.auth import get_current_user
from backend.app import app
from backend.database import get_db
from backend.models import (
    Account,
    Base,
    PriceCache,
    TickerMap,
    Transaction,
    TransactionType,
    User,
)
from backend.services import prices, ticker_map
from backend.services.portfolio_service import get_portfolio_overview

A, B, C = "ES0000000001", "ES0000000002", "ES0000000003"
TODAY = date.today()
YESTERDAY = TODAY - timedelta(days=1)


@pytest.fixture
def factory(tmp_path):
    # A file, so parallel requests have their own connections.
    engine = create_engine(f"sqlite:///{tmp_path / 'overview.db'}")
    Base.metadata.create_all(engine)
    make = sessionmaker(bind=engine)
    with make() as db:
        db.add_all([User(id=1, email="a@example.com"), User(id=2, email="b@example.com")])
        db.add(Account(id=1, user_id=1, broker="ING", account_id="x", name="x"))
        for isin, ticker in ((A, "A.MC"), (B, "B.MC")):
            db.add(TickerMap(isin=isin, yahoo_ticker=ticker, source="yfinance"))
            db.add(Transaction(
                account_id=1, type=TransactionType.BUY.value, trade_date=date(2025, 1, 2),
                isin=isin, name=ticker, quantity=Decimal("10"), price=Decimal("5"),
                gross_amount=Decimal("50"), fees=Decimal("0"), net_amount_eur=Decimal("50"),
            ))
        db.commit()
    yield make
    engine.dispose()


@pytest.fixture
def db(factory):
    with factory() as session:
        yield session


@pytest.fixture
def yahoo(monkeypatch):
    """What Yahoo answers, by ticker; `calls` records each download."""

    class Yahoo:
        prices = {"A.MC": 6.0, "B.MC": 7.0}
        calls: list[list[str]] = []
        lookups: list[str] = []
        delay = 0.0

    fake = Yahoo()
    fake.calls, fake.lookups = [], []

    def fetch(tickers, *, asked=None, **_kw):
        fake.calls.append(sorted(tickers))
        time.sleep(fake.delay)
        if asked is not None:
            asked.update(tickers)
        return {t: fake.prices[t] for t in tickers if t in fake.prices}

    monkeypatch.setattr(prices, "_fetch_yahoo_prices", fetch)
    monkeypatch.setattr(ticker_map, "lookup", lambda isin: fake.lookups.append(isin))
    return fake


def _price(db, isin, value, day):
    db.add(PriceCache(isin=isin, yahoo_ticker="x", price=Decimal(value), fetched_date=day))
    db.commit()


def _hold(db, isin):
    db.add(Transaction(
        account_id=1, type=TransactionType.BUY.value, trade_date=date(2025, 1, 2), isin=isin,
        name=isin, quantity=Decimal("1"), price=Decimal("5"), gross_amount=Decimal("5"),
        fees=Decimal("0"), net_amount_eur=Decimal("5"),
    ))
    db.commit()


# ── the last known prices ────────────────────────────────────────────


def test_stored_prices_are_shown_with_their_day_and_yahoo_is_not_asked(db, yahoo):
    _price(db, A, "4", YESTERDAY)
    _price(db, B, "5", YESTERDAY)

    positions, summary, as_of = get_portfolio_overview(db, 1, stored=True)

    assert yahoo.calls == []
    assert as_of == YESTERDAY
    assert {p.isin: p.market_value_eur for p in positions} == {A: 40, B: 50}
    assert (summary["total_market_value"], summary["unrealized_pl"]) == (90.0, -10.0)


def test_stored_prices_of_two_days_are_never_added_up(db, yahoo):
    _price(db, A, "4", YESTERDAY)
    _price(db, B, "5", YESTERDAY - timedelta(days=30))

    positions, summary, as_of = get_portfolio_overview(db, 1, stored=True)

    assert as_of == YESTERDAY
    assert {p.isin: p.market_value_eur for p in positions} == {A: 40, B: None}
    assert summary["total_market_value"] is None
    assert summary["valuation_complete"] is False


def test_never_priced_has_no_day(db, yahoo):
    _, summary, as_of = get_portfolio_overview(db, 1, stored=True)
    assert as_of is None
    assert summary["total_market_value"] is None
    assert get_portfolio_overview(db, 2, stored=True) == (
        [], {**summary, "total_positions": 0, "unique_assets": 0, "brokers": 0,
             "total_invested": 0.0, "total_market_value": 0.0, "unrealized_pl": 0.0,
             "unrealized_pl_pct": 0.0, "valuation_complete": True}, None,
    )


def test_the_endpoint_agrees_with_positions_and_summary(factory, yahoo):
    def session():
        with factory() as s:
            yield s

    app.dependency_overrides[get_db] = session
    app.dependency_overrides[get_current_user] = lambda: User(id=1, email="a@example.com")
    try:
        client = TestClient(app)
        overview = client.get("/api/portfolio/overview").json()
        assert overview["positions"] == client.get("/api/portfolio/positions").json()
        assert overview["summary"] == client.get("/api/portfolio/summary").json()
        assert overview["prices_as_of"] == TODAY.isoformat()
        assert client.get("/api/portfolio/overview?stored=true").json() == overview
    finally:
        app.dependency_overrides.clear()
    assert yahoo.calls == [["A.MC", "B.MC"]]


# ── one download, however many requests ──────────────────────────────


def test_requests_at_once_share_one_download(factory, yahoo):
    yahoo.delay = 0.2
    out = []

    def value():
        with factory() as session:
            out.append(prices.fetch_and_cache_prices(session, [A, B]))

    threads = [threading.Thread(target=value) for _ in range(4)]
    for t in threads:
        t.start()
    for t in threads:
        t.join(10)

    assert yahoo.calls == [["A.MC", "B.MC"]]
    assert out == [{A: Decimal("6"), B: Decimal("7")}] * 4


# ── what Yahoo has nothing for ───────────────────────────────────────


def test_a_delisted_share_and_an_unknown_isin_are_not_asked_for_on_every_request(
    db, yahoo, monkeypatch
):
    clock = [1000.0]
    monkeypatch.setattr(prices, "_monotonic", lambda: clock[0])
    _hold(db, C)
    yahoo.prices = {"A.MC": 6.0}  # B is delisted, C has no ticker

    assert prices.fetch_and_cache_prices(db, [A, B, C]) == {A: Decimal("6")}
    assert prices.fetch_and_cache_prices(db, [A, B, C]) == {A: Decimal("6")}
    assert (yahoo.calls, yahoo.lookups) == ([["A.MC", "B.MC"]], [C])

    # Never remembered as "has no price": minutes later it is asked again.
    clock[0] += prices._Unpriced.ANSWERED_SECONDS
    yahoo.prices["B.MC"] = 7.0
    assert prices.fetch_and_cache_prices(db, [A, B, C]) == {A: Decimal("6"), B: Decimal("7")}


def test_a_yahoo_that_answers_nothing_is_asked_again_soon(db, yahoo, monkeypatch):
    clock = [1000.0]
    monkeypatch.setattr(prices, "_monotonic", lambda: clock[0])
    good, yahoo.prices = yahoo.prices, {}
    assert prices.fetch_and_cache_prices(db, [A, B]) == {}

    clock[0] += prices._Unpriced.SILENT_SECONDS
    yahoo.prices = good
    assert len(prices.fetch_and_cache_prices(db, [A, B])) == 2


def test_what_the_budget_left_out_is_asked_for_by_the_next_request(db, yahoo, monkeypatch):
    """Not asked is not "no price": the next request picks up where this one stopped."""
    asked_for = []

    def one_at_a_time(tickers, *, asked=None, **_kw):
        asked_for.append(sorted(tickers))
        first = sorted(tickers)[0]
        asked.add(first)
        return {first: 6.0}

    monkeypatch.setattr(prices, "_fetch_yahoo_prices", one_at_a_time)
    assert set(prices.fetch_and_cache_prices(db, [A, B])) == {A}
    assert set(prices.fetch_and_cache_prices(db, [A, B])) == {A, B}
    assert asked_for == [["A.MC", "B.MC"], ["B.MC"]]
