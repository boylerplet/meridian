"""
data_generator.py
Produces realistic float values for each metric using a bounded random walk.

A random walk means each new value is the previous value +/- a small random step
(bounded by variance). This produces smooth, realistic-looking telemetry rather
than purely random noise jumping between extremes each tick.

Values are always clamped to [min, max] to simulate physical sensor limits.
"""

import random
from .config_loader import MetricConfig

class MetricState:
    """
    Tracks the current value of a single metric and advances it each tick
    using a bounded random walk centred around the nominal operating value.
    """

    def __init__(self, config: MetricConfig) -> None:
        self._config = config
        # Start at nominal value with a small random offset
        initial_offset = random.uniform(-config.variance, config.variance)
        self._current = self._clamp(config.nominal + initial_offset)

    def next_value(self) -> float:
        """Advance the random walk by one step and return the new value."""
        cfg = self._config

        # Drift slightly back toward nominal to prevent long-term drift to extremes
        drift = (cfg.nominal - self._current) * 0.05

        step = random.uniform(-cfg.variance, cfg.variance)
        self._current = self._clamp(self._current + step + drift)
        return round(self._current, 4)

    def _clamp(self, value: float) -> float:
        return max(self._config.min, min(self._config.max, value))


class StateGroup:
    """
    Holds one named group of mutually-exclusive 0.0/1.0 state metrics
    (e.g. fan_on/fan_off/fan_reverse). Exactly one member is 1.0 at a time.
    The active member is held for a random number of ticks before switching,
    so state doesn't flicker every tick like a random walk would.
    """

    MIN_HOLD_TICKS = 5
    MAX_HOLD_TICKS = 30

    def __init__(self, member_ids: list[str]) -> None:
        self._members = member_ids
        self._active = random.choice(member_ids)
        self._hold_remaining = random.randint(self.MIN_HOLD_TICKS, self.MAX_HOLD_TICKS)

    def next_values(self) -> dict[str, float]:
        self._hold_remaining -= 1
        if self._hold_remaining <= 0:
            self._active = random.choice(self._members)
            self._hold_remaining = random.randint(self.MIN_HOLD_TICKS, self.MAX_HOLD_TICKS)
        return {member: (1.0 if member == self._active else 0.0) for member in self._members}


class CycleDriver:
    """
    Drives one shared batch cycle for cycle_edge and cycle_trend metrics.
    Tick 0 of the cycle pulses the 'start' edge metric to 1.0, the last tick
    pulses the 'end' edge metric to 1.0 (0.0 otherwise), and each trend metric
    moves linearly from its trend_from metric's current value to its
    trend_to metric's current value across the cycle. The cycle then loops.
    """

    def __init__(
        self,
        edge_metrics: list[MetricConfig],
        trend_metrics: list[MetricConfig],
        length_ticks: int,
    ) -> None:
        self._edges = edge_metrics
        self._trends = trend_metrics
        self._length = length_ticks
        self._tick = 0

    def next_values(self, analog_values: dict[str, float]) -> dict[str, float]:
        values: dict[str, float] = {}

        for cfg in self._edges:
            is_edge_tick = self._tick == (0 if cfg.edge == "start" else self._length - 1)
            values[cfg.id] = 1.0 if is_edge_tick else 0.0

        progress = self._tick / (self._length - 1) if self._length > 1 else 1.0
        for cfg in self._trends:
            start = analog_values[cfg.trend_from] if isinstance(cfg.trend_from, str) else float(cfg.trend_from)
            end = analog_values[cfg.trend_to] if isinstance(cfg.trend_to, str) else float(cfg.trend_to)
            noise = random.uniform(-cfg.noise, cfg.noise) if cfg.noise else 0.0
            value = start + (end - start) * progress + noise
            values[cfg.id] = round(max(cfg.min, min(cfg.max, value)), 4)

        self._tick = (self._tick + 1) % self._length
        return values


class MachineDataGenerator:
    """
    Manages state for all metrics of a single machine instance.
    Call generate() each tick to get the full set of current metric values.
    """

    def __init__(
        self, metric_configs: list[MetricConfig], batch_cycle_ticks: int | None = None
    ) -> None:
        analog = [cfg for cfg in metric_configs if cfg.kind == "analog"]
        state = [cfg for cfg in metric_configs if cfg.kind == "state"]
        edges = [cfg for cfg in metric_configs if cfg.kind == "cycle_edge"]
        trends = [cfg for cfg in metric_configs if cfg.kind == "cycle_trend"]

        # Each machine instance gets its own independent MetricState per metric
        self._states: dict[str, MetricState] = {cfg.id: MetricState(cfg) for cfg in analog}

        groups: dict[str, list[str]] = {}
        for cfg in state:
            groups.setdefault(cfg.group, []).append(cfg.id)
        self._state_groups: list[StateGroup] = [StateGroup(ids) for ids in groups.values()]

        self._cycle: CycleDriver | None = None
        if edges or trends:
            self._cycle = CycleDriver(edges, trends, batch_cycle_ticks)

    def generate(self) -> dict[str, float]:
        """
        Returns a dict of {metric_id: current_value} for all metrics.
        Each call advances every metric by one tick.
        """
        values = {metric_id: state.next_value() for metric_id, state in self._states.items()}
        for group in self._state_groups:
            values.update(group.next_values())
        if self._cycle is not None:
            values.update(self._cycle.next_values(values))
        return values
