"""
redis_writer.py
Consumes NormalisedRecord objects from the normalised_queue and writes them
to a Redis Stream via XADD.

Dead Letter Queue (DLQ):
  Failed writes are pushed to a Redis List (the DLQ) as JSON strings for
  manual inspection and retry. The DLQ key is "<stream_key>:dlq".

Redis Stream entry format:
  Each XADD call writes a field dict (all string values) as produced by
  NormalisedRecord.to_redis_dict().

The downstream Telemetry Consumer and Alarm Consumer read from this stream.
"""

import asyncio
import json
import logging

import redis.asyncio as aioredis

from .normaliser import NormalisedRecord

logger = logging.getLogger(__name__)

DLQ_SUFFIX = ":dlq"


class RedisWriter:
    def __init__(
        self,
        redis_client: aioredis.Redis,
        stream_key: str,
        max_stream_length: int,
        normalised_queue: asyncio.Queue,
    ) -> None:
        self._redis = redis_client
        self._stream_key = stream_key
        self._dlq_key = stream_key + DLQ_SUFFIX
        self._max_len = max_stream_length
        self._queue = normalised_queue

    async def run(self) -> None:
        """
        Consume NormalisedRecord objects from the queue and write to Redis Stream.
        Runs indefinitely as an asyncio task.
        """
        logger.info(f"[RedisWriter] Writing to stream '{self._stream_key}'")
        while True:
            record: NormalisedRecord = await self._queue.get()
            await self._write(record)

    async def _write(self, record: NormalisedRecord) -> None:
        """Attempt XADD; on failure push raw record to DLQ."""
        try:
            entry = record.to_redis_dict()
            await self._redis.xadd(
                name=self._stream_key,
                fields=entry,
                maxlen=self._max_len,
                approximate=True,
            )
            logger.info(
                f"[RedisWriter] Written: device={record.device_id} "
                f"ts={record.timestamp} flagged={record.flagged or 'none'}"
            )
        except Exception as e:
            logger.error(
                f"[RedisWriter] Failed to write record for device='{record.device_id}' "
                f"ts={record.timestamp}: {e} — sending to DLQ"
            )
            await self._push_to_dlq(record)

    async def _push_to_dlq(self, record: NormalisedRecord) -> None:
        """Push a failed record to the Redis DLQ list for later inspection/retry."""
        try:
            payload = json.dumps({
                "device_id": record.device_id,
                "tenant_id": record.tenant_id,
                "node_id": record.node_id,
                "timestamp": record.timestamp,
                "metrics": record.metrics,
                "flagged": record.flagged,
                "error": "redis_write_failed",
            })
            await self._redis.rpush(self._dlq_key, payload)
            logger.warning(f"[RedisWriter] Record pushed to DLQ: {self._dlq_key}")
        except Exception as dlq_error:
            # If even the DLQ write fails, we log and move on — don't crash the pipeline
            logger.critical(
                f"[RedisWriter] DLQ write also failed for device='{record.device_id}': {dlq_error}"
            )
