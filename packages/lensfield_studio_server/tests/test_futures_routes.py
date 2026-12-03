import unittest
from unittest.mock import AsyncMock, patch

from fastapi import FastAPI
from fastapi.testclient import TestClient

from app.infrastructure.dependencies import get_mysql_session
from app.routers.futures import router


class FuturesRouteTests(unittest.TestCase):
    def test_five_minute_query_uses_database_repository(self):
        app = FastAPI()
        app.include_router(router)
        session = object()
        app.dependency_overrides[get_mysql_session] = lambda: session
        with patch("app.routers.futures.get_stored_klines", new_callable=AsyncMock, return_value=[]) as fetch:
            with TestClient(app) as client:
                response = client.get("/futures/klines", params={"symbol": "DCE.jm2701", "interval_seconds": 300, "data_length": 200})
                self.assertEqual(response.status_code, 200)
                self.assertEqual(response.json(), [])
                fetch.assert_awaited_once_with(session, "DCE.jm2701", 200)
                self.assertEqual(client.get("/futures/klines", params={"symbol": "DCE.jm2701", "interval_seconds": 600}).status_code, 400)


if __name__ == "__main__":
    unittest.main()
