import asyncio

import pytest

from core.buffer import TelemetryBuffer


class FakeClock:
    """Controllable clock — lets tests advance time without real sleeps."""

    def __init__(self, start: float = 1_000_000.0) -> None:
        self.now = start

    def __call__(self) -> float:
        return self.now

    def advance(self, seconds: float) -> None:
        self.now += seconds


async def _drain(queue: asyncio.Queue) -> list:
    records = []
    while not queue.empty():
        records.append(queue.get_nowait())
    return records


@pytest.fixture
def flush_queue():
    return asyncio.Queue()


@pytest.fixture
def clock():
    return FakeClock()


def make_buffer(flush_queue, clock, default_interval=60, node_intervals=None):
    return TelemetryBuffer(
        default_interval_seconds=default_interval,
        flush_queue=flush_queue,
        node_intervals=node_intervals,
        clock=clock,
    )


# ── single-node, default interval ─────────────────────────────────────────────

async def test_node_not_flushed_before_its_interval(flush_queue, clock):
    buf = make_buffer(flush_queue, clock, default_interval=60)
    buf.ingest("node-a", "temp", 10.0, int(clock()))
    clock.advance(59)
    await buf._flush_due()
    assert flush_queue.empty()


async def test_node_flushed_at_its_interval(flush_queue, clock):
    buf = make_buffer(flush_queue, clock, default_interval=60)
    buf.ingest("node-a", "temp", 10.0, int(clock()))
    clock.advance(60)
    await buf._flush_due()
    records = await _drain(flush_queue)
    assert len(records) == 1
    assert records[0].node_id == "node-a"
    assert records[0].metrics == {"temp": 10.0}


async def test_buffer_cleared_after_flush(flush_queue, clock):
    buf = make_buffer(flush_queue, clock, default_interval=60)
    buf.ingest("node-a", "temp", 10.0, int(clock()))
    clock.advance(60)
    await buf._flush_due()
    await _drain(flush_queue)
    assert "node-a" not in buf._buffer


async def test_empty_buffer_flush_tick_does_nothing(flush_queue, clock):
    buf = make_buffer(flush_queue, clock)
    await buf._flush_due()
    assert flush_queue.empty()


async def test_latest_value_wins_within_window(flush_queue, clock):
    buf = make_buffer(flush_queue, clock, default_interval=60)
    buf.ingest("node-a", "temp", 10.0, int(clock()))
    clock.advance(10)
    buf.ingest("node-a", "temp", 20.0, int(clock()))
    clock.advance(50)
    await buf._flush_due()
    records = await _drain(flush_queue)
    assert records[0].metrics == {"temp": 20.0}


async def test_flush_record_uses_latest_timestamp_in_window(flush_queue, clock):
    buf = make_buffer(flush_queue, clock, default_interval=60)
    buf.ingest("node-a", "temp", 10.0, 1000)
    buf.ingest("node-a", "humidity", 50.0, 1050)
    clock.advance(60)
    await buf._flush_due()
    records = await _drain(flush_queue)
    assert records[0].timestamp == 1050


# ── per-node interval override (the multi-machine-type fix) ──────────────────

async def test_per_node_interval_overrides_default(flush_queue, clock):
    buf = make_buffer(flush_queue, clock, default_interval=60, node_intervals={"fast-node": 30})
    buf.ingest("fast-node", "rpm", 100.0, int(clock()))
    buf.ingest("slow-node", "temp", 50.0, int(clock()))

    clock.advance(30)
    await buf._flush_due()
    records = await _drain(flush_queue)
    assert [r.node_id for r in records] == ["fast-node"]

    clock.advance(30)  # slow-node now at 60s total — its own (default) window
    await buf._flush_due()
    records = await _drain(flush_queue)
    assert [r.node_id for r in records] == ["slow-node"]


async def test_fast_node_flushes_twice_before_slow_node_once(flush_queue, clock):
    buf = make_buffer(flush_queue, clock, default_interval=60, node_intervals={"fast-node": 30})
    buf.ingest("fast-node", "rpm", 1.0, int(clock()))
    buf.ingest("slow-node", "temp", 1.0, int(clock()))

    clock.advance(30)
    buf.ingest("fast-node", "rpm", 2.0, int(clock()))  # re-ingest after first flush window opens
    await buf._flush_due()
    first = await _drain(flush_queue)
    assert [r.node_id for r in first] == ["fast-node"]

    buf.ingest("fast-node", "rpm", 3.0, int(clock()))
    clock.advance(30)
    await buf._flush_due()
    second = await _drain(flush_queue)
    node_ids = sorted(r.node_id for r in second)
    assert node_ids == ["fast-node", "slow-node"]


async def test_node_flush_window_restarts_after_flush(flush_queue, clock):
    buf = make_buffer(flush_queue, clock, default_interval=30)
    buf.ingest("node-a", "temp", 1.0, int(clock()))
    clock.advance(30)
    await buf._flush_due()
    await _drain(flush_queue)

    buf.ingest("node-a", "temp", 2.0, int(clock()))
    clock.advance(29)
    await buf._flush_due()
    assert flush_queue.empty()  # window restarts at last flush, not at re-ingest

    clock.advance(1)
    await buf._flush_due()
    records = await _drain(flush_queue)
    assert records[0].metrics == {"temp": 2.0}
