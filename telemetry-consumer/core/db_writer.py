"""
db_writer.py
Batch-inserts TelemetryRow objects into the TimescaleDB `telemetry` hypertable.

Takes an asyncpg-shaped pool (anything with an async `.acquire()` context
manager yielding a connection with `.executemany()`) rather than importing
asyncpg directly, so tests can swap in an in-memory fake.
"""

import logging

from .parser import TelemetryRow

logger = logging.getLogger(__name__)

INSERT_SQL = """
    INSERT INTO telemetry (time, tenant_id, device_id, node_id, batch_id, metric_id, value, flagged)
    VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
"""


class TimescaleWriter:
    def __init__(self, pool) -> None:
        self._pool = pool

    async def write_rows(self, rows: list[TelemetryRow]) -> None:
        """Insert all rows in a single batch. Raises on failure — caller decides retry/DLQ policy."""
        if not rows:
            return
        records = [
            (r.time, r.tenant_id, r.device_id, r.node_id, r.batch_id, r.metric_id, r.value, r.flagged)
            for r in rows
        ]
        async with self._pool.acquire() as conn:
            await conn.executemany(INSERT_SQL, records)
        logger.info(f"[TimescaleWriter] Wrote {len(records)} rows")
