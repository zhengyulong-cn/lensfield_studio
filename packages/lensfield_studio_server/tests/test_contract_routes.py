"""Contract-shaped requests and responses at the API boundary."""

import unittest
from datetime import datetime
from unittest.mock import AsyncMock, Mock, patch

from fastapi import FastAPI
from fastapi.testclient import TestClient

from app.infrastructure.dependencies import get_mysql_session
from app.routers import data_management, signals, watchlists


class ContractRouteTests(unittest.TestCase):
    def setUp(self):
        self.app = FastAPI()
        self.app.include_router(data_management.router)
        self.app.include_router(signals.router)
        self.app.include_router(watchlists.router)
        self.app.dependency_overrides[get_mysql_session] = lambda: object()
        self.client = TestClient(self.app)

    def tearDown(self):
        self.client.close()

    def test_batch_sync_uses_distinct_exchange_and_contract(self):
        async def sync(exchange, contract, length, request, session):
            return {"exchange": exchange, "contract": contract, "processed": length}

        with patch.object(data_management, "_sync_one", side_effect=sync):
            response = self.client.post("/market-data/sync-batch", json={
                "contracts": [{"exchange": "DCE", "contract": "a2701"},
                              {"exchange": "CZCE", "contract": "a2701"}],
                "data_length": 200,
            })
        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.json()["processed_contracts"], [
            {"exchange": "DCE", "contract": "a2701", "processed": 200},
            {"exchange": "CZCE", "contract": "a2701", "processed": 200},
        ])
        self.assertEqual(self.client.post("/market-data/sync-batch", json={"symbols": ["DCE.a2701"]}).status_code, 422)

    def test_scanner_includes_name_and_distinguishes_exchange(self):
        refs = [{"exchange": "DCE", "contract": "a2701"}, {"exchange": "CZCE", "contract": "a2701"}]
        instruments = [{**refs[0], "contractName": "大商所合约"}, {**refs[1], "contractName": "郑商所合约"}]
        with patch.object(signals, "get_watchlist_symbols", new_callable=AsyncMock, return_value=refs), \
             patch.object(signals, "list_instruments", new_callable=AsyncMock, return_value=instruments), \
             patch.object(signals, "get_aggregation_klines", new_callable=AsyncMock, return_value=[]):
            response = self.client.post("/signals/scan", json={"watchlist_id": 1})
        self.assertEqual(response.status_code, 200)
        self.assertEqual([(r["exchange"], r["contract"], r["contractName"]) for r in response.json()["results"]],
                         [("DCE", "a2701", "大商所合约"), ("CZCE", "a2701", "郑商所合约")])

    def test_watchlist_rejects_old_symbol_request(self):
        response = self.client.post("/watchlists/1/items", json={"symbol": "DCE.a2701"})
        self.assertEqual(response.status_code, 422)

    def test_contract_list_includes_missing_instrument(self):
        rows = [
            {"exchange": "DCE", "contract": "a2701", "count": 2, "first": datetime(2026, 1, 1), "last": datetime(2026, 1, 2), "realtime_enabled": True},
            {"exchange": "CZCE", "contract": "a2701", "count": 1, "first": datetime(2026, 1, 1), "last": datetime(2026, 1, 1), "realtime_enabled": None},
        ]
        with patch.object(data_management, "list_contracts", new_callable=AsyncMock, return_value=rows):
            response = self.client.get("/market-data/contracts")
        self.assertEqual(response.status_code, 200)
        self.assertEqual([row["realtime_enabled"] for row in response.json()], [True, None])

    def test_realtime_setting_updates_existing_instrument(self):
        session = Mock()
        result = Mock()
        result.scalar_one_or_none.return_value = "DCE"
        session.execute = AsyncMock(return_value=result)
        session.commit = AsyncMock()
        self.app.state.realtime = Mock()
        self.app.state.realtime.set_realtime_enabled = AsyncMock()
        self.app.dependency_overrides[get_mysql_session] = lambda: session
        response = self.client.patch("/market-data/contracts/DCE/a2701/realtime", json={"enabled": True})
        self.assertEqual(response.json(), {"exchange": "DCE", "contract": "a2701", "realtime_enabled": True})
        session.commit.assert_awaited_once()
        self.app.state.realtime.set_realtime_enabled.assert_awaited_once_with("DCE.a2701", True)
        result.scalar_one_or_none.return_value = None
        response = self.client.patch("/market-data/contracts/DCE/missing/realtime", json={"enabled": False})
        self.assertEqual(response.status_code, 404)


if __name__ == "__main__":
    unittest.main()
