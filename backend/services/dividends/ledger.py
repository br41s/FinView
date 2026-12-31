"""What the imported ledger says about dividends and trades, read once per request."""

from collections import defaultdict, deque
from dataclasses import dataclass
from datetime import date
from decimal import Decimal

from sqlalchemy.orm import Session

from backend.models import Account, Broker, TaxLot, Transaction, TransactionType
from backend.services.living_world import is_share_holding

ZERO = Decimal(0)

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


def is_sale(tx: Transaction) -> bool:
    return _value(tx.type) == TransactionType.SELL.value


def is_trade(tx: Transaction) -> bool:
    """A purchase or a sale; shares received for free move no money."""
    return _value(tx.type) != TransactionType.SPINOFF.value


def shares(tx: Transaction) -> float:
    quantity = abs(float(tx.quantity))
    return -quantity if is_sale(tx) else quantity


class _Lots:
    """First in, first out within one account. A display figure: the fiscal one, across
    brokers and with its adjustments, is `fifo_engine`'s."""

    def __init__(self) -> None:
        self.lots: deque[list[Decimal | None]] = deque()  # [quantity, cost or None]

    def add(self, tx: Transaction) -> Decimal | None:
        """Apply *tx*. The gain of a sale, None when its cost is not known."""
        quantity, cash = abs(tx.quantity), abs(tx.net_amount_eur)
        if not is_sale(tx):
            free = not is_trade(tx) and cash == 0
            self.lots.append([quantity, None if free else cash])
            return ZERO
        cost: Decimal | None = ZERO
        while quantity > 0 and self.lots:
            lot = self.lots[0]
            used = min(quantity, lot[0])
            if lot[1] is None:
                cost = None
            else:
                part = lot[1] * used / lot[0]
                lot[1] -= part
                cost = None if cost is None else cost + part
            lot[0] -= used
            quantity -= used
            if lot[0] <= 0:
                self.lots.popleft()
        if quantity > Decimal("0.01"):
            return None  # sold more than was bought
        return None if cost is None else cash - cost

    def cost(self) -> Decimal | None:
        return None if any(c is None for _, c in self.lots) else sum((c for _, c in self.lots), ZERO)


def cost_through(txs: list[Transaction], days: list[date]) -> list[Decimal | None]:
    """What the shares held on each day had cost; None while part of it is unknown."""
    accounts: dict[int, _Lots] = defaultdict(_Lots)
    out, i = [], 0
    for day in days:
        while i < len(txs) and txs[i].trade_date <= day:
            accounts[txs[i].account_id].add(txs[i])
            i += 1
        costs = [a.cost() for a in accounts.values()]
        out.append(None if None in costs else sum(costs, ZERO))
    return out


def realized(txs: list[Transaction], since: date | None) -> Decimal | None:
    """Gain of the sales after *since*; None when the cost of one is unknown."""
    accounts: dict[int, _Lots] = defaultdict(_Lots)
    total = ZERO
    for tx in txs:
        gain = accounts[tx.account_id].add(tx)
        if since is not None and tx.trade_date <= since:
            continue
        if gain is None:
            return None
        total += gain
    return total
