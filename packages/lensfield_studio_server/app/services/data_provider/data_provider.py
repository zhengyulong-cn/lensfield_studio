"""Public market data service; individual sources are implementation details."""

from typing import Any, Callable, Protocol

from .tqsdk_provider.tqsdk_provider import TqSdkProvider
from .data_models import KlineData


class MarketDataSource(Protocol):
    def get_active_futures(self, progress: Callable[[int, int], None] | None = None) -> list[dict[str, Any]]: ...
    def get_kline_data(self, exchange: str, contract: str, interval_seconds: int, data_length: int = 200) -> list[KlineData]: ...
    def close(self) -> None: ...


class DataProvider:
    def __init__(self, sources: dict[str, MarketDataSource] | None = None, default_source: str = "tqsdk") -> None:
        self._sources = sources if sources is not None else {"tqsdk": TqSdkProvider()}
        if default_source not in self._sources:
            raise ValueError(f"未知数据源: {default_source}")
        self._default_source = default_source

    def _source(self, source: str | None) -> MarketDataSource:
        name = source if source is not None else self._default_source
        try:
            return self._sources[name]
        except KeyError as exc:
            raise ValueError(f"未知数据源: {name}") from exc

    def get_kline_data(self, exchange: str, contract: str, interval_seconds: int, data_length: int = 200, *, source: str | None = None) -> list[KlineData]:
        return self._source(source).get_kline_data(exchange, contract, interval_seconds, data_length)

    def get_active_futures(self, *, source: str | None = None, progress: Callable[[int, int], None] | None = None) -> list[dict[str, Any]]:
        provider = self._source(source)
        return provider.get_active_futures(progress=progress) if progress else provider.get_active_futures()

    def close(self) -> None:
        for provider in self._sources.values():
            provider.close()
