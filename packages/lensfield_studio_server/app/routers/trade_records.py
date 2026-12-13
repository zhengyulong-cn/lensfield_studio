"""Account-scoped manual trading journal."""

from datetime import datetime
from decimal import Decimal
from typing import Annotated, Literal, Self

from fastapi import APIRouter, Depends, HTTPException, Response
from pydantic import (
    BaseModel, BeforeValidator, ConfigDict, Field, PlainSerializer, StringConstraints,
    field_validator, model_validator,
)
from sqlalchemy import delete, insert, select, update
from sqlalchemy.ext.asyncio import AsyncSession

from app.infrastructure.dependencies import get_mysql_session
from app.infrastructure.kline_repository import BEIJING
from app.infrastructure.trade_repository import trade_accounts, trade_records
from app.infrastructure.uploads import replace_uploads

router = APIRouter(prefix="/accounts/{account_id}/trade-records", tags=["trade-records"])
Session = Annotated[AsyncSession, Depends(get_mysql_session)]


def require_number(value):
    if isinstance(value, bool) or not isinstance(value, (int, float, Decimal)):
        raise ValueError("价格和金额必须是数字")
    return value


# Keep exact decimals for database writes, and expose JSON numbers to the client.
Amount = Annotated[
    Decimal,
    Field(max_digits=20, decimal_places=2),
    BeforeValidator(require_number, json_schema_input_type=float),
    PlainSerializer(float, return_type=float, when_used="json"),
]
Price = Annotated[Amount, Field(gt=0)]
Note = Annotated[str, Field(max_length=10000)]
FileId = Annotated[str, Field(pattern=r"^[a-f0-9]{32}$")]


class TradeInput(BaseModel):
    model_config = ConfigDict(extra="forbid")
    contract: Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=95)]
    lots: int = Field(gt=0, le=2147483647, strict=True)
    direction: Literal["long", "short"]
    open_time: datetime
    open_price: Price
    close_time: datetime | None = None
    close_price: Price | None = None
    fee: Amount = Field(default=Decimal(0), ge=0)
    profit: Amount | None = None
    open_reason: Note = ""
    close_reason: Note = ""
    reflection: Note = ""
    screenshot_ids: list[FileId] = Field(default_factory=list, max_length=12)

    @field_validator("open_time", "close_time")
    @classmethod
    def local_time(cls, value: datetime | None):
        if value is None:
            return None
        if value.tzinfo:
            value = value.astimezone(BEIJING)
        if value.year < 1000:
            raise ValueError("时间超出可保存的范围")
        return value.replace(tzinfo=None, microsecond=0)

    @model_validator(mode="after")
    def validate_trade(self) -> Self:
        if (self.close_time is None) != (self.close_price is None):
            raise ValueError("平仓时间与平仓价格需一起填写")
        if self.close_time is not None and self.close_time < self.open_time:
            raise ValueError("平仓时间不能早于开仓时间")
        if len(set(self.screenshot_ids)) != len(self.screenshot_ids):
            raise ValueError("截图不能重复")
        return self


class Trade(TradeInput):
    id: int
    account_id: int


async def require_account(session: AsyncSession, account_id: int, *, lock=False):
    query = select(trade_accounts.c.id).where(trade_accounts.c.id == account_id)
    if lock:
        query = query.with_for_update(read=True)
    if (await session.execute(query)).scalar_one_or_none() is None:
        raise HTTPException(404, "交易账户不存在")


def matches(account_id: int, record_id: int):
    return (trade_records.c.account_id == account_id) & (trade_records.c.id == record_id)


async def find_record(session: AsyncSession, account_id: int, record_id: int, *, lock=False):
    query = select(trade_records).where(matches(account_id, record_id))
    if lock:
        query = query.with_for_update()
    record = (await session.execute(query)).mappings().one_or_none()
    if record is None:
        raise HTTPException(404, "该账户下没有这条交易记录")
    return record


async def save_files(session: AsyncSession, previous: list[str], current: list[str]):
    try:
        await replace_uploads(session, previous, current)
    except ValueError as exc:
        await session.rollback()
        raise HTTPException(422, str(exc)) from exc


@router.get("", response_model=list[Trade])
async def list_records(account_id: int, session: Session):
    await require_account(session, account_id)
    query = select(trade_records).where(trade_records.c.account_id == account_id).order_by(
        trade_records.c.open_time.desc(), trade_records.c.id.desc()
    )
    return (await session.execute(query)).mappings().all()


@router.get("/{record_id}", response_model=Trade)
async def get_record(account_id: int, record_id: int, session: Session):
    return await find_record(session, account_id, record_id)


@router.post("", status_code=201, response_model=Trade)
async def create_record(account_id: int, body: TradeInput, session: Session):
    await require_account(session, account_id, lock=True)
    await save_files(session, [], body.screenshot_ids)
    result = await session.execute(insert(trade_records).values(account_id=account_id, **body.model_dump()))
    await session.commit()
    return Trade(id=result.inserted_primary_key[0], account_id=account_id, **body.model_dump())


@router.put("/{record_id}", response_model=Trade)
async def update_record(account_id: int, record_id: int, body: TradeInput, session: Session):
    record = await find_record(session, account_id, record_id, lock=True)
    await save_files(session, record["screenshot_ids"], body.screenshot_ids)
    await session.execute(update(trade_records).where(matches(account_id, record_id)).values(**body.model_dump()))
    await session.commit()
    return Trade(id=record_id, account_id=account_id, **body.model_dump())


@router.delete("/{record_id}", status_code=204)
async def delete_record(account_id: int, record_id: int, session: Session):
    record = await find_record(session, account_id, record_id, lock=True)
    await save_files(session, record["screenshot_ids"], [])
    await session.execute(delete(trade_records).where(matches(account_id, record_id)))
    await session.commit()
    return Response(status_code=204)
