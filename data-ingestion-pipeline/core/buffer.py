"""
buffer.py
Time-based buffer that accumulates atomic metric messages per node
and flushes complete records once that node's own flush window elapses.

Design:
  - Incoming atomic messages are stored in a dict keyed by node_id
  - Each node has its own flush interval (node_intervals, sourced from
    the device registry) — falls back to default_interval_seconds for
    nodes not present in that map
  - A background asyncio task ticks every `tick_seconds` and flushes
    any node whose window has elapsed since its last flush
  - On flush: all accumulated metrics for that node are bundled into
    a single record and placed on the flush_queue for the normaliser
  - A node's window starts at its first ingest (or its last flush) —
    not at service startup — so per-node cadences are independent
  - Multiple values for the same metric in one window → latest wins
  - After flush the accumulator for that node is cleared

Flush record shape (passed to normaliser):
  {
    "node_id":    "<machine_id>",
    "timestamp":  <latest unix timestamp seen for this node in the window>,
    "metrics":    {
      "<metric_id>": <float> | None,
      ...
    }
  }
"""

import asyncio
import logging
import time
from dataclasses import dataclass
from typing import Callable, Optional

logger = logging.getLogger(__name__)


@dataclass
class FlushRecord:
    node_id: str
    timestamp: int
    metrics: dict[str, Optional[float]]


class TelemetryBuffer:
    """
    Accumulates atomic messages per node and flushes each node on its own
    interval. Thread-safe within a single asyncio event loop.
    """

    def __init__(
        self,
        default_interval_seconds: int,
        flush_queue: asyncio.Queue,
        node_intervals: Optional[dict[str, int]] = None,
        tick_seconds: float = 1.0,
        clock: Callable[[], float] = time.time,
    ) -> None:
        self._default_interval = default_interval_seconds
        # NOT `node_intervals or {}` — that breaks object identity when the caller's
        # dict starts empty (`{} or {}` returns a *new* dict). The registry poller
        # mutates this dict in place to push live updates; identity must survive
        # even when the registry starts with zero devices.
        self._node_intervals = node_intervals if node_intervals is not None else {}
        self._tick = tick_seconds
        self._flush_queue = flush_queue
        self._clock = clock
        # { node_id: { metric_id: (value, timestamp) } }
        self._buffer: dict[str, dict[str, tuple[float, int]]] = {}
        # { node_id: monotonic-ish clock value at last flush (or first ingest) }
        self._last_flush: dict[str, float] = {}

    def _interval_for(self, node_id: str) -> int:
        return self._node_intervals.get(node_id, self._default_interval)

    def ingest(self, node_id: str, variable: str, value: float, timestamp: int) -> None:
        """
        Accept a single atomic message into the buffer. If multiple values
        arrive for the same metric in one window, the latest wins.
        """
        if node_id not in self._buffer:
            self._buffer[node_id] = {}
        self._buffer[node_id][variable] = (value, timestamp)
        self._last_flush.setdefault(node_id, self._clock())

    async def run(self) -> None:
        """
        Background task — checks every tick_seconds for nodes whose flush
        window has elapsed. Runs indefinitely; designed to be launched as
        an asyncio task.
        """
        logger.info(
            f"[Buffer] Tick: {self._tick}s | default interval: {self._default_interval}s | "
            f"per-node overrides: {len(self._node_intervals)}"
        )
        while True:
            await asyncio.sleep(self._tick)
            await self._flush_due()

    async def _flush_due(self) -> None:
        """Flush every node whose interval has elapsed since its last flush."""
        now = self._clock()
        due_nodes = [
            node_id
            for node_id in self._buffer
            if now - self._last_flush.get(node_id, now) >= self._interval_for(node_id)
        ]

        for node_id in due_nodes:
            metric_map = self._buffer.pop(node_id)
            self._last_flush[node_id] = now
            await self._enqueue(node_id, metric_map)

    async def _enqueue(self, node_id: str, metric_map: dict[str, tuple[float, int]]) -> None:
        if not metric_map:
            return

        latest_ts = max(ts for _, ts in metric_map.values())
        record = FlushRecord(
            node_id=node_id,
            timestamp=latest_ts,
            metrics={metric_id: value for metric_id, (value, _) in metric_map.items()},
        )
        await self._flush_queue.put(record)
        logger.info(f"[Buffer] Flushed node='{node_id}' (interval={self._interval_for(node_id)}s)")
