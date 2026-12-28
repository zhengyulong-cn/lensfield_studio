import unittest
from contextlib import asynccontextmanager
from datetime import datetime, timedelta
from decimal import Decimal
from types import SimpleNamespace
from unittest.mock import AsyncMock, patch

from fastapi import FastAPI
from fastapi.testclient import TestClient
from sqlalchemy import create_engine, insert

from app.infrastructure.alert_repository import logs, rules
from app.infrastructure.dependencies import get_mysql_session
from app.infrastructure.kline_repository import BEIJING
from app.routers.alerts import router
from app.services.alert_signals import SignalWindow, channel_cross, trading_day
from app.services.alerts import AlertService
from app.services.data_provider.data_models import KlineData


def bar(time, opening, close):
    return KlineData(time, Decimal(opening), Decimal(close), Decimal(max(opening, close)),
                     Decimal(min(opening, close)), Decimal(1), Decimal(1))


class SignalTests(unittest.TestCase):
    def test_channel_boundaries_and_jumps(self):
        for previous, current, enter, leave in [
            (None, 105, False, False), (99, 100, True, False),
            (111, 110, True, False), (100, 99, False, True),
            (110, 111, False, True), (99, 111, True, True),
            (111, 99, True, True), (105, 106, False, False),
        ]:
            self.assertEqual(channel_cross(previous, current, 100, 110, "channel_enter"), enter)
            self.assertEqual(channel_cross(previous, current, 100, 110, "channel_exit"), leave)

    def test_crosses_and_shadows(self):
        end = datetime(2026, 12, 21, 10, tzinfo=BEIJING)
        rows = [bar(end - timedelta(minutes=5 * index), 100, 100) for index in range(149, 0, -1)]
        window = SignalWindow(rows, end, 300)
        up = window.evaluate(dict(open=100, high=103, low=99, close=103))
        down = window.evaluate(dict(open=100, high=101, low=97, close=97))
        self.assertEqual(set(up), {"bullish", "ema_up", "macd_up"})
        self.assertEqual(up["bullish"], "阳包阴、滞跌")
        self.assertEqual(set(down), {"bearish", "ema_down", "macd_down"})
        self.assertEqual(down["bearish"], "阴包阳、滞涨")
        self.assertEqual(SignalWindow(rows[1:], end, 300).evaluate(
            dict(open=100, high=103, low=99, close=103))["bullish"], "阳包阴")

    def test_night_session_day(self):
        for time in ("2026-12-18T21:00", "2026-12-19T00:30", "2026-12-21T15:00"):
            self.assertEqual(str(trading_day(datetime.fromisoformat(time))), "2026-12-21")


