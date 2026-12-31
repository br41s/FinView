"""API endpoints for the Dividendos page."""

from fastapi import APIRouter

from backend.api.auth import CurrentUser
from backend.database import DbSession
from backend.services.dividends import history, overview, performance
from backend.services.portfolio_service import get_open_positions

router = APIRouter(prefix="/dividends", tags=["dividends"])


@router.get("/overview")
def dividends_overview(db: DbSession, user: CurrentUser):
    """Next twelve months, income received and growth per holding. Never calls Yahoo."""
    return overview.build(db, user.id)


@router.get("/breakdown")
def dividends_breakdown(db: DbSession, user: CurrentUser):
    """The next twelve months' income by sector and region."""
    return overview.breakdown(db, user.id)


@router.get("/performance")
def dividends_performance(db: DbSession, user: CurrentUser):
    """Total return per open position with dividends, and capital invested by month."""
    return performance.build(db, user.id)


@router.post("/refresh")
def refresh_dividends(db: DbSession, user: CurrentUser):
    """Read the dividend history that is due, within a budget.

    Same contract as `/portfolio/exposure/refresh`: call again while `pending` > 0 and
    `checked` > 0.
    """
    positions = get_open_positions(db, user.id, skip_prices=True)
    return history.refresh(
        db, {p.ticker for p in positions if p.ticker}, history.REQUEST_SECONDS
    )
