"""Trading accounts. API responses never include credentials."""

from decimal import Decimal
from typing import Annotated

from fastapi import APIRouter, Depends, HTTPException, Response
from pydantic import BaseModel, Field, SecretStr, StringConstraints
from sqlalchemy import delete, insert, select, update
from sqlalchemy.exc import IntegrityError
from sqlalchemy.ext.asyncio import AsyncSession

from app.infrastructure.dependencies import get_mysql_session
from app.infrastructure.trade_repository import trade_accounts
from app.services.account_password import encrypt_password
from app.services.opening_lots import watchlist_sizing

router = APIRouter(prefix="/accounts", tags=["accounts"])
Session = Annotated[AsyncSession, Depends(get_mysql_session)]
public_fields = select(
    trade_accounts.c.id, trade_accounts.c.name, trade_accounts.c.account,
    trade_accounts.c.capital, trade_accounts.c.volatility_ratio,
)
Password = Annotated[SecretStr, Field(min_length=1, max_length=256)]
Capital = Annotated[Decimal, Field(gt=0, max_digits=20, decimal_places=2, allow_inf_nan=False)]
VolatilityRatio = Annotated[Decimal, Field(gt=0, max_digits=10, decimal_places=2, allow_inf_nan=False)]


class AccountInput(BaseModel):
    name: Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=100)]
    account: Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=128)]
    password: Password | None = None
    capital: Capital | None = None
    volatility_ratio: VolatilityRatio | None = None


class AccountCreate(AccountInput):
    password: Password


@router.get("")
async def list_accounts(session: Session):
    return (await session.execute(public_fields.order_by(trade_accounts.c.id))).mappings().all()


@router.get("/{account_id}")
async def get_account(account_id: int, session: Session):
    account = (await session.execute(
        public_fields.where(trade_accounts.c.id == account_id)
    )).mappings().one_or_none()
    if account is None:
        raise HTTPException(404, "交易账户不存在")
    return account


@router.get("/{account_id}/opening-lots")
async def opening_lots(account_id: int, session: Session):
    account = await get_account(account_id, session)
    return await watchlist_sizing(session, account["capital"], account["volatility_ratio"])


async def save_account(body: AccountInput, session: AsyncSession, account_id: int | None = None):
    values = {"name": body.name, "account": body.account}
    for field in ("capital", "volatility_ratio"):
        if field in body.model_fields_set:
            values[field] = getattr(body, field)
    if body.password is not None:
        values["password_encrypted"] = encrypt_password(body.password)
    try:
        if account_id is None:
            result = await session.execute(insert(trade_accounts).values(**values))
            account_id = result.inserted_primary_key[0]
        else:
            result = await session.execute(
                update(trade_accounts).where(trade_accounts.c.id == account_id).values(**values)
            )
            if not result.rowcount:
                raise HTTPException(404, "交易账户不存在")
        await session.commit()
    except IntegrityError as exc:
        await session.rollback()
        raise HTTPException(409, "该交易账号已存在") from exc
    return await get_account(account_id, session)


@router.post("", status_code=201)
async def create_account(body: AccountCreate, session: Session):
    return await save_account(body, session)


@router.put("/{account_id}")
async def update_account(account_id: int, body: AccountInput, session: Session):
    return await save_account(body, session, account_id)


@router.delete("/{account_id}", status_code=204)
async def delete_account(account_id: int, session: Session):
    try:
        result = await session.execute(delete(trade_accounts).where(trade_accounts.c.id == account_id))
        if not result.rowcount:
            raise HTTPException(404, "交易账户不存在")
        await session.commit()
    except IntegrityError as exc:
        await session.rollback()
        raise HTTPException(409, "该账户仍有交易记录，请先处理这些记录") from exc
    return Response(status_code=204)
