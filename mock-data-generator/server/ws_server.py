"""
ws_server.py
WebSocket server that broadcasts atomic machine metric messages to all
connected clients (i.e. the ingestion service).

Design:
  - A single shared asyncio.Queue receives AtomicMessage objects from all Machine tasks.
  - A broadcaster task dequeues messages and fans them out to all active WebSocket connections.
  - Clients that disconnect are removed cleanly from the connection set.
  - Multiple clients can connect simultaneously (useful for testing).

Wire format (JSON string per message):
  {
    "node":      "<machine_id>",
    "variable":  "<metric_id>",
    "value":     <float>,
    "timestamp": <unix_seconds_utc>
  }
"""

import asyncio
import json
import logging

import websockets
from websockets.asyncio.server import ServerConnection

from core.machine import AtomicMessage

logger = logging.getLogger(__name__)


class WebSocketServer:
    def __init__(self, host: str, port: int, queue: asyncio.Queue) -> None:
        self._host = host
        self._port = port
        self._queue = queue
        self._clients: set[ServerConnection] = set()

    async def _handler(self, websocket: ServerConnection) -> None:
        """Register a new client connection and hold it open until it disconnects."""
        self._clients.add(websocket)
        client_addr = websocket.remote_address
        logger.info(f"[WSServer] Client connected: {client_addr}. Total clients: {len(self._clients)}")
        try:
            # Keep the connection alive — we only broadcast, clients don't send messages
            await websocket.wait_closed()
        finally:
            self._clients.discard(websocket)
            logger.info(f"[WSServer] Client disconnected: {client_addr}. Total clients: {len(self._clients)}")

    async def _broadcaster(self) -> None:
        """
        Dequeues AtomicMessage objects and broadcasts each one as a JSON string
        to all currently connected clients. Stale/closed connections are pruned.
        """
        while True:
            message: AtomicMessage = await self._queue.get()
            payload = json.dumps(message.to_dict())

            if not self._clients:
                continue

            # Fan out to all connected clients; collect any that failed
            disconnected = set()
            for client in self._clients:
                try:
                    await client.send(payload)
                except Exception:
                    disconnected.add(client)

            self._clients -= disconnected
            if disconnected:
                logger.warning(f"[WSServer] Pruned {len(disconnected)} disconnected client(s)")

    async def serve(self) -> None:
        """Start the WebSocket server and broadcaster. Runs indefinitely."""
        logger.info(f"[WSServer] Starting on ws://{self._host}:{self._port}")

        async with websockets.serve(self._handler, self._host, self._port):
            await self._broadcaster()  # blocks forever, draining the queue
