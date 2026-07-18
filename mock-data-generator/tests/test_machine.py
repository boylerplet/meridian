import asyncio
from unittest.mock import AsyncMock, patch

import pytest

from core.config_loader import MachineInstanceConfig, MachineTypeConfig, MetricConfig
from core.machine import AtomicMessage, Machine


# ── fixtures ──────────────────────────────────────────────────────────────────

@pytest.fixture
def instance():
    return MachineInstanceConfig(id="test-001", name="Test Machine", machine_type="test", interval_seconds=5)


@pytest.fixture
def two_metric_type():
    return MachineTypeConfig(
        name="Test Type",
        metrics=[
            MetricConfig(id="temp", unit="celsius", min=0.0, max=100.0, nominal=50.0, variance=5.0),
            MetricConfig(id="pressure", unit="kpa", min=0.0, max=300.0, nominal=150.0, variance=3.0),
        ],
    )


# ── AtomicMessage ─────────────────────────────────────────────────────────────

def test_atomic_message_to_dict_correct_values():
    msg = AtomicMessage(node="m-001", variable="temp", value=55.3, timestamp=1700000000)
    assert msg.to_dict() == {
        "node": "m-001",
        "variable": "temp",
        "value": 55.3,
        "timestamp": 1700000000,
    }


def test_atomic_message_to_dict_has_exact_keys():
    msg = AtomicMessage(node="x", variable="y", value=1.0, timestamp=0)
    assert set(msg.to_dict().keys()) == {"node", "variable", "value", "timestamp"}


# ── Machine properties ────────────────────────────────────────────────────────

def test_machine_id(instance, two_metric_type):
    m = Machine(instance=instance, type_config=two_metric_type, output_queue=asyncio.Queue(), interval_seconds=5)
    assert m.id == "test-001"


def test_machine_name(instance, two_metric_type):
    m = Machine(instance=instance, type_config=two_metric_type, output_queue=asyncio.Queue(), interval_seconds=5)
    assert m.name == "Test Machine"


# ── Machine.run() ─────────────────────────────────────────────────────────────

async def _run_one_tick(machine: Machine) -> None:
    """Patch asyncio.sleep: first call returns (tick fires), second raises CancelledError."""
    with patch("asyncio.sleep", new_callable=AsyncMock) as mock_sleep:
        mock_sleep.side_effect = [None, asyncio.CancelledError()]
        with pytest.raises(asyncio.CancelledError):
            await machine.run()


@pytest.mark.asyncio
async def test_run_emits_one_message_per_metric(instance, two_metric_type):
    queue = asyncio.Queue()
    machine = Machine(instance=instance, type_config=two_metric_type, output_queue=queue, interval_seconds=5)
    await _run_one_tick(machine)
    assert queue.qsize() == len(two_metric_type.metrics)


@pytest.mark.asyncio
async def test_run_messages_have_correct_node_id(instance, two_metric_type):
    queue = asyncio.Queue()
    machine = Machine(instance=instance, type_config=two_metric_type, output_queue=queue, interval_seconds=5)
    await _run_one_tick(machine)
    while not queue.empty():
        msg = await queue.get()
        assert msg.node == instance.id


@pytest.mark.asyncio
async def test_run_messages_cover_all_metric_ids(instance, two_metric_type):
    queue = asyncio.Queue()
    machine = Machine(instance=instance, type_config=two_metric_type, output_queue=queue, interval_seconds=5)
    await _run_one_tick(machine)
    emitted_vars = set()
    while not queue.empty():
        msg = await queue.get()
        emitted_vars.add(msg.variable)
    expected = {m.id for m in two_metric_type.metrics}
    assert emitted_vars == expected


@pytest.mark.asyncio
async def test_run_no_duplicate_variables_in_one_tick(instance, two_metric_type):
    queue = asyncio.Queue()
    machine = Machine(instance=instance, type_config=two_metric_type, output_queue=queue, interval_seconds=5)
    await _run_one_tick(machine)
    variables = []
    while not queue.empty():
        msg = await queue.get()
        variables.append(msg.variable)
    assert len(variables) == len(set(variables))


@pytest.mark.asyncio
async def test_run_message_value_is_float(instance, two_metric_type):
    queue = asyncio.Queue()
    machine = Machine(instance=instance, type_config=two_metric_type, output_queue=queue, interval_seconds=5)
    await _run_one_tick(machine)
    while not queue.empty():
        msg = await queue.get()
        assert isinstance(msg.value, float)


@pytest.mark.asyncio
async def test_run_message_timestamp_is_int(instance, two_metric_type):
    queue = asyncio.Queue()
    machine = Machine(instance=instance, type_config=two_metric_type, output_queue=queue, interval_seconds=5)
    await _run_one_tick(machine)
    while not queue.empty():
        msg = await queue.get()
        assert isinstance(msg.timestamp, int)


@pytest.mark.asyncio
async def test_run_emits_correct_count_two_ticks(instance, two_metric_type):
    queue = asyncio.Queue()
    machine = Machine(instance=instance, type_config=two_metric_type, output_queue=queue, interval_seconds=5)
    with patch("asyncio.sleep", new_callable=AsyncMock) as mock_sleep:
        mock_sleep.side_effect = [None, None, asyncio.CancelledError()]
        with pytest.raises(asyncio.CancelledError):
            await machine.run()
    assert queue.qsize() == len(two_metric_type.metrics) * 2
