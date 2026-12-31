"""API endpoints for portfolio positions and holdings."""

import threading

from fastapi import APIRouter, HTTPException

from backend.api.auth import CurrentUser
from backend.config import settings
from backend.database import DbSession, SessionLocal
from backend.services.dividends.scope import kinds
from backend.services.portfolio_service import (
    Position,
    get_open_positions,
    get_portfolio_overview,
    get_portfolio_summary,
    get_position_detail,
)
from backend.services.prices import fetch_and_cache_prices, get_last_prices
from backend.services.segments import ai_mentions, exposure, refresh
from backend.services.ticker_map import currency_for_ticker

router = APIRouter(prefix="/portfolio", tags=["portfolio"])

# Track in-flight warm requests per user to avoid duplicate work
_warming: set[int] = set()
_warming_lock = threading.Lock()


def _warm_prices(user_id: int) -> None:
    """Fetch and cache prices using an independent database session."""
    try:
        db = SessionLocal()
        try:
            positions = get_open_positions(db, user_id, skip_prices=True)
            isins = list({p.isin for p in positions})
            if isins:
                fetch_and_cache_prices(db, isins)
        finally:
            db.close()
    finally:
        with _warming_lock:
            _warming.discard(user_id)


@router.post("/warm-prices")
def warm_prices(user: CurrentUser):
    """Fetch prices inline on request-scoped runtimes, in a local thread otherwise.

    Prices land in the DB cache so subsequent calls are instant.
    """
    with _warming_lock:
        if user.id in _warming:
            return {"status": "already_warming"}
        _warming.add(user.id)

    if settings.request_scoped_runtime:
        _warm_prices(user.id)
        return {"status": "warmed"}

    thread = threading.Thread(
        target=_warm_prices, args=(user.id,), daemon=True,
    )
    thread.start()
    return {"status": "warming"}


def _position_out(p: Position) -> dict:
    return {
        "isin": p.isin,
        "ticker": p.ticker,
        "name": p.name,
        "country": p.country,
        "broker": p.broker,
        "quantity": float(round(p.quantity, 6)),
        "avg_cost_eur": float(round(p.avg_cost_eur, 4)) if p.avg_cost_eur is not None else None,
        "total_cost_eur": float(round(p.total_cost_eur, 2)) if p.total_cost_eur is not None else None,
        "current_price_eur": float(round(p.current_price_eur, 4)) if p.current_price_eur is not None else None,
        "market_value_eur": float(round(p.market_value_eur, 2)) if p.market_value_eur is not None else None,
        "unrealized_pl_eur": float(round(p.unrealized_pl_eur, 2)) if p.unrealized_pl_eur is not None else None,
        "unrealized_pl_pct": float(round(p.unrealized_pl_pct, 2)) if p.unrealized_pl_pct is not None else None,
        "weight_pct": float(round(p.weight_pct, 2)) if p.weight_pct is not None else None,
    }


@router.get("/overview")
def portfolio_overview(db: DbSession, user: CurrentUser, stored: bool = False):
    """Positions and totals together, with the day their prices are from.

    `stored=true` answers at once with the last known prices. Without it, today's prices
    are asked of Yahoo for whatever has none yet.
    """
    positions, summary, as_of = get_portfolio_overview(db, user.id, stored=stored)
    return {
        "positions": [_position_out(p) for p in positions],
        "summary": summary,
        "prices_as_of": as_of,
    }


@router.get("/positions")
def list_positions(db: DbSession, user: CurrentUser, skip_prices: bool = False):
    """Get all open positions with live prices and P&L."""
    positions = get_open_positions(db, user.id, skip_prices=skip_prices)
    return [_position_out(p) for p in positions]


@router.get("/summary")
def portfolio_summary(db: DbSession, user: CurrentUser, skip_prices: bool = False):
    """Aggregated portfolio statistics."""
    return get_portfolio_summary(db, user.id, skip_prices=skip_prices)


@router.get("/allocation")
def portfolio_allocation(db: DbSession, user: CurrentUser):
    """Value and cost of each open position in each account, with what it can be grouped by.

    With the last stored prices: never calls Yahoo.
    """
    positions = get_open_positions(db, user.id, skip_prices=True, aggregate=False)
    isins = {p.isin for p in positions}
    prices, known = get_last_prices(db, list(isins))[0], kinds(db, isins)
    return [
        {
            "isin": p.isin,
            "name": p.name or p.isin,
            "kind": known.get(p.isin, "unknown"),
            "country": p.isin[:2],
            "currency": currency_for_ticker(p.ticker) if p.ticker else None,
            "broker": getattr(p.broker, "value", p.broker),
            "value_eur": (
                float(round(prices[p.isin] * p.quantity, 2)) if p.isin in prices else None
            ),
            "cost_eur": None if p.total_cost_eur is None else float(round(p.total_cost_eur, 2)),
        }
        for p in positions
    ]


@router.get("/exposure")
def portfolio_exposure(db: DbSession, user: CurrentUser):
    """Market value by sector and by region, from each issuer's latest annual report."""
    return exposure.build(db, get_open_positions(db, user.id))


@router.post("/exposure/refresh")
def refresh_exposure(db: DbSession, user: CurrentUser):
    """Read the annual reports of this user's holdings that are due, within a budget.

    Synchronous on purpose (request-scoped runtime). Call again while `pending` > 0
    and `checked` > 0; a run that checks nothing is waiting on a failing source.
    """
    positions = get_open_positions(db, user.id, skip_prices=True)
    holdings = {p.isin: (p.ticker, p.name) for p in positions}
    return refresh.refresh(db, holdings, refresh.REQUEST_SECONDS)


@router.get("/ai-exposure")
def portfolio_ai_exposure(db: DbSession, user: CurrentUser):
    """What each issuer's latest annual report says about AI, quoted with its link."""
    return ai_mentions.build(db, get_open_positions(db, user.id))


@router.post("/ai-exposure/refresh")
def refresh_ai_exposure(db: DbSession, user: CurrentUser):
    """Read the annual reports of this user's holdings that are due, within a budget.

    Same contract as `/exposure/refresh`: call again while `pending` > 0 and `checked` > 0.
    """
    positions = get_open_positions(db, user.id, skip_prices=True)
    holdings = {p.isin: (p.ticker, p.name) for p in positions}
    return ai_mentions.refresh(db, holdings, ai_mentions.REQUEST_SECONDS)


@router.get("/positions/{isin}")
def position_detail(isin: str, db: DbSession, user: CurrentUser):
    """Detailed view of a single position (lots, history, per-account breakdown)."""
    detail = get_position_detail(db, isin, user.id)
    if not detail:
        raise HTTPException(404, "No hay ninguna posición abierta con este ISIN")
    return detail
