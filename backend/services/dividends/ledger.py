"""What the imported ledger says about dividends and trades, read once per request."""

from dataclasses import dataclass
from datetime import date
from decimal import Decimal

from sqlalchemy.orm import Session

from backend.models import Account, Broker, TaxLot, Transaction, TransactionType
from backend.services.living_world import is_share_holding

# Their annual reports give a year's total per company, stored on 31 December.
_YEARLY_BROKERS = {Broker.ING.value, Broker.DEGIRO.value}


@dataclass(frozen=True)
class Received:
    key: str  # ISIN, or the name when the report carried none
    isin: str
    name: str
    country: str | None
    day: date
    dated: bool  # False when only the year is known
    gross: Decimal
    net: Decimal


def _value(member) -> str:
    return getattr(member, "value", member)


def received(db: Session, user_id: int) -> list[Received]:
    rows = (
        db.query(Transaction, Account.broker)
        .join(Account)
        .filter(Account.user_id == user_id, Transaction.type == TransactionType.DIVIDEND)
        .order_by(Transaction.trade_date, Transaction.id)
        .all()
    )
    return [
        Received(
            key=tx.isin or tx.name,
            isin=tx.isin or "",
            name=tx.name,
            country=tx.country,
            day=tx.trade_date,
            dated=not (
                _value(broker) in _YEARLY_BROKERS
                and (tx.trade_date.month, tx.trade_date.day) == (12, 31)
            ),
            gross=tx.gross_amount,
            net=tx.net_amount_eur,
        )
        for tx, broker in rows
    ]


def trades(db: Session, user_id: int) -> list[Transaction]:
    """Each real purchase, sale and receipt of shares once, options left out.

    A broker's realised gains are also stored as an invented buy and sell (`TaxLot`).
    Beside the real sale they would count it twice, so they are dropped, except where
    they are the only record of it: eToro's and Trade Republic's closed positions.
    """
    rows = (
        db.query(Transaction)
        .join(Account)
        .filter(
            Account.user_id == user_id,
            Transaction.type.in_(
                [TransactionType.BUY, TransactionType.SELL, TransactionType.SPINOFF]
            ),
        )
        .order_by(Transaction.trade_date, Transaction.id)
        .all()
    )
    rows = [t for t in rows if is_share_holding(t.isin, t.name)]
    lots = (
        db.query(TaxLot.buy_tx_id, TaxLot.sell_tx_id)
        .join(Transaction, TaxLot.buy_tx_id == Transaction.id)
        .join(Account, Transaction.account_id == Account.id)
        .filter(Account.user_id == user_id)
        .all()
    )
    from_lots = {i for pair in lots for i in pair if i is not None}
    really_sold = {
        (t.account_id, t.isin)
        for t in rows
        if _value(t.type) == TransactionType.SELL.value and t.id not in from_lots
    }
    return [
        t for t in rows if t.id not in from_lots or (t.account_id, t.isin) not in really_sold
    ]
