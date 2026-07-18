"""
machine.py
Represents a single machine instance.

Each Machine runs as an asyncio task. On every interval tick it:
  1. Generates current values for all its metrics
  2. Emits one atomic JSON message per metric to a shared output queue

The atomic message format mirrors Anedya's documented stream payload:
  {
    "node":      "<machine_id>",
    "variable":  "<metric_id>",
    "value":     <float>,
    "timestamp": <unix_seconds_utc>
  }

The ingestion service will buffer these atomic messages and flush per node
per interval window.
"""

import asyncio
import time
from dataclasses import dataclass

from .config_loader import MachineInstanceConfig, MachineTypeConfig
from .data_generator import MachineDataGenerator


@dataclass
class AtomicMessage:
    node: str
    variable: str
    value: float
    timestamp: int

    def to_dict(self) -> dict:
        return {
            "node": self.node,
            "variable": self.variable,
            "value": self.value,
            "timestamp": self.timestamp,
        }


class Machine:
    """
    Simulates a single physical machine instance.
    Runs an async loop that emits atomic metric messages at the configured interval.
    """

    def __init__(
        self,
        instance: MachineInstanceConfig,
        type_config: MachineTypeConfig,
        output_queue: asyncio.Queue,
        interval_seconds: int,
    ) -> None:
        self._instance = instance
        self._type_config = type_config
        self._queue = output_queue
        self._interval = interval_seconds
        self._generator = MachineDataGenerator(type_config.metrics, type_config.batch_cycle_ticks)

    @property
    def id(self) -> str:
        return self._instance.id

    @property
    def name(self) -> str:
        return self._instance.name

    async def run(self) -> None:
        """
        Main async loop. Emits a full set of atomic metric messages every interval.
        Designed to run as a long-lived asyncio task — does not return under normal operation.
        """
        print(f"[Machine] '{self.name}' ({self.id}) started — emitting every {self._interval}s")

        while True:
            await asyncio.sleep(self._interval)

            timestamp = int(time.time())
            values = self._generator.generate()

            for metric_id, value in values.items():
                message = AtomicMessage(
                    node=self._instance.id,
                    variable=metric_id,
                    value=value,
                    timestamp=timestamp,
                )
                await self._queue.put(message)

            print(
                f"[Machine] '{self.name}' emitted {len(values)} metrics at t={timestamp}"
            )
