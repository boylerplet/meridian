"""
config_loader.py
Dataclasses and per-kind validation for machine instances/types/metrics.

These used to be built from local YAML (see
memory-bank/archive/mock-data-generator-legacy-config/ for the retired files).
Now registry_client.py builds them from the internal onboarding portal's
GET /api/registry response instead — the validation rules below (_parse_metric,
_parse_machine_type) are unchanged, since they only ever operated on plain
dicts, not YAML specifically.
"""

from dataclasses import dataclass


# ─── Data Classes ────────────────────────────────────────────────────────────

@dataclass(frozen=True)
class MetricConfig:
    id: str
    unit: str
    min: float
    max: float
    nominal: float = 0.0
    variance: float = 0.0
    kind: str = "analog"            # "analog" | "state" | "cycle_edge" | "cycle_trend"
    group: str | None = None        # kind="state": mutual-exclusion group name
    edge: str | None = None         # kind="cycle_edge": "start" | "end"
    trend_from: str | float | None = None  # kind="cycle_trend": metric id, or a literal start value
    trend_to: str | float | None = None    # kind="cycle_trend": metric id, or a literal end value
    noise: float = 0.0              # kind="cycle_trend": +/- jitter added to the trend line


@dataclass(frozen=True)
class MachineTypeConfig:
    name: str
    metrics: list[MetricConfig]
    batch_cycle_ticks: int | None = None  # required if any metric is cycle_edge/cycle_trend


@dataclass(frozen=True)
class MachineInstanceConfig:
    id: str
    name: str
    machine_type: str
    interval_seconds: int


@dataclass(frozen=True)
class GeneratorConfig:
    machines: list[MachineInstanceConfig]
    machine_types: dict[str, MachineTypeConfig]  # keyed by machine_type string


# ─── Parsing / Validation ────────────────────────────────────────────────────
# Operate on plain dicts — the caller (registry_client.py) is responsible for
# getting those dicts from wherever the config actually lives.

def _parse_metric(raw: dict, machine_type_name: str) -> MetricConfig:
    kind = raw.get("kind", "analog")
    metric_id = raw.get("id", "?")

    if kind == "analog":
        required = {"id", "unit", "min", "max", "nominal", "variance"}
        missing = required - raw.keys()
        if missing:
            raise ValueError(
                f"Metric in machine_type '{machine_type_name}' is missing fields: {missing}"
            )
        if raw["min"] >= raw["max"]:
            raise ValueError(
                f"Metric '{raw['id']}' in '{machine_type_name}': min must be < max"
            )
        if not (raw["min"] <= raw["nominal"] <= raw["max"]):
            raise ValueError(
                f"Metric '{raw['id']}' in '{machine_type_name}': nominal must be between min and max"
            )
        return MetricConfig(
            id=raw["id"],
            unit=raw["unit"],
            min=float(raw["min"]),
            max=float(raw["max"]),
            nominal=float(raw["nominal"]),
            variance=float(raw["variance"]),
            kind="analog",
        )

    if kind == "state":
        required = {"id", "unit", "min", "max", "group"}
        missing = required - raw.keys()
        if missing:
            raise ValueError(
                f"State metric '{metric_id}' in '{machine_type_name}' is missing fields: {missing}"
            )
        if raw["min"] >= raw["max"]:
            raise ValueError(f"Metric '{metric_id}' in '{machine_type_name}': min must be < max")
        return MetricConfig(
            id=raw["id"],
            unit=raw["unit"],
            min=float(raw["min"]),
            max=float(raw["max"]),
            kind="state",
            group=raw["group"],
        )

    if kind == "cycle_edge":
        required = {"id", "unit", "min", "max", "edge"}
        missing = required - raw.keys()
        if missing:
            raise ValueError(
                f"cycle_edge metric '{metric_id}' in '{machine_type_name}' is missing fields: {missing}"
            )
        if raw["edge"] not in ("start", "end"):
            raise ValueError(f"Metric '{metric_id}' in '{machine_type_name}': edge must be 'start' or 'end'")
        return MetricConfig(
            id=raw["id"],
            unit=raw["unit"],
            min=float(raw["min"]),
            max=float(raw["max"]),
            kind="cycle_edge",
            edge=raw["edge"],
        )

    if kind == "cycle_trend":
        required = {"id", "unit", "min", "max", "trend_from", "trend_to"}
        missing = required - raw.keys()
        if missing:
            raise ValueError(
                f"cycle_trend metric '{metric_id}' in '{machine_type_name}' is missing fields: {missing}"
            )
        if raw["min"] >= raw["max"]:
            raise ValueError(f"Metric '{metric_id}' in '{machine_type_name}': min must be < max")
        return MetricConfig(
            id=raw["id"],
            unit=raw["unit"],
            min=float(raw["min"]),
            max=float(raw["max"]),
            kind="cycle_trend",
            trend_from=raw["trend_from"],
            trend_to=raw["trend_to"],
            noise=float(raw.get("noise", 0.0)),
        )

    raise ValueError(f"Metric '{metric_id}' in '{machine_type_name}': unknown kind '{kind}'")


def _parse_machine_type(raw: dict, type_key: str) -> MachineTypeConfig:
    if "name" not in raw:
        raise ValueError(f"Machine type '{type_key}' config is missing 'name'")
    if "metrics" not in raw or not isinstance(raw["metrics"], list):
        raise ValueError(f"Machine type '{type_key}' config is missing 'metrics' list")
    metrics = [_parse_metric(m, type_key) for m in raw["metrics"]]
    if len(metrics) == 0:
        raise ValueError(f"Machine type '{type_key}' must define at least one metric")

    metric_ids = {m.id for m in metrics}
    needs_cycle = any(m.kind in ("cycle_edge", "cycle_trend") for m in metrics)
    batch_cycle_ticks = raw.get("batch_cycle_ticks")
    if needs_cycle:
        if batch_cycle_ticks is None:
            raise ValueError(
                f"Machine type '{type_key}' has cycle_edge/cycle_trend metrics but no 'batch_cycle_ticks'"
            )
        batch_cycle_ticks = int(batch_cycle_ticks)
        if batch_cycle_ticks < 2:
            raise ValueError(f"Machine type '{type_key}': batch_cycle_ticks must be >= 2")

    for m in metrics:
        if m.kind != "cycle_trend":
            continue
        for field_name, value in (("trend_from", m.trend_from), ("trend_to", m.trend_to)):
            if isinstance(value, str) and value not in metric_ids:
                raise ValueError(
                    f"Machine type '{type_key}': cycle_trend metric '{m.id}' {field_name} "
                    f"'{value}' must reference another metric id in the same machine type, "
                    "or be a literal numeric value"
                )

    return MachineTypeConfig(name=raw["name"], metrics=metrics, batch_cycle_ticks=batch_cycle_ticks)
