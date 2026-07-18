import httpx
import pytest

from core.registry_client import RegistryFetchError, RegistryPoller, SimulatorRegistryClient


# ── helpers ────────────────────────────────────────────────────────────────

def _client(handler, api_key="test-key") -> SimulatorRegistryClient:
    transport = httpx.MockTransport(handler)
    return SimulatorRegistryClient(url="http://portal.test/api/registry", api_key=api_key, transport=transport)


def _json_handler(payload: dict, status_code: int = 200):
    def handler(request: httpx.Request) -> httpx.Response:
        return httpx.Response(status_code, json=payload)
    return handler


def _analog_metric(nominal=50.0, variance=5.0, min=0.0, max=100.0):
    return {"unit": "celsius", "min": min, "max": max, "kind": "analog", "nominal": nominal, "variance": variance}


def _payload(devices=None, machine_types=None, metric_ranges=None) -> dict:
    return {
        "devices": devices if devices is not None else [
            {"node_id": "n-1", "device_id": "dev-1", "tenant_id": "ten-1", "machine_type": "furnace", "name": "Furnace 1", "interval_seconds": 30},
        ],
        "machine_types": machine_types if machine_types is not None else {"furnace": {"name": "Furnace", "batch_cycle_ticks": None}},
        "metric_ranges": metric_ranges if metric_ranges is not None else {"furnace": {"temp": _analog_metric()}},
    }


# ── happy path ────────────────────────────────────────────────────────────────

async def test_fetch_returns_machine_instance():
    client = _client(_json_handler(_payload()))
    config = await client.fetch()

    assert len(config.machines) == 1
    m = config.machines[0]
    assert m.id == "n-1"
    assert m.name == "Furnace 1"
    assert m.machine_type == "furnace"
    assert m.interval_seconds == 30


async def test_fetch_builds_machine_type_with_metrics():
    client = _client(_json_handler(_payload()))
    config = await client.fetch()

    assert "furnace" in config.machine_types
    type_config = config.machine_types["furnace"]
    assert type_config.name == "Furnace"
    metric = next(m for m in type_config.metrics if m.id == "temp")
    assert metric.unit == "celsius"
    assert metric.nominal == 50.0
    assert metric.variance == 5.0
    assert metric.kind == "analog"


async def test_only_referenced_machine_types_are_built():
    payload = _payload(
        machine_types={
            "furnace": {"name": "Furnace", "batch_cycle_ticks": None},
            "cooler": {"name": "Cooler", "batch_cycle_ticks": None},
        },
        metric_ranges={"furnace": {"temp": _analog_metric()}, "cooler": {"cold": _analog_metric()}},
    )
    client = _client(_json_handler(payload))
    config = await client.fetch()
    assert set(config.machine_types.keys()) == {"furnace"}  # only "furnace" is referenced by a device


async def test_multiple_devices_parsed():
    payload = _payload(devices=[
        {"node_id": "n-1", "device_id": "dev-1", "tenant_id": "ten-1", "machine_type": "furnace", "name": "Furnace 1", "interval_seconds": 30},
        {"node_id": "n-2", "device_id": "dev-2", "tenant_id": "ten-1", "machine_type": "furnace", "name": "Furnace 2", "interval_seconds": 45},
    ])
    client = _client(_json_handler(payload))
    config = await client.fetch()
    assert {m.id for m in config.machines} == {"n-1", "n-2"}


async def test_sends_api_key_header():
    seen = {}

    def handler(request: httpx.Request) -> httpx.Response:
        seen["x-api-key"] = request.headers.get("x-api-key")
        return httpx.Response(200, json=_payload())

    client = SimulatorRegistryClient(url="http://portal.test/api/registry", api_key="secret-123", transport=httpx.MockTransport(handler))
    await client.fetch()
    assert seen["x-api-key"] == "secret-123"


# ── metric kind shapes ─────────────────────────────────────────────────────────

