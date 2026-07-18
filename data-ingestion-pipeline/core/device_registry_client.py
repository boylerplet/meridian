"""
device_registry_client.py
Fetches the device registry — and the metric range table that goes with
it — from the internal onboarding portal's `GET /api/registry` endpoint
(internal-portal/backend). Metric ranges live in the same response as the
device list (not a separate static dict) because the registry API returns
both together, which kills the old manual-sync-with-mock-generator footgun
documented in CLAUDE.md.

RegistryPoller re-fetches on an interval and mutates the live snapshot's
dicts in place, so Buffer/Normaliser (which hold references to those same
dict objects) pick up onboarding changes without a pipeline restart.
"""

import asyncio
import logging
from dataclasses import dataclass

import httpx

from .normaliser import DeviceRegistryEntry, MetricRangeEntry

logger = logging.getLogger(__name__)

DEFAULT_INTERVAL_SECONDS = 60


class RegistryFetchError(Exception):
    """Raised when the device registry can't be fetched or is malformed."""


@dataclass
class RegistrySnapshot:
    devices: dict[str, DeviceRegistryEntry]                       # node_id -> registry entry
    intervals: dict[str, int]                                     # node_id -> emit interval_seconds
    metric_ranges: dict[str, dict[str, MetricRangeEntry]]         # machine_type -> { metric_id -> range }


class DeviceRegistryClient:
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

    async def fetch(self) -> RegistrySnapshot:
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

    def _parse(self, raw: dict) -> RegistrySnapshot:
        # `devices: []` is a legitimate state (nothing onboarded yet — before the
        # portal is seeded, or right after a fresh DB) and must not be treated as
        # a fetch failure. Only a genuinely missing/malformed 'devices' key raises.
        entries = raw.get("devices")
        if entries is None:
            raise RegistryFetchError("device registry response contained no 'devices'")

        devices: dict[str, DeviceRegistryEntry] = {}
        intervals: dict[str, int] = {}

        for entry in entries:
            required = {"node_id", "device_id", "tenant_id", "machine_type"}
            missing = required - entry.keys()
            if missing:
                raise RegistryFetchError(f"device registry entry missing fields {missing}: {entry}")

            node_id = entry["node_id"]
            devices[node_id] = DeviceRegistryEntry(
                device_id=entry["device_id"],
                tenant_id=entry["tenant_id"],
                machine_type=entry["machine_type"],
            )
            intervals[node_id] = int(entry.get("interval_seconds", DEFAULT_INTERVAL_SECONDS))

        metric_ranges = self._parse_metric_ranges(raw.get("metric_ranges", {}))

        logger.info(f"[DeviceRegistryClient] Fetched {len(devices)} device(s) from {self._url}")
        return RegistrySnapshot(devices=devices, intervals=intervals, metric_ranges=metric_ranges)

    def _parse_metric_ranges(self, raw: dict) -> dict[str, dict[str, MetricRangeEntry]]:
        ranges: dict[str, dict[str, MetricRangeEntry]] = {}
        for machine_type, metrics in raw.items():
            range_map: dict[str, MetricRangeEntry] = {}
            for metric_id, bounds in (metrics or {}).items():
                missing = {"min", "max"} - bounds.keys()
                if missing:
                    raise RegistryFetchError(
                        f"metric_ranges['{machine_type}']['{metric_id}'] missing fields {missing}: {bounds}"
                    )
                range_map[metric_id] = MetricRangeEntry(min=float(bounds["min"]), max=float(bounds["max"]))
            ranges[machine_type] = range_map
        return ranges


class RegistryPoller:
    """
    Periodically refetches the registry and updates an existing
    RegistrySnapshot's devices/intervals/metric_ranges dicts in place
    (never reassigns them) — Buffer and Normaliser hold references to
    these same dict objects, so onboarding or disabling a device takes
    effect within one poll cycle, no pipeline restart needed.

    A failed poll logs and keeps serving the last known-good snapshot —
    a transient registry outage must not crash the pipeline or blank out
    devices that are currently flowing.
    """

    def __init__(self, client: DeviceRegistryClient, snapshot: RegistrySnapshot, poll_interval_seconds: float) -> None:
        self._client = client
        self._snapshot = snapshot
        self._interval = poll_interval_seconds

    async def run(self) -> None:
        logger.info(f"[RegistryPoller] Polling every {self._interval}s")
        while True:
            await asyncio.sleep(self._interval)
            await self._poll_once()

    async def _poll_once(self) -> None:
        try:
            new_snapshot = await self._client.fetch()
        except RegistryFetchError as e:
            logger.error(f"[RegistryPoller] Poll failed, keeping last known-good registry: {e}")
            return

        added = new_snapshot.devices.keys() - self._snapshot.devices.keys()
        removed = self._snapshot.devices.keys() - new_snapshot.devices.keys()

        self._snapshot.devices.clear()
        self._snapshot.devices.update(new_snapshot.devices)
        self._snapshot.intervals.clear()
        self._snapshot.intervals.update(new_snapshot.intervals)
        self._snapshot.metric_ranges.clear()
        self._snapshot.metric_ranges.update(new_snapshot.metric_ranges)

        if added or removed:
            logger.info(f"[RegistryPoller] Registry changed — added={sorted(added)} removed={sorted(removed)}")
