import unittest
import asyncio
from contextlib import asynccontextmanager
from unittest.mock import AsyncMock, patch

from fastapi import FastAPI
from fastapi.testclient import TestClient

from app.routers.drawings import router
from app.infrastructure import drawing_repository


class DrawingSocketTests(unittest.TestCase):
    def setUp(self):
        @asynccontextmanager
        async def sessions():
            yield object()

        self.app = FastAPI()
        self.app.include_router(router)
        self.app.state.mysql_session_factory = sessions
        self.symbol = '["DCE","jm2705"]'

    def test_load_save_and_clear_acknowledge_after_storage(self):
        drawing = {"id": "one", "symbol": self.symbol, "tool": "segment"}
        with patch("app.routers.drawings.drawing_repository.load", new_callable=AsyncMock, return_value=[drawing]) as load, patch(
            "app.routers.drawings.drawing_repository.save", new_callable=AsyncMock
        ) as save, TestClient(self.app) as client, client.websocket_connect("/drawings/stream") as socket:
            socket.send_json({"type": "load", "requestId": "1", "symbol": self.symbol})
            self.assertEqual(socket.receive_json(), {"type": "load", "requestId": "1", "symbol": self.symbol, "drawings": [drawing]})
            load.assert_awaited_once()
            for request_id, drawings in (("2", [drawing]), ("3", [])):
                socket.send_json({"type": "save", "requestId": request_id, "symbol": self.symbol, "drawings": drawings})
                self.assertEqual(socket.receive_json(), {"type": "save", "requestId": request_id, "symbol": self.symbol})
                self.assertEqual(save.await_args.args[1:], ("DCE", "jm2705", drawings))

    def test_invalid_and_failed_operations_do_not_acknowledge(self):
        with patch("app.routers.drawings.drawing_repository.save", new_callable=AsyncMock, side_effect=RuntimeError("db")) as save, TestClient(self.app) as client, client.websocket_connect("/drawings/stream") as socket:
            socket.send_json({"type": "save", "requestId": "1", "symbol": self.symbol, "drawings": [{"id": "one", "symbol": "other"}]})
            self.assertEqual(socket.receive_json()["type"], "error")
            save.assert_not_awaited()
            socket.send_json({"type": "save", "requestId": "2", "symbol": self.symbol, "drawings": []})
            self.assertEqual(socket.receive_json()["type"], "error")
            save.assert_awaited_once()
            socket.send_json({"type": "load", "requestId": "3", "symbol": "bad"})
            self.assertEqual(socket.receive_json()["type"], "error")


class DrawingRepositoryTests(unittest.TestCase):
    def test_save_upserts_json_and_commits(self):
        session = type("Session", (), {})()
        session.execute = AsyncMock()
        session.commit = AsyncMock()
        data = [{"id": "one", "points": [{"time": 123, "price": 9.5}]}]
        asyncio.run(drawing_repository.save(session, "DCE", "jm2705", data))
        statement = session.execute.await_args.args[0]
        self.assertEqual(statement.table.name, "chart_drawings")
        self.assertEqual(statement.compile().params["data"], data)
        self.assertIn("ON DUPLICATE KEY UPDATE", str(statement.compile()))
        session.commit.assert_awaited_once()


if __name__ == "__main__":
    unittest.main()
