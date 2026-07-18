"""
Tests for the per-kind validation rules in core/config_loader.py
(_parse_metric, _parse_machine_type). These functions operate on plain dicts —
they used to be fed from YAML (load_config, now removed along with the local
config files — see registry_client.py, which feeds them from the portal's
GET /api/registry response instead and is covered by test_registry_client.py).
"""

import pytest

from core.config_loader import MachineTypeConfig, _parse_machine_type, _parse_metric


def _analog(id="temp", min=0.0, max=100.0, nominal=50.0, variance=5.0):
    return {"id": id, "unit": "celsius", "min": min, "max": max, "nominal": nominal, "variance": variance}


# ── analog metrics ────────────────────────────────────────────────────────────

def test_analog_metric_parsed_correctly():
    m = _parse_metric(_analog(), "furnace")
    assert m.id == "temp"
    assert m.unit == "celsius"
    assert m.min == 0.0
    assert m.max == 100.0
    assert m.nominal == 50.0
    assert m.variance == 5.0
    assert m.kind == "analog"


def test_analog_missing_fields_raises():
    with pytest.raises(ValueError, match="missing fields"):
        _parse_metric({"id": "temp", "unit": "celsius"}, "furnace")


def test_analog_min_equal_max_raises():
    with pytest.raises(ValueError, match="min must be < max"):
        _parse_metric(_analog(min=100.0, max=100.0, nominal=100.0), "furnace")


def test_analog_nominal_above_max_raises():
    with pytest.raises(ValueError, match="nominal must be between min and max"):
        _parse_metric(_analog(nominal=150.0), "furnace")


def test_analog_nominal_below_min_raises():
    with pytest.raises(ValueError, match="nominal must be between min and max"):
        _parse_metric(_analog(min=50.0, nominal=10.0), "furnace")


def test_kind_defaults_to_analog():
    m = _parse_metric({"id": "temp", "unit": "celsius", "min": 0.0, "max": 100.0, "nominal": 50.0, "variance": 5.0}, "furnace")
    assert m.kind == "analog"


# ── state metrics ─────────────────────────────────────────────────────────────

def test_state_metric_parsed_correctly():
    m = _parse_metric({"id": "fan_on", "kind": "state", "unit": "bool", "min": 0.0, "max": 1.0, "group": "fan_state"}, "furnace")
    assert m.kind == "state"
    assert m.group == "fan_state"


def test_state_metric_missing_group_raises():
    with pytest.raises(ValueError, match="missing fields"):
        _parse_metric({"id": "fan_on", "kind": "state", "unit": "bool", "min": 0.0, "max": 1.0}, "furnace")


def test_state_metric_min_equal_max_raises():
    with pytest.raises(ValueError, match="min must be < max"):
        _parse_metric({"id": "fan_on", "kind": "state", "unit": "bool", "min": 1.0, "max": 1.0, "group": "fan_state"}, "furnace")


# ── cycle_edge metrics ─────────────────────────────────────────────────────────

def test_cycle_edge_metric_parsed_correctly():
    m = _parse_metric({"id": "recipe_start", "kind": "cycle_edge", "unit": "bool", "min": 0.0, "max": 1.0, "edge": "start"}, "furnace")
    assert m.kind == "cycle_edge"
    assert m.edge == "start"


def test_cycle_edge_missing_edge_raises():
    with pytest.raises(ValueError, match="missing fields"):
        _parse_metric({"id": "recipe_start", "kind": "cycle_edge", "unit": "bool", "min": 0.0, "max": 1.0}, "furnace")


def test_cycle_edge_invalid_edge_value_raises():
    with pytest.raises(ValueError, match="edge must be 'start' or 'end'"):
        _parse_metric({"id": "recipe_start", "kind": "cycle_edge", "unit": "bool", "min": 0.0, "max": 1.0, "edge": "middle"}, "furnace")


# ── cycle_trend metrics ────────────────────────────────────────────────────────

