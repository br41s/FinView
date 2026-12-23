"""How long the options monitor keeps what its hourly cycle writes.

Every cycle stores, per followed ticker, a snapshot with up to 40 contracts as JSON plus its
alerts and unusual activity. The app shows the last 7 days of them; nothing deleted the rest.
"""

import logging
from datetime import datetime, timedelta, timezone

from sqlalchemy import delete, update
from sqlalchemy.orm import Session

from backend.models import OptionsAlert, OptionsSnapshot, UnusualActivity

logger = logging.getLogger(__name__)

# The contracts are nearly all of the size, and no screen reads them back.
CHAIN_DAYS = 7
# Backtest signals are a table of their own, so no hit rate depends on these rows.
ALERT_DAYS = 90
# Implied volatility, skew and put/call have no source to download them from again, and
# comparing today's with its own past takes a year of them.
SNAPSHOT_DAYS = 365


def prune_options(db: Session, now: datetime | None = None) -> dict[str, int]:
    """Delete what is past its limit, for every user, and commit.

    `options_agent_logs` stays whole: it is one small row per cycle, and the page counts them
    and shows the last report whatever its age.
    """
    now = now or datetime.now(timezone.utc)

    def _delete_older(model, days: int) -> int:
        return db.execute(
            delete(model)
            .where(model.timestamp < now - timedelta(days=days))
            .execution_options(synchronize_session=False)
        ).rowcount

    counts = {
        "snapshots": _delete_older(OptionsSnapshot, SNAPSHOT_DAYS),
        "alerts": _delete_older(OptionsAlert, ALERT_DAYS),
        "unusual": _delete_older(UnusualActivity, ALERT_DAYS),
        "chains": db.execute(
            update(OptionsSnapshot)
            .where(
                OptionsSnapshot.timestamp < now - timedelta(days=CHAIN_DAYS),
                OptionsSnapshot.chain_data.is_not(None),
            )
            .values(chain_data=None)
            .execution_options(synchronize_session=False)
        ).rowcount,
    }
    db.commit()
    logger.info("options retention: %s", counts)
    return counts
