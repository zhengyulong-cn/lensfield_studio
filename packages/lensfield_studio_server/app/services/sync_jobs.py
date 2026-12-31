"""Single-process background synchronization and its latest progress snapshot."""

import asyncio
import copy
import logging
from collections.abc import Awaitable, Callable
from uuid import uuid4

logger = logging.getLogger(__name__)


class SyncJobs:
    def __init__(self) -> None:
        self.job: dict | None = None
        self.task: asyncio.Task | None = None

    def snapshot(self) -> dict | None:
        return copy.deepcopy(self.job)

    def start(self, kind: str, total: int | None, runner: Callable[[dict], Awaitable[None]]) -> dict:
        if self.task and not self.task.done():
            raise ValueError('已有同步任务正在运行')
        job = {'id': uuid4().hex, 'kind': kind, 'status': 'running', 'phase': 'starting',
               'total': total, 'processed': 0, 'succeeded': 0, 'failed': 0,
               'current': None, 'failures': [], 'error': None}
        self.job = job
        self.task = asyncio.create_task(self._run(job, runner))
        return copy.deepcopy(job)

    async def _run(self, job: dict, runner: Callable[[dict], Awaitable[None]]) -> None:
        try:
            await runner(job)
            job['status'] = 'completed'
        except asyncio.CancelledError:
            job['status'] = 'interrupted'
            job['error'] = '服务已停止，任务中断'
            raise
        except Exception:
            logger.exception('Market data synchronization failed')
            job['status'] = 'failed'
            job['error'] = '同步失败，请检查后端日志和行情连接'
        finally:
            job['current'] = None

    async def close(self) -> None:
        if self.task and not self.task.done():
            self.task.cancel()
            await asyncio.gather(self.task, return_exceptions=True)
