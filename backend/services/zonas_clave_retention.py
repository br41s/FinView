"""What the Zonas Clave cycle keeps of the analyses it has already replaced.

Every cycle stores a new analysis per ticker with its 20 years of daily bars (about half
a megabyte), and the app only ever reads a ticker's newest one. The table grew by that
much per ticker and market day, forever.
"""

import logging
from datetime import datetime, timedelta, timezone

from sqlalchemy import delete, func, select, update
from sqlalchemy.orm import Session

from backend.models import ZonasClaveAnalysis

logger = logging.getLogger(__name__)

# A replaced analysis repeats the bars of the one after it, so they go first. The week is
# there to look back at if Yahoo returns a bad history.
PRICE_HISTORY_DAYS = 7
# The levels, trend and indicators are what cannot be downloaded again; they are small.
ANALYSIS_DAYS = 90


def prune_analyses(db: Session, now: datetime | None = None) -> dict[str, int]:
    """Delete old analyses, drop the bars of the recent replaced ones, and commit.

    A ticker's newest analysis is never touched, however old it is: a ticker Yahoo stopped
    answering for must keep showing its last one. Works in SQL, without loading any row.
    """
    now = now or datetime.now(timezone.utc)
    newest = select(func.max(ZonasClaveAnalysis.id)).group_by(ZonasClaveAnalysis.watchlist_item_id)
    replaced = ZonasClaveAnalysis.id.not_in(newest.scalar_subquery())

    deleted = db.execute(
        delete(ZonasClaveAnalysis)
        .where(replaced, ZonasClaveAnalysis.timestamp < now - timedelta(days=ANALYSIS_DAYS))
        .execution_options(synchronize_session=False)
    ).rowcount
    trimmed = db.execute(
        update(ZonasClaveAnalysis)
        .where(
            replaced,
            ZonasClaveAnalysis.timestamp < now - timedelta(days=PRICE_HISTORY_DAYS),
            ZonasClaveAnalysis.price_history.is_not(None),
        )
        .values(price_history=None)
        .execution_options(synchronize_session=False)
    ).rowcount
    db.commit()
    logger.info("zonas retention: %d analyses deleted, %d histories dropped", deleted, trimmed)
    return {"deleted": deleted, "trimmed": trimmed}
