"""Total return of each security, dividends included, and the trades behind it.

Total return needs no tax lots: it is what the shares are worth plus every euro they gave
back (sales, dividends) minus every euro put in. It is only published when the ledger
explains the whole position; otherwise the row says why and the total stays unknown.
"""

from collections import defaultdict
from datetime import date
from decimal import Decimal

from sqlalchemy.orm import Session

from backend.models import Transaction
from backend.services.dividends import ledger, timeline
from backend.services.dividends.overview import money
from backend.services.dividends.scope import ALL, Scope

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


def _row(
    h: timeline.Holding,
    paid: list[ledger.Received],
    today: date,
    since: date | None,
    start: Decimal | None,
    reason: str | None,
) -> dict:
    """The result of one security after *since*, which begins with *start* euros of it."""
    bought = sold = ZERO
    flows: list[Flow] = []
    unknown_basis = False
    for tx in h.trades:
        cash = abs(tx.net_amount_eur)
        if since is not None and tx.trade_date <= since:
            continue
        if ledger.is_sale(tx):
            sold += cash
            flows.append((tx.trade_date, float(cash)))
            continue
        if not ledger.is_trade(tx) and cash == ZERO:
            unknown_basis = True
        bought += cash
        flows.append((tx.trade_date, -float(cash)))
    paid = [r for r in paid if since is None or r.day > since]
    dividends = sum((r.net for r in paid), ZERO)
    flows += [(r.day, float(r.net)) for r in paid]

    p = h.position
    value = p.market_value_eur if p else ZERO
    if since is None and p is not None and p.total_cost_eur is None:
        unknown_basis = True
    if value is None:
        reason = "no_price"
    elif unknown_basis:
        reason = "no_cost"
    elif not timeline.explained(h):
        reason = "incomplete_ledger"
    put_in = (start or ZERO) + bought
    if reason is None and put_in <= ZERO:
        reason = "incomplete_ledger"

    total = value + sold + dividends - put_in if reason is None else None
    began = since if start else h.trades[0].trade_date if h.trades else today
    if start and since:
        flows.append((since, -float(start)))
    # Annualising a few months multiplies them into a figure nobody earned.
    long_enough = (today - began).days >= 365
    return {
        "isin": h.isin,
        "name": h.name,
        "ticker": h.ticker,
        "open": p is not None,
        "value_eur": money(value),
        "start_eur": money(start) if reason is None else None,
        "bought_eur": money(bought) if reason is None else None,
        "sold_eur": money(sold) if reason is None else None,
        "realized_eur": money(ledger.realized(h.trades, since)) if reason is None else None,
        "dividends_eur": money(dividends),
        "price_result_eur": money(total - dividends) if total is not None else None,
        "total_eur": money(total),
        "total_pct": float(round(total / put_in * 100, 2)) if total is not None else None,
        "irr_pct": (
            xirr([*flows, (today, float(value))]) if total is not None and long_enough else None
        ),
        "irr_approximate": any(not r.dated for r in paid),
        "reason": reason,
        "_total": total,
        "_put_in": put_in,
    }


def build(
    db: Session,
    user_id: int,
    today: date | None = None,
    scope: Scope = ALL,
    since: date | None = None,
) -> dict:
    """Result per security, sold ones included, since the first trade or after *since*."""
    today = today or date.today()
    held, as_of = timeline.holdings(db, user_id, scope)
    paid: dict[str, list[ledger.Received]] = defaultdict(list)
    for r in scope.keep(db, ledger.received(db, user_id)):
        paid[r.isin].append(r)

    prices = None
    if since is not None:
        horizon = timeline.horizon(today)
        since = max(since, horizon)
        prices = timeline.Prices(db, {h.ticker for h in held if h.ticker}, horizon)
    rows = []
    for h in held:
        start, reason = ZERO, None
        if prices is not None:
            start, reason = timeline.start_value(h, prices, since, horizon)
            moved = any(t.trade_date > since for t in h.trades)
            if h.position is None and start == ZERO and not moved:
                continue  # sold before the period
        rows.append(_row(h, paid[h.isin], today, since, start, reason))

    def total_of(which: list[dict]) -> dict:
        complete = bool(which) and all(r["_total"] is not None for r in which)
        total = sum((r["_total"] for r in which), ZERO) if complete else None
        put_in = sum((r["_put_in"] for r in which), ZERO)
        return {
            "total_eur": money(total),
            "total_pct": float(round(total / put_in * 100, 2)) if complete else None,
        }

    totals = {
        "open": total_of([r for r in rows if r["open"]]),
        "closed": total_of([r for r in rows if not r["open"]]),
        "all": total_of(rows),
    }
    for r in rows:
        del r["_total"], r["_put_in"]
    return {
        "prices_as_of": as_of,
        "since": since.isoformat() if since else None,
        "rows": sorted(rows, key=lambda r: (r["total_eur"] is None, -(r["total_eur"] or 0))),
        "totals": totals,
    }


def operations(db: Session, user_id: int, scope: Scope = ALL) -> dict:
    """Capital in and out by month, and every purchase, sale and dividend, newest first."""
    trades = scope.keep(db, ledger.trades(db, user_id))
    rows = [
        {
            "day": t.trade_date.isoformat(),
            "dated": True,
            "kind": "sell" if ledger.is_sale(t) else "buy" if ledger.is_trade(t) else "received",
            "isin": t.isin,
            "name": t.name or t.isin,
            "quantity": float(abs(t.quantity)),
            # Shares received for free with no cost on record: unknown, not zero.
            "amount_eur": money(abs(t.net_amount_eur)) if ledger.is_trade(t) else None,
            "gross_eur": None,
        }
        for t in trades
    ] + [
        {
            "day": r.day.isoformat(),
            "dated": r.dated,
            "kind": "dividend",
            "isin": r.isin,
            "name": r.name,
            "quantity": None,
            "amount_eur": money(r.net),
            "gross_eur": money(r.gross),
        }
        for r in scope.keep(db, ledger.received(db, user_id))
    ]
    rows.sort(key=lambda r: (r["day"], r["name"]), reverse=True)
    return {"capital": _capital(trades), "rows": rows}


def _capital(trades: list[Transaction]) -> list[dict]:
    """Cash into purchases and out of sales, by month. Shares received for free move none."""
    months: dict[str, list[Decimal]] = defaultdict(lambda: [ZERO, ZERO])
    for tx in trades:
        if not ledger.is_trade(tx):
            continue
        side = 1 if ledger.is_sale(tx) else 0
        months[tx.trade_date.strftime("%Y-%m")][side] += abs(tx.net_amount_eur)
    return [
        {"month": month, "bought_eur": money(b), "sold_eur": money(s)}
        for month, (b, s) in sorted(months.items())
    ]
