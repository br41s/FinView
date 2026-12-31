"""Total return of each open position, dividends included, and the capital put in over time.

Total return needs no tax lots: it is what the shares are worth plus every euro they gave
back (sales, dividends) minus every euro put in. It is only published when the ledger
explains the whole position; otherwise the row says why and the total stays unknown.
"""

from collections import defaultdict
from datetime import date
from decimal import Decimal

from sqlalchemy.orm import Session

from backend.models import Transaction, TransactionType
from backend.services.dividends import ledger
from backend.services.dividends.overview import money
from backend.services.living_world import is_share_holding
from backend.services.portfolio_service import (
    QTY_TOLERANCE,
    Position,
    get_portfolio_overview,
)

ZERO = Decimal(0)
Flow = tuple[date, float]


def xirr(flows: list[Flow]) -> float | None:
    """Annual internal rate of return in %, or None when the flows have none.

    Bisection between -99.9 % and +1,000 %: slower than Newton and it cannot diverge.
    """
    if not flows:
        return None
    start = min(day for day, _ in flows)

    def value(rate: float) -> float:
        return sum(cash / (1 + rate) ** ((day - start).days / 365) for day, cash in flows)

    low, high = -0.999, 10.0
    at_low = value(low)
    if at_low * value(high) > 0:
        return None
    for _ in range(100):
        middle = (low + high) / 2
        at_middle = value(middle)
        if at_low * at_middle <= 0:
            high = middle
        else:
            low, at_low = middle, at_middle
    return round((low + high) / 2 * 100, 2)


def _kind(tx: Transaction) -> str:
    return getattr(tx.type, "value", tx.type)


def _row(p: Position, txs: list[Transaction], paid: list[ledger.Received], today: date) -> dict:
    bought = sold = held = ZERO
    flows: list[Flow] = []
    unknown_basis = p.total_cost_eur is None
    for tx in txs:
        cash, quantity = abs(tx.net_amount_eur), abs(tx.quantity)
        if _kind(tx) == TransactionType.SELL.value:
            sold += cash
            held -= quantity
            flows.append((tx.trade_date, float(cash)))
            continue
        if _kind(tx) == TransactionType.SPINOFF.value and cash == ZERO:
            unknown_basis = True
        bought += cash
        held += quantity
        flows.append((tx.trade_date, -float(cash)))
    dividends = sum((r.net for r in paid), ZERO)
    flows += [(r.day, float(r.net)) for r in paid]

    value = p.market_value_eur
    reason = None
    if value is None:
        reason = "no_price"
    elif unknown_basis:
        reason = "no_cost"
    elif abs(held - p.quantity) > QTY_TOLERANCE or bought <= ZERO:
        reason = "incomplete_ledger"

    total = value + sold + dividends - bought if reason is None else None
    # Annualising a few months multiplies them into a figure nobody earned.
    long_enough = bool(txs) and (today - txs[0].trade_date).days >= 365
    return {
        "isin": p.isin,
        "name": p.name,
        "ticker": p.ticker,
        "value_eur": money(value),
        "bought_eur": money(bought) if reason is None else None,
        "sold_eur": money(sold) if reason is None else None,
        "dividends_eur": money(dividends),
        "price_result_eur": money(total - dividends) if total is not None else None,
        "total_eur": money(total),
        "total_pct": float(round(total / bought * 100, 2)) if total is not None else None,
        "irr_pct": (
            xirr([*flows, (today, float(value))]) if total is not None and long_enough else None
        ),
        "irr_approximate": any(not r.dated for r in paid),
        "reason": reason,
        "_total": total,
        "_bought": bought,
    }


def build(db: Session, user_id: int, today: date | None = None) -> dict:
    today = today or date.today()
    positions, _, as_of = get_portfolio_overview(db, user_id, stored=True)
    positions = [p for p in positions if is_share_holding(p.isin, p.name)]
    all_trades = ledger.trades(db, user_id)
    trades: dict[str, list[Transaction]] = defaultdict(list)
    for tx in all_trades:
        trades[tx.isin].append(tx)
    paid: dict[str, list[ledger.Received]] = defaultdict(list)
    for r in ledger.received(db, user_id):
        paid[r.isin].append(r)

    rows = [_row(p, trades[p.isin], paid[p.isin], today) for p in positions]
    complete = bool(rows) and all(r["_total"] is not None for r in rows)
    total = sum((r["_total"] for r in rows), ZERO) if complete else None
    bought = sum((r["_bought"] for r in rows), ZERO)
    for r in rows:
        del r["_total"], r["_bought"]
    return {
        "prices_as_of": as_of,
        "rows": sorted(rows, key=lambda r: (r["total_eur"] is None, -(r["total_eur"] or 0))),
        "total_eur": money(total),
        "total_pct": float(round(total / bought * 100, 2)) if complete else None,
        "capital": _capital(all_trades),
    }


def _capital(trades: list[Transaction]) -> list[dict]:
    """Cash into purchases and out of sales, by month. Shares received for free move none."""
    months: dict[str, list[Decimal]] = defaultdict(lambda: [ZERO, ZERO])
    for tx in trades:
        if _kind(tx) == TransactionType.SPINOFF.value:
            continue
        side = 1 if _kind(tx) == TransactionType.SELL.value else 0
        months[tx.trade_date.strftime("%Y-%m")][side] += abs(tx.net_amount_eur)
    return [
        {"month": month, "bought_eur": money(b), "sold_eur": money(s)}
        for month, (b, s) in sorted(months.items())
    ]
