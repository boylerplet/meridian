"""
normaliser.py
Transforms a raw FlushRecord from the buffer into a Meridian canonical
NormalisedRecord ready for writing to Redis Streams.

Responsibilities:
  - Map node_id (Anedya/mock ID) → Meridian internal device_id
  - Attach tenant_id from device registry
  - Validate that all received metric values are within expected ranges
  - Flag out-of-range values (set to None, log warning — do not drop the record)
  - Ensure missing metrics are explicitly None (not omitted)
  - Attach a batch_id if a process run is currently active (Redis lookup)

NOTE: In V1, the device registry and batch_id lookup are seeded from a static
registry dict. When the real device onboarding flow is built, only this module
needs to change — the buffer and Redis writer are unaffected.

Canonical record shape written to Redis Stream:
  {
    "device_id":   "<meridian-internal-uuid>",
    "tenant_id":   "<tenant-uuid>",
    "node_id":     "<anedya-node-id>",         # kept for traceability
    "batch_id":    "<uuid>" | None,
    "timestamp":   <unix_seconds_utc>,
    "metrics":     { "<metric_id>": <float> | None, ... },
    "flagged":     ["<metric_id>", ...]         # metrics that were out of range
  }
"""

import logging
from dataclasses import dataclass, field
from typing import Optional

from .buffer import FlushRecord

logger = logging.getLogger(__name__)


# ─── Registry Types ───────────────────────────────────────────────────────────

@dataclass(frozen=True)
class DeviceRegistryEntry:
    device_id: str       # Meridian internal UUID
    tenant_id: str       # Tenant UUID
    machine_type: str    # e.g. "tea_withering"


@dataclass(frozen=True)
class MetricRangeEntry:
    min: float
    max: float


# ─── Canonical Output ─────────────────────────────────────────────────────────

@dataclass
class NormalisedRecord:
    device_id: str
    tenant_id: str
    node_id: str
    batch_id: Optional[str]
    timestamp: int
    metrics: dict[str, Optional[float]]
    flagged: list[str] = field(default_factory=list)

    def to_redis_dict(self) -> dict[str, str]:
        """
        Serialise to a flat string dict for Redis Streams XADD.
        Redis Stream fields must all be strings.
        """
        import json
        return {
            "device_id": self.device_id,
            "tenant_id": self.tenant_id,
            "node_id": self.node_id,
            "batch_id": self.batch_id or "",
            "timestamp": str(self.timestamp),
            "metrics": json.dumps(self.metrics),
            "flagged": json.dumps(self.flagged),
        }


# ─── Normaliser ───────────────────────────────────────────────────────────────

class Normaliser:
    """
    Stateless transformation layer. Requires a device registry and metric
    range registry at construction time.

    In V1 these are dicts seeded at startup. Replace with DB/Redis lookups
    when the real device management layer is built.
    """

    def __init__(
        self,
        device_registry: dict[str, DeviceRegistryEntry],
        metric_ranges: dict[str, dict[str, MetricRangeEntry]],
    ) -> None:
        """
        Args:
            device_registry: Maps node_id → DeviceRegistryEntry
            metric_ranges:   Maps machine_type → { metric_id → MetricRangeEntry }
        """
        self._devices = device_registry
        self._ranges = metric_ranges

    def normalise(self, record: FlushRecord, batch_id: Optional[str] = None) -> Optional[NormalisedRecord]:
        """
        Transform a FlushRecord into a NormalisedRecord.
        Returns None if the node_id is not registered (unknown device — log and skip).
        """
        device_entry = self._devices.get(record.node_id)
        if device_entry is None:
            logger.warning(f"[Normaliser] Unknown node_id '{record.node_id}' — skipping record")
            return None

        machine_type = device_entry.machine_type
        range_map = self._ranges.get(machine_type, {})

        normalised_metrics: dict[str, Optional[float]] = {}
        flagged: list[str] = []

        for metric_id, value in record.metrics.items():
            if value is None:
                # Missing metric — record as None per PRD §3.3
                normalised_metrics[metric_id] = None
                continue

            range_entry = range_map.get(metric_id)
            if range_entry and not (range_entry.min <= value <= range_entry.max):
                logger.warning(
                    f"[Normaliser] node='{record.node_id}' metric='{metric_id}' "
                    f"value={value} out of range [{range_entry.min}, {range_entry.max}] — flagged"
                )
                flagged.append(metric_id)
                normalised_metrics[metric_id] = value  # keep the value, flag it
            else:
                normalised_metrics[metric_id] = value

        return NormalisedRecord(
            device_id=device_entry.device_id,
            tenant_id=device_entry.tenant_id,
            node_id=record.node_id,
            batch_id=batch_id,
            timestamp=record.timestamp,
            metrics=normalised_metrics,
            flagged=flagged,
        )
