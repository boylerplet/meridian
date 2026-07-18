"""
main.py — Telemetry Consumer entry point

Reads normalised telemetry entries from the `meridian:telemetry` Redis Stream
(via a consumer group, so entries survive a crash/restart) and writes them to
the TimescaleDB `telemetry` hypertable.

Loop per batch:
  1. XREADGROUP up to batch_size new entries (blocks up to block_ms if none)
  2. Parse each entry into per-metric TelemetryRows — unparseable entries are
     poison messages, pushed straight to the DLQ and skipped
  3. Batch-insert all rows for the batch into TimescaleDB
  4. XACK the batch on success

On DB write failure the batch is NOT acked — Redis Streams keeps it in the
consumer group's pending entries list and it will be redelivered, so a
transient DB outage self-heals without a separate retry mechanism.
"""

import asyncio
import json
import logging
import os

import asyncpg
import yaml
import redis.asyncio as aioredis

from core.db_writer import TimescaleWriter
from core.parser import MalformedEntryError, parse_stream_entry
from core.stream_reader import TelemetryStreamReader

logging.basicConfig(
    level=logging.INFO,
    format="%(asctime)s [%(levelname)s] %(message)s",
)
logger = logging.getLogger(__name__)

CONFIG_PATH = os.getenv(
    "CONFIG_PATH",
    os.path.join(os.path.dirname(__file__), "config", "settings.yaml"),
)

DLQ_SUFFIX = ":consumer:dlq"


def load_settings() -> dict:
    with open(CONFIG_PATH, "r") as f:
        return yaml.safe_load(f)


async def consume_loop(
    reader: TelemetryStreamReader,
    writer: TimescaleWriter,
    redis_client: aioredis.Redis,
    dlq_key: str,
) -> None:
    await reader.ensure_group()
    while True:
        entries = await reader.read_batch()
        if not entries:
            continue

        rows = []
        good_ids = []
        malformed_ids = []
        for entry_id, fields in entries:
            try:
                rows.extend(parse_stream_entry(fields))
                good_ids.append(entry_id)
            except MalformedEntryError as e:
                logger.error(f"[Consumer] Malformed entry {entry_id}: {e} — sending to DLQ")
                await redis_client.rpush(dlq_key, json.dumps({"entry_id": entry_id, "fields": fields, "error": str(e)}))
                malformed_ids.append(entry_id)

        if malformed_ids:
            # Ack immediately once in the DLQ — a poison message will never parse
            # successfully, so leaving it unacked would just redeliver it forever.
            await reader.ack(malformed_ids)

        try:
            await writer.write_rows(rows)
            await reader.ack(good_ids)
        except Exception as e:
            logger.error(f"[Consumer] DB write failed for batch of {len(rows)} rows: {e} — will retry on redelivery")


async def main() -> None:
    settings = load_settings()

    redis_host = os.getenv("REDIS_HOST", settings["redis"]["host"])
    redis_port = int(settings["redis"]["port"])
    stream_key = settings["redis"]["stream_key"]
    consumer_group = settings["redis"]["consumer_group"]
    consumer_name = os.getenv("CONSUMER_NAME", settings["redis"]["consumer_name"])
    batch_size = int(settings["redis"]["batch_size"])
    block_ms = int(settings["redis"]["block_ms"])

    db_settings = settings["database"]
    db_host = os.getenv("TIMESCALE_HOST", db_settings["host"])
    db_port = int(db_settings["port"])
    db_name = db_settings["name"]
    db_user = db_settings["user"]
    db_password = os.environ["TIMESCALE_PASSWORD"]
    pool_min_size = int(db_settings["pool_min_size"])
    pool_max_size = int(db_settings["pool_max_size"])

    logger.info(f"Starting telemetry consumer — Redis: {redis_host}:{redis_port} | TimescaleDB: {db_host}:{db_port}")

    redis_client = aioredis.Redis(host=redis_host, port=redis_port, decode_responses=True)
    try:
        await redis_client.ping()
        logger.info(f"[Redis] Connected to {redis_host}:{redis_port}")
    except Exception as e:
        logger.critical(f"[Redis] Cannot connect to Redis: {e}")
        raise

    pool = await asyncpg.create_pool(
        host=db_host,
        port=db_port,
        database=db_name,
        user=db_user,
        password=db_password,
        min_size=pool_min_size,
        max_size=pool_max_size,
    )
    logger.info(f"[TimescaleDB] Connected to {db_host}:{db_port}/{db_name}")

    reader = TelemetryStreamReader(
        redis_client=redis_client,
        stream_key=stream_key,
        group_name=consumer_group,
        consumer_name=consumer_name,
        batch_size=batch_size,
        block_ms=block_ms,
    )
    writer = TimescaleWriter(pool=pool)

    await consume_loop(reader, writer, redis_client, dlq_key=stream_key + DLQ_SUFFIX)


if __name__ == "__main__":
    asyncio.run(main())
