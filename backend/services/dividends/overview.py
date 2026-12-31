"""Everything the Dividendos page shows about income, from one read of the portfolio.

Figures cover the holdings whose dividends could be read; the rest are named in `missing`
with the reason, and every yield divides by the value or cost of those same holdings.
"""

from collections import defaultdict
from dataclasses import replace
from datetime import date
from decimal import Decimal

from sqlalchemy.orm import Session

from backend.services import exchange_rates
from backend.services.dividends import forecast, history, ledger
from backend.services.dividends.scope import ALL, Scope, kinds
from backend.services.living_world import is_share_holding
from backend.services.portfolio_service import Position, get_portfolio_overview
from backend.services.segments import exposure

ZERO = Decimal(0)
GROWTH_YEARS = (1, 3, 5, 10)


def money(value: Decimal | None) -> float | None:
    return None if value is None else float(round(value, 2))


def _ratio_pct(part: Decimal, whole: Decimal) -> float | None:
    return float(round(part / whole * 100, 2)) if whole > ZERO else None


class NetRatio:
    """What is left of a gross euro after withholding, from what brokers really withheld.

    The share's own payments first, then its country's, then all of them. None when there
    is no dividend to learn from: a tax rate is never assumed.
    """

    def __init__(self, rows: list[ledger.Received]) -> None:
        self._sums: dict[object, list[Decimal]] = defaultdict(lambda: [ZERO, ZERO])
        # Two finished years and the current one: old rates and treaties have changed.
        since = max((r.day.year for r in rows), default=0) - 2
        for r in rows:
            if r.day.year < since or r.gross <= 0:
                continue
            for key in (("isin", r.key), ("country", r.country), "all"):
                self._sums[key][0] += r.gross
                self._sums[key][1] += r.net

    def of(self, isin: str, country: str | None) -> Decimal | None:
        for key in (("isin", isin), ("country", country), "all"):
            if key in self._sums:
                gross, net = self._sums[key]
                return min(max(net / gross, ZERO), Decimal(1))
        return None


def _positions(db: Session, user_id: int) -> tuple[list[Position], date | None]:
    positions, _, as_of = get_portfolio_overview(db, user_id, stored=True)
    return [p for p in positions if is_share_holding(p.isin, p.name)], as_of


def _holdings(db: Session, positions: list[Position], paid: list[ledger.Received], today: date):
    """(rows, upcoming events, missing) for the open positions."""
    answers = history.load(db, [p.ticker for p in positions if p.ticker])
    net_ratio = NetRatio(paid)
    paid_days: dict[str, list[date]] = defaultdict(list)
    for r in paid:
        if r.dated:
            paid_days[r.isin].append(r.day)
    rates: dict[str, Decimal | None] = {}

    def to_eur(amount: Decimal, currency: str) -> Decimal | None:
        if currency not in rates:
            rates[currency] = exchange_rates.get_rate(currency, today)
        rate = rates[currency]
        return amount / rate if rate else None

    rows, events, missing = [], [], []
    for p in positions:
        answer = answers.get(p.ticker) if p.ticker else None
        if answer is None:
            missing.append({
                "isin": p.isin, "name": p.name, "reason": "unread" if p.ticker else "no_ticker",
            })
            continue
        ahead = forecast.upcoming(answer, today, paid_days[p.isin])
        in_eur = [to_eur(u.amount, u.currency) for u in ahead]
        if None in in_eur:
            missing.append({"isin": p.isin, "name": p.name, "reason": "no_rate"})
            continue
        ratio = net_ratio.of(p.isin, p.country)
        annual = ZERO
        for u, per_share in zip(ahead, in_eur, strict=True):
            gross = per_share * p.quantity
            annual += gross
            events.append({
                "isin": p.isin,
                "name": p.name,
                "ticker": p.ticker,
                "ex_date": u.ex_date.isoformat(),
                "pay_date": u.pay_date.isoformat(),
                "status": u.status,
                "pay_basis": u.pay_basis,
                "amount_per_share": float(u.amount),
                "currency": u.currency,
                "gross_eur": money(gross),
                "net_eur": money(gross * ratio) if ratio is not None else None,
            })
        last_year = today.year - 1
        totals = forecast.per_year(answer.payments, today)
        rows.append({
            "position": p,
            "annual": annual,
            "ratio": ratio,
            "out": {
                "isin": p.isin,
                "name": p.name,
                "ticker": p.ticker,
                "country": p.country,
                "quantity": float(round(p.quantity, 6)),
                "value_eur": money(p.market_value_eur),
                "cost_eur": money(p.total_cost_eur),
                "annual_gross_eur": money(annual),
                "annual_net_eur": money(annual * ratio) if ratio is not None else None,
                "yield_pct": _ratio_pct(annual, p.market_value_eur or ZERO),
                "yield_on_cost_pct": _ratio_pct(annual, p.total_cost_eur or ZERO),
                "payments_per_year": len(ahead),
                "currency": answer.payments[-1].currency if answer.payments else None,
                "growth": {
                    str(n): forecast.growth(totals, last_year, n) for n in GROWTH_YEARS
                },
                "years_without_cut": forecast.years_without_cut(totals, last_year),
                "earnings_date": (
                    answer.earnings_date.isoformat()
                    if answer.earnings_date and answer.earnings_date >= today
                    else None
                ),
                "changes": [
                    {
                        "ex_date": pay.ex_date.isoformat(),
                        "amount": float(pay.amount),
                        "previous": float(before),
                        "currency": pay.currency,
                        "pct": pct,
                    }
                    for pay, before, pct in forecast.changes(answer.payments, today)
                ],
            },
        })
    return rows, events, missing


