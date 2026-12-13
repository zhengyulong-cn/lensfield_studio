import unittest
from decimal import Decimal
from unittest.mock import AsyncMock, Mock

from sqlalchemy.dialects import mysql

from app.infrastructure.future_instrument_repository import replace_active_instruments


class FutureInstrumentRepositoryTests(unittest.IsolatedAsyncioTestCase):
    async def test_sync_writes_tick_values_without_resetting_realtime_setting(self):
        session = Mock()
        session.execute = AsyncMock()
        await replace_active_instruments(session, [{
            "exchange": "DCE", "contract": "jm2701", "contractName": "焦煤",
            "price_tick": Decimal("0.5"), "tick_value": Decimal("30"),
        }])
        statement = session.execute.await_args_list[1].args[0]
        compiled = statement.compile(dialect=mysql.dialect())
        self.assertIn(Decimal("0.5"), compiled.params.values())
        self.assertIn(Decimal("30"), compiled.params.values())
        update_clause = str(compiled).split("ON DUPLICATE KEY UPDATE", 1)[1]
        self.assertNotIn("realtime_enabled", update_clause)
        self.assertIn("price_tick", update_clause)
        self.assertIn("tick_value", update_clause)


if __name__ == "__main__":
    unittest.main()
