"""Reads whose query count must not grow with the ledger. Each of these once ran a query
per row, which is invisible on SQLite and is a network round trip each on Neon."""

import json
from contextlib import contextmanager
from datetime import date, timedelta
from decimal import Decimal as D
from types import SimpleNamespace

import pytest
from sqlalchemy import create_engine, event
from sqlalchemy.orm import sessionmaker

from backend.api.charts import capital_gains_breakdown
from backend.api.fiscal import dashboard_stats
from backend.api.transactions import capital_gains
from backend.api.zonas_clave import list_analyses
from backend.models import (
    Account,
    Base,
    Broker,
    TaxLot,
    Transaction,
    TransactionType,
    ZonasClaveAnalysis,
    ZonasClaveWatchlistItem,
)
from backend.services.living_world_market import _dividend_changes

USER = SimpleNamespace(id=1)


@pytest.fixture
def db():
    engine = create_engine("sqlite:///:memory:")
    Base.metadata.create_all(engine)
    session = sessionmaker(bind=engine)()
    yield session
    session.close()


@contextmanager
def _queries(db):
    seen: list[str] = []

    def record(_conn, _cur, statement, *_a):
        seen.append(statement)

    event.listen(db.get_bind(), "before_cursor_execute", record)
    try:
        yield seen
    finally:
        event.remove(db.get_bind(), "before_cursor_execute", record)


def _account(db, user_id=1):
    acct = Account(user_id=user_id, broker=Broker.IBKR.value, account_id=f"a{user_id}", name="a")
    db.add(acct)
    db.flush()
    return acct


def _tx(db, acct, isin, kind, day, qty="10", net="100", name=None):
    tx = Transaction(
        account_id=acct.id, type=kind.value, trade_date=day, isin=isin, name=name or f"N{isin}",
        quantity=D(qty), price=D("10"), gross_amount=D(net), net_amount_eur=D(net),
    )
    db.add(tx)
    db.flush()
    return tx


def _sale(db, acct, isin, pl, name=None):
    buy = _tx(db, acct, isin, TransactionType.BUY, date(2024, 1, 1), name=name)
    sell = _tx(db, acct, isin, TransactionType.SELL, date(2025, 1, 1), name=name)
    db.add(TaxLot(
        buy_tx_id=buy.id, sell_tx_id=sell.id, isin=isin, quantity_bought=D(10),
        quantity_remaining=D(0), quantity_sold=D(10), cost_basis_eur=D(100),
        proceeds_eur=D(100) + D(pl), realized_pl_eur=D(pl), close_date=sell.trade_date,
    ))


def _isin(n):
    return f"ES{n:010d}"


def test_capital_gains_is_one_query_however_many_sales(db):
    acct = _account(db)
    for n in range(12):
        _sale(db, acct, _isin(n), "5")
    db.commit()
    db.expire_all()

    with _queries(db) as seen:
        out = capital_gains(db, USER)
    assert len(out) == 12
    assert {g.name for g in out} == {f"N{_isin(n)}" for n in range(12)}
    assert all(g.buy_date == date(2024, 1, 1) for g in out)
    assert len(seen) == 1


def test_dividend_changes_reads_every_history_at_once(db):
    acct = _account(db)
    today = date(2026, 11, 12)
    for n in range(8):
        _tx(db, acct, _isin(n), TransactionType.BUY, today - timedelta(days=800))
        _tx(db, acct, _isin(n), TransactionType.DIVIDEND, today - timedelta(days=366), net="10")
        _tx(db, acct, _isin(n), TransactionType.DIVIDEND, today - timedelta(days=1), net="20")
    db.commit()

    with _queries(db) as seen:
        changes = _dividend_changes(db, 1, today - timedelta(days=7))
    assert {(c["isin"], c["event_type"]) for c in changes} == {
        (_isin(n), "dividend_raised") for n in range(8)
    }
    assert len(seen) == 2


def test_dashboard_totals_split_gains_from_losses(db):
    acct = _account(db)
    _sale(db, acct, _isin(1), "30")
    _sale(db, acct, _isin(2), "-12")
    _tx(db, acct, _isin(1), TransactionType.DIVIDEND, date(2025, 6, 1), net="7")
    other = _account(db, user_id=2)
    _sale(db, other, _isin(1), "1000")
    db.commit()

    stats = dashboard_stats(db, USER, 2025)
    assert (stats.total_gains_eur, stats.total_losses_eur) == (D("30"), D("-12"))
    assert stats.net_pl_eur == D("18")
    assert stats.total_dividends_eur == D("7")
    assert stats.total_transactions == 3  # two sells and the dividend; the buys are 2024

    empty = dashboard_stats(db, USER, 2010)
    assert (empty.total_transactions, empty.net_pl_eur, empty.total_dividends_eur) == (0, 0, 0)


def test_breakdown_names_come_from_the_users_own_ledger(db):
    _sale(db, _account(db), _isin(1), "5", name="Mi nombre")
    _sale(db, _account(db, user_id=2), _isin(1), "5", name="Ajeno")
    db.commit()
    assert [r["name"] for r in capital_gains_breakdown(db, USER)] == ["Mi nombre"]


def test_the_analysis_list_can_leave_the_price_history_in_the_database(db):
    item = ZonasClaveWatchlistItem(user_id=1, ticker="SAN.MC", name="Santander")
    db.add(item)
    db.flush()
    bars = [{"date": "2026-01-02", "close": 1.0, "volume": 10}]
    db.add(ZonasClaveAnalysis(watchlist_item_id=item.id, price_history=json.dumps(bars)))
    db.commit()
    db.expire_all()

    with _queries(db) as seen:
        slim = list_analyses(db, USER, history=False)
    assert slim[0].price_history == []
    assert not any("price_history" in q for q in seen)
    assert len(list_analyses(db, USER)[0].price_history) == 1
