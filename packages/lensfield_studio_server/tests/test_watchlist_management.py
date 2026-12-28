import unittest
from unittest.mock import AsyncMock

from fastapi import FastAPI
from fastapi.testclient import TestClient
from sqlalchemy import create_engine, select

from app.infrastructure.dependencies import get_mysql_session
from app.infrastructure.watchlist_repository import watchlists
from app.routers.watchlists import router


class WatchlistManagementTests(unittest.TestCase):
    def setUp(self):
        engine = create_engine("sqlite://", connect_args={"check_same_thread": False})
        self.addCleanup(engine.dispose)
        self.connection = self.enterContext(engine.connect())
        watchlists.create(self.connection)
        self.a = {"exchange": "DCE", "contract": "jm2705"}
        self.b = {"exchange": "CZCE", "contract": "FG701"}
        self.connection.execute(watchlists.insert(), [
            {"id": 1, "name": "A", "contracts": [self.a, self.b]},
            {"id": 2, "name": "B", "contracts": []},
        ])
        self.connection.commit()
        session = type("Session", (), {})()
        session.execute = AsyncMock(side_effect=self.connection.execute)
        session.commit = AsyncMock(side_effect=self.connection.commit)
        app = FastAPI()
        app.include_router(router)
        app.dependency_overrides[get_mysql_session] = lambda: session
        self.client = self.enterContext(TestClient(app))

    def test_batch_updates_lists_together_and_checks_conflicts(self):
        changes = {"lists": [
            {"id": 1, "original": [self.a, self.b], "contracts": [self.b]},
            {"id": 2, "original": [], "contracts": [self.a, self.b]},
        ]}
        response = self.client.put("/watchlists/contracts", json=changes)
        self.assertEqual(response.status_code, 200)
        rows = self.connection.execute(select(watchlists).order_by(watchlists.c.id)).mappings().all()
        self.assertEqual([row["contracts"] for row in rows], [[self.b], [self.a, self.b]])
        self.assertEqual(self.client.put("/watchlists/contracts", json=changes).status_code, 409)
        rows = self.connection.execute(select(watchlists).order_by(watchlists.c.id)).mappings().all()
        self.assertEqual([row["contracts"] for row in rows], [[self.b], [self.a, self.b]])

    def test_rejects_duplicate_contracts_and_missing_lists(self):
        response = self.client.put("/watchlists/contracts", json={"lists": [
            {"id": 1, "original": [self.a, self.b], "contracts": [self.a, self.a]},
        ]})
        self.assertEqual(response.status_code, 422)
        response = self.client.put("/watchlists/contracts", json={"lists": [
            {"id": 1, "original": [self.a, self.b], "contracts": []},
            {"id": 3, "original": [], "contracts": [self.a]},
        ]})
        self.assertEqual(response.status_code, 409)
        row = self.connection.execute(select(watchlists).where(watchlists.c.id == 1)).mappings().one()
        self.assertEqual(row["contracts"], [self.a, self.b])


if __name__ == "__main__":
    unittest.main()
