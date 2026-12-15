from decimal import Decimal, ROUND_HALF_UP, localcontext

from sqlalchemy import select, tuple_
from sqlalchemy.ext.asyncio import AsyncSession

from app.infrastructure.future_instrument_repository import future_instruments
from app.infrastructure.kline_repository import klines
from app.infrastructure.watchlist_repository import get_lists


def calculate_lots(capital, ratio, price, price_tick, tick_value):
    if any(value is None or value <= 0 for value in (capital, ratio, price, price_tick, tick_value)):
        return None, None
    # A ratio of 1 means a 1% price move targets a 1% move in account equity.
    with localcontext() as context:
        context.prec = 100
        lots = (capital * ratio * price_tick / (price * tick_value)).quantize(
            Decimal("0.1"), rounding=ROUND_HALF_UP
        )
        return lots, (lots * tick_value).quantize(Decimal("0.01"), rounding=ROUND_HALF_UP)


async def watchlist_sizing(session: AsyncSession, capital, ratio):
    lists = await get_lists(session)
    pairs = sorted({(ref["exchange"], ref["contract"]) for group in lists for ref in group["contracts"]})
    if not pairs:
        return []
    instrument, bars = future_instruments.c, klines.c
    latest_close = (
        select(bars.close)
        .where(bars.source == "tqsdk", bars.exchange == instrument.exchange, bars.contract == instrument.contract)
        .order_by(bars.date_time.desc()).limit(1).scalar_subquery()
    )
    query = select(
        instrument.exchange, instrument.contract, instrument.contract_name, instrument.price_tick,
        instrument.tick_value, latest_close.label("price"),
    ).where(tuple_(instrument.exchange, instrument.contract).in_(pairs))
    instruments = {(r.exchange, r.contract): r for r in (await session.execute(query)).all()}
    rows = []
    for exchange, contract in pairs:
        item = instruments.get((exchange, contract))
        tick = item.price_tick if item else None
        value = item.tick_value if item else None
        price = item.price if item else None
        lots, movement = calculate_lots(capital, ratio, price, tick, value)
        rows.append({
            "exchange": exchange, "contract": contract, "name": item.contract_name if item else None,
            "price_tick": tick, "tick_value": value, "price": price, "lots": lots, "tick_pnl": movement,
        })
    return rows
