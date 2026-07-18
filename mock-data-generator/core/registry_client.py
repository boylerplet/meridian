"""
registry_client.py
Fetches the device list AND the full simulation shape for each machine type
from the internal onboarding portal's GET /api/registry endpoint. Mirrors
data-ingestion-pipeline's core/device_registry_client.py, but this service
needs more than unit/min/max — it's the one actually generating values, so it
needs kind/nominal/variance/group/edge/trend_from/trend_to/noise per metric
and batch_cycle_ticks per machine type too.

There is no local YAML anywhere in this service anymore (the old
config/machines.yaml + config/machine_types/*.yaml are archived at
memory-bank/archive/mock-data-generator-legacy-config/ for historical
reference only) — postgres/schema.sql, via the portal, is the only source of
truth for both instances and their shape.
"""

import asyncio
import logging
from typing import Callable

import httpx

from .config_loader import GeneratorConfig, MachineInstanceConfig, MachineTypeConfig, _parse_machine_type

logger = logging.getLogger(__name__)


class RegistryFetchError(Exception):
    """Raised when the registry can't be fetched or is malformed."""


class SimulatorRegistryClient:
    """HTTP client for the internal onboarding portal's device registry endpoint."""

    def __init__(
        self,
        url: str,
        api_key: str,
        timeout_seconds: float = 5.0,
        transport: httpx.AsyncBaseTransport | None = None,
    ) -> None:
        self._url = url
        self._api_key = api_key
        self._timeout = timeout_seconds
        # Injectable so tests can use httpx.MockTransport instead of the network —
        # None means httpx's normal real transport, same as omitting the arg.
        self._transport = transport

    async def fetch(self) -> GeneratorConfig:
        raw = await self._fetch_raw()
        return self._parse(raw)

    async def _fetch_raw(self) -> dict:
        try:
            async with httpx.AsyncClient(timeout=self._timeout, transport=self._transport) as client:
                response = await client.get(self._url, headers={"X-API-Key": self._api_key})
                response.raise_for_status()
                return response.json()
        except httpx.HTTPStatusError as e:
            raise RegistryFetchError(
                f"registry endpoint {self._url} returned {e.response.status_code}"
            ) from e
        except httpx.RequestError as e:
            raise RegistryFetchError(f"could not reach registry endpoint {self._url}: {e}") from e

    def _parse(self, raw: dict) -> GeneratorConfig:
        # `devices: []` is a legitimate state (nothing onboarded yet) and must
        # not be treated as a fetch failure — only a genuinely missing/malformed
        # 'devices' key raises, matching data-ingestion-pipeline's own client.
        entries = raw.get("devices")
        if entries is None:
            raise RegistryFetchError("registry response contained no 'devices'")

        machine_type_meta = raw.get("machine_types", {})
        metric_ranges = raw.get("metric_ranges", {})

        referenced_types = {entry["machine_type"] for entry in entries if "machine_type" in entry}

        machine_types: dict[str, MachineTypeConfig] = {}
        for type_key in referenced_types:
            meta = machine_type_meta.get(type_key)
            if meta is None:
                raise RegistryFetchError(
                    f"machine type '{type_key}' is referenced by a device but missing from 'machine_types'"
                )
            metrics_raw = metric_ranges.get(type_key)
            if not metrics_raw:
                raise RegistryFetchError(f"machine type '{type_key}' has no metrics in 'metric_ranges'")
            raw_type = {
                "name": meta.get("name", type_key),
                "batch_cycle_ticks": meta.get("batch_cycle_ticks"),
                "metrics": [{**metric, "id": metric_id} for metric_id, metric in metrics_raw.items()],
            }
            try:
                machine_types[type_key] = _parse_machine_type(raw_type, type_key)
            except ValueError as e:
                # _parse_machine_type/_parse_metric raise plain ValueError (shared with the
                # old YAML-loading path) — wrap as RegistryFetchError so callers (RegistryPoller)
                # only ever need to catch one exception type for "the registry gave us garbage".
                raise RegistryFetchError(str(e)) from e

        machines: list[MachineInstanceConfig] = []
        for entry in entries:
            required = {"node_id", "name", "machine_type", "interval_seconds"}
            missing = required - entry.keys()
            if missing:
                raise RegistryFetchError(f"device registry entry missing fields {missing}: {entry}")
            machines.append(MachineInstanceConfig(
                id=entry["node_id"],
                name=entry["name"],
                machine_type=entry["machine_type"],
                interval_seconds=int(entry["interval_seconds"]),
            ))

        logger.info(
            f"[SimulatorRegistryClient] Fetched {len(machines)} device(s) across "
            f"{len(machine_types)} machine type(s) from {self._url}"
        )
        return GeneratorConfig(machines=machines, machine_types=machine_types)


class RegistryPoller:
    """
    Periodically refetches the registry and hands the fresh GeneratorConfig to
    a callback. Unlike data-ingestion-pipeline's poller (which mutates a live
    dict in place), mock-data-generator's machines are running asyncio tasks,
    not passive data — so each poll hands the whole new snapshot to
    MachineManager.sync(), which diffs it and starts/stops tasks accordingly.

    A failed poll logs and keeps whatever is currently running — a transient
    registry outage must not tear down machines that are simulating fine.
    """

    def __init__(
        self,
        client: SimulatorRegistryClient,
        poll_interval_seconds: float,
        on_update: Callable[[GeneratorConfig], None],
    ) -> None:
        self._client = client
        self._interval = poll_interval_seconds
        self._on_update = on_update

    async def run(self) -> None:
        logger.info(f"[RegistryPoller] Polling every {self._interval}s")
        while True:
            await asyncio.sleep(self._interval)
            await self._poll_once()

    async def _poll_once(self) -> None:
        try:
            config = await self._client.fetch()
        except RegistryFetchError as e:
            logger.error(f"[RegistryPoller] Poll failed, keeping current machines running: {e}")
            return
        self._on_update(config)