async def test_state_metric_requires_group():
    payload = _payload(metric_ranges={"furnace": {"fan_on": {"unit": "bool", "min": 0.0, "max": 1.0, "kind": "state"}}})
    client = _client(_json_handler(payload))
    with pytest.raises(RegistryFetchError):
        await client.fetch()


async def test_cycle_trend_metric_referencing_another_metric_id():
    payload = _payload(
        machine_types={"furnace": {"name": "Furnace", "batch_cycle_ticks": 10}},
        metric_ranges={"furnace": {
            "start_temp": _analog_metric(),
            "moisture": {"unit": "percent", "min": 0.0, "max": 100.0, "kind": "cycle_trend", "trend_from": "start_temp", "trend_to": 20.0, "noise": 0.5},
        }},
    )
    client = _client(_json_handler(payload))
    config = await client.fetch()
    metric = next(m for m in config.machine_types["furnace"].metrics if m.id == "moisture")
    assert metric.trend_from == "start_temp"
    assert metric.trend_to == 20.0
    assert metric.noise == 0.5


async def test_cycle_metric_without_batch_cycle_ticks_raises():
    payload = _payload(
        machine_types={"furnace": {"name": "Furnace", "batch_cycle_ticks": None}},
        metric_ranges={"furnace": {"edge": {"unit": "bool", "min": 0.0, "max": 1.0, "kind": "cycle_edge", "edge": "start"}}},
    )
    client = _client(_json_handler(payload))
    with pytest.raises(RegistryFetchError, match="batch_cycle_ticks"):
        await client.fetch()


# ── failure modes ──────────────────────────────────────────────────────────────

async def test_http_error_status_raises():
    client = _client(_json_handler({"error": "unauthorized"}, status_code=401))
    with pytest.raises(RegistryFetchError, match="401"):
        await client.fetch()


async def test_connection_error_raises():
    def handler(request: httpx.Request) -> httpx.Response:
        raise httpx.ConnectError("connection refused", request=request)

    client = SimulatorRegistryClient(url="http://portal.test/api/registry", api_key="k", transport=httpx.MockTransport(handler))
    with pytest.raises(RegistryFetchError, match="could not reach"):
        await client.fetch()


async def test_empty_devices_list_is_valid_not_an_error():
    client = _client(_json_handler(_payload(devices=[], machine_types={}, metric_ranges={})))
    config = await client.fetch()
    assert config.machines == []
    assert config.machine_types == {}


async def test_missing_devices_key_raises():
    client = _client(_json_handler({}))
    with pytest.raises(RegistryFetchError, match="no 'devices'"):
        await client.fetch()


async def test_entry_missing_required_field_raises():
    payload = _payload(devices=[{"node_id": "n-1", "device_id": "dev-1", "tenant_id": "ten-1", "machine_type": "furnace"}])  # missing name/interval_seconds
    client = _client(_json_handler(payload))
    with pytest.raises(RegistryFetchError, match="missing fields"):
        await client.fetch()


async def test_device_referencing_unknown_machine_type_raises():
    payload = _payload(machine_types={}, metric_ranges={})
    client = _client(_json_handler(payload))
    with pytest.raises(RegistryFetchError, match="furnace"):
        await client.fetch()


# ── RegistryPoller ──────────────────────────────────────────────────────────────

async def test_poller_calls_on_update_with_new_config():
    client = _client(_json_handler(_payload()))
    seen = []
    poller = RegistryPoller(client, poll_interval_seconds=1, on_update=seen.append)

    await poller._poll_once()
    assert len(seen) == 1
    assert seen[0].machines[0].id == "n-1"


async def test_poller_does_not_call_on_update_when_fetch_fails():
    def handler(request: httpx.Request) -> httpx.Response:
        raise httpx.ConnectError("connection refused", request=request)

    client = SimulatorRegistryClient(url="http://portal.test/api/registry", api_key="k", transport=httpx.MockTransport(handler))
    seen = []
    poller = RegistryPoller(client, poll_interval_seconds=1, on_update=seen.append)

    await poller._poll_once()  # must not raise
    assert seen == []
