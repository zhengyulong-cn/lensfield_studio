import unittest
from datetime import datetime
from pathlib import Path
from tempfile import TemporaryDirectory
from io import BytesIO
from zipfile import ZipFile
from xml.etree import ElementTree
from unittest.mock import AsyncMock, Mock, patch

from fastapi import FastAPI
from fastapi.testclient import TestClient
from PIL import Image
from sqlalchemy import create_engine, inspect, select

from app.infrastructure.dependencies import get_mysql_session
from app.infrastructure.mysql import create_tables, remove_legacy_account_credentials
from app.infrastructure.trade_repository import review_journals as journals, trade_accounts
from app.infrastructure.future_instrument_repository import future_instruments
from app.infrastructure.kline_repository import klines
from app.infrastructure.watchlist_repository import watchlists
from app.middlewares.exceptions import register_exception_handlers
from app.routers import accounts as account_routes, trade_records as record_routes, uploads as upload_routes
from app.routers import review_journals


def image():
    stream = BytesIO()
    Image.new("RGB", (8, 8)).save(stream, "PNG")
    return ("files", ("截图.png", stream.getvalue(), "image/png"))


class JournalTests(unittest.TestCase):
    def setUp(self):
        storage = self.enterContext(TemporaryDirectory())
        self.storage = Path(storage)
        self.enterContext(patch("app.routers.uploads.STORAGE_ROOT", self.storage))
        engine = create_engine("sqlite://", connect_args={"check_same_thread": False})
        self.addCleanup(engine.dispose)
        self.db = engine.connect()
        self.addCleanup(self.db.close)
        self.db.exec_driver_sql("PRAGMA foreign_keys=ON")
        create_tables(self.db)
        self.db.commit()
        app = FastAPI()
        register_exception_handlers(app)
        for routes in (account_routes, record_routes, upload_routes, review_journals):
            app.include_router(routes.router)
        session = Mock()
        session.bind = None
        session.execute = AsyncMock(side_effect=self.db.execute)
        session.scalar = AsyncMock(side_effect=self.db.scalar)
        session.commit = AsyncMock(side_effect=self.db.commit)
        session.rollback = AsyncMock(side_effect=self.db.rollback)
        app.dependency_overrides[get_mysql_session] = lambda: session
        self.client = self.enterContext(TestClient(app))
        self.account = {"name": "主账户"}
        self.trade = {
            "contract": "jm2705", "lots": 2, "direction": "long", "open_price": 1250.12,
            "open_time": "2026-01-02T01:05:03Z", "fee": 1.25, "open_reason": "开仓依据",
        }
        self.path = "/accounts/1/trade-records"

    def test_daily_journal_references_trades_across_accounts(self):
        path = "/review-journals/2026-01-02"
        self.assertEqual(self.client.get(path).json()["trades"], [])
        self.assertEqual(self.client.get("/review-journals").json(), [])
        self.client.post("/accounts", json=self.account)
        self.client.post("/accounts", json={**self.account, "name": "第二账户"})
        self.client.post(self.path, json={**self.trade, "tags": ["扛单"]})
        second = "/accounts/2/trade-records"
        self.client.post(second, json=self.trade)
        files = self.client.post("/uploads", data={"prefix": "review-journals"}, files=[image()]).json()
        body = {
            "trade_ids": [2, 1], "missed": [{"images": files, "description": "错过回调"}],
            "restrained": [{"description": "没有追涨"}], "discipline": "遵守止损", "conclusion": "继续保持",
        }
        saved = self.client.put(path, json=body)
        self.assertEqual(saved.status_code, 200, saved.text)
        self.assertEqual([name for name in inspect(self.db).get_table_names() if name.startswith("review_journal")],
                         ["review_journals"])
        stored_ids = select(journals.c.trade_ids)
        self.assertEqual(self.db.scalar(stored_ids), [2, 1])
        self.assertEqual([t["account_name"] for t in saved.json()["trades"]], ["第二账户", "主账户"])
        self.assertEqual(saved.json()["trades"][1]["tags"], ["扛单"])
        self.assertEqual(self.client.get(path).json(), saved.json())
        self.assertEqual(self.client.get("/review-journals").json(), ["2026-01-02"])
        self.assertEqual(self.client.get("/review-journals/2026-01-03").json()["missed"], [])
        for invalid in ({"trade_ids": [1, 1]}, {"trade_ids": [1, 999]}, {"trades": [self.trade]},
                        {"missed": [{"images": [{**files[0], "prefix": "trade-records"}]}]}):
            self.assertEqual(self.client.put(path, json={**body, **invalid}).status_code, 422)
        self.assertEqual(self.client.get(path).json(), saved.json())
        self.client.put(self.path + "/1", json={**self.trade, "reflection": "重新复盘"})
        self.assertEqual(self.client.get(path).json()["trades"][1]["reflection"], "重新复盘")
        self.client.delete(second + "/2")
        remaining = self.client.get(path).json()
        ids = [trade["id"] for trade in remaining["trades"]]
        self.assertEqual(ids, [1])
        self.assertEqual(self.db.scalar(stored_ids), [2, 1])
        self.assertEqual(self.client.put(path, json={**body, "trade_ids": ids}).json(), remaining)
        self.assertEqual(self.db.scalar(stored_ids), [1])
        self.assertEqual(self.client.put(path, json={"trade_ids": [], "conclusion": "更新"}).status_code, 200)
        self.assertEqual(self.db.scalar(stored_ids), [])
        self.assertEqual(self.client.get(path).json()["missed"], [])
        self.assertEqual(len(self.client.get(self.path).json()), 1)

    def test_records_reference_trading_accounts(self):
        self.client.post("/accounts", json=self.account)
        create_tables(self.db)
        schema = inspect(self.db)
        self.assertNotIn("accounts", schema.get_table_names())
        self.assertEqual(self.db.scalar(select(trade_accounts.c.name)), "主账户")
        foreign_key, = schema.get_foreign_keys("trade_records")
        self.assertEqual(foreign_key["constrained_columns"], ["account_id"])
        self.assertEqual(foreign_key["referred_table"], "trade_accounts")
        self.assertEqual(foreign_key["referred_columns"], ["id"])

    def test_export_scoped_records_with_all_fields_and_file_names(self):
        self.client.post('/accounts', json=self.account)
        self.client.post('/accounts', json={**self.account, 'account': '0002'})
        files = self.client.post('/uploads', data={'prefix': 'trade-records'}, files=[image()]).json()
        first = self.client.post(self.path, json={
            **self.trade, 'open_reason': '=1+1', 'close_reason': '计划退出', 'reflection': '等待信号',
            'close_time': '2026-01-02T10:30:00', 'close_price': 1260.50, 'profit': 123.45,
            'tags': ['扛单', '错误开仓结构'], 'screenshots': files,
        }).json()
        second = self.client.post(self.path, json={**self.trade, 'contract': 'FG701'}).json()
        other = self.client.post('/accounts/2/trade-records', json=self.trade).json()
        response = self.client.post(self.path + '/export', json={'ids': [first['id']]})
        self.assertEqual(response.status_code, 200, response.text)
        self.assertIn('spreadsheetml', response.headers['content-type'])
        with ZipFile(BytesIO(response.content)) as archive:
            xml = ElementTree.fromstring(archive.read('xl/worksheets/sheet1.xml'))
        ns = {'x': 'http://schemas.openxmlformats.org/spreadsheetml/2006/main'}
        rows = xml.findall('.//x:sheetData/x:row', ns)
        self.assertEqual(len(rows), 2)
        self.assertEqual([cell.find('x:is/x:t', ns).text for cell in rows[0]], [
            '记录ID', '合约代码', '手数', '方向', '开仓时间', '开仓价格', '平仓时间',
            '平仓价格', '手续费', '操作盈亏', '标签', '开仓缘由', '平仓缘由', '操作反思', '开平仓截图',
        ])
        cells = {cell.attrib['r']: cell for cell in rows[1]}
        self.assertEqual(cells['B2'].find('x:is/x:t', ns).text, 'jm2705')
        self.assertEqual(cells['D2'].find('x:is/x:t', ns).text, '多')
        self.assertEqual(cells['F2'].find('x:v', ns).text, '1250.12')
        self.assertEqual(cells['F2'].attrib['s'], '3')
        self.assertEqual(cells['K2'].find('x:is/x:t', ns).text, '扛单、错误开仓结构')
        self.assertEqual(cells['L2'].find('x:is/x:t', ns).text, '=1+1')
        self.assertEqual(cells['L2'].attrib['t'], 'inlineStr')
        self.assertEqual(cells['O2'].find('x:is/x:t', ns).text, files[0]['id'])
        self.assertEqual(self.client.post(self.path + '/export', json={'ids': [other['id']]}).status_code, 404)
        self.assertEqual(self.client.post(self.path + '/export', json={'ids': []}).status_code, 422)
        empty_close = self.client.post(self.path + '/export', json={'ids': [second['id']]})
        with ZipFile(BytesIO(empty_close.content)) as archive:
            xml = ElementTree.fromstring(archive.read('xl/worksheets/sheet1.xml'))
        cells = {cell.attrib['r'] for cell in xml.findall('.//x:sheetData/x:row[@r="2"]/x:c', ns)}
        self.assertNotIn('G2', cells)
        self.assertNotIn('H2', cells)

    def test_import_excel_creates_new_ids_and_is_atomic_on_invalid_rows(self):
        self.client.post('/accounts', json=self.account)
        first = self.client.post(self.path, json={**self.trade, 'tags': ['扛单']}).json()
        exported = self.client.post(self.path + '/export', json={'ids': [first['id']]})
        response = self.client.post(self.path + '/import-excel', files={
            'file': ('records.xlsx', exported.content, 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'),
        })
        self.assertEqual(response.status_code, 201, response.text)
        self.assertEqual(response.json(), {'created': 1})
        records = self.client.get(self.path).json()
        self.assertEqual(len(records), 2)
        imported = next(row for row in records if row['id'] != first['id'])
        self.assertEqual(imported['contract'], first['contract'])
        self.assertEqual(imported['open_time'], first['open_time'])
        self.assertEqual(imported['open_price'], first['open_price'])
        self.assertEqual(imported['tags'], [])
        self.assertEqual(imported['screenshots'], [])

        from app.services.trade_export import build_trade_workbook
        row = {**self.trade, 'id': 999, 'account_id': 1, 'open_time': datetime(2026, 1, 2, 9),
               'close_time': None, 'close_price': None, 'profit': None, 'close_reason': '',
               'reflection': '', 'tags': [], 'screenshots': []}
        invalid = build_trade_workbook([row, {**row, 'lots': 0}])
        result = self.client.post(self.path + '/import-excel', files={'file': ('invalid.xlsx', invalid)})
        self.assertEqual(result.status_code, 422)
        self.assertIn('第 3 行', result.json()['message'])
        self.assertEqual(len(self.client.get(self.path).json()), 2)
        self.assertEqual(self.client.post(self.path + '/import-excel', files={'file': ('bad.xlsx', b'bad')}).status_code, 422)

    def test_account_only_requires_name(self):
        result = self.client.post("/accounts", json=self.account)
        self.assertEqual(result.status_code, 201)
        self.assertEqual(result.json(), {
            "id": 1, "name": "主账户", "capital": None,
            "volatility_ratio": None, "is_default": True,
        })
        self.assertEqual(self.client.post("/accounts", json={"name": "  "}).status_code, 422)
        self.assertEqual(self.client.put("/accounts/1", json={"name": "新名称"}).json()["name"], "新名称")
        self.assertEqual(self.client.delete("/accounts/1").status_code, 204)
        self.assertEqual(self.client.get("/accounts").json(), [])

    def test_legacy_account_migration_preserves_account_and_records(self):
        engine = create_engine('sqlite://')
        self.addCleanup(engine.dispose)
        with engine.begin() as connection:
            connection.exec_driver_sql('CREATE TABLE trade_accounts (id INTEGER PRIMARY KEY, name TEXT NOT NULL, account TEXT NOT NULL, password_encrypted BLOB NOT NULL, capital NUMERIC, volatility_ratio NUMERIC, is_default BOOLEAN)')
            connection.exec_driver_sql("INSERT INTO trade_accounts VALUES (1, '主账户', 'old-account', X'0102', 1000, 1, 1)")
            connection.exec_driver_sql('CREATE TABLE legacy_trades (id INTEGER PRIMARY KEY, account_id INTEGER REFERENCES trade_accounts(id))')
            connection.exec_driver_sql('INSERT INTO legacy_trades VALUES (7, 1)')
            remove_legacy_account_credentials(connection)
            remove_legacy_account_credentials(connection)
            self.assertEqual({c['name'] for c in inspect(connection).get_columns('trade_accounts')},
                             {'id', 'name', 'capital', 'volatility_ratio', 'is_default'})
            self.assertEqual(connection.exec_driver_sql('SELECT id, name, capital FROM trade_accounts').one(), (1, '主账户', 1000))
            self.assertEqual(connection.exec_driver_sql('SELECT id, account_id FROM legacy_trades').one(), (7, 1))

    def test_account_capital_and_volatility_settings(self):
        created = self.client.post("/accounts", json={
            **self.account, "capital": 1000000.25, "volatility_ratio": 1.5,
        })
        self.assertEqual(created.status_code, 201, created.text)
        self.assertEqual(created.json()["capital"], 1000000.25)
        self.assertEqual(created.json()["volatility_ratio"], 1.5)
        self.assertEqual(self.client.get("/accounts").json()[0], created.json())
        update = {"name": "主账户"}
        preserved = self.client.put("/accounts/1", json=update).json()
        self.assertEqual(preserved["capital"], 1000000.25)
        self.assertEqual(preserved["volatility_ratio"], 1.5)
        changed = self.client.put("/accounts/1", json={
            **update, "capital": None, "volatility_ratio": 0.5,
        }).json()
        self.assertIsNone(changed["capital"])
        self.assertEqual(changed["volatility_ratio"], 0.5)
        for invalid in ({"capital": 0}, {"capital": -1}, {"capital": 1.001},
                        {"volatility_ratio": 0}, {"volatility_ratio": 0.001}):
            with self.subTest(invalid=invalid):
                result = self.client.put("/accounts/1", json={**update, **invalid})
                self.assertEqual(result.status_code, 422, result.text)
        self.assertEqual(self.client.get("/accounts/1").json(), changed)

    def test_default_account_lifecycle(self):
        self.assertEqual(self.client.get("/accounts").json(), [])
        first = self.client.post("/accounts", json=self.account)
        second = self.client.post("/accounts", json={**self.account, "name": "第二账户"})
        third = self.client.post("/accounts", json={**self.account, "name": "第三账户"})
        self.assertTrue(first.json()["is_default"])
        self.assertFalse(second.json()["is_default"])
        self.assertFalse(third.json()["is_default"])
        self.assertEqual(self.client.put("/accounts/999/default").status_code, 404)
        self.assertTrue(self.client.put("/accounts/2/default").json()["is_default"])
        rows = self.client.get("/accounts").json()
        self.assertEqual([row["id"] for row in rows if row["is_default"]], [2])
        self.assertTrue(self.client.put("/accounts/2/default").json()["is_default"])
        self.assertEqual(self.client.delete("/accounts/2").status_code, 204)
        self.assertEqual([row["id"] for row in self.client.get("/accounts").json() if row["is_default"]], [1])
        self.assertEqual(self.client.delete("/accounts/1").status_code, 204)
        self.assertEqual([row["id"] for row in self.client.get("/accounts").json() if row["is_default"]], [3])
        self.assertEqual(self.client.delete("/accounts/3").status_code, 204)
        self.assertEqual(self.client.get("/accounts").json(), [])
        replacement = self.client.post("/accounts", json={**self.account, "name": "第四账户"})
        self.assertTrue(replacement.json()["is_default"])

    def test_default_account_delete_failure_preserves_default(self):
        self.client.post("/accounts", json=self.account)
        self.client.post("/accounts", json={**self.account, "name": "第二账户"})
        self.assertEqual(self.client.post(self.path, json=self.trade).status_code, 201)
        self.assertEqual(self.client.delete("/accounts/1").status_code, 409)
        self.assertEqual([row["id"] for row in self.client.get("/accounts").json() if row["is_default"]], [1])
        self.assertEqual(self.client.delete("/accounts/999").status_code, 404)

    def test_opening_lots_uses_latest_close_and_rounded_lots_across_watchlists(self):
        self.client.post("/accounts", json={**self.account, "capital": 1250, "volatility_ratio": 0.5})
        symbol = {"exchange": "DCE", "contract": "jm2705"}
        missing = {"exchange": "CZCE", "contract": "SA701"}
        self.db.execute(watchlists.insert(), [
            {"name": "列表一", "contracts": [symbol, missing]}, {"name": "列表二", "contracts": [symbol]},
        ])
        self.db.execute(future_instruments.insert().values(
            **symbol, contract_name="焦煤", price_tick=2, tick_value=10, active=True,
        ))
        for hour, price in [(9, 200), (10, 100)]:
            self.db.execute(klines.insert().values(
                **symbol, source="tqsdk", date_time=datetime(2026, 12, 15, hour),
                open=price, high=price, low=price, close=price, volume=1, hold=1,
            ))
        self.db.commit()
        response = self.client.get("/accounts/1/opening-lots")
        self.assertEqual(response.status_code, 200, response.text)
        unavailable, result = response.json()
        self.assertEqual(unavailable["contract"], "SA701")
        self.assertIsNone(unavailable["lots"])
        self.assertEqual((result["price"], result["lots"], result["tick_pnl"]), (100, 1.3, 13))
        self.assertEqual(self.client.get("/accounts/999/opening-lots").status_code, 404)

    def test_trade_isolation_and_image_lifetime(self):
        self.client.post("/accounts", json=self.account)
        self.client.post("/accounts", json={**self.account, "name": "第二账户"})
        response = self.client.post("/uploads", data={"prefix": "trade-records"}, files=[image(), image()])
        self.assertEqual(response.status_code, 201)
        files = response.json()
        self.assertEqual(len({item["id"] for item in files}), 2)
        self.assertTrue(all((self.storage / item["prefix"] / item["id"]).is_file() for item in files))
        payload = {**self.trade, "screenshots": files}
        result = self.client.post(self.path, json=payload)
        self.assertEqual(result.status_code, 201, result.text)
        row = self.client.get(self.path).json()[0]
        self.assertEqual(row["screenshots"], files)
        self.assertEqual(row["open_time"], "2026-01-02T09:05:03")
        self.assertEqual(row["open_price"], 1250.12)
        self.assertEqual(row["fee"], 1.25)
        self.assertIs(type(row["lots"]), int)
        self.assertIsNone(row["close_price"])
        self.assertEqual(self.client.delete("/accounts/1").status_code, 409)
        other = "/accounts/2/trade-records"
        self.assertEqual(self.client.get(other).json(), [])
        self.assertEqual(self.client.get(other + "/1").status_code, 404)
        self.assertEqual(self.client.put(other + "/1", json=self.trade).status_code, 404)
        self.assertEqual(self.client.delete(other + "/1").status_code, 404)
        self.assertEqual(self.client.post(other, json=payload).status_code, 201)
        edit = {**payload, "close_time": "2026-01-02T13:00:01", "close_price": 1240,
                "profit": -20.25, "close_reason": "平仓", "reflection": "复盘", "screenshots": files[1:]}
        response = self.client.put(self.path + "/1", json=edit)
        self.assertEqual(response.status_code, 200, response.text)
        detail = self.client.get(self.path + "/1").json()
        self.assertEqual(detail["reflection"], "复盘")
        self.assertEqual(detail["close_price"], 1240)
        self.assertEqual(detail["profit"], -20.25)
        url = lambda file: "/uploads/" + file["prefix"] + "/" + file["id"]
        self.assertEqual(self.client.get(url(files[0])).content, image()[1][1])
        self.assertEqual(self.client.get(url(files[1])).content, image()[1][1])
        self.assertEqual(self.client.delete(self.path + "/1").status_code, 204)
        self.assertEqual(self.client.get(url(files[1])).content, image()[1][1])
        self.assertEqual(self.client.delete("/accounts/1").status_code, 204)

    def test_bad_input_is_rejected_before_writes(self):
        bad = ("files", ("fake.jpg", b"not an image", "image/jpeg"))
        result = self.client.post("/uploads", data={"prefix": "trade-records"}, files=[bad])
        self.assertEqual(result.status_code, 201)
        self.client.post("/accounts", json=self.account)
        for patch_data in [
            {"lots": 0}, {"lots": 1.5}, {"lots": "2"}, {"direction": "invalid"},
            {"fee": -1}, {"open_price": 0}, {"open_price": "1250.12"}, {"profit": True},
            {"open_price": 1.001}, {"fee": 0.001}, {"profit": -1.001},
            {"close_time": "2026-01-02T13:00", "close_price": 1.001},
            {"close_price": 1200}, {"close_time": "2025-01-01T00:00", "close_price": 1},
            {"screenshots": [{"prefix":"trade-records", "id":"0" * 32 + ".png", "name":"x.png", "size":1}]},
            {"screenshots": result.json()}, {"screenshots": result.json() * 2},
        ]:
            with self.subTest(patch_data=patch_data):
                result = self.client.post(self.path, json={**self.trade, **patch_data})
                self.assertEqual(result.status_code, 422, result.text)
        self.assertEqual(self.client.get(self.path).json(), [])

    def test_trade_tags_create_update_and_batch(self):
        self.client.post("/accounts", json=self.account)
        result = self.client.post(self.path, json=self.trade)
        self.assertEqual(result.status_code, 201, result.text)
        self.assertEqual(result.json()["tags"], [])
        tags = ["扛单", "错误开仓结构", "情绪化开仓"]
        result = self.client.put(self.path + "/1", json={**self.trade, "tags": tags})
        self.assertEqual(result.status_code, 200, result.text)
        self.assertEqual(self.client.get(self.path).json()[0]["tags"], tags)
        result = self.client.post(self.path + "/batch", json={"records": [{**self.trade, "tags": ["扛单"]}]})
        self.assertEqual(result.status_code, 201, result.text)
        self.assertEqual(self.client.get(self.path).json()[0]["tags"], ["扛单"])
        self.assertEqual(self.client.put(self.path + "/1", json={**self.trade, "tags": ["扛单", "扛单"]}).status_code, 422)

    def test_batch_create_is_account_scoped_and_validates_before_writing(self):
        self.client.post("/accounts", json=self.account)
        batch = self.path + "/batch"
        valid = {**self.trade, "contract": "DCE.jm2705"}
        result = self.client.post(batch, json={"records": [valid, {**valid, "lots": 0}]})
        self.assertEqual(result.status_code, 422, result.text)
        self.assertEqual(self.client.get(self.path).json(), [])
        result = self.client.post(batch, json={"records": [valid, {**valid, "direction": "short"}]})
        self.assertEqual(result.status_code, 201, result.text)
        self.assertEqual(result.json(), {"created": 2})
        self.assertEqual(len(self.client.get(self.path).json()), 2)
        self.assertEqual(self.client.post("/accounts/999/trade-records/batch", json={"records": [valid]}).status_code, 404)
        self.assertEqual(self.client.post(batch, json={"records": []}).status_code, 422)

    def test_public_upload_prefix_and_download(self):
        self.assertNotIn("uploads", inspect(self.db).get_table_names())
        self.assertEqual(self.client.post("/uploads", files=[image()]).status_code, 422)
        self.assertEqual(self.client.post("/uploads", data={"prefix": "../escape"}, files=[image()]).status_code, 422)
        text_file = ("files", ("note.txt", b"hello", "text/plain"))
        result = self.client.post("/uploads", data={"prefix": "notes"}, files=[text_file])
        self.assertEqual(result.status_code, 201, result.text)
        file = result.json()[0]
        self.assertEqual((self.storage / "notes" / file["id"]).read_bytes(), b"hello")
        response = self.client.get("/uploads/notes/" + file["id"])
        self.assertEqual(response.content, b"hello")
        self.assertEqual(response.headers["content-type"], "application/octet-stream")
        self.assertTrue(response.headers["content-disposition"].startswith("attachment"))
        self.assertEqual(self.client.get("/uploads/notes/" + "0" * 32).status_code, 404)
        self.assertEqual(self.client.post("/uploads", data={"prefix": "notes"}, files=[image(), ("files", ("large.bin", b"x" * (8 * 1024 * 1024 + 1), "application/octet-stream"))]).status_code, 413)
        self.assertEqual(len(list((self.storage / "notes").iterdir())), 1)

    def test_calibrate_profit_selected_records_and_contract_matching(self):
        self.client.post("/accounts", json=self.account)
        self.client.post("/accounts", json={**self.account, "name": "第二账户"})
        for instrument in [
            {"exchange": "DCE", "contract": "jm2705", "price_tick": 0.5, "tick_value": 30},
            {"exchange": "DCE", "contract": "same", "price_tick": 1, "tick_value": 5},
            {"exchange": "SHFE", "contract": "same", "price_tick": 1, "tick_value": 10},
            {"exchange": "CZCE", "contract": "FG701", "price_tick": None, "tick_value": None},
            {"exchange": "DCE", "contract": "round", "price_tick": 3, "tick_value": 1},
        ]:
            self.db.execute(future_instruments.insert().values(**instrument, contract_name="测试", active=False))
        self.db.commit()
        close = {"open_time": "2026-01-02T09:00:00", "close_time": "2026-01-02T10:00:00", "open_price": 1205, "close_price": 1214.5, "lots": 2, "profit": 999}
        cases = [
            {**close, "contract": "DCE.jm2705", "direction": "long"},
            {**close, "contract": "JM2705", "direction": "short"},
            {**close, "contract": "missing", "close_time": None, "close_price": None},
            {**close, "contract": "same"},
            {**close, "contract": "shfe.SAME"},
            {**close, "contract": "FG701"},
            {**close, "contract": "missing"},
            {**close, "contract": "round", "open_price": 1, "close_price": 1.01, "lots": 2},
            {**close, "contract": "round", "open_price": 1.01, "close_price": 1, "lots": 2},
            {**close, "contract": "jm2705"},
        ]
        for item in cases:
            response = self.client.post(self.path, json={**self.trade, **item})
            self.assertEqual(response.status_code, 201, response.text)
        other = self.client.post('/accounts/2/trade-records', json={**self.trade, **close, "contract": "jm2705"}).json()
        response = self.client.post(self.path + '/calibrate-profit', json={"ids": [1,2,3,4,5,6,7,8,9,other['id'],999]})
        self.assertEqual(response.status_code, 200, response.text)
        result = response.json()
        self.assertEqual(result['updated'], [1,2,3,5,8,9])
        self.assertEqual([item['id'] for item in result['skipped']], [4,6,7,other['id'],999])
        self.assertIn('多个交易所', result['skipped'][0]['reason'])
        rows = {row['id']: row for row in self.client.get(self.path).json()}
        self.assertEqual([rows[i]['profit'] for i in [1,2,3,4,5,6,7,8,9,10]], [1140,-1140,0,999,190,999,999,0.01,-0.01,999])
        self.assertEqual(self.client.get('/accounts/2/trade-records').json()[0]['profit'], 999)
        self.assertEqual(self.client.post(self.path + '/calibrate-profit', json={'ids':[1,1]}).status_code, 422)