def test_cycle_trend_metric_with_literal_endpoints():
    m = _parse_metric(
        {"id": "weight", "kind": "cycle_trend", "unit": "grams", "min": 0.0, "max": 250.0, "trend_from": 200.0, "trend_to": 126.0, "noise": 3.0},
        "furnace",
    )
    assert m.trend_from == 200.0
    assert m.trend_to == 126.0
    assert m.noise == 3.0


def test_cycle_trend_noise_defaults_to_zero():
    m = _parse_metric(
        {"id": "weight", "kind": "cycle_trend", "unit": "grams", "min": 0.0, "max": 250.0, "trend_from": 200.0, "trend_to": 126.0},
        "furnace",
    )
    assert m.noise == 0.0


def test_cycle_trend_missing_fields_raises():
    with pytest.raises(ValueError, match="missing fields"):
        _parse_metric({"id": "weight", "kind": "cycle_trend", "unit": "grams", "min": 0.0, "max": 250.0}, "furnace")


def test_unknown_kind_raises():
    with pytest.raises(ValueError, match="unknown kind"):
        _parse_metric({"id": "x", "kind": "bogus", "unit": "u", "min": 0.0, "max": 1.0}, "furnace")


# ── machine type ──────────────────────────────────────────────────────────────

def test_machine_type_parsed_correctly():
    raw = {"name": "Furnace", "metrics": [_analog()]}
    mt = _parse_machine_type(raw, "furnace")
    assert isinstance(mt, MachineTypeConfig)
    assert mt.name == "Furnace"
    assert len(mt.metrics) == 1
    assert mt.batch_cycle_ticks is None


def test_machine_type_missing_name_raises():
    with pytest.raises(ValueError, match="missing 'name'"):
        _parse_machine_type({"metrics": [_analog()]}, "furnace")


def test_machine_type_missing_metrics_raises():
    with pytest.raises(ValueError, match="missing 'metrics'"):
        _parse_machine_type({"name": "Furnace"}, "furnace")


def test_machine_type_empty_metrics_raises():
    with pytest.raises(ValueError, match="at least one metric"):
        _parse_machine_type({"name": "Furnace", "metrics": []}, "furnace")


def test_cycle_metric_without_batch_cycle_ticks_raises():
    raw = {
        "name": "Furnace",
        "metrics": [{"id": "recipe_start", "kind": "cycle_edge", "unit": "bool", "min": 0.0, "max": 1.0, "edge": "start"}],
    }
    with pytest.raises(ValueError, match="batch_cycle_ticks"):
        _parse_machine_type(raw, "furnace")


def test_cycle_metric_with_batch_cycle_ticks_below_two_raises():
    raw = {
        "name": "Furnace",
        "batch_cycle_ticks": 1,
        "metrics": [{"id": "recipe_start", "kind": "cycle_edge", "unit": "bool", "min": 0.0, "max": 1.0, "edge": "start"}],
    }
    with pytest.raises(ValueError, match="batch_cycle_ticks must be >= 2"):
        _parse_machine_type(raw, "furnace")


def test_cycle_trend_trend_endpoint_referencing_unknown_metric_raises():
    raw = {
        "name": "Furnace",
        "batch_cycle_ticks": 180,
        "metrics": [
            _analog(id="start_temp"),
            {"id": "moisture", "kind": "cycle_trend", "unit": "percent", "min": 0.0, "max": 100.0, "trend_from": "nonexistent", "trend_to": 20.0},
        ],
    }
    with pytest.raises(ValueError, match="must reference another metric id"):
        _parse_machine_type(raw, "furnace")


def test_cycle_trend_trend_endpoint_referencing_known_metric_ok():
    raw = {
        "name": "Furnace",
        "batch_cycle_ticks": 180,
        "metrics": [
            _analog(id="start_temp"),
            {"id": "moisture", "kind": "cycle_trend", "unit": "percent", "min": 0.0, "max": 100.0, "trend_from": "start_temp", "trend_to": 20.0},
        ],
    }
    mt = _parse_machine_type(raw, "furnace")
    moisture = next(m for m in mt.metrics if m.id == "moisture")
    assert moisture.trend_from == "start_temp"
