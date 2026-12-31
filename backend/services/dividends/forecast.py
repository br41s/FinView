"""The next twelve months of one share's dividends, and how they have grown. Pure rules.

The forecast is last year's payments one year later, at the same amount: no growth is
assumed. What a company has published replaces the estimate (`status`):

- "declared": it already went ex-dividend and the payment is still to come; amount known.
- "announced": the ex-date is published; the amount is still last year's.
- "estimated": neither.
"""

from dataclasses import dataclass
from datetime import date, timedelta
from decimal import Decimal
from statistics import median

from backend.services.dividends.history import Answer, Payment

YEAR = timedelta(days=365)
# The same payment moves by a few weeks from one year to the next. A quarter is 91 days,
# so 45 never reaches the neighbouring one.
SAME_PAYMENT_DAYS = 45
MAX_LAG_DAYS = 75


@dataclass(frozen=True)
class Upcoming:
    ex_date: date
    pay_date: date
    amount: Decimal
    currency: str
    status: str  # "declared" | "announced" | "estimated"
    pay_basis: str  # "published" | "estimated" | "ex_date"


def next_year(day: date) -> date:
    try:
        return day.replace(year=day.year + 1)
    except ValueError:  # 29 February
        return day.replace(year=day.year + 1, day=28)


def pay_lag(answer: Answer, received: list[date]) -> tuple[int, str]:
    """Days from ex-date to payment, and the `pay_basis` of a date worked out with them.

    Yahoo publishes a pay date mostly for US shares. For the rest, the user's own past
    payments say it. With neither, the ex-date stands in for it and the page says so.
    """
    if answer.ex_date and answer.pay_date:
        gap = (answer.pay_date - answer.ex_date).days
        if 0 <= gap <= MAX_LAG_DAYS:
            return gap, "estimated"
    lags = []
    for paid in received:
        before = [p.ex_date for p in answer.payments if p.ex_date <= paid]
        if before and (paid - max(before)).days <= MAX_LAG_DAYS:
            lags.append((paid - max(before)).days)
    return (round(median(lags)), "estimated") if lags else (0, "ex_date")


def counterparts(payments: list[Payment], today: date) -> dict[Payment, Payment]:
    """Each payment of the last year with the same one a year earlier, closest dates first.

    One to one: a special dividend paid beside an ordinary one must not borrow its pair.
    """
    last = [p for p in payments if today - YEAR < p.ex_date <= today]
    pairs = sorted(
        ((abs((p.ex_date - YEAR - q.ex_date).days), p, q) for p in last for q in payments),
        key=lambda pair: (pair[0], pair[1].ex_date),
    )
    out: dict[Payment, Payment] = {}
    for gap, p, q in pairs:
        if gap <= SAME_PAYMENT_DAYS and p not in out and q not in out.values():
            out[p] = q
    return out


def extraordinary(payments: list[Payment], today: date) -> list[Payment]:
    """Payments of the last year with no counterpart the year before, when there are more
    of them than then: a special dividend must not be forecast to come back. A first year
    of dividends has nothing to compare with and is taken as it is."""
    last = [p for p in payments if today - YEAR < p.ex_date <= today]
    previous = [p for p in payments if today - 2 * YEAR < p.ex_date <= today - YEAR]
    if not previous or len(last) <= len(previous):
        return []
    paired = counterparts(payments, today)
    return [p for p in last if p not in paired]


def upcoming(answer: Answer, today: date, received: list[date]) -> list[Upcoming]:
    """Payments falling in the year from *today*, each of last year's exactly once."""
    lag, basis = pay_lag(answer, received)
    special = extraordinary(answer.payments, today)
    out: list[Upcoming] = []
    for p in answer.payments:
        published = answer.ex_date == p.ex_date and answer.pay_date is not None
        pay = answer.pay_date if published and answer.pay_date >= p.ex_date else None
        paid_on = pay or p.ex_date + timedelta(days=lag)
        if paid_on >= today:
            out.append(Upcoming(
                p.ex_date, paid_on, p.amount, p.currency,
                "declared", "published" if pay else basis,
            ))
        elif paid_on > today - YEAR and p not in special:
            ex = next_year(p.ex_date)
            out.append(Upcoming(
                ex, ex + timedelta(days=lag), p.amount, p.currency, "estimated", basis
            ))

    known = any(p.ex_date == answer.ex_date for p in answer.payments)
    if answer.ex_date and answer.ex_date >= today and answer.payments and not known:
        published = answer.pay_date is not None and answer.pay_date >= answer.ex_date
        pay = answer.pay_date if published else answer.ex_date + timedelta(days=lag)
        same = [
            u for u in out
            if u.status == "estimated"
            and abs((u.ex_date - answer.ex_date).days) <= SAME_PAYMENT_DAYS
        ]
        closest = min(same, key=lambda u: abs((u.ex_date - answer.ex_date).days), default=None)
        model = closest or answer.payments[-1]
        if closest:
            out.remove(closest)
        out.append(Upcoming(
            answer.ex_date, pay, model.amount, model.currency,
            "announced", "published" if published else basis,
        ))
    return sorted(out, key=lambda u: (u.pay_date, u.ex_date))


def per_year(payments: list[Payment], today: date) -> dict[int, Decimal]:
    """Dividend per share of each finished calendar year, by ex-date. Empty when the
    currency changed: those amounts cannot be compared."""
    if len({p.currency for p in payments}) != 1:
        return {}
    totals: dict[int, Decimal] = {}
    for p in payments:
        if p.ex_date.year < today.year:
            totals[p.ex_date.year] = totals.get(p.ex_date.year, Decimal(0)) + p.amount
    return totals


def growth(totals: dict[int, Decimal], last: int, years: int) -> float | None:
    """Compound annual growth in % over *years* ending in *last*; None without both ends."""
    first, end = totals.get(last - years), totals.get(last)
    if not first or not end:
        return None
    return round((float(end / first) ** (1 / years) - 1) * 100, 2)


def years_without_cut(totals: dict[int, Decimal], last: int) -> int:
    """Finished years in a row, ending in *last*, whose dividend did not go down."""
    count, year = 0, last
    # Half a percent of slack: split-adjusted amounts are rounded.
    while totals.get(year) and totals.get(year - 1) and (
        totals[year] >= totals[year - 1] * Decimal("0.995")
    ):
        count, year = count + 1, year - 1
    return count


def changes(payments: list[Payment], today: date) -> list[tuple[Payment, Decimal, float]]:
    """(payment, the amount a year before, change in %) for each rise or cut of the last year."""
    out = []
    for p, before in sorted(
        counterparts(payments, today).items(), key=lambda pair: pair[0].ex_date
    ):
        if p.currency != before.currency:
            continue
        pct = float(p.amount / before.amount - 1) * 100
        if abs(pct) >= 0.5:
            out.append((p, before.amount, round(pct, 2)))
    return out
