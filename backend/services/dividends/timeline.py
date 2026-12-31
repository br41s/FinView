"""The portfolio week by week: value, cost and return since the first trade, against an index.

Nothing here was ever observed as a whole: each point is the shares the ledger says were
held that day at that week's close. A security is left out, by name and with its reason,
when its ledger does not explain what is held, its past prices are not known, or what was
paid does not look like the price of that day (a split the ledger and Yahoo count in
different shares). Value, cost and return always speak of the same securities.
"""

from collections import defaultdict
from dataclasses import dataclass, field
from datetime import date, timedelta
from decimal import Decimal

from sqlalchemy.orm import Session

from backend.models import Transaction
from backend.services import ticker_map
from backend.services.dividends import history, ledger
from backend.services.dividends.market import Rates, Series
from backend.services.dividends.scope import ALL, Scope
from backend.services.living_world import is_share_holding
from backend.services.portfolio_service import QTY_TOLERANCE, Position, get_portfolio_overview

TOLERANCE = float(QTY_TOLERANCE)
# What a share cost against that week's close. Weekly moves stay well inside; a split of
# two for one, the smallest usual one, does not.
SAME_PRICE = (0.55, 1.8)

# Euro listings of funds that follow each index, dividends counted back in.
BENCHMARKS = {
    "world": ("EUNL.DE", "MSCI World"),
    "sp500": ("SXR8.DE", "S&P 500"),
    "stoxx50": ("EXW1.DE", "Euro Stoxx 50"),
    "ibex": ("LYXIB.MC", "IBEX 35"),
}


@dataclass
class Holding:
    """One security through time, its trades already summed by day."""

    isin: str
    name: str
    trades: list[Transaction] = field(default_factory=list)
    position: Position | None = None
    ticker: str | None = None

    def quantity(self, day: date) -> float:
        return sum((ledger.shares(t) for t in self.trades if t.trade_date <= day), 0.0)


def holdings(db: Session, user_id: int, scope: Scope = ALL) -> tuple[list[Holding], date | None]:
    """Every security ever traded or held now, with its ticker if one is known."""
    positions, _, as_of = get_portfolio_overview(db, user_id, stored=True)
    out: dict[str, Holding] = {}
    for t in scope.keep(db, ledger.trades(db, user_id)):
        h = out.setdefault(t.isin, Holding(t.isin, t.name))
        h.trades.append(t)
        h.name = t.name or h.name
    for p in scope.keep(db, [p for p in positions if is_share_holding(p.isin, p.name)]):
        h = out.setdefault(p.isin, Holding(p.isin, p.name))
        h.position, h.name, h.ticker = p, p.name, p.ticker
    known = ticker_map.effective_map(db)
    for h in out.values():
        h.ticker = h.ticker or known.get(h.isin)
    return list(out.values()), as_of


def tickers(rows: list[Holding]) -> tuple[set[str], set[str]]:
    """(those to keep fresh, those of shares no longer held)."""
    held = {h.ticker for h in rows if h.ticker and h.position}
    benchmarks = {ticker for ticker, _ in BENCHMARKS.values()}
    return held | benchmarks, {h.ticker for h in rows if h.ticker} - held


class Prices:
    """Euro closes of the stored tickers."""

    def __init__(self, db: Session, wanted: set[str], since: date) -> None:
        closes = history.load_closes(db, wanted)
        self.answers = history.load(db, wanted)
        self._series = {t: Series(c) for t, c in closes.items()}
        currencies = {ticker_map.currency_for_ticker(t) for t in closes} | {
            p.currency for a in self.answers.values() for p in a.payments
        }
        self.rates = Rates(db, currencies, since)

    def known(self, ticker: str | None) -> bool:
        return ticker in self._series

    def at(self, ticker: str, day: date) -> float | None:
        series = self._series.get(ticker)
        close = series.at(day) if series else None
        return self.rates.to_eur(close, ticker_map.currency_for_ticker(ticker), day)


def grid(first: date, today: date) -> list[date]:
    """Every Friday from the week of *first*, and today."""
    day = first + timedelta(days=(4 - first.weekday()) % 7)
    out = []
    while day < today:
        out.append(day)
        day += timedelta(days=7)
    return [*out, today]


def horizon(today: date) -> date:
    """The first day every stored history reaches."""
    return date(today.year - history.YEARS, 1, 15)


