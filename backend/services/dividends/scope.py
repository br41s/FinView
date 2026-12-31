"""Which securities a view of the Dividendos page is about: all of them, or a filter."""

from collections.abc import Iterable
from dataclasses import dataclass

from sqlalchemy.orm import Session

from backend.models import ListingProfile

KINDS = {"EQUITY": "stock", "ETF": "etf", "MUTUALFUND": "fund", "CRYPTOCURRENCY": "crypto"}


def kinds(db: Session, isins: Iterable[str]) -> dict[str, str]:
    """ISIN → stock, etf, fund or crypto, as Yahoo lists it; absent when it is not known."""
    rows = db.query(ListingProfile.isin, ListingProfile.quote_type).filter(
        ListingProfile.isin.in_(set(isins))
    )
    return {isin: KINDS[kind] for isin, kind in rows if kind in KINDS}


@dataclass(frozen=True)
class Scope:
    """Every given condition must hold. The country is the one the ISIN was issued in."""

    kind: str | None = None  # a value of KINDS, or "unknown"
    country: str | None = None
    isin: str | None = None

    def keep(self, db: Session, rows: list) -> list:
        """The *rows* (anything with an `isin`) inside the scope."""
        if not (self.kind or self.country or self.isin):
            return rows
        known = kinds(db, {r.isin for r in rows if r.isin}) if self.kind else {}
        return [
            r
            for r in rows
            if r.isin
            and (not self.isin or r.isin == self.isin)
            and (not self.country or r.isin[:2] == self.country)
            and (not self.kind or known.get(r.isin, "unknown") == self.kind)
        ]


ALL = Scope()
