"""
ws_client.py
Persistent WebSocket client that connects to the Anedya stream (or mock)
and feeds atomic messages into the TelemetryBuffer.

Reconnection:
  - On any disconnect or error, waits reconnect_delay_seconds then retries.
  - Reconnection loop runs indefinitely — this is a long-lived service.
  - Exponential backoff is intentionally not used here; fixed delay is
    simpler and appropriate for a service-to-service connection on a LAN.

Message handling:
  - Each received message is parsed as JSON.
  - Malformed messages are logged and skipped (never crash the pipeline).
  - Valid messages are passed directly to buffer.ingest().
"""

import asyncio
import json
import logging

import websockets

from core.buffer import TelemetryBuffer

logger = logging.getLogger(__name__)


class WebSocketClient:
    def __init__(
        self,
        url: str,
        buffer: TelemetryBuffer,
        reconnect_delay_seconds: int = 5,
    ) -> None:
        self._url = url
        self._buffer = buffer
        self._reconnect_delay = reconnect_delay_seconds

    async def run(self) -> None:
        """
        Connect to the WebSocket stream and feed messages into the buffer.
        Reconnects automatically on any failure. Runs indefinitely.
        """
        while True:
            try:
                await self._connect()
            except Exception as e:
                logger.error(
                    f"[WSClient] Connection to '{self._url}' failed: {e}. "
                    f"Retrying in {self._reconnect_delay}s..."
                )
                await asyncio.sleep(self._reconnect_delay)

    async def _connect(self) -> None:
        logger.info(f"[WSClient] Connecting to {self._url}")
        async with websockets.connect(self._url) as websocket:
            logger.info(f"[WSClient] Connected to {self._url}")
            async for raw_message in websocket:
                self._handle_message(raw_message)

        # If we reach here the connection closed cleanly
        logger.warning(f"[WSClient] Connection closed by server. Reconnecting in {self._reconnect_delay}s...")
        await asyncio.sleep(self._reconnect_delay)

    def _handle_message(self, raw: str) -> None:
        """Parse and route a single atomic message into the buffer."""
        try:
            data = json.loads(raw)
        except json.JSONDecodeError as e:
            logger.warning(f"[WSClient] Malformed JSON received — skipping: {e} | raw='{raw[:120]}'")
            return

        # Validate required fields
        required = {"node", "variable", "value", "timestamp"}
        missing = required - data.keys()
        if missing:
            logger.warning(f"[WSClient] Message missing fields {missing} — skipping: {data}")
            return

        try:
            self._buffer.ingest(
                node_id=str(data["node"]),
                variable=str(data["variable"]),
                value=float(data["value"]),
                timestamp=int(data["timestamp"]),
            )
        except (TypeError, ValueError) as e:
            logger.warning(f"[WSClient] Could not parse message values: {e} | data={data}")
