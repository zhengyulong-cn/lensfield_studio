"""5-minute futures K lines. DATETIME values represent Beijing local time."""

from datetime import datetime, time, timedelta, timezone
from decimal import Decimal, ROUND_HALF_UP
from sqlalchemy import Column, DateTime, MetaData, Numeric, String, Table, select, delete
from sqlalchemy.dialects.mysql import insert
from sqlalchemy.ext.asyncio import AsyncSession

from app.services.data_provider.data_models import KlineData

metadata = MetaData()
klines = Table(
    "future_klines_5m", metadata,
    Column("source", String(32), primary_key=True),
    Column("exchange", String(32), primary_key=True),
    Column("contract", String(95), primary_key=True),
    Column("date_time", DateTime(), primary_key=True),
    Column("open", Numeric(30, 2), nullable=False),
    Column("high", Numeric(30, 2), nullable=False),
    Column("low", Numeric(30, 2), nullable=False),
    Column("close", Numeric(30, 2), nullable=False),
    Column("volume", Numeric(30, 2), nullable=False),
    Column("hold", Numeric(30, 2), nullable=False),
)

BEIJING = timezone(timedelta(hours=8))
TWO_DECIMALS = Decimal("0.01")


def split_symbol(symbol: str) -> tuple[str, str]:
    exchange, separator, contract = symbol.partition(".")
    if not separator or not exchange or not contract or "." in contract or len(exchange) > 32 or len(contract) > 95:
        raise ValueError("合约代码格式应为 交易所.合约，例如 DCE.jm2701")
    return exchange, contract


def make_symbol(exchange: str, contract: str) -> str:
    exchange, contract = exchange.strip(), contract.strip()
    if not exchange or not contract or "." in exchange or "." in contract:
        raise ValueError("交易所和合约代码不能为空")
    if len(exchange) > 32 or len(contract) > 95:
        raise ValueError("交易所或合约代码过长")
    return f"{exchange}.{contract}"


async def save_klines(session: AsyncSession, exchange: str, contract: str, data: list[KlineData], source: str = "tqsdk", *, overwrite: bool = True) -> int:
    rows = [dict(source=source, exchange=exchange, contract=contract,
                 date_time=k.date_time.astimezone(BEIJING).replace(tzinfo=None),
                 open=k.open.quantize(TWO_DECIMALS, rounding=ROUND_HALF_UP),
                 high=k.high.quantize(TWO_DECIMALS, rounding=ROUND_HALF_UP),
                 low=k.low.quantize(TWO_DECIMALS, rounding=ROUND_HALF_UP),
                 close=k.close.quantize(TWO_DECIMALS, rounding=ROUND_HALF_UP),
                 volume=k.volume.quantize(TWO_DECIMALS, rounding=ROUND_HALF_UP),
                 hold=k.hold.quantize(TWO_DECIMALS, rounding=ROUND_HALF_UP)) for k in data]
    for offset in range(0, len(rows), 1000):
        statement = insert(klines).values(rows[offset:offset + 1000])
        if overwrite:
            statement = statement.on_duplicate_key_update(**{name: statement.inserted[name] for name in ("open", "high", "low", "close", "volume", "hold")})
        else:
            statement = statement.on_duplicate_key_update(date_time=klines.c.date_time)
        await session.execute(statement)
    return len(rows)


async def delete_contract_klines(session: AsyncSession, exchange: str, contract: str) -> int:
    result = await session.execute(delete(klines).where(klines.c.exchange == exchange, klines.c.contract == contract))
    return result.rowcount or 0


async def get_klines(session: AsyncSession, exchange: str, contract: str, limit: int = 500) -> list[KlineData]:
    query = select(klines).where(klines.c.source == "tqsdk", klines.c.exchange == exchange, klines.c.contract == contract).order_by(klines.c.date_time.desc()).limit(limit)
    rows = (await session.execute(query)).mappings().all()
    return [KlineData(date_time=row["date_time"].replace(tzinfo=BEIJING), open=row["open"], high=row["high"], low=row["low"], close=row["close"], volume=row["volume"], hold=row["hold"]) for row in reversed(rows)]


async def get_aggregation_klines(session: AsyncSession, exchange: str, contract: str, limit: int) -> list[KlineData]:
    rows = await get_klines(session, exchange, contract, limit)
    if not rows:
        return rows
    first = rows[0].date_time
    start_date = first.date() if first.hour >= 21 else first.date() - timedelta(days=1)
    start = datetime.combine(start_date, time(21))
    query = select(klines).where(klines.c.source == "tqsdk", klines.c.exchange == exchange, klines.c.contract == contract, klines.c.date_time >= start, klines.c.date_time < first.replace(tzinfo=None)).order_by(klines.c.date_time)
    earlier = (await session.execute(query)).mappings().all()
    return [KlineData(date_time=row["date_time"].replace(tzinfo=BEIJING), open=row["open"], high=row["high"], low=row["low"], close=row["close"], volume=row["volume"], hold=row["hold"]) for row in earlier] + rows


async def get_review_klines(
    session: AsyncSession, exchange: str, contract: str, factor: int,
    opened: datetime, closed: datetime | None,
) -> list[KlineData]:
    """Read the holding interval with indicator warm-up and context on both sides."""
    bars = klines.c
    match = (bars.source == "tqsdk", bars.exchange == exchange, bars.contract == contract)
    times = select(bars.date_time).where(*match)
    first = await session.scalar(
        times.where(bars.date_time < opened.replace(tzinfo=None))
        .order_by(bars.date_time.desc()).offset(400 * factor).limit(1)
    )
    last = await session.scalar(
        times.where(bars.date_time > (closed or opened).replace(tzinfo=None))
        .order_by(bars.date_time).offset(150 * factor).limit(1)
    )
    # Include entire boundary trading days so grouping matches the normal chart.
    query = select(klines).where(*match)
    if first:
        day = first.date() if first.hour >= 21 else first.date() - timedelta(days=1)
        query = query.where(bars.date_time >= datetime.combine(day, time(21)))
    if last:
        day = last.date() + timedelta(days=1) if last.hour >= 21 else last.date()
        query = query.where(bars.date_time < datetime.combine(day, time(21)))
    rows = (await session.execute(query.order_by(bars.date_time))).mappings()
    return [
        KlineData(date_time=row["date_time"].replace(tzinfo=BEIJING), open=row["open"],
                  high=row["high"], low=row["low"], close=row["close"],
                  volume=row["volume"], hold=row["hold"])
        for row in rows
    ]
