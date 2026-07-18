"""
parser.py
Transforms one raw Redis Stream entry (as written by the ingestion pipeline's
RedisWriter, see data-ingestion-pipeline/core/normaliser.py::to_redis_dict)
into TimescaleDB rows — one row per metric in the entry.

Entry fields (all strings, per Redis Streams):
  device_id, tenant_id, node_id, batch_id, timestamp, metrics (JSON), flagged (JSON)
"""

import json
from dataclasses import dataclass
from datetime import datetime, timezone
from typing import Optional


class MalformedEntryError(ValueError):
    """Raised when a stream entry is missing fields or has unparseable JSON."""


@dataclass(frozen=True)
class TelemetryRow:
    time: datetime
    tenant_id: str
    device_id: str
    node_id: str
    batch_id: Optional[str]
    metric_id: str
    value: Optional[float]
    flagged: bool


def parse_stream_entry(fields: dict[str, str]) -> list[TelemetryRow]:
    """
    Parse one Redis Stream entry into a list of TelemetryRow — one per metric.
    Raises MalformedEntryError on missing fields or invalid JSON so the caller
    can route the entry to a dead-letter queue instead of crashing the consumer.
    """
    required = {"device_id", "tenant_id", "node_id", "timestamp", "metrics"}
    missing = required - fields.keys()
    if missing:
        raise MalformedEntryError(f"Stream entry missing fields: {missing}")

    try:
        timestamp = datetime.fromtimestamp(int(fields["timestamp"]), tz=timezone.utc)
        metrics: dict[str, Optional[float]] = json.loads(fields["metrics"])
        flagged_ids = set(json.loads(fields.get("flagged") or "[]"))
    except (ValueError, TypeError) as e:
        raise MalformedEntryError(f"Stream entry has invalid field values: {e}") from e

    batch_id = fields.get("batch_id") or None

    return [
        TelemetryRow(
            time=timestamp,
            tenant_id=fields["tenant_id"],
            device_id=fields["device_id"],
            node_id=fields["node_id"],
            batch_id=batch_id,
            metric_id=metric_id,
            value=value,
            flagged=metric_id in flagged_ids,
        )
        for metric_id, value in metrics.items()
    ]
