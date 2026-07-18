"""
main.py — Data Ingestion Pipeline entry point

Startup sequence:
  1. Load settings from config/settings.yaml
  2. Fetch the device registry from the internal onboarding portal's
     GET /api/registry (see core/device_registry_client.py) — devices and
     metric ranges together, in one response
  3. Connect to Redis
  4. Instantiate Buffer → Normaliser → RedisWriter pipeline
  5. Launch async tasks:
       - WebSocket client (feeds buffer)
       - Buffer flush loop (feeds normalised_queue)
       - Normaliser worker (feeds redis_queue)
       - Redis writer (writes to Redis Stream)
       - Registry poller (re-fetches on an interval, updates the
         registry's devices/intervals/metric_ranges dicts in place)

Queue topology:
  ws_client → [buffer] → flush_queue → normaliser_worker → normalised_queue → redis_writer
"""

import asyncio
import logging
import os

import yaml
import redis.asyncio as aioredis

from core.buffer import TelemetryBuffer
from core.device_registry_client import DeviceRegistryClient, RegistryPoller
from core.normaliser import Normaliser
from core.redis_writer import RedisWriter
from stream.ws_client import WebSocketClient

logging.basicConfig(
    level=logging.INFO,
    format="%(asctime)s [%(levelname)s] %(message)s",
)
logger = logging.getLogger(__name__)

CONFIG_PATH = os.getenv(
    "CONFIG_PATH",
    os.path.join(os.path.dirname(__file__), "config", "settings.yaml"),
)


# ─── Config Loading ───────────────────────────────────────────────────────────

def load_settings() -> dict:
    with open(CONFIG_PATH, "r") as f:
        return yaml.safe_load(f)


# Device registry AND metric ranges (node_id -> device_id/tenant_id/machine_type,
# machine_type -> { metric_id -> min/max }) are both fetched from the internal
# onboarding portal's GET /api/registry via DeviceRegistryClient — see
# core/device_registry_client.py. No static dicts or local files in this module.


# ─── Normaliser Worker ────────────────────────────────────────────────────────

async def normaliser_worker(
    normaliser: Normaliser,
    flush_queue: asyncio.Queue,
    normalised_queue: asyncio.Queue,
) -> None:
    """
    Pulls FlushRecords from flush_queue, normalises them, and puts
    NormalisedRecords onto normalised_queue. Skips None results (unknown nodes).
    """
    while True:
        record = await flush_queue.get()
        normalised = normaliser.normalise(record)
        if normalised is not None:
            await normalised_queue.put(normalised)


# ─── Entry Point ─────────────────────────────────────────────────────────────

async def main() -> None:
    settings = load_settings()

    ws_url = os.getenv("WS_URL", settings["websocket"]["url"])
    reconnect_delay = settings["websocket"]["reconnect_delay_seconds"]
    flush_interval = settings["buffer"]["flush_interval_seconds"]
    tick_seconds = settings["buffer"].get("tick_seconds", 1)
    redis_host = os.getenv("REDIS_HOST", settings["redis"]["host"])
    redis_port = int(settings["redis"]["port"])
    stream_key = settings["redis"]["stream_key"]
    max_stream_len = settings["redis"]["max_stream_length"]

    registry_settings = settings.get("device_registry", {})
    registry_url = os.getenv("REGISTRY_URL", registry_settings.get("url"))
    registry_api_key = os.environ["REGISTRY_API_KEY"]  # required, no default — never hardcode secrets
    registry_poll_interval = float(os.getenv("REGISTRY_POLL_INTERVAL_SECONDS", registry_settings.get("poll_interval_seconds", 30)))
    registry_timeout = float(registry_settings.get("timeout_seconds", 5))

    logger.info(f"Starting ingestion pipeline — WS: {ws_url} | Redis: {redis_host}:{redis_port} | Registry: {registry_url}")

    # ── Device registry (internal-portal's GET /api/registry — see core/device_registry_client.py) ──
    registry_client = DeviceRegistryClient(registry_url, api_key=registry_api_key, timeout_seconds=registry_timeout)
    registry = await registry_client.fetch()
    registry_poller = RegistryPoller(registry_client, registry, poll_interval_seconds=registry_poll_interval)

    # ── Redis connection ──────────────────────────────────────────────────────
    redis_client = aioredis.Redis(host=redis_host, port=redis_port, decode_responses=True)
    try:
        await redis_client.ping()
        logger.info(f"[Redis] Connected to {redis_host}:{redis_port}")
    except Exception as e:
        logger.critical(f"[Redis] Cannot connect to Redis: {e}")
        raise

    # ── Queues ────────────────────────────────────────────────────────────────
    flush_queue: asyncio.Queue = asyncio.Queue()
    normalised_queue: asyncio.Queue = asyncio.Queue()

    # ── Pipeline components ───────────────────────────────────────────────────
    buffer = TelemetryBuffer(
        default_interval_seconds=flush_interval,
        flush_queue=flush_queue,
        node_intervals=registry.intervals,
        tick_seconds=tick_seconds,
    )
    normaliser = Normaliser(
        device_registry=registry.devices,
        metric_ranges=registry.metric_ranges,
    )
    redis_writer = RedisWriter(
        redis_client=redis_client,
        stream_key=stream_key,
        max_stream_length=max_stream_len,
        normalised_queue=normalised_queue,
    )
    ws_client = WebSocketClient(
        url=ws_url,
        buffer=buffer,
        reconnect_delay_seconds=reconnect_delay,
    )

    # ── Launch all tasks ──────────────────────────────────────────────────────
    await asyncio.gather(
        ws_client.run(),           # feeds buffer
        buffer.run(),              # flushes to flush_queue
        normaliser_worker(normaliser, flush_queue, normalised_queue),
        redis_writer.run(),        # writes to Redis Stream
        registry_poller.run(),     # refreshes registry.devices/intervals/metric_ranges in place
    )


if __name__ == "__main__":
    asyncio.run(main())
