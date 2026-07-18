from datetime import datetime, timezone

import pytest

from core.db_writer import TimescaleWriter
from core.parser import TelemetryRow


class FakeConn:
    def __init__(self, fail=False):
        self.fail = fail
        self.executed = []

    async def executemany(self, sql, records):
        if self.fail:
            raise RuntimeError("db unavailable")
        self.executed.append((sql, records))


class FakeAcquireCtx:
    def __init__(self, conn):
        self._conn = conn

    async def __aenter__(self):
        return self._conn

    async def __aexit__(self, *exc):
        return False


class FakePool:
    def __init__(self, fail=False):
        self.conn = FakeConn(fail=fail)

    def acquire(self):
        return FakeAcquireCtx(self.conn)


def _row(metric_id="temp", value=1.0, flagged=False):
    return TelemetryRow(
        time=datetime(2026, 1, 1, tzinfo=timezone.utc),
        tenant_id="ten-1",
        device_id="dev-1",
        node_id="node-1",
        batch_id=None,
        metric_id=metric_id,
        value=value,
        flagged=flagged,
    )


async def test_writes_rows_via_executemany():
    pool = FakePool()
    writer = TimescaleWriter(pool)
    await writer.write_rows([_row(), _row(metric_id="humidity", value=2.0)])
    assert len(pool.conn.executed) == 1
    _, records = pool.conn.executed[0]
    assert len(records) == 2


async def test_empty_rows_no_db_call():
    pool = FakePool()
    writer = TimescaleWriter(pool)
    await writer.write_rows([])
    assert pool.conn.executed == []


async def test_record_tuple_field_order():
    pool = FakePool()
    writer = TimescaleWriter(pool)
    row = _row(flagged=True)
    await writer.write_rows([row])
    _, records = pool.conn.executed[0]
    assert records[0] == (
        row.time, row.tenant_id, row.device_id, row.node_id, row.batch_id, row.metric_id, row.value, row.flagged
    )


async def test_db_failure_propagates():
    pool = FakePool(fail=True)
    writer = TimescaleWriter(pool)
    with pytest.raises(RuntimeError, match="db unavailable"):
        await writer.write_rows([_row()])