def explained(h: Holding) -> bool:
    """Whether the trades add up to what is held now, never going below zero."""
    held = 0.0
    for t in h.trades:
        held += ledger.shares(t)
        if held < -TOLERANCE:
            return False
    return abs(held - float(h.position.quantity if h.position else 0)) <= TOLERANCE


def same_shares(h: Holding, prices: Prices, since: date) -> bool:
    for t in h.trades:
        cash = abs(float(t.net_amount_eur))
        close = prices.at(h.ticker, t.trade_date) if t.trade_date >= since else None
        if cash == 0 or close is None or not ledger.is_trade(t):
            continue
        ratio = cash / abs(float(t.quantity)) / close
        if not SAME_PRICE[0] <= ratio <= SAME_PRICE[1]:
            return False
    return True


def why_not(h: Holding, prices: Prices, since: date) -> str | None:
    if not explained(h):
        return "incomplete_ledger"
    if not h.ticker:
        return "no_ticker"
    if not prices.known(h.ticker):
        return "unread"
    return None if same_shares(h, prices, since) else "other_shares"


def _values(h: Holding, days: list[date], prices: Prices) -> list[float] | None:
    """Worth of the holding on each day; None when a day it was held has no price."""
    out = []
    steps = sorted((t.trade_date, ledger.shares(t)) for t in h.trades)
    held, i = 0.0, 0
    for day in days:
        while i < len(steps) and steps[i][0] <= day:
            held += steps[i][1]
            i += 1
        if held <= TOLERANCE:
            out.append(0.0)
            continue
        now = h.position.market_value_eur if h.position and day == days[-1] else None
        if now is not None:
            out.append(float(now))  # the same figure Cartera shows
            continue
        price = prices.at(h.ticker, day)
        if price is None:
            return None
        out.append(held * price)
    return out


def _by_step(days: list[date], events: list[tuple[date, float]]) -> list[float]:
    """The sum of *events* after the day before and up to each day."""
    out = [0.0] * len(days)
    i = 0
    for day, amount in sorted(events):
        while i < len(days) and days[i] < day:
            i += 1
        if i < len(days):
            out[i] += amount
    return out


def _index(
    value: list[float], bought: list[float], sold: list[float], paid: list[float]
) -> list[float]:
    """Time-weighted return, 1 at the start: how much money went in and when does not count.

    Within a week purchases come first and sales and dividends last. A week with nothing
    invested moves nothing.
    """
    out = [1.0]
    for i in range(1, len(value)):
        base = value[i - 1] + bought[i]
        out.append(out[-1] * ((value[i] + sold[i] + paid[i]) / base if base > 0 else 1.0))
    return [round(x, 6) for x in out]


def _benchmark(ticker: str, days: list[date], prices: Prices) -> list[float | None]:
    """Euro price with every dividend put back into the fund on its ex-date."""
    answer = prices.answers.get(ticker)
    payments = answer.payments if answer else []
    factor, i, out = 1.0, 0, []
    for day in days:
        while i < len(payments) and payments[i].ex_date <= day:
            p = payments[i]
            close = prices.at(ticker, p.ex_date)
            amount = prices.rates.to_eur(float(p.amount), p.currency, p.ex_date)
            if close and amount:
                factor *= 1 + amount / close
            i += 1
        price = prices.at(ticker, day)
        out.append(round(price * factor, 6) if price else None)
    return out


def _backtest(rows: list[Holding], prices: Prices, today: date) -> dict:
    """Today's shares, held all along: their yield month by month and income by year."""
    held = [
        (h.ticker, float(h.position.quantity), prices.answers[h.ticker].payments)
        for h in rows
        if h.position
        and h.ticker in prices.answers
        and prices.at(h.ticker, today) is not None
        and all(
            prices.rates.to_eur(1.0, p.currency, day) is not None
            for p in prices.answers[h.ticker].payments
            for day in (p.ex_date, today)
            if p.ex_date >= horizon(today)
        )
    ]
    first = horizon(today).year + 1
    months = [
        date(y, m, 1) - timedelta(days=1) for y in range(first, today.year + 1) for m in range(2, 13)
    ] + [date(y, 1, 1) - timedelta(days=1) for y in range(first + 1, today.year + 1)] + [today]
    yields = []
    for day in sorted({d for d in months if d <= today}):
        worth = income = 0.0
        since = day - timedelta(days=365)
        for ticker, quantity, payments in held:
            price = prices.at(ticker, day)
            if price is None:
                continue  # not listed yet: out of both sides
            worth += quantity * price
            for p in payments:
                if since < p.ex_date <= day:
                    income += quantity * prices.rates.to_eur(
                        float(p.amount), p.currency, p.ex_date
                    )
        if worth > 0:
            yields.append({"day": day.isoformat(), "pct": round(income / worth * 100, 3)})
    years: dict[int, list[float]] = {y: [0.0, 0.0] for y in range(today.year - 10, today.year)}
    for _, quantity, payments in held:
        for p in payments:
            if p.ex_date.year in years:
                amount = quantity * float(p.amount)
                cell = years[p.ex_date.year]
                cell[0] += prices.rates.to_eur(amount, p.currency, p.ex_date)
                cell[1] += prices.rates.to_eur(amount, p.currency, today)
    return {
        "holdings": len(held),
        "yield": yields,
        "income": [
            {"year": y, "eur": round(then, 2), "eur_today_rate": round(now, 2)}
            for y, (then, now) in years.items()
        ],
    }


