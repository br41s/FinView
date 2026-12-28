"""Dashboard watchlist API — followed tickers, quotes and sparklines."""

import logging
import re
import time
from typing import Annotated, Literal

from fastapi import APIRouter, HTTPException, Query
from sqlalchemy.exc import IntegrityError

from backend.api.auth import CurrentUser
from backend.api.schemas import (
    WatchBulkIn,
    WatchBulkOut,
    WatchItemIn,
    WatchItemOut,
    WatchQuoteOut,
)
from backend.database import DbSession
from backend.models import FollowedInstrument
from backend.services import watchlist_quotes, watchlist_service

logger = logging.getLogger(__name__)

router = APIRouter(prefix="/watchlist", tags=["watchlist"])

_404 = {404: {"description": "Not found"}}


def _to_watch_item_out(item: FollowedInstrument) -> WatchItemOut:
    return WatchItemOut(
        id=item.id,
        ticker=item.ticker,
        name=item.name,
        created_at=item.created_at,
    )


def _normalise(raw: str) -> str:
    return raw.strip().upper()


# Yahoo symbols: AAPL, SAN.MC, BT-A.L, ^GSPC, EURUSD=X, GC=F. Anything else never
# reaches a Yahoo URL. MAX_WATCH bounds the one batched download per quotes call
# (it runs without a Budget on purpose, see watchlist_quotes._build_rows).
_TICKER_RE = re.compile(r"[A-Z0-9^][A-Z0-9.\-=^]{0,19}")
MAX_WATCH = 200


QuoteRange = Annotated[Literal["1D", "1W", "1M", "1Y"], Query(alias="range")]


def _full() -> str:
    return f"La watchlist admite hasta {MAX_WATCH} valores"


def _valid(ticker: str) -> bool:
    return _TICKER_RE.fullmatch(ticker) is not None


def _watch_count(db, user_id: int) -> int:
    return (
        db.query(FollowedInstrument)
        .filter(FollowedInstrument.user_id == user_id, FollowedInstrument.watch_enabled.is_(True))
        .count()
    )


# One Yahoo search per ticker added without a name (pasted lists, a typed ticker).
# Bounded as a loop because yfinance timeouts do not bind (FinView CLAUDE.md);
# whatever is not reached keeps an empty name and the UI shows the ticker.
_NAME_LOOKUP_SECONDS = 20.0


def _lookup_names(tickers: list[str]) -> dict[str, str]:
    from backend.services.zonas_clave_analyzer import search_tickers

    deadline = time.monotonic() + _NAME_LOOKUP_SECONDS
    names: dict[str, str] = {}
    for ticker in tickers:
        if time.monotonic() > deadline:
            break
        match = next((r for r in search_tickers(ticker, 3) if r["ticker"].upper() == ticker), None)
        if match and match["name"] != match["ticker"]:
            names[ticker] = match["name"]
    return names


@router.get("", response_model=list[WatchItemOut])
def list_watchlist(db: DbSession, user: CurrentUser):
    items = (
        db.query(FollowedInstrument)
        .filter(
            FollowedInstrument.user_id == user.id,
            FollowedInstrument.watch_enabled.is_(True),
        )
        .order_by(FollowedInstrument.created_at, FollowedInstrument.id)
        .all()
    )
    return [_to_watch_item_out(i) for i in items]


@router.post(
    "",
    response_model=WatchItemOut,
    status_code=201,
    responses={409: {"description": "Ticker already in watchlist"}},
)
def add_watch_item(body: WatchItemIn, db: DbSession, user: CurrentUser):
    ticker = _normalise(body.ticker)
    if not ticker:
        raise HTTPException(status_code=422, detail="Ticker vacío")
    if not _valid(ticker):
        raise HTTPException(status_code=422, detail="Ticker no válido")

    existing = watchlist_service.get_followed(db, user.id, ticker)
    if existing is not None and existing.watch_enabled:
        raise HTTPException(status_code=409, detail="El ticker ya está en la watchlist")

    if _watch_count(db, user.id) >= MAX_WATCH:
        raise HTTPException(status_code=422, detail=_full())

    name = body.name.strip() or _lookup_names([ticker]).get(ticker, "")
    item = watchlist_service.enable_watch(db, user.id, ticker, name)
    try:
        db.commit()
    except IntegrityError:
        db.rollback()
        raise HTTPException(status_code=409, detail="El ticker ya está en la watchlist") from None
    db.refresh(item)
    return _to_watch_item_out(item)


@router.post("/bulk", response_model=WatchBulkOut)
def add_watch_items_bulk(body: WatchBulkIn, db: DbSession, user: CurrentUser):
    tickers = list(dict.fromkeys(_normalise(raw) for raw in body.tickers))
    if len(tickers) > 50:
        raise HTTPException(status_code=422, detail="Máximo 50 tickers por vez")

    to_add: list[str] = []
    skipped: list[str] = []
    for ticker in tickers:
        if not ticker:
            continue
        existing = watchlist_service.get_followed(db, user.id, ticker) if _valid(ticker) else None
        if not _valid(ticker) or (existing is not None and existing.watch_enabled):
            skipped.append(ticker)
        else:
            to_add.append(ticker)
    if _watch_count(db, user.id) + len(to_add) > MAX_WATCH:
        raise HTTPException(status_code=422, detail=_full())

    names = _lookup_names(to_add)
    try:
        added = [
            watchlist_service.enable_watch(db, user.id, ticker, names.get(ticker, ""))
            for ticker in to_add
        ]
        db.commit()
    except IntegrityError:
        db.rollback()
        raise HTTPException(
            status_code=409,
            detail="Algún ticker ya estaba en la watchlist; vuelve a intentarlo",
        ) from None

    return WatchBulkOut(
        added=[_to_watch_item_out(item) for item in added],
        skipped=skipped,
    )


@router.delete("/{item_id}", status_code=204, responses=_404)
def remove_watch_item(item_id: int, db: DbSession, user: CurrentUser):
    item = (
        db.query(FollowedInstrument)
        .filter(
            FollowedInstrument.id == item_id,
            FollowedInstrument.user_id == user.id,
            FollowedInstrument.watch_enabled.is_(True),
        )
        .first()
    )
    if not item:
        raise HTTPException(status_code=404, detail="Elemento no encontrado")
    watchlist_service.disable_watch(db, item)
    db.commit()


def _watched(db, user_id: int) -> list[tuple[str, str]]:
    items = (
        db.query(FollowedInstrument.ticker, FollowedInstrument.name)
        .filter(
            FollowedInstrument.user_id == user_id,
            FollowedInstrument.watch_enabled.is_(True),
        )
        .order_by(FollowedInstrument.created_at, FollowedInstrument.id)
        # The cap above is checked before insert, so concurrent adds can overshoot it;
        # the clamp keeps the single un-budgeted Yahoo download bounded regardless.
        .limit(MAX_WATCH)
        .all()
    )
    return [(i.ticker, i.name) for i in items]


@router.get("/quotes/stored", response_model=list[WatchQuoteOut])
def list_stored_quotes(db: DbSession, user: CurrentUser, range_: QuoteRange = "1D"):
    """The last known quotes, straight from the database: never waits for Yahoo."""
    return watchlist_quotes.stored_quotes(db, _watched(db, user.id), range_)


@router.get("/quotes", response_model=list[WatchQuoteOut])
def list_watch_quotes(db: DbSession, user: CurrentUser, range_: QuoteRange = "1D"):
    """Current quotes: asks Yahoo for the ones older than a few minutes."""
    return watchlist_quotes.build_quotes(db, _watched(db, user.id), range_)
