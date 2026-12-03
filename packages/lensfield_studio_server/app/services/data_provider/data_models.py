from dataclasses import dataclass
from datetime import datetime
from decimal import Decimal

@dataclass(frozen=True)
class KlineData:
    """K line snapshot; date_time is the nominal end, with timezone information."""
    date_time: datetime
    open: Decimal
    close: Decimal
    high: Decimal
    low: Decimal
    volume: Decimal
    hold: Decimal
    start_time: datetime | None = None
