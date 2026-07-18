"""
machine_manager.py
Starts/stops Machine asyncio tasks to match the latest registry snapshot.

On each registry poll, sync() is handed a fresh GeneratorConfig:
  - a device no longer present (removed/disabled in the portal) -> its task
    is cancelled
  - a new device (onboarded in the portal) -> a new task starts immediately
  - a device whose config is unchanged keeps running untouched, so its
    internal random-walk/batch-cycle state isn't reset every poll
  - a device whose config changed (machine_type, interval_seconds, or the
    machine type's own metrics/batch_cycle_ticks) is stopped and restarted
    fresh — there's no way to hot-patch a running MachineDataGenerator
"""

import asyncio
import logging

from .config_loader import GeneratorConfig, MachineInstanceConfig, MachineTypeConfig
from .machine import Machine

logger = logging.getLogger(__name__)


class MachineManager:
    def __init__(self, output_queue: asyncio.Queue) -> None:
        self._queue = output_queue
        self._state: dict[str, tuple[MachineInstanceConfig, MachineTypeConfig]] = {}
        self._tasks: dict[str, asyncio.Task] = {}

    def sync(self, config: GeneratorConfig) -> None:
        new_state = {
            instance.id: (instance, config.machine_types[instance.machine_type])
            for instance in config.machines
        }

        for node_id in set(self._state) - set(new_state):
            self._stop(node_id)

        for node_id, entry in new_state.items():
            if self._state.get(node_id) == entry:
                continue  # unchanged — leave the running task alone
            if node_id in self._state:
                self._stop(node_id)
            self._start(*entry)

    def _start(self, instance: MachineInstanceConfig, type_config: MachineTypeConfig) -> None:
        machine = Machine(
            instance=instance,
            type_config=type_config,
            output_queue=self._queue,
            interval_seconds=instance.interval_seconds,
        )
        self._tasks[instance.id] = asyncio.create_task(machine.run())
        self._state[instance.id] = (instance, type_config)
        logger.info(
            f"[MachineManager] Started '{instance.name}' ({instance.id}) "
            f"[{instance.machine_type}] interval={instance.interval_seconds}s"
        )

    def _stop(self, node_id: str) -> None:
        self._tasks.pop(node_id).cancel()
        del self._state[node_id]
        logger.info(f"[MachineManager] Stopped machine '{node_id}'")

    @property
    def running_ids(self) -> set[str]:
        return set(self._state)