class AlertTests(unittest.TestCase):
    def setUp(self):
        engine = create_engine("sqlite://", connect_args={"check_same_thread": False})
        self.addCleanup(engine.dispose)
        connection = self.enterContext(engine.connect())
        rules.create(connection)
        logs.create(connection)
        connection.commit()
        self.clock = self.enterContext(patch("app.infrastructure.alert_repository.now",
                                            return_value=datetime(2026, 12, 18, 9)))
        self.history = self.enterContext(patch("app.services.alerts.get_aggregation_klines", return_value=[]))

        @asynccontextmanager
        async def sessions():
            try:
                yield SimpleNamespace(execute=AsyncMock(side_effect=connection.execute),
                                      scalar=AsyncMock(side_effect=connection.scalar),
                                      commit=AsyncMock(side_effect=connection.commit))
            finally:
                connection.rollback()

        async def dependency():
            async with sessions() as session:
                yield session

        self.symbol = "DCE.jm2705"
        market = SimpleNamespace(symbols={self.symbol}, listeners={}, session_factory=sessions,
                                 bars={self.symbol: {"close": 100}}, generation={})
        app = FastAPI()
        app.include_router(router)
        app.dependency_overrides[get_mysql_session] = dependency
        app.state.realtime = market
        self.service = app.state.alerts = AlertService(market)
        self.client = self.enterContext(TestClient(app))

    def body(self, settings):
        settings = dict(settings)
        config = settings.pop("config", {})
        for field in ("period", "direction", "price", "cost", "lower_price", "upper_price"):
            if field in settings:
                name = "stop_price" if field == "price" and settings.get("kind") == "position" else field
                config[name] = settings.pop(field)
        return {"exchange": "DCE", "contract": "jm2705", **settings, "config": config}

    def create(self, **settings):
        return self.client.post("/alerts", json=self.body(settings))

    def edit(self, rule_id, **settings):
        return self.client.put(f"/alerts/{rule_id}", json=self.body(settings))

    def test_log_trade_day_filter_includes_weekend_and_paginates(self):
        async def seed():
            async with self.client.app.state.realtime.session_factory() as session:
                for index, timestamp in enumerate((
                    "2026-12-18T20:59:59", "2026-12-18T21:00:00",
                    "2026-12-19T12:00:00", "2026-12-20T12:00:00",
                    "2026-12-21T20:59:59", "2026-12-21T21:00:00",
                )):
                    await session.execute(insert(logs).values(
                        rule_id=index + 1, exchange="DCE", contract="jm2705",
                        kind="price_up", condition="price_up", bucket=str(index),
                        price=100, reason="test", time=datetime.fromisoformat(timestamp),
                    ))
                await session.commit()
        import asyncio
        asyncio.run(seed())
        response = self.client.get("/alerts/logs", params={"trade_day": "2026-12-21"})
        self.assertEqual(response.status_code, 200)
        items = response.json()
        self.assertEqual([item["rule_id"] for item in items], [5, 4, 3, 2])
        page = self.client.get("/alerts/logs", params={"trade_day": "2026-12-21", "before": items[1]["id"]})
        self.assertEqual([item["rule_id"] for item in page.json()], [3, 2])
        self.assertEqual(len(self.client.get("/alerts/logs").json()), 6)
        self.assertEqual(self.client.get("/alerts/logs", params={"trade_day": "2026-12-20"}).status_code, 422)

    def test_channel_configuration_and_reset(self):
        self.assertEqual(self.create(kind="channel_enter", lower_price=110, upper_price=100).status_code, 422)
        self.assertEqual(self.create(kind="channel_enter", lower_price=100, upper_price=100).status_code, 422)
        self.assertEqual(self.create(kind="channel_enter", config={"lower_price":"100", "upper_price":"110", "period":300}).status_code, 422)
        self.assertEqual(self.create(kind="channel_enter", lower_price=100, upper_price=110, frequency="bar").status_code, 201)
        self.assertEqual(self.create(kind="channel_exit", lower_price=100, upper_price=110, frequency="bar").status_code, 201)
        self.tick(99, "2026-12-18T09:01")
        self.assertEqual(self.history_rows(), [])
        self.tick(111, "2026-12-18T09:02")
        self.assertEqual(len(self.history_rows()), 2)
        self.tick(99, "2026-12-18T09:03")
        self.assertEqual(len(self.history_rows()), 2)
        self.clock.return_value = datetime(2026, 12, 18, 9, 4)
        self.assertEqual(self.edit(1, kind="channel_enter", lower_price=100, upper_price=110, frequency="bar").status_code, 200)
        self.tick(99, "2026-12-18T09:04")
        self.tick(100, "2026-12-18T09:04")
        self.assertEqual(len(self.history_rows()), 3)
        rule = self.client.get("/alerts").json()[1]
        self.assertEqual(rule["config"], {"lower_price": "100.00", "upper_price": "110.00"})
        self.assertEqual(rule["created_at"], "2026-12-18T09:00:00")
        self.assertEqual(rule["reset_at"], "2026-12-18T09:04:00")

    def test_channel_reinitializes_after_gap(self):
        self.create(kind="channel_enter", lower_price=100, upper_price=110, frequency="bar")
        self.tick(99, "2026-12-18T09:01")
        self.client.portal.call(self.service.process, {"type":"status", "symbol":self.symbol, "status":"gap"})
        self.tick(105, "2026-12-18T09:02")
        self.assertEqual(self.history_rows(), [])
        self.tick(111, "2026-12-18T09:06")
        self.tick(110, "2026-12-18T09:07")
        self.assertEqual(len(self.history_rows()), 1)

    def test_edit_rearms_once_keeps_logs_and_rejects_old_signal(self):
        self.create(kind="price_up", price=105)
        old = self.service.rules[self.symbol][0]
        self.tick(105, "2026-12-18T09:01")
        first, = self.history_rows()
        self.clock.return_value = datetime(2026, 12, 18, 9, 2)
        result = self.edit(1, kind="price_up", price=110, days=7)
        self.assertEqual(result.json(), {"id": 1})
        rule, = self.client.get("/alerts").json()
        self.assertEqual(rule["expires_at"], "2026-12-25T09:02:00")
        self.assertFalse(rule["triggered"])
        self.client.portal.call(self.service.fire, old, "price", None, 105, "stale", self.clock.return_value)
        self.tick(106, "2026-12-18T09:03")
        self.assertEqual(self.history_rows(), [first])
        self.tick(110, "2026-12-18T09:04")
        latest, previous = self.history_rows()
        self.assertEqual(previous, first)
        self.assertEqual(latest["rule_id"], first["rule_id"])
        self.assertEqual(latest["price"], 110)
        self.assertTrue(self.client.get("/alerts").json()[0]["triggered"])

    def test_edit_resets_only_selected_rule_in_current_bucket(self):
        self.create(kind="position", direction="long", cost=100, price=95)
        self.create(kind="price_down", price=95, frequency="daily")
        self.tick(94, "2026-12-18T09:01")
        self.clock.return_value = datetime(2026, 12, 18, 9, 2)
        self.edit(1, kind="position", direction="long", cost=103, price=96)
        self.tick(100, "2026-12-18T09:02")
        self.tick(93, "2026-12-18T09:03")
        rows = self.history_rows()
        self.assertEqual(len(rows), 3)
        self.assertIn("103.00", rows[0]["reason"])
        self.assertIn("96.00", rows[0]["reason"])
        self.edit(2, kind="price_down", price=95, frequency="daily")
        self.service.seen.clear()
        self.tick(100, "2026-12-18T09:03")
        self.tick(94, "2026-12-18T09:04")
        self.assertEqual([row["rule_id"] for row in self.history_rows()[:2]], [2, 1])
        self.assertEqual(len(self.history_rows()), 4)

    def test_edit_expired_rule_and_change_contract(self):
        self.create(kind="macd_up", period=300, days=1)
        self.clock.return_value = datetime(2026, 12, 20, 9)
        self.client.portal.call(self.service.refresh)
        self.assertFalse(self.service.rules)
        self.assertEqual(self.edit(1, kind="price_up", price=120, contract="jm2709").status_code, 422)
        self.service.market.symbols.add("DCE.jm2709")
        self.service.market.bars["DCE.jm2709"] = {"close": 115}
        self.assertEqual(self.edit(1, kind="price_up", price=120, contract="jm2709").status_code, 200)
        self.assertEqual(set(self.service.market.listeners), {"DCE.jm2709"})
        rule, = self.client.get("/alerts").json()
        self.assertEqual(rule["config"], {"price": "120.00"})
        self.assertEqual(rule["expires_at"], "2026-12-23T09:00:00")
        self.assertEqual(self.edit(1, kind="position", direction="long", price=95, cost=100).status_code, 422)
        self.assertEqual(self.edit(999, kind="ema_down", period=900).status_code, 404)

    def tick(self, price, time):
        self.client.portal.call(self.service.process, dict(
            type="tick", symbol=self.symbol, time=time + "+08:00", last_price=price))

    def history_rows(self):
        return self.client.get("/alerts/logs").json()

    def switch(self, rule_id, enabled):
        return self.client.patch(f"/alerts/{rule_id}/enabled", json={"enabled": enabled})

    def test_pause_blocks_pending_signals_and_survives_refresh_and_edit(self):
        self.create(kind="position", direction="long", cost=100, price=95)
        self.create(kind="price_down", price=95)
        old = next(rule for rule in self.service.rules[self.symbol] if rule["id"] == 1)
        self.assertTrue(old["enabled"])
        self.assertEqual(self.switch(1, False).status_code, 204)
        self.client.portal.call(self.service.fire, old, "price", self.clock.return_value, 94,
                                "delayed stop", self.clock.return_value)
        self.tick(94, "2026-12-18T09:01")
        self.assertEqual([row["rule_id"] for row in self.history_rows()], [2])
        self.assertNotIn(self.symbol, self.service.market.listeners)
        self.assertEqual(self.edit(1, kind="position", direction="long", cost=101, price=97).status_code, 200)
        self.client.portal.call(self.service.refresh)
        self.assertFalse(self.service.rules)
        self.assertFalse(self.client.get("/alerts").json()[1]["enabled"])
        self.assertEqual(self.switch(1, True).status_code, 204)
        self.tick(97, "2026-12-18T09:02")
        self.assertEqual([row["rule_id"] for row in self.history_rows()], [1, 2])
        self.assertEqual(self.switch(2, True).status_code, 409)

    def test_resume_preserves_expiry_and_daily_limit(self):
        self.create(kind="price_up", price=105, frequency="daily", days=3)
        self.tick(106, "2026-12-18T09:01")
        self.assertEqual(self.switch(1, False).status_code, 204)
        self.clock.return_value = datetime(2026, 12, 18, 10)
        self.assertEqual(self.switch(1, True).status_code, 204)
        self.tick(106, "2026-12-18T10:01")
        self.assertEqual(len(self.history_rows()), 1)
        self.tick(100, "2026-12-18T21:01")
        self.tick(106, "2026-12-18T21:02")
        self.assertEqual(len(self.history_rows()), 2)
        self.assertEqual(self.switch(1, False).status_code, 204)
        self.clock.return_value = datetime(2026, 12, 21, 9)
        self.assertEqual(self.switch(1, True).status_code, 409)
        self.assertEqual(self.switch(999, False).status_code, 404)
        self.assertEqual(self.switch(1, "false").status_code, 422)

    def test_one_shot_and_reconnect(self):
        self.assertEqual(self.create(kind="price_up", price=105, period=300).status_code, 422)
        self.assertEqual(self.create(kind="ema_up").status_code, 422)
        self.assertEqual(self.create(kind="price_up", price=105).status_code, 201)
        self.assertEqual(self.create(kind="price_cross", price=105).status_code, 201)
        self.assertEqual(len(self.service.market.listeners[self.symbol]), 1)
        with self.client.websocket_connect("/alerts/stream") as socket:
            self.assertEqual(socket.receive_json(), {"cursor":0})
            self.tick(105, "2026-12-18T09:05")
            self.assertEqual([socket.receive_json()["id"] for _ in range(2)], [1, 2])
        self.assertNotIn(self.symbol, self.service.market.listeners)
        with self.client.websocket_connect("/alerts/stream?after=1") as socket:
            self.assertEqual(socket.receive_json(), {"cursor":1})
            self.assertEqual(socket.receive_json()["id"], 2)
        saved = self.client.get("/alerts").json()
        self.assertTrue(all(rule["triggered"] and rule["days"] == 3 for rule in saved))
        self.assertEqual(self.client.delete("/alerts/1").status_code, 204)
        self.assertEqual(len(self.history_rows()), 2)

    def test_price_frequency_after_restart_and_expiry(self):
        for frequency in ("bar", "daily"):
            self.create(kind="price_down", price=95, frequency=frequency, days=7)
        for time in ["2026-12-18T21:01", "2026-12-18T21:02", "2026-12-21T10:00", "2026-12-21T21:00"]:
            self.clock.return_value = datetime.fromisoformat(time)
            self.service.seen.clear()
            self.tick(100, time)
            self.tick(94, time)
            self.tick(91, time)
        self.assertEqual(len(self.history_rows()), 5)
        self.clock.return_value = datetime(2026, 12, 25, 9)
        self.tick(100, "2026-12-25T09:00")
        self.tick(94, "2026-12-25T09:00")
        self.assertEqual(len(self.history_rows()), 5)

    def test_delayed_ticks_do_not_trigger_new_rules(self):
        self.create(kind="price_down", price=95)
        self.tick(94, "2026-12-18T08:59")
        self.assertEqual(self.history_rows(), [])
        self.tick(100, "2026-12-18T09:01")
        self.tick(95, "2026-12-18T09:02")
        self.assertEqual(len(self.history_rows()), 1)

    def test_position_independent_timeframes(self):
        for side in ["long", "short"]:
            self.assertEqual(self.create(kind="position",direction=side,price=95,cost=100).status_code,201)
        self.tick(94, "2026-12-18T09:31")
        start = datetime(2026,12,18,9,tzinfo=BEIJING)
        self.history.return_value = [bar(start+timedelta(minutes=5*index),100,101) for index in range(1,7)]
        for minute in (35,35,40):
            event = dict(type="kline", symbol=self.symbol, data=dict(
                date_time=(start+timedelta(minutes=minute)).isoformat(),open=101,high=102,low=93,close=94))
            self.client.portal.call(self.service.process,event)
            if minute == 35:
                self.assertEqual(len(self.history_rows()),3)
        self.assertEqual(self.history.await_count, 2)
        self.assertEqual({row["condition"] for row in self.history_rows()}, {"price","300","1800"})
        self.assertTrue(all("多单" in row["reason"] for row in self.history_rows()))
