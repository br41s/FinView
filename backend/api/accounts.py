"""API endpoints for broker account management."""

from fastapi import APIRouter, HTTPException, status
from pydantic import BaseModel

from backend.api.auth import CurrentUser
from backend.database import DbSession
from sqlalchemy import func

from backend.models import Account, Broker, ImportRecord, Transaction
from backend.services.billing_service import check_account_limit
from backend.services.import_service import delete_account_cascade

router = APIRouter(prefix="/accounts", tags=["accounts"])


# --------------- schemas ---------------


class AccountCreate(BaseModel):
    broker: str
    account_id: str
    name: str = ""
    currency: str = "EUR"


class AccountUpdate(BaseModel):
    name: str | None = None
    currency: str | None = None


class AccountOut(BaseModel):
    id: int
    broker: str
    account_id: str
    name: str
    currency: str
    transaction_count: int = 0
    import_count: int = 0

    model_config = {"from_attributes": True}


# --------------- routes ---------------


@router.get("", response_model=list[AccountOut], include_in_schema=False)
@router.get("/", response_model=list[AccountOut])
def list_accounts(db: DbSession, user: CurrentUser):
    """List all broker accounts for the current user."""
    tx_counts = (
        db.query(Transaction.account_id, func.count().label("n"))
        .filter(Transaction.account_id.in_(
            db.query(Account.id).filter(Account.user_id == user.id)
        ))
        .group_by(Transaction.account_id)
        .all()
    )
    imp_counts = (
        db.query(ImportRecord.account_id, func.count().label("n"))
        .filter(ImportRecord.account_id.in_(
            db.query(Account.id).filter(Account.user_id == user.id)
        ))
        .group_by(ImportRecord.account_id)
        .all()
    )
    tx_map = {row.account_id: row.n for row in tx_counts}
    imp_map = {row.account_id: row.n for row in imp_counts}

    accounts = db.query(Account).filter(Account.user_id == user.id).all()
    return [
        AccountOut(
            id=acct.id,
            broker=acct.broker,
            account_id=acct.account_id,
            name=acct.name,
            currency=acct.currency,
            transaction_count=tx_map.get(acct.id, 0),
            import_count=imp_map.get(acct.id, 0),
        )
        for acct in accounts
    ]


@router.post(
    "", response_model=AccountOut, status_code=status.HTTP_201_CREATED, include_in_schema=False
)
@router.post("/", response_model=AccountOut, status_code=status.HTTP_201_CREATED)
def create_account(data: AccountCreate, db: DbSession, user: CurrentUser):
    """Create a new broker account."""
    # Validate broker
    valid_brokers = [b.value for b in Broker]
    if data.broker not in valid_brokers:
        raise HTTPException(400, f"Bróker no válido. Debe ser uno de: {valid_brokers}")

    # Check subscription limits
    allowed = check_account_limit(db, user)
    if not allowed:
        raise HTTPException(status.HTTP_403_FORBIDDEN, "Has llegado al límite de cuentas de tu plan")

    # Check duplicate
    existing = (
        db.query(Account)
        .filter(
            Account.user_id == user.id,
            Account.broker == data.broker,
            Account.account_id == data.account_id,
        )
        .first()
    )
    if existing:
        raise HTTPException(409, "Ya tienes una cuenta de este bróker con ese ID")

    account = Account(
        user_id=user.id,
        broker=data.broker,
        account_id=data.account_id,
        name=data.name,
        currency=data.currency,
    )
    db.add(account)
    db.commit()
    db.refresh(account)
    return AccountOut(
        id=account.id,
        broker=account.broker,
        account_id=account.account_id,
        name=account.name,
        currency=account.currency,
    )


@router.patch("/{account_id}", response_model=AccountOut)
def update_account(account_id: int, data: AccountUpdate, db: DbSession, user: CurrentUser):
    """Update account name or currency."""
    account = (
        db.query(Account)
        .filter(Account.id == account_id, Account.user_id == user.id)
        .first()
    )
    if not account:
        raise HTTPException(404, "Cuenta no encontrada")

    if data.name is not None:
        account.name = data.name
    if data.currency is not None:
        account.currency = data.currency

    db.commit()
    db.refresh(account)
    return AccountOut(
        id=account.id,
        broker=account.broker,
        account_id=account.account_id,
        name=account.name,
        currency=account.currency,
        transaction_count=len(account.transactions),
        import_count=len(account.imports),
    )


@router.delete("/{account_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_account(account_id: int, db: DbSession, user: CurrentUser):
    """Delete an account and all its associated data."""
    account = (
        db.query(Account)
        .filter(Account.id == account_id, Account.user_id == user.id)
        .first()
    )
    if not account:
        raise HTTPException(404, "Cuenta no encontrada")

    delete_account_cascade(db, account_id, user.id)
    db.commit()