def _received_out(paid: list[ledger.Received], securities: list[dict]) -> list[dict]:
    """Income by company and month; `month` is None when the broker gives only the year."""
    names = {r.key: r.name for r in paid}  # the latest spelling
    # IBKR writes the whole payment ("AAPL(US…) Cash Dividend USD 2.20 per Share") as the name.
    names |= {s["isin"]: s["name"] for s in securities}
    sums: dict[tuple, list[Decimal]] = defaultdict(lambda: [ZERO, ZERO])
    for r in paid:
        cell = sums[(r.key, r.day.year, r.day.month if r.dated else None)]
        cell[0] += r.gross
        cell[1] += r.net
    return [
        {
            "key": key, "name": names[key], "year": year, "month": month,
            "gross_eur": money(gross), "net_eur": money(net),
        }
        for (key, year, month), (gross, net) in sums.items()
    ]


def _securities(
    db: Session, user_id: int, positions: list[Position], paid: list[ledger.Received]
) -> list[dict]:
    """Everything a filter can be set to: held now, traded or paid at some time."""
    names = {r.isin: r.name for r in paid if r.isin}
    names |= {t.isin: t.name or t.isin for t in ledger.trades(db, user_id)}
    names |= {p.isin: p.name or p.isin for p in positions}
    held = {p.isin for p in positions}
    known = kinds(db, names)
    return sorted(
        (
            {
                "isin": isin, "name": name, "country": isin[:2],
                "kind": known.get(isin, "unknown"), "open": isin in held,
            }
            for isin, name in names.items()
        ),
        key=lambda s: s["name"].casefold(),
    )


def build(
    db: Session, user_id: int, today: date | None = None, scope: Scope = ALL
) -> dict:
    today = today or date.today()
    every_position, prices_as_of = _positions(db, user_id)
    all_paid = ledger.received(db, user_id)
    positions, paid = scope.keep(db, every_position), scope.keep(db, all_paid)
    rows, events, missing = _holdings(db, positions, paid, today)

    gross = sum((r["annual"] for r in rows), ZERO)
    net = (
        sum((r["annual"] * r["ratio"] for r in rows if r["annual"]), ZERO)
        if all(r["ratio"] is not None for r in rows if r["annual"])
        else None
    )
    valued = [r for r in rows if r["position"].market_value_eur is not None]
    costed = [r for r in rows if r["position"].total_cost_eur is not None]
    last_paid = max((r.day for r in paid), default=None)
    tickers = {p.ticker for p in positions if p.ticker}
    securities = _securities(db, user_id, every_position, all_paid)
    return {
        "today": today.isoformat(),
        "prices_as_of": prices_as_of,
        "summary": {
            "annual_gross_eur": money(gross),
            "annual_net_eur": money(net),
            "yield_pct": _ratio_pct(
                sum((r["annual"] for r in valued), ZERO),
                sum((r["position"].market_value_eur for r in valued), ZERO),
            ),
            "yield_on_cost_pct": _ratio_pct(
                sum((r["annual"] for r in costed), ZERO),
                sum((r["position"].total_cost_eur for r in costed), ZERO),
            ),
            "holdings": len(positions),
            "covered": len(rows),
            "valued": len(valued),
            "costed": len(costed),
        },
        "holdings": sorted(
            (r["out"] for r in rows), key=lambda h: (-h["annual_gross_eur"], h["name"])
        ),
        "upcoming": sorted(events, key=lambda e: (e["pay_date"], e["name"])),
        "received": _received_out(paid, securities),
        "last_received": last_paid.isoformat() if last_paid else None,
        "missing": missing,
        "securities": securities,
        "pending": len(history.due(db, tickers)),
    }


def breakdown(
    db: Session, user_id: int, today: date | None = None, scope: Scope = ALL
) -> dict:
    """The next twelve months' income by sector and region, split as Cartera's exposure
    splits market value: by each company's annual report, else by its listing."""
    positions, _ = _positions(db, user_id)
    rows, _, _ = _holdings(
        db, scope.keep(db, positions), ledger.received(db, user_id), today or date.today()
    )
    income = [
        replace(r["position"], market_value_eur=r["annual"]) for r in rows if r["annual"] > ZERO
    ]
    result = exposure.build(db, income)
    return {"sector": result["sector"], "geography": result["geography"]}
