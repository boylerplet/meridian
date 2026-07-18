"""
main.py — Mock Data Generator entry point

Startup sequence:
  1. Fetch the initial device/machine-type config from the internal onboarding
     portal's GET /api/registry (core/registry_client.py) — no local YAML
     anywhere in this service anymore; a fetch failure here crashes the
     process, same as data-ingestion-pipeline's own startup, and
     `restart: unless-stopped` in docker-compose retries.
  2. Create a shared asyncio Queue (the message bus between machines and the WS server)
  3. Start one Machine task per device via MachineManager
  4. Launch a RegistryPoller that re-fetches on an interval and hands each new
     snapshot to MachineManager, which starts/stops Machine tasks to match —
     onboarding or disabling a device in the portal takes effect within one
     poll cycle, no restart needed
  5. Launch the WebSocket server (blocks indefinitely, broadcasting messages)
"""

import asyncio
import logging
import os

from core.machine_manager import MachineManager
from core.registry_client import RegistryPoller, SimulatorRegistryClient
from server.ws_server import WebSocketServer

logging.basicConfig(
    level=logging.INFO,
    format="%(asctime)s [%(levelname)s] %(message)s",
)
logger = logging.getLogger(__name__)

WS_HOST = os.getenv("WS_HOST", "0.0.0.0")
WS_PORT = int(os.getenv("WS_PORT", "8765"))
REGISTRY_URL = os.environ["REGISTRY_URL"]  # required, no default — never hardcode
REGISTRY_API_KEY = os.environ["REGISTRY_API_KEY"]  # required, no default — never hardcode secrets
REGISTRY_POLL_INTERVAL_SECONDS = float(os.getenv("REGISTRY_POLL_INTERVAL_SECONDS", "30"))
REGISTRY_TIMEOUT_SECONDS = float(os.getenv("REGISTRY_TIMEOUT_SECONDS", "5"))


async def main() -> None:
    # ── 1. Fetch initial config from the portal's registry ───────────────────
    logger.info(f"Fetching machine config from: {REGISTRY_URL}")
    registry_client = SimulatorRegistryClient(
        REGISTRY_URL, api_key=REGISTRY_API_KEY, timeout_seconds=REGISTRY_TIMEOUT_SECONDS
    )
    config = await registry_client.fetch()
    logger.info(f"Loaded {len(config.machines)} machine(s) across {len(config.machine_types)} type(s)")

    # ── 2. Shared message queue ───────────────────────────────────────────────
    queue: asyncio.Queue = asyncio.Queue()

    # ── 3. Start machine tasks for the initial snapshot ───────────────────────
    manager = MachineManager(queue)
    manager.sync(config)

    # ── 4. Poll for registry changes, keeping machines in sync ───────────────
    poller = RegistryPoller(registry_client, REGISTRY_POLL_INTERVAL_SECONDS, on_update=manager.sync)

    # ── 5. Start WebSocket server (runs forever) ──────────────────────────────
    server = WebSocketServer(host=WS_HOST, port=WS_PORT, queue=queue)
    await asyncio.gather(poller.run(), server.serve())


if __name__ == "__main__":
    asyncio.run(main())