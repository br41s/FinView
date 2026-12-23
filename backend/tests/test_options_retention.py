"""The options retention pass deletes production rows for good: pin what it keeps."""

from datetime import datetime, timedelta

import pytest
from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker

from backend.models import (
    Base,
    OptionsAgentLog,
    OptionsAlert,
    OptionsSnapshot,
    UnusualActivity,
)
from backend.services.options_retention import prune_options

NOW = datetime(2026, 12, 23, 22, 15)
AGES = [0, 6, 8, 89, 91, 364, 366]


@pytest.fixture
def db():
    engine = create_engine("sqlite:///:memory:")
    Base.metadata.create_all(engine)
    session = sessionmaker(bind=engine)()
    for age in AGES:
        # Two users: the limits are the same for everyone.
        base = {
            "user_id": 1 + age % 2,
            "timestamp": NOW - timedelta(days=age),
        }
        session.add_all([
            OptionsSnapshot(**base, ticker="KO", current_price=1, avg_call_iv=20, chain_data="{}"),
            OptionsAlert(**base, ticker="KO", alert_type="IV", message="m", severity="HIGH"),
            UnusualActivity(
                **base, ticker="KO", option_type="CALL", strike=1, expiration="2027-01-15",
                volume=1, open_interest=1, vol_oi_ratio=1,
            ),
            OptionsAgentLog(**base, cycle_number=1, claude_analysis="informe"),
        ])
    session.commit()
    yield session
    session.close()


def _ages(db, model):
    return sorted((NOW - row.timestamp).days for row in db.query(model))


def test_each_kind_of_row_has_its_own_limit(db):
    assert prune_options(db, NOW) == {"snapshots": 1, "alerts": 3, "unusual": 3, "chains": 4}
    assert _ages(db, OptionsSnapshot) == [0, 6, 8, 89, 91, 364]
    assert _ages(db, OptionsAlert) == [0, 6, 8, 89]
    assert _ages(db, UnusualActivity) == [0, 6, 8, 89]


def test_an_old_snapshot_loses_its_contracts_and_keeps_its_metrics(db):
    prune_options(db, NOW)
    rows = db.query(OptionsSnapshot).all()
    assert {(NOW - r.timestamp).days for r in rows if r.chain_data is not None} == {0, 6}
    assert all(r.avg_call_iv == 20 for r in rows)


def test_the_cycle_log_is_never_pruned(db):
    prune_options(db, NOW)
    assert _ages(db, OptionsAgentLog) == AGES


def test_a_second_pass_finds_nothing(db):
    prune_options(db, NOW)
    assert set(prune_options(db, NOW).values()) == {0}
