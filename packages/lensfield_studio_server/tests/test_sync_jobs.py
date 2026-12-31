import asyncio
import threading
import unittest
from contextlib import asynccontextmanager
from unittest.mock import AsyncMock, Mock, patch

from fastapi import FastAPI, HTTPException
from fastapi.testclient import TestClient

from app.routers import data_management
from app.services.sync_jobs import SyncJobs


class SyncJobTests(unittest.TestCase):
    def test_latest_job_returns_an_object_when_no_job_exists(self):
        app = FastAPI()
        app.include_router(data_management.router)
        app.state.sync_jobs = SyncJobs()
        with TestClient(app) as client:
            response = client.get('/market-data/sync-jobs/latest')
            self.assertEqual(response.status_code, 200)
            self.assertEqual(response.json(), {'job': None})

    def test_job_continues_after_request_and_reports_partial_failure(self):
        app = FastAPI()
        app.include_router(data_management.router)
        app.state.sync_jobs = SyncJobs()
        app.state.realtime = Mock()
        app.state.realtime.refresh_symbols = AsyncMock()
        session = Mock()
        session.rollback = AsyncMock()

        @asynccontextmanager
        async def sessions():
            yield session
        app.state.mysql_session_factory = sessions
        started = threading.Event()
        release = threading.Event()

        async def sync(exchange, contract, length, request, current_session):
            if contract == 'first':
                started.set()
                await asyncio.to_thread(release.wait, 5)
                return {'processed': 10}
            raise HTTPException(502, '行情不可用')

        with TestClient(app) as client, patch.object(data_management, '_sync_one', side_effect=sync):
            response = client.post('/market-data/sync-jobs', json={
                'kind': 'klines', 'contracts': [
                    {'exchange': 'DCE', 'contract': 'first'},
                    {'exchange': 'DCE', 'contract': 'second'},
                ],
            })
            self.assertEqual(response.status_code, 202)
            self.assertTrue(started.wait(3))
            self.assertEqual(client.get('/market-data/sync-jobs/latest').json()['job']['status'], 'running')
            self.assertEqual(client.post('/market-data/sync-jobs', json={'kind': 'catalogue'}).status_code, 409)
            release.set()
            async def wait_for_job():
                await app.state.sync_jobs.task
            client.portal.call(wait_for_job)
            result = client.get('/market-data/sync-jobs/latest').json()['job']
            self.assertEqual((result['status'], result['processed'], result['succeeded'], result['failed']), ('completed', 2, 1, 1))
            self.assertIn('DCE.second', result['failures'][0])
            session.rollback.assert_awaited_once()
            app.state.realtime.refresh_symbols.assert_awaited_once()

    def test_catalogue_progress_and_commit(self):
        app = FastAPI()
        app.include_router(data_management.router)
        app.state.sync_jobs = SyncJobs()
        app.state.instrument_sync_lock = asyncio.Lock()
        session = Mock()
        session.commit = AsyncMock()

        @asynccontextmanager
        async def sessions():
            yield session
        app.state.mysql_session_factory = sessions
        app.state.data_provider = Mock()
        def fetch(progress):
            progress(1, 2)
            progress(2, 2)
            return [{'exchange': 'DCE', 'contract': 'a'}, {'exchange': 'DCE', 'contract': 'b'}]
        app.state.data_provider.get_active_futures.side_effect = fetch
        with TestClient(app) as client, patch.object(data_management, 'replace_active_instruments', new_callable=AsyncMock) as replace:
            self.assertEqual(client.post('/market-data/sync-jobs', json={'kind': 'catalogue'}).status_code, 202)
            async def wait_for_job():
                await app.state.sync_jobs.task
            client.portal.call(wait_for_job)
            result = client.get('/market-data/sync-jobs/latest').json()['job']
            self.assertEqual((result['status'], result['processed'], result['total'], result['succeeded']), ('completed', 2, 2, 2))
            replace.assert_awaited_once()
            session.commit.assert_awaited_once()


if __name__ == '__main__':
    unittest.main()
