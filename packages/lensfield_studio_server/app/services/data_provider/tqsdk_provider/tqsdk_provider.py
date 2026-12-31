"""TqSdk market data, accessed on a dedicated thread."""

from datetime import datetime, timedelta, timezone
from concurrent.futures import ThreadPoolExecutor
from threading import Lock
from typing import Any, Callable
from decimal import Decimal, InvalidOperation
import time

from app.services.data_provider.tqsdk_provider.tqsdk_client import TqSdkClientManager
from app.services.data_provider.data_models import KlineData

DOMESTIC_FUTURE_EXCHANGE_CODES = ("SHFE", "DCE", "CZCE", "CFFEX", "INE", "GFEX")


class TqSdkProvider:
    def __init__(self, client_manager: TqSdkClientManager | None = None) -> None:
        self._manager = client_manager if client_manager is not None else TqSdkClientManager()
        self._executor = ThreadPoolExecutor(max_workers=1, thread_name_prefix="tqsdk")
        self._lock = Lock()
        self._closed = False

    def get_active_futures(self, progress: Callable[[int, int], None] | None = None) -> list[dict[str, Any]]:
        """Return non-expired futures symbols on domestic exchanges."""
        with self._lock:
            if self._closed:
                raise RuntimeError("TqSdkProvider is closed")
            future = self._executor.submit(self._fetch_active_futures, progress)
        return future.result()

    def _fetch_active_futures(self, progress: Callable[[int, int], None] | None = None) -> list[dict[str, Any]]:
        with self._manager.session() as api:
            symbols = list(api.query_quotes(
                ins_class=["FUTURE"],
                exchange_id=list(DOMESTIC_FUTURE_EXCHANGE_CODES),
                expired=False,
            ))
            if not symbols:
                return []
            if progress:
                progress(0, len(symbols))
            details = {}
            for offset in range(0, len(symbols), 50):
                info = api.query_symbol_info(symbols[offset:offset + 50])
                details.update({row["instrument_id"]: row for _, row in info.iterrows()})
                if progress:
                    progress(min(offset + 50, len(symbols)), len(symbols))
            result = []
            for symbol in symbols:
                exchange, _, contract = symbol.partition(".")
                info = details.get(symbol)
                name = self._get_value(info, "instrument_name") if info is not None else None
                price_tick = self._to_decimal(self._get_value(info, "price_tick")) if info is not None else None
                multiplier = self._to_decimal(self._get_value(info, "volume_multiple")) if info is not None else None
                result.append({"exchange": exchange, "contract": contract,
                               "contractName": name if isinstance(name, str) and name.strip() else contract,
                               "price_tick": price_tick,
                               "tick_value": price_tick * multiplier if price_tick is not None and multiplier is not None else None})
            return result

    def get_kline_data(
        self,
        exchange: str,
        contract: str,
        interval_seconds: int,
        data_length: int = 200,
    ) -> list[KlineData]:
        if interval_seconds <= 0:
            raise ValueError("Kline interval must be greater than zero")
        if data_length <= 0:
            raise ValueError("Kline data length must be greater than zero")

        if not exchange or not contract:
            raise ValueError("Exchange and contract must not be empty")
        symbol = f"{exchange}.{contract}"

        with self._lock:
            if self._closed:
                raise RuntimeError("TqSdkProvider is closed")
            future = self._executor.submit(self._fetch_kline_data, symbol, interval_seconds, data_length)
        return future.result()

    def _fetch_kline_data(self, symbol: str, interval_seconds: int, data_length: int) -> list[KlineData]:
        with self._manager.session() as api:
            serial = api.get_kline_serial(symbol, interval_seconds, data_length)
            # Cached serials only advance while the TqSdk event loop is driven.
            api.wait_update(deadline=time.time() + 1)
            kline_frame = serial.copy(deep=True)

        return [
            kline
            for _, row in kline_frame.iterrows()
            if (kline := self._to_kline_data(row, interval_seconds)) is not None
        ]

    def close(self) -> None:
        with self._lock:
            if self._closed:
                return
            self._closed = True
            future = self._executor.submit(self._manager.close)
        try:
            future.result()
        finally:
            self._executor.shutdown(wait=True)

    def _to_kline_data(self, row: Any, interval_seconds: int) -> KlineData | None:
        date_time = self._to_kline_datetime(self._get_value(row, "datetime"), interval_seconds)
        open_price = self._to_decimal(self._get_value(row, "open"))
        close_price = self._to_decimal(self._get_value(row, "close"))
        high_price = self._to_decimal(self._get_value(row, "high"))
        low_price = self._to_decimal(self._get_value(row, "low"))
        if None in (date_time, open_price, close_price, high_price, low_price):
            return None

        return KlineData(
            date_time=date_time,
            open=open_price,
            close=close_price,
            high=high_price,
            low=low_price,
            volume=self._to_non_negative_decimal(self._get_value(row, "volume")),
            hold=self._to_non_negative_decimal(self._get_value(row, "close_oi")),
            start_time=date_time - timedelta(seconds=interval_seconds),
        )

    @staticmethod
    def _to_decimal(value: Any) -> Decimal | None:
        if value is None:
            return None
        try:
            result = Decimal(str(value))
        except (InvalidOperation, ValueError):
            return None
        return result if result.is_finite() and result > 0 else None

    @staticmethod
    def _to_non_negative_decimal(value: Any) -> Decimal:
        if value is None:
            return Decimal("0")
        try:
            result = Decimal(str(value))
        except (InvalidOperation, ValueError):
            return Decimal("0")
        return result if result.is_finite() and result >= 0 else Decimal("0")

    @staticmethod
    def _get_value(row: Any, field: str) -> Any:
        if hasattr(row, "get"):
            return row.get(field)
        return getattr(row, field, None)
    
    @staticmethod
    def _to_kline_datetime(value: Any, interval_seconds: int) -> datetime | None:
        if value is None:
            return None
        try:
            timestamp_nanoseconds = int(value)
        except (TypeError, ValueError, OverflowError):
            return None
        if timestamp_nanoseconds <= 0:
            return None
        try:
            seconds, nanoseconds = divmod(timestamp_nanoseconds, 1_000_000_000)
            return (datetime.fromtimestamp(seconds, timezone.utc)
                    + timedelta(microseconds=nanoseconds // 1_000, seconds=interval_seconds)).astimezone(timezone(timedelta(hours=8)))
        except (OverflowError, OSError, ValueError):
            return None
