"""API endpoints for the Dividendos page."""

from datetime import date
from typing import Annotated, Literal

from fastapi import APIRouter, Depends, Query

from backend.api.auth import CurrentUser
from backend.database import DbSession
from backend.services.dividends import history, overview, performance, timeline
from backend.services.dividends.scope import Scope
from backend.services.portfolio_service import get_open_positions

router = APIRouter(prefix="/dividends", tags=["dividends"])


def _scope(
    kind: Literal["stock", "etf", "fund", "crypto", "unknown"] | None = None,
    country: Annotated[str | None, Query(pattern="^[A-Z]{2}$")] = None,
    isin: Annotated[str | None, Query(max_length=12)] = None,
) -> Scope:
    return Scope(kind, country, isin)


ScopeParam = Annotated[Scope, Depends(_scope)]


@router.get("/overview")
def dividends_overview(db: DbSession, user: CurrentUser, scope: ScopeParam):
    """Next twelve months, income received and growth per holding. Never calls Yahoo."""
    return overview.build(db, user.id, scope=scope)


@router.get("/breakdown")
def dividends_breakdown(db: DbSession, user: CurrentUser, scope: ScopeParam):
    """The next twelve months' income by sector and region."""
    return overview.breakdown(db, user.id, scope=scope)


@router.get("/performance")
def dividends_performance(
    db: DbSession, user: CurrentUser, scope: ScopeParam, since: date | None = None
):
    """Total return per security with dividends, since its first trade or after *since*."""
    return performance.build(db, user.id, scope=scope, since=since)


@router.get("/operations")
def dividends_operations(db: DbSession, user: CurrentUser, scope: ScopeParam):
    """Every purchase, sale and dividend, and the capital invested by month."""
    return performance.operations(db, user.id, scope)


@router.get("/timeline")
def dividends_timeline(db: DbSession, user: CurrentUser, scope: ScopeParam):
    """Value, cost and return week by week. Never calls Yahoo."""
    return timeline.build(db, user.id, scope)


@router.post("/refresh")
def refresh_dividends(db: DbSession, user: CurrentUser, past: bool = False):
    """Read the history that is due, within a budget.

    Same contract as `/portfolio/exposure/refresh`: call again while `pending` > 0 and
    `checked` > 0. With *past*, also shares no longer held and the benchmarks.
    """
    if past:
        return timeline.refresh(db, user.id, history.REQUEST_SECONDS)
    positions = get_open_positions(db, user.id, skip_prices=True)
    return history.refresh(
        db, {p.ticker for p in positions if p.ticker}, history.REQUEST_SECONDS
    )
