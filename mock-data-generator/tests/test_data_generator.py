import pytest

from core.config_loader import MetricConfig
from core.data_generator import MachineDataGenerator, MetricState


@pytest.fixture
def metric():
    return MetricConfig(id="temp", unit="celsius", min=0.0, max=100.0, nominal=50.0, variance=5.0)


# ── MetricState ───────────────────────────────────────────────────────────────

def test_initial_value_within_bounds(metric):
    for _ in range(50):  # repeat because initial offset is random
        state = MetricState(metric)
        assert metric.min <= state._current <= metric.max


def test_next_value_always_within_bounds(metric):
    state = MetricState(metric)
    for _ in range(2000):
        val = state.next_value()
        assert metric.min <= val <= metric.max, f"Out of bounds: {val}"


def test_next_value_clamped_when_started_at_max(metric):
    state = MetricState(metric)
    state._current = metric.max
    for _ in range(100):
        val = state.next_value()
        assert val <= metric.max


def test_next_value_clamped_when_started_at_min(metric):
    state = MetricState(metric)
    state._current = metric.min
    for _ in range(100):
        val = state.next_value()
        assert val >= metric.min


def test_next_value_rounds_to_4_decimals(metric):
    state = MetricState(metric)
    for _ in range(20):
        val = state.next_value()
        assert val == round(val, 4)


def test_drift_pulls_toward_nominal_from_max():
    metric = MetricConfig(id="temp", unit="celsius", min=0.0, max=100.0, nominal=50.0, variance=1.0)
    state = MetricState(metric)
    state._current = 100.0
    values = [state.next_value() for _ in range(300)]
    avg_last_50 = sum(values[-50:]) / 50
    assert avg_last_50 < 90.0  # must drift meaningfully toward nominal


def test_drift_pulls_toward_nominal_from_min():
    metric = MetricConfig(id="temp", unit="celsius", min=0.0, max=100.0, nominal=50.0, variance=1.0)
    state = MetricState(metric)
    state._current = 0.0
    values = [state.next_value() for _ in range(300)]
    avg_last_50 = sum(values[-50:]) / 50
    assert avg_last_50 > 10.0  # must drift meaningfully toward nominal


def test_negative_range_metric():
    metric = MetricConfig(id="temp", unit="celsius", min=-50.0, max=-10.0, nominal=-30.0, variance=2.0)
    state = MetricState(metric)
    for _ in range(500):
        val = state.next_value()
        assert -50.0 <= val <= -10.0


# ── MachineDataGenerator ──────────────────────────────────────────────────────

def test_generate_returns_all_metric_ids():
    configs = [
        MetricConfig(id="temp", unit="celsius", min=0.0, max=100.0, nominal=50.0, variance=5.0),
        MetricConfig(id="pressure", unit="kpa", min=0.0, max=300.0, nominal=150.0, variance=3.0),
        MetricConfig(id="humidity", unit="percent", min=0.0, max=100.0, nominal=60.0, variance=2.0),
    ]
    gen = MachineDataGenerator(configs)
    result = gen.generate()
    assert set(result.keys()) == {"temp", "pressure", "humidity"}


def test_generate_values_are_floats():
    configs = [MetricConfig(id="temp", unit="celsius", min=0.0, max=100.0, nominal=50.0, variance=5.0)]
    gen = MachineDataGenerator(configs)
    result = gen.generate()
    assert isinstance(result["temp"], float)


def test_generate_values_within_bounds_over_many_ticks():
    configs = [
        MetricConfig(id="temp", unit="celsius", min=20.0, max=80.0, nominal=50.0, variance=3.0),
        MetricConfig(id="pressure", unit="kpa", min=100.0, max=200.0, nominal=150.0, variance=5.0),
    ]
    gen = MachineDataGenerator(configs)
    for _ in range(1000):
        result = gen.generate()
        assert 20.0 <= result["temp"] <= 80.0
        assert 100.0 <= result["pressure"] <= 200.0


def test_two_generators_from_same_config_are_independent():
    cfg = [MetricConfig(id="temp", unit="celsius", min=0.0, max=100.0, nominal=50.0, variance=5.0)]
    gen1 = MachineDataGenerator(cfg)
    gen2 = MachineDataGenerator(cfg)
    assert gen1._states is not gen2._states
    assert gen1._states["temp"] is not gen2._states["temp"]


def test_single_metric_generator():
    cfg = [MetricConfig(id="x", unit="unit", min=1.0, max=2.0, nominal=1.5, variance=0.1)]
    gen = MachineDataGenerator(cfg)
    result = gen.generate()
    assert len(result) == 1
    assert "x" in result
    assert 1.0 <= result["x"] <= 2.0
