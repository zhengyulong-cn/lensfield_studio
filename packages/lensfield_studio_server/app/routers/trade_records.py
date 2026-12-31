"""Account-scoped manual trading journal."""

from datetime import datetime
from decimal import Decimal, ROUND_HALF_UP, localcontext
from typing import Annotated, Literal, Self

from fastapi import APIRouter, Depends, File, HTTPException, Response, UploadFile
from pydantic import (
    BaseModel, BeforeValidator, ConfigDict, Field, PlainSerializer, StringConstraints,
    field_validator, model_validator,
    ValidationError,
)
from sqlalchemy import delete, insert, select, update
from sqlalchemy.ext.asyncio import AsyncSession
from starlette.concurrency import run_in_threadpool

from app.infrastructure.dependencies import get_mysql_session
from app.infrastructure.kline_repository import BEIJING
from app.infrastructure.trade_repository import trade_accounts, trade_records
from app.infrastructure.future_instrument_repository import future_instruments
from app.routers.uploads import FileInfo, validate_images
from app.services.trade_export import build_trade_workbook
from app.services.trade_import import FIELDS, MAX_FILE, parse_trade_workbook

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
    tags: list[Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=100)]] = Field(default_factory=list, max_length=100)
    screenshots: list[FileInfo] = Field(default_factory=list, max_length=12)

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
        if len(set(self.tags)) != len(self.tags):
            raise ValueError("标签不能重复")
        if (self.close_time is None) != (self.close_price is None):
            raise ValueError("平仓时间与平仓价格需一起填写")
        if self.close_time is not None and self.close_time < self.open_time:
            raise ValueError("平仓时间不能早于开仓时间")
        if len({(file.prefix, file.id) for file in self.screenshots}) != len(self.screenshots):
            raise ValueError("截图不能重复")
        return self


class Trade(TradeInput):
    id: int
    account_id: int


class ProfitCalibration(BaseModel):
    ids: list[Annotated[int, Field(gt=0, strict=True)]] = Field(min_length=1)

    @field_validator("ids")
    @classmethod
    def unique_ids(cls, value):
        if len(set(value)) != len(value):
            raise ValueError("交易记录不能重复")
        return value


class BatchTrades(BaseModel):
    records: list[TradeInput] = Field(min_length=1, max_length=1000)


class ExportTrades(BaseModel):
    ids: list[Annotated[int, Field(gt=0, strict=True)]] = Field(min_length=1, max_length=100000)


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


@router.get("", response_model=list[Trade])
async def list_records(account_id: int, session: Session):
    await require_account(session, account_id)
    query = select(trade_records).where(trade_records.c.account_id == account_id).order_by(
        trade_records.c.open_time.desc(), trade_records.c.id.desc()
    )
    return (await session.execute(query)).mappings().all()


@router.post("/calibrate-profit")
async def calibrate_profit(account_id: int, body: ProfitCalibration, session: Session):
    await require_account(session, account_id)
    rows = (await session.execute(select(trade_records).where(
        trade_records.c.account_id == account_id, trade_records.c.id.in_(body.ids),
    ).with_for_update())).mappings().all()
    instruments = (await session.execute(select(
        future_instruments.c.exchange, future_instruments.c.contract,
        future_instruments.c.price_tick, future_instruments.c.tick_value,
    ))).mappings().all()
    lookup = {}
    for item in instruments:
        for key in (item["contract"].casefold(), f'{item["exchange"]}.{item["contract"]}'.casefold()):
            lookup.setdefault(key, []).append(item)
    records = {row["id"]: row for row in rows}
    updated, skipped = [], []
    for record_id in body.ids:
        row = records.get(record_id)
        if row is None:
            skipped.append({"id": record_id, "reason": "记录不存在或不属于当前账户"})
            continue
        if row["close_price"] is None:
            profit = Decimal("0.00")
        else:
            candidates = lookup.get(row["contract"].strip().casefold(), [])
            if len(candidates) != 1:
                skipped.append({"id": record_id, "reason": "合约不存在" if not candidates else "合约匹配到多个交易所，请填写交易所前缀"})
                continue
            item = candidates[0]
            tick, tick_value = item["price_tick"], item["tick_value"]
            if tick is None or tick_value is None or tick <= 0 or tick_value <= 0:
                skipped.append({"id": record_id, "reason": "缺少有效的最小波动单位或一手最小波动"})
                continue
            with localcontext() as context:
                context.prec = 80
                change = row["close_price"] - row["open_price"]
                if row["direction"] == "short":
                    change = -change
                profit = (change / tick * tick_value * row["lots"]).quantize(Decimal("0.01"), rounding=ROUND_HALF_UP)
            if abs(profit) >= Decimal("1000000000000000000"):
                skipped.append({"id": record_id, "reason": "计算结果超出金额范围"})
                continue
        await session.execute(update(trade_records).where(matches(account_id, record_id)).values(profit=profit))
        updated.append(record_id)
    await session.commit()
    return {"updated": updated, "skipped": skipped}


