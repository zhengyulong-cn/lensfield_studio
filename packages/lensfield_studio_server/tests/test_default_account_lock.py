import asyncio
import unittest
from types import SimpleNamespace

from app.routers.accounts import serialize_account_changes


class AccountChangeLockTests(unittest.IsolatedAsyncioTestCase):
    async def test_account_changes_serialize_and_release_after_rollback(self):
        lock = asyncio.Lock()
        events = []
        active = 0
        maximum = 0

        class Connection:
            async def __aenter__(self):
                return self

            async def __aexit__(self, *args):
                return None

            async def scalar(self, statement, params=None):
                if "GET_LOCK" in str(statement):
                    await lock.acquire()
                    return 1
                return "account-lock"

            async def execute(self, statement, params=None):
                events.append("release")
                lock.release()

        class Session:
            bind = SimpleNamespace(
                dialect=SimpleNamespace(name="mysql"), connect=lambda: Connection()
            )

            async def rollback(self):
                events.append("rollback")

        async def change():
            nonlocal active, maximum
            async with serialize_account_changes(Session()):
                active += 1
                maximum = max(maximum, active)
                await asyncio.sleep(0.01)
                active -= 1

        await asyncio.gather(*(change() for _ in range(4)))
        self.assertEqual(maximum, 1)
        self.assertFalse(lock.locked())

        events.clear()
        with self.assertRaises(ValueError):
            async with serialize_account_changes(Session()):
                raise ValueError("failed write")
        self.assertEqual(events, ["rollback", "release"])
        self.assertFalse(lock.locked())
