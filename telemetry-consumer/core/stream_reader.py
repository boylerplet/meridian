"""
stream_reader.py
Reads from the `meridian:telemetry` Redis Stream via a consumer group, so
multiple consumer replicas can share the stream and unacked entries survive
a crash (redelivered from the group's pending entries list on restart).
"""

import logging

import redis.asyncio as aioredis
from redis.exceptions import ResponseError

logger = logging.getLogger(__name__)


class TelemetryStreamReader:
    def __init__(
        self,
        redis_client: aioredis.Redis,
        stream_key: str,
        group_name: str,
        consumer_name: str,
        batch_size: int = 100,
        block_ms: int = 5000,
    ) -> None:
        self._redis = redis_client
        self._stream_key = stream_key
        self._group = group_name
        self._consumer = consumer_name
        self._batch_size = batch_size
        self._block_ms = block_ms

    async def ensure_group(self) -> None:
        """Create the consumer group at the start of the stream if it doesn't exist yet."""
        try:
            await self._redis.xgroup_create(
                name=self._stream_key, groupname=self._group, id="0", mkstream=True
            )
            logger.info(f"[TelemetryStreamReader] Created consumer group '{self._group}'")
        except ResponseError as e:
            if "BUSYGROUP" not in str(e):
                raise

    async def read_batch(self) -> list[tuple[str, dict]]:
        """
        Read up to batch_size new entries, blocking up to block_ms if none are
        available. Returns a list of (entry_id, fields) tuples — empty if the
        block timed out with nothing to read.
        """
        response = await self._redis.xreadgroup(
            groupname=self._group,
            consumername=self._consumer,
            streams={self._stream_key: ">"},
            count=self._batch_size,
            block=self._block_ms,
        )
        if not response:
            return []
        _, entries = response[0]
        return entries

    async def ack(self, entry_ids: list[str]) -> None:
        if entry_ids:
            await self._redis.xack(self._stream_key, self._group, *entry_ids)