def build(db: Session, user_id: int, scope: Scope = ALL, today: date | None = None) -> dict:
    today = today or date.today()
    rows, as_of = holdings(db, user_id, scope)
    fresh, sold_out = tickers(rows)
    since = horizon(today)
    prices = Prices(db, fresh | sold_out, since)
    traded = [t.trade_date for h in rows for t in h.trades]
    days = grid(max(min(traded, default=today), since), today)

    included: list[tuple[Holding, list[float]]] = []
    missing = []
    for h in rows:
        if not h.position and h.trades and h.trades[-1].trade_date < days[0]:
            continue  # sold before the chart begins
        reason = why_not(h, prices, since)
        values = _values(h, days, prices) if reason is None else None
        if values is None:
            missing.append({
                "isin": h.isin, "name": h.name, "open": h.position is not None,
                "reason": reason or "no_history",
            })
        else:
            included.append((h, values))

    names = {h.isin for h, _ in included}
    value = [sum(v[i] for _, v in included) for i in range(len(days))]
    trades = [t for h, _ in included for t in h.trades if ledger.is_trade(t)]
    flows: dict[bool, list[tuple[date, float]]] = defaultdict(list)
    for t in trades:
        flows[ledger.is_sale(t)].append((t.trade_date, abs(float(t.net_amount_eur))))
    paid = [r for r in ledger.received(db, user_id) if r.isin in names]
    # What happened up to the first point is inside its value already.
    bought = _by_step(days, flows[False])
    sold = _by_step(days, flows[True])
    gross = _by_step(days, [(r.day, float(r.gross)) for r in paid])
    net = _by_step(days, [(r.day, float(r.net)) for r in paid])
    costs = [ledger.cost_through(h.trades, days) for h, _ in included]
    cost = [
        None if any(c[i] is None for c in costs) else round(float(sum(c[i] for c in costs)), 2)
        for i in range(len(days))
    ]
    return {
        "today": today.isoformat(),
        "prices_as_of": as_of,
        "days": [d.isoformat() for d in days] if included else [],
        "value_eur": [round(v, 2) for v in value] if included else [],
        "cost_eur": cost if included else [],
        "index": {
            "price": _index(value, bought, sold, [0.0] * len(days)),
            "gross": _index(value, bought, sold, gross),
            "net": _index(value, bought, sold, net),
        } if included else {"price": [], "gross": [], "net": []},
        "undated": any(not r.dated for r in paid),
        "benchmarks": [
            {"key": key, "name": name, "values": _benchmark(ticker, days, prices)}
            for key, (ticker, name) in BENCHMARKS.items()
            if included and prices.known(ticker)
        ],
        "included": len(included),
        "missing": sorted(missing, key=lambda m: (not m["open"], m["name"])),
        **{f"backtest_{k}": v for k, v in _backtest(rows, prices, today).items()},
        "pending": len(history.due(db, fresh, sold_out)),
    }


def refresh(db: Session, user_id: int, seconds: float) -> dict:
    fresh, sold_out = tickers(holdings(db, user_id)[0])
    return history.refresh(db, fresh, seconds, sold_out)


def start_value(
    h: Holding, prices: Prices, day: date, horizon_day: date
) -> tuple[Decimal | None, str | None]:
    """(worth on *day*, reason it is not known) of the shares held at its close."""
    quantity = h.quantity(day)
    if quantity <= TOLERANCE:
        return Decimal(0), None
    reason = why_not(h, prices, horizon_day)
    price = prices.at(h.ticker, day) if reason is None else None
    if price is None:
        return None, reason or "no_history"
    return Decimal(str(round(quantity * price, 6))), None