@router.post("/batch", status_code=201)
async def create_records(account_id: int, body: BatchTrades, session: Session):
    await require_account(session, account_id, lock=True)
    for record in body.records:
        await validate_images(record.screenshots, "trade-records")
    await session.execute(insert(trade_records), [
        {"account_id": account_id, **record.model_dump()} for record in body.records
    ])
    await session.commit()
    return {"created": len(body.records)}


@router.post('/export')
async def export_records(account_id: int, body: ExportTrades, session: Session):
    await require_account(session, account_id)
    ids = list(dict.fromkeys(body.ids))
    records = []
    for offset in range(0, len(ids), 500):
        result = await session.execute(select(trade_records).where(
            trade_records.c.account_id == account_id, trade_records.c.id.in_(ids[offset:offset + 500]),
        ))
        records.extend(dict(row) for row in result.mappings().all())
    if len(records) != len(ids):
        raise HTTPException(404, '部分记录不存在或不属于当前账户，请刷新后重试')
    records.sort(key=lambda row: (row['open_time'], row['id']), reverse=True)
    data = await run_in_threadpool(build_trade_workbook, records)
    return Response(data, media_type='application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
                    headers={'Content-Disposition': f'attachment; filename="trade-records-{account_id}.xlsx"',
                             'Cache-Control': 'private, no-store'})


@router.post('/import-excel', status_code=201)
async def import_excel(account_id: int, session: Session, file: UploadFile = File(...)):
    await require_account(session, account_id)
    if not (file.filename or '').lower().endswith('.xlsx'):
        raise HTTPException(422, '请选择 .xlsx 文件')
    content = await file.read(MAX_FILE + 1)
    try:
        parsed = await run_in_threadpool(parse_trade_workbook, content)
        records = []
        for row_number, values in parsed:
            try:
                records.append(TradeInput.model_validate(values))
            except ValidationError as exc:
                error = exc.errors()[0]
                field = next((name for name, key in FIELDS.items() if key == error['loc'][0]), '记录') if error['loc'] else '记录'
                raise ValueError(f'第 {row_number} 行「{field}」：{error["msg"].removeprefix("Value error, ")}') from exc
    except ValueError as exc:
        raise HTTPException(422, str(exc)) from exc
    await require_account(session, account_id, lock=True)
    await session.execute(insert(trade_records), [
        {'account_id': account_id, **record.model_dump()} for record in records
    ])
    await session.commit()
    return {'created': len(records)}


@router.get("/{record_id}", response_model=Trade)
async def get_record(account_id: int, record_id: int, session: Session):
    return await find_record(session, account_id, record_id)


@router.post("", status_code=201, response_model=Trade)
async def create_record(account_id: int, body: TradeInput, session: Session):
    await require_account(session, account_id, lock=True)
    await validate_images(body.screenshots, "trade-records")
    result = await session.execute(insert(trade_records).values(account_id=account_id, **body.model_dump()))
    await session.commit()
    return Trade(id=result.inserted_primary_key[0], account_id=account_id, **body.model_dump())


@router.put("/{record_id}", response_model=Trade)
async def update_record(account_id: int, record_id: int, body: TradeInput, session: Session):
    record = await find_record(session, account_id, record_id, lock=True)
    await validate_images(body.screenshots, "trade-records")
    await session.execute(update(trade_records).where(matches(account_id, record_id)).values(**body.model_dump()))
    await session.commit()
    return Trade(id=record_id, account_id=account_id, **body.model_dump())


@router.delete("/{record_id}", status_code=204)
async def delete_record(account_id: int, record_id: int, session: Session):
    await find_record(session, account_id, record_id, lock=True)
    await session.execute(delete(trade_records).where(matches(account_id, record_id)))
    await session.commit()
    return Response(status_code=204)
