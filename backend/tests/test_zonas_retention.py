"""The retention pass deletes production rows for good, so what it must keep is pinned."""

from datetime import datetime, timedelta

import pytest
from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker

import backend.services.reference_data_maintenance as maintenance
import backend.services.zonas_clave_analyzer as analyzer
import backend.services.zonas_clave_retention as retention
from backend.api.zonas_clave import cron_run
from backend.models import Base, User, ZonasClaveAnalysis, ZonasClaveWatchlistItem

NOW = datetime(2026, 12, 23, 22, 15)
BARS = '[{"date": "2026-01-02", "close": 1, "volume": 1}]'


@pytest.fixture
def db():
    engine = create_engine("sqlite:///:memory:")
    Base.metadata.create_all(engine)
    session = sessionmaker(bind=engine)()
    yield session
    session.close()


def _ticker(db, ticker, ages, user_id=1):
    """One analysis per age in days, oldest first, as the cycle writes them."""
    item = ZonasClaveWatchlistItem(user_id=user_id, ticker=ticker, name=ticker)
    db.add(item)
    db.flush()
    for age in sorted(ages, reverse=True):
        db.add(
            ZonasClaveAnalysis(
                watchlist_item_id=item.id,
                timestamp=NOW - timedelta(days=age),
                zones="[]",
                price_history=BARS,
            )
        )
        db.flush()
    db.commit()
    return item.id


def _left(db, item_id):
    """{age in days: still has its bars} for the rows that remain."""
    db.expire_all()
    rows = db.query(ZonasClaveAnalysis).filter_by(watchlist_item_id=item_id)
    return {(NOW - r.timestamp).days: r.price_history == BARS for r in rows}


def test_drops_bars_after_a_week_and_analyses_after_ninety_days(db):
    item = _ticker(db, "KO", [0, 1, 6, 8, 89, 91, 400])
    assert retention.prune_analyses(db, NOW) == {"deleted": 2, "trimmed": 2}
    assert _left(db, item) == {0: True, 1: True, 6: True, 8: False, 89: False}


def test_the_newest_analysis_of_each_ticker_survives_whatever_its_age(db):
    stale = _ticker(db, "DEAD", [200, 201])
    lone = _ticker(db, "LONE", [500], user_id=2)
    _ticker(db, "KO", [0])
    retention.prune_analyses(db, NOW)
    assert _left(db, stale) == {200: True}
    assert _left(db, lone) == {500: True}


def test_a_second_pass_finds_nothing(db):
    _ticker(db, "KO", [0, 30, 120])
    retention.prune_analyses(db, NOW)
    assert retention.prune_analyses(db, NOW) == {"deleted": 0, "trimmed": 0}


def test_an_empty_table_is_fine(db):
    assert retention.prune_analyses(db, NOW) == {"deleted": 0, "trimmed": 0}


@pytest.fixture
def cron(db, monkeypatch):
    db.add(User(id=1, email="a@example.com", password_hash="x", is_active=True))
    db.commit()
    monkeypatch.setattr(maintenance, "run_reference_data_maintenance", lambda: None)
    monkeypatch.setattr(analyzer, "run_analysis_for_user", lambda _uid: {"analyzed": 1})
    return lambda: cron_run(db)


def test_the_cron_prunes_after_analysing(db, cron):
    _ticker(db, "KO", [0, 3000])
    assert cron()["pruned"]["zonas"] == {"deleted": 1, "trimmed": 0}


def test_a_failed_prune_does_not_fail_the_cycle(cron, monkeypatch):
    def boom(_db):
        raise RuntimeError("db gone")

    monkeypatch.setattr(retention, "prune_analyses", boom)
    result = cron()
    assert result["analyzed"] == 1
    assert result["pruned"]["zonas"] is None
    # One table failing does not leave the other unpruned.
    assert result["pruned"]["options"]["snapshots"] == 0
